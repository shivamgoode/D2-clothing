import mongoose from "mongoose";
import { storefrontOrigin } from "../config/store.js";
import { onlinePayments, orderError, returnOrderStock } from "./orders.js";
import Order from "../models/Order.js";

const stripeApi = "https://api.stripe.com/v1";

async function stripeRequest(path, { method = "POST", params, idempotencyKey, apiVersion } = {}) {
  const secretKey = process.env.STRIPE_SECRET_KEY;
  if (!secretKey) throw Object.assign(new Error("Online payments are not configured."), { status: 503 });
  const headers = { Authorization: `Bearer ${secretKey}` };
  if (apiVersion) headers["Stripe-Version"] = apiVersion;
  if (params) headers["Content-Type"] = "application/x-www-form-urlencoded";
  if (idempotencyKey) headers["Idempotency-Key"] = idempotencyKey;
  let response;
  try {
    response = await fetch(`${stripeApi}${path}`, {
      method,
      headers,
      signal: AbortSignal.timeout(8000),
      ...(params ? { body: params.toString() } : {}),
    });
  } catch {
    throw Object.assign(new Error("Could not reach Stripe. Try again in a moment."), { status: 502 });
  }
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = result.error?.message || "Stripe could not complete the payment request.";
    throw Object.assign(new Error(message), { status: response.status === 400 ? 400 : 502, stripeCode: result.error?.code, stripeType: result.error?.type });
  }
  return result;
}

function lineItem(params, index, { name, description, amount, quantity = 1 }) {
  const root = `line_items[${index}]`;
  params.set(`${root}[price_data][currency]`, "inr");
  params.set(`${root}[price_data][unit_amount]`, String(Math.round(amount * 100)));
  params.set(`${root}[price_data][product_data][name]`, name.slice(0, 250));
  if (description) params.set(`${root}[price_data][product_data][description]`, description.slice(0, 500));
  params.set(`${root}[quantity]`, String(quantity));
}

export async function createStripeCheckoutSession(order, paymentMethod = "stripe") {
  if (!process.env.STRIPE_WEBHOOK_SECRET) throw Object.assign(new Error("Set STRIPE_WEBHOOK_SECRET before enabling online payments."), { status: 503 });
  const storefrontUrl = storefrontOrigin();
  const stripeTotal = order.items.reduce((sum, item) => sum + Math.round(item.unitPrice * 100) * item.quantity, 0) + Math.round(order.shipping * 100);
  if (stripeTotal !== Math.round(order.total * 100)) {
    throw Object.assign(new Error("Order prices must use two decimal places for Stripe checkout."), { status: 400 });
  }
  const params = new URLSearchParams();
  params.set("mode", "payment");
  if (order.checkoutKey) params.set("expires_at", String(Math.floor(order.createdAt.getTime() / 1000) + 3600));
  params.set("success_url", `${storefrontUrl}/checkout?payment=success&order_id=${order._id}&session_id={CHECKOUT_SESSION_ID}`);
  params.set("cancel_url", `${storefrontUrl}/checkout?payment=cancelled&order_id=${order._id}`);
  params.set("customer_email", order.customer.email);
  params.set("client_reference_id", String(order._id));
  params.set("payment_method_types[0]", paymentMethod === "stripe_upi" ? "upi" : "card");
  params.set("metadata[orderId]", String(order._id));
  params.set("metadata[customerId]", String(order.customerId));

  order.items.forEach((item, index) => lineItem(params, index, {
    name: item.name,
    description: `${item.color} · ${item.size}`,
    amount: item.unitPrice,
    quantity: item.quantity,
  }));
  if (order.shipping > 0) lineItem(params, order.items.length, { name: "Shipping", amount: order.shipping });
  return stripeRequest("/checkout/sessions", {
    params,
    idempotencyKey: `dk-order-${order._id}`,
    ...(paymentMethod === "stripe_upi" && process.env.STRIPE_UPI_API_VERSION ? { apiVersion: process.env.STRIPE_UPI_API_VERSION } : {}),
  });
}

export function retrieveStripeCheckoutSession(sessionId) {
  if (!/^cs_[A-Za-z0-9_]+$/.test(String(sessionId || ""))) {
    throw Object.assign(new Error("Invalid Stripe checkout session."), { status: 400 });
  }
  return stripeRequest(`/checkout/sessions/${encodeURIComponent(sessionId)}`, { method: "GET" });
}

export function refundStripePaymentIntent(paymentIntentId, idempotencyKey) {
  if (!/^pi_[A-Za-z0-9_]+$/.test(String(paymentIntentId || ""))) {
    throw Object.assign(new Error("This Stripe order does not have a refundable payment intent."), { status: 409 });
  }
  const params = new URLSearchParams({ payment_intent: paymentIntentId });
  return stripeRequest("/refunds", { params, idempotencyKey });
}

export async function expireStripeCheckoutSession(sessionId) {
  return stripeRequest(`/checkout/sessions/${encodeURIComponent(sessionId)}/expire`);
}

export function retrieveStripeRefund(refundId) {
  return stripeRequest(`/refunds/${encodeURIComponent(refundId)}`, { method: "GET" });
}

async function failUnlinkedCheckout(orderId) {
  return mongoose.connection.transaction(async (transaction) => {
    const order = await Order.findOne({
      _id: orderId, paymentMethod: { $in: onlinePayments }, paymentStatus: "pending", status: { $ne: "cancelled" }, stripeCheckoutSessionId: "",
    }).session(transaction);
    if (!order) return;
    await returnOrderStock(order, transaction);
    order.status = "cancelled";
    order.paymentStatus = "failed";
    await order.save({ session: transaction });
  });
}

export async function checkoutSessionForOrder(order) {
  let session;
  if (order.stripeCheckoutSessionId) {
    session = await retrieveStripeCheckoutSession(order.stripeCheckoutSessionId);
  } else {
    try {
      session = await createStripeCheckoutSession(order, order.paymentMethod);
    } catch (error) {
      if (error.status === 400 && error.stripeType === "invalid_request_error") {
        await failUnlinkedCheckout(order._id);
        throw orderError("Online checkout could not start. Review your payment option and try again.", 409);
      }
      throw error;
    }
  }

  const updatedOrder = await syncStripeCheckoutSession(session);
  if (!updatedOrder || updatedOrder.status === "cancelled") throw orderError("This checkout has expired. Start a new checkout.", 409);
  if (updatedOrder.paymentStatus === "paid") return { order: updatedOrder };
  if (session.status !== "open" || !session.url) throw orderError("Payment confirmation is pending. Check the order in your account before trying again.", 425);
  return { order: updatedOrder, checkoutUrl: session.url };
}

export async function syncStripeCheckoutSession(session, { paymentFailed = false } = {}) {
  const orderId = session?.metadata?.orderId;
  if (!mongoose.isObjectIdOrHexString(orderId) || !/^cs_[a-zA-Z0-9_]+$/.test(session.id || "")) return null;

  return mongoose.connection.transaction(async (transaction) => {
    const order = await Order.findOne({ _id: orderId, paymentMethod: { $in: onlinePayments } }).session(transaction);
    if (!order) return null;
    if ((order.stripeCheckoutSessionId && order.stripeCheckoutSessionId !== session.id) || session.metadata.customerId !== String(order.customerId)) {
      throw orderError("Stripe session does not match the saved order.");
    }
    if (session.currency !== "inr" || session.amount_total !== Math.round(order.total * 100)) {
      throw orderError("Stripe session amount does not match the saved order.");
    }

    order.stripeCheckoutSessionId = session.id;
    if (session.payment_status === "paid" && order.status !== "cancelled" && ["pending", "paid"].includes(order.paymentStatus)) {
      order.paymentStatus = "paid";
      order.stripePaymentIntentId = typeof session.payment_intent === "string" ? session.payment_intent : session.payment_intent?.id || "";
    } else if ((session.status === "expired" || (paymentFailed && session.payment_status === "unpaid")) && order.paymentStatus === "pending" && order.status !== "cancelled") {
      await returnOrderStock(order, transaction);
      order.paymentStatus = "failed";
      order.status = "cancelled";
    }
    if (order.isModified()) await order.save({ session: transaction });
    return order;
  });
}

export async function reconcileUnlinkedCheckouts() {
  const cutoff = new Date(Date.now() - 75 * 60 * 1000);
  const orders = await Order.find({
    checkoutKey: { $exists: true },
    paymentMethod: { $in: onlinePayments },
    paymentStatus: "pending",
    stripeCheckoutSessionId: "",
    createdAt: { $lt: cutoff },
  }).sort({ createdAt: 1 }).limit(20);
  for (const order of orders) {
    try { await checkoutSessionForOrder(order); }
    catch (error) {
      if (![409, 425].includes(error.status)) console.error(`Unable to reconcile D2 checkout ${order.orderNumber}.`, error.message);
    }
  }
}
