import { createHash, randomBytes, randomUUID } from "node:crypto";
import mongoose from "mongoose";
import Product from "../models/Product.js";
import Order from "../models/Order.js";
import { storeConfig } from "../config/store.js";
import { publishedProducts } from "./catalog.js";

export const onlinePayments = ["stripe", "stripe_upi"];
export const cancellableStatuses = ["pending", "confirmed", "packed"];
export const orderStatuses = [...cancellableStatuses, "shipped", "delivered", "cancelled"];
export const orderError = (message, status = 400) => Object.assign(new Error(message), { status });

export function orderSummary(order) {
  const { orderNumber, status, paymentMethod, paymentStatus, total, createdAt } = order;
  return { id: String(order._id), orderNumber, status, paymentMethod, paymentStatus, total, createdAt };
}

function cleanText(value, label, limit, required = true) {
  if (value == null && !required) return "";
  if (typeof value !== "string" || value.trim().length > limit || (required && !value.trim())) throw orderError(`Enter a valid ${label}.`);
  return value.trim();
}

function normalizeOrder(body) {
  const { items, shippingAddress, paymentMethod = "cod", customerNote } = body || {};
  if (!["cod", ...onlinePayments].includes(paymentMethod)) throw orderError("Choose a valid payment method.");
  if (!shippingAddress || (shippingAddress.country && shippingAddress.country !== "India")) throw orderError("Enter a delivery address in India.");
  const postalCode = cleanText(shippingAddress.postalCode, "PIN code", 6);
  if (!/^[1-9][0-9]{5}$/.test(postalCode)) throw orderError("Enter a six-digit Indian PIN code.");
  if (!Array.isArray(items) || !items.length || items.length > 30) throw orderError("Your bag must contain between 1 and 30 items.");
  const quantities = new Map();
  for (const item of items) {
    const { productId, quantity } = item || {};
    if (typeof productId !== "string" || !mongoose.isObjectIdOrHexString(productId) || !Number.isInteger(quantity) || quantity < 1 || quantity > 20) throw orderError("One or more bag items have an invalid product or quantity.");
    const size = cleanText(item.size, "size", 30);
    const color = cleanText(item.color, "colour", 60);
    const id = productId.toLowerCase();
    const key = JSON.stringify([id, size, color]);
    const next = (quantities.get(key)?.quantity || 0) + quantity;
    if (next > 20) throw orderError("You can order up to 20 units of each size and colour.");
    quantities.set(key, { productId: id, size, color, quantity: next });
  }
  return {
    items: [...quantities.entries()].sort(([left], [right]) => left.localeCompare(right)).map(([, item]) => item),
    paymentMethod,
    expectedTotal: body.expectedTotal,
    customerNote: cleanText(customerNote, "order note", 1000, false),
    shippingAddress: {
      address: cleanText(shippingAddress.address, "street address", 180),
      apartment: cleanText(shippingAddress.apartment, "apartment", 80, false),
      city: cleanText(shippingAddress.city, "city", 80),
      state: cleanText(shippingAddress.state, "state", 80),
      postalCode,
      country: "India",
    },
  };
}

export async function placeOrder(customer, body, idempotencyKey) {
  const input = normalizeOrder(body);
  const key = idempotencyKey || randomUUID();
  if (!/^[A-Za-z0-9_-]{16,100}$/.test(key)) throw orderError("Invalid checkout request key.");
  const requestHash = createHash("sha256").update(JSON.stringify(input)).digest("hex");
  const requestFilter = { customerId: customer._id, checkoutKey: key };
  const reuse = (order) => {
    if (order.checkoutHash !== requestHash) throw orderError("This checkout request was already used. Start a new checkout.", 409);
    return order;
  };

  try {
    return await mongoose.connection.transaction(async (session) => {
      const existing = await Order.findOne(requestFilter).session(session);
      if (existing) return reuse(existing);
      const config = storeConfig();
      if (input.paymentMethod === "stripe" && !config.payments.stripe || input.paymentMethod === "stripe_upi" && !config.payments.stripeUpi) throw orderError("That payment method is unavailable.", 409);

      const ids = [...new Set(input.items.map(({ productId }) => productId))];
      const products = await Product.find({ ...publishedProducts, _id: { $in: ids } }).session(session).lean();
      const byId = new Map(products.map((product) => [String(product._id), product]));
      const orderItems = [];
      let subtotalPaise = 0;
      for (const row of input.items) {
        const { productId, size, color, quantity } = row;
        const product = byId.get(productId);
        const variant = product?.variants.find((entry) => entry.size === size && entry.color === color);
        if (!variant) throw orderError("A bag item is no longer available. Review your bag.", 409);
        if (variant.stock < quantity) throw orderError(`${product.name} has ${variant.stock} available in ${size} / ${color}.`, 409);
        const changed = await Product.updateOne(
          { _id: productId, ...publishedProducts, variants: { $elemMatch: { size, color, stock: { $gte: quantity } } } },
          { $inc: { "variants.$.stock": -quantity, __v: 1 } },
          { session },
        );
        if (!changed.modifiedCount) throw orderError(`${product.name} is no longer available in that quantity.`, 409);
        const unitPaise = Math.round(product.price * 100);
        subtotalPaise += unitPaise * quantity;
        orderItems.push({ ...row, name: product.name, image: product.images[0]?.url || "", sku: variant.sku, unitPrice: unitPaise / 100 });
      }
      const totalPaise = subtotalPaise + Math.round(config.shippingFee * 100);
      if (input.expectedTotal !== undefined && (typeof input.expectedTotal !== "number" || Math.round(input.expectedTotal * 100) !== totalPaise)) throw orderError("Your order total has changed. Review your bag and try again.", 409);
      if (input.paymentMethod === "stripe" && totalPaise < 5000) throw orderError("Card checkout requires an order total of at least ₹50.");
      if (input.paymentMethod === "stripe_upi" && (totalPaise < 100 || totalPaise > 10000000)) throw orderError("UPI checkout requires a total between ₹1 and ₹1,00,000.");

      const order = new Order({
        orderNumber: `D2-${randomBytes(8).toString("hex").toUpperCase()}`,
        ...requestFilter,
        checkoutHash: requestHash,
        customer: { firstName: customer.firstName, lastName: customer.lastName, email: customer.email, phone: customer.phone },
        shippingAddress: input.shippingAddress,
        customerNote: input.customerNote,
        items: orderItems,
        subtotal: subtotalPaise / 100,
        shipping: config.shippingFee,
        total: totalPaise / 100,
        paymentMethod: input.paymentMethod,
      });
      return order.save({ session });
    });
  } catch (error) {
    if (error.code === 11000) {
      const existing = await Order.findOne(requestFilter);
      if (existing) return reuse(existing);
    }
    throw error;
  }
}

export async function returnOrderStock(order, session) {
  if (order.stockReturnedAt) return;
  for (const { productId, size, color, quantity } of order.items) {
    const result = await Product.updateOne(
      { _id: productId, variants: { $elemMatch: { size, color } } },
      { $inc: { "variants.$.stock": quantity, __v: 1 } },
      { session },
    );
    if (!result.matchedCount) throw orderError("Restore the order’s inventory variants before cancelling this order.", 409);
  }
  order.stockReturnedAt = new Date();
}
