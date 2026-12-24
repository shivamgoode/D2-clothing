import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import multer from "multer";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import Product from "../models/Product.js";
import Order from "../models/Order.js";
import { saveStory } from "../models/Story.js";
import { requireAdmin } from "../middleware/adminAuth.js";
import { formatProduct, productSlug } from "../utils/product.js";
import { deleteImage, isLocalImage, localImagePath, supportedImageTypes, uploadImage } from "../services/imageStorage.js";
import { refundStripePaymentIntent, retrieveStripeRefund } from "../services/stripePayments.js";
import { cancellableStatuses, onlinePayments, orderError, orderStatuses, returnOrderStock } from "../services/orders.js";

const router = Router();
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: "Too many sign-in attempts. Wait before trying again." },
});
const maxImageBytes = Number(process.env.MAX_UPLOAD_MB || 8) * 1024 * 1024;
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxImageBytes, files: 10 },
  fileFilter(_req, file, callback) {
    if (!supportedImageTypes.includes(file.mimetype)) return callback(Object.assign(new Error("Upload JPG, PNG or WebP images only."), { status: 400 }));
    return callback(null, true);
  },
});

router.post("/auth/login", loginLimiter, async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  const adminEmail = String(process.env.ADMIN_EMAIL || "").trim().toLowerCase();
  const passwordHash = process.env.ADMIN_PASSWORD_HASH || "";
  if (!adminEmail || !passwordHash || !process.env.JWT_SECRET) return res.status(503).json({ error: "Admin login is not configured on the server." });
  if (!/^\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}$/.test(passwordHash)) {
    return res.status(503).json({ error: "ADMIN_PASSWORD_HASH must be a bcrypt hash. Generate one with npm run hash-admin-password from the server folder." });
  }
  const valid = Buffer.byteLength(password) <= 72 && await bcrypt.compare(password, passwordHash) && email === adminEmail;
  if (!valid) return res.status(401).json({ error: "Email or password is incorrect." });
  const token = jwt.sign({ email, role: "admin" }, process.env.JWT_SECRET, { expiresIn: "8h", issuer: "d2-store-api", audience: "d2-admin" });
  return res.json({ token, email, expiresIn: 28800 });
});

router.use(requireAdmin);

router.put("/story", async (req, res) => {
  const heading = typeof req.body?.heading === "string" ? req.body.heading : "";
  const body = typeof req.body?.body === "string" ? req.body.body : "";
  const image = req.body?.image === undefined ? undefined : normalizeStoryImage(req.body.image);
  const story = await saveStory({ heading, body, image });
  return res.json({ story });
});

router.post("/story/image", upload.single("image"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "Choose an image to upload." });
  const image = await uploadImage(req.file, "stories");
  return res.status(201).json({ image: { ...image, alt: "" } });
});

router.get("/dashboard", async (_req, res) => {
  const [products, orders, pendingOrders, revenue] = await Promise.all([
    Product.countDocuments({ archived: { $ne: true } }),
    Order.countDocuments(),
    Order.countDocuments({ status: "pending" }),
    Order.aggregate([{ $match: { status: { $nin: ["cancelled"] } } }, { $group: { _id: null, total: { $sum: "$total" } } }]),
  ]);
  return res.json({ products, orders, pendingOrders, revenue: revenue[0]?.total || 0 });
});

router.get("/products", async (_req, res) => {
  const products = await Product.find({ archived: { $ne: true } }).sort({ updatedAt: -1 });
  return res.json({ products: products.map(formatProduct) });
});

router.post("/uploads", upload.array("images", 10), async (req, res) => {
  if (!req.files?.length) return res.status(400).json({ error: "Choose at least one image." });
  const uploads = await Promise.allSettled(req.files.map((file) => uploadImage(file, "products")));
  const images = uploads.filter(({ status }) => status === "fulfilled").map(({ value }) => value);
  const failure = uploads.find(({ status }) => status === "rejected");
  if (failure) {
    await Promise.allSettled(images.map(({ publicId }) => deleteImage(publicId)));
    throw failure.reason;
  }
  return res.status(201).json({ images });
});

router.delete("/uploads", async (req, res) => {
  const publicId = String(req.body?.publicId || "");
  const localProductImage = publicId.startsWith("local/products/") && localImagePath(publicId);
  if (!localProductImage && !/^(d2|dk|arusa)\/products\/[A-Za-z0-9_-]+$/.test(publicId)) return res.status(400).json({ error: "Invalid product image." });
  if (await Product.exists({ "images.publicId": publicId })) return res.status(409).json({ error: "This image is attached to a product." });
  return res.json({ deleted: await deleteImage(publicId) });
});

router.post("/products", async (req, res) => {
  const body = normalizeProductInput(req.body);
  const slug = await uniqueSlug(body.name);
  const product = await Product.create({ ...body, slug });
  return res.status(201).json({ product: formatProduct(product) });
});

router.put("/products/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "Product not found." });
  const product = await Product.findById(req.params.id);
  if (!product || product.archived) return res.status(404).json({ error: "Product not found." });
  if (req.body?.revision !== undefined && req.body.revision !== (product.__v || 0)) throw orderError("Inventory changed while you were editing. Reload this product and try again.", 409);
  const oldImages = product.images.map((image) => ({ url: image.url, publicId: image.publicId }));
  const body = normalizeProductInput(req.body);
  const removedVariants = product.variants.filter((variant) => !body.variants.some((next) => next.size === variant.size && next.color === variant.color));
  for (const { size, color } of removedVariants) {
    const openOrder = await Order.exists({ status: { $in: cancellableStatuses }, items: { $elemMatch: { productId: product._id, size, color } } });
    if (openOrder) throw orderError(`An open order uses ${size} / ${color}. Keep this variant until the order is resolved.`, 409);
  }
  Object.assign(product, body);
  await product.save();
  const retained = new Set(product.images.map((image) => image.publicId));
  const removedImages = oldImages.filter((image) => !retained.has(image.publicId));
  await Promise.all(removedImages.map(async (image) => {
    const [usedByOrder, usedByProduct] = await Promise.all([
      Order.exists({ "items.image": image.url }),
      Product.exists({ "images.publicId": image.publicId }),
    ]);
    if (!usedByOrder && !usedByProduct) await deleteImage(image.publicId).catch(() => null);
  }));
  return res.json({ product: formatProduct(product) });
});

router.delete("/products/:id", async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) return res.status(404).json({ error: "Product not found." });
  const product = await Product.findOneAndUpdate({ _id: req.params.id, archived: { $ne: true } }, { $set: { archived: true, published: false }, $inc: { __v: 1 } }, { returnDocument: "after" });
  if (!product) return res.status(404).json({ error: "Product not found." });
  const hasOrderHistory = await Order.exists({ "items.productId": product._id });
  return res.json({ archived: true, imagesPreservedForOrders: Boolean(hasOrderHistory) });
});

router.get("/orders", async (req, res) => {
  const filter = { adminDeletedAt: null };
  if (req.query.status === "cancellation-request") filter["cancellationRequest.status"] = "pending";
  else if (orderStatuses.includes(req.query.status)) filter.status = req.query.status;
  if (typeof req.query.search === "string" && req.query.search.trim()) {
    const search = req.query.search.trim().slice(0, 100);
    filter.$or = [{ orderNumber: search.toUpperCase() }, { "customer.email": search.toLowerCase() }];
  }
  const requestedPage = Math.min(10000, Math.max(1, Number.parseInt(req.query.page, 10) || 1));
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 30));
  const total = await Order.countDocuments(filter);
  const pages = Math.ceil(total / limit);
  const page = Math.min(requestedPage, Math.max(1, pages));
  const orders = await Order.find(filter).populate("customerId", "customerId").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean();
  return res.json({ orders, page, pages, total });
});

router.delete("/orders/:id", async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) throw orderError("Order not found.", 404);
  const result = await Order.updateOne(
    {
      _id: req.params.id,
      adminDeletedAt: null,
      status: { $in: ["delivered", "cancelled"] },
      "cancellationRequest.status": { $ne: "pending" },
      stripeRefundPending: { $ne: true },
    },
    { $set: { adminDeletedAt: new Date() } },
    { timestamps: false },
  );
  if (!result.matchedCount) {
    const order = await Order.findById(req.params.id).select("adminDeletedAt").lean();
    if (!order) throw orderError("Order not found.", 404);
    if (!order.adminDeletedAt) throw orderError("Only delivered or cancelled orders with no pending cancellation or refund can be deleted.", 409);
  }
  return res.status(204).end();
});

router.patch("/orders/:id/cancellation-request", async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) throw orderError("Order not found.", 404);
  const { decision, note } = req.body || {};
  if (!["approve", "reject"].includes(decision)) throw orderError("Choose whether to approve the cancellation.");
  const filter = { _id: req.params.id, "cancellationRequest.status": "pending" };
  let order = await Order.findOne(filter);
  if (!order) throw orderError("This cancellation request is no longer awaiting review.", 409);

  if (decision === "approve" && onlinePayments.includes(order.paymentMethod)) {
    order = await Order.findOneAndUpdate(
      { ...filter, status: { $in: cancellableStatuses }, paymentStatus: "paid" },
      { $set: { stripeRefundPending: true } },
      { returnDocument: "after" },
    );
    if (!order) throw orderError("This order can no longer be cancelled.", 409);
    const refund = order.stripeRefundId
      ? await retrieveStripeRefund(order.stripeRefundId)
      : await refundStripePaymentIntent(order.stripePaymentIntentId, `dk-cancel-refund-${order._id}`);
    if (refund.id) await Order.updateOne({ ...filter, stripeRefundPending: true }, { $set: { stripeRefundId: refund.id } });
    if (refund.status !== "succeeded") throw orderError("Stripe has not completed the refund. Check the refund in Stripe and retry this review.", 409);
  }

  const reviewed = await mongoose.connection.transaction(async (session) => {
    const current = await Order.findOne(filter).session(session);
    if (!current) throw orderError("This cancellation request has already been reviewed.", 409);
    if (decision === "approve") {
      if (!cancellableStatuses.includes(current.status)) throw orderError("This order can no longer be cancelled.", 409);
      await returnOrderStock(current, session);
      current.status = "cancelled";
      if (onlinePayments.includes(current.paymentMethod)) {
        current.paymentStatus = "refunded";
        current.stripeRefundPending = false;
      }
    } else if (current.stripeRefundPending) throw orderError("Resolve the Stripe refund before reviewing this order.", 409);
    current.cancellationRequest.status = decision === "approve" ? "approved" : "rejected";
    current.cancellationRequest.reviewedAt = new Date();
    current.cancellationRequest.adminNote = typeof note === "string" ? note.trim().slice(0, 500) : "";
    return current.save({ session });
  });
  await reviewed.populate("customerId", "customerId");
  return res.json({ order: reviewed });
});

router.patch("/orders/:id", async (req, res) => {
  if (!mongoose.isObjectIdOrHexString(req.params.id)) throw orderError("Order not found.", 404);
  const { status, paymentStatus, trackingNumber, shipping } = req.body || {};
  const updated = await mongoose.connection.transaction(async (session) => {
    const order = await Order.findOne({ _id: req.params.id, adminDeletedAt: null }).session(session);
    if (!order) throw orderError("Order not found.", 404);
    const online = onlinePayments.includes(order.paymentMethod);
    if (order.stripeRefundPending) throw orderError("A Stripe refund is in progress for this order.", 409);
    if (status !== undefined && status !== order.status) {
      if (!orderStatuses.includes(status)) throw orderError("Invalid order status.");
      if (order.status === "cancelled") throw orderError("A cancelled order cannot be reopened.", 409);
      if (status === "cancelled") {
        if (!cancellableStatuses.includes(order.status) || online) throw orderError("Use a pre-shipment cancellation request to cancel an online order.", 409);
        await returnOrderStock(order, session);
        if (order.cancellationRequest?.status === "pending") {
          order.cancellationRequest.status = "approved";
          order.cancellationRequest.reviewedAt = new Date();
        }
      } else {
        const next = orderStatuses[orderStatuses.indexOf(order.status) + 1];
        if (status !== next) throw orderError(`The next fulfilment status is ${next}.`, 409);
        if (online && order.paymentStatus !== "paid") throw orderError("Wait for payment before moving this order into fulfilment.", 409);
        if (status === "shipped" && !String(trackingNumber || order.trackingNumber || "").trim()) throw orderError("Add a carrier reference before marking this order as shipped.", 409);
      }
      order.status = status;
    }
    if (paymentStatus !== undefined && paymentStatus !== order.paymentStatus) {
      if (online || !["pending", "paid", "refunded", "failed"].includes(paymentStatus)) throw orderError("This payment status cannot be set manually.", 409);
      order.paymentStatus = paymentStatus;
    }
    if (trackingNumber !== undefined) order.trackingNumber = String(trackingNumber).trim().slice(0, 100);
    if (shipping !== undefined && Number(shipping) !== order.shipping) {
      const amount = Number(shipping);
      if (online || order.paymentStatus !== "pending" || !cancellableStatuses.includes(order.status)) throw orderError("Shipping charges can only change on unpaid, unshipped offline orders.", 409);
      if (!Number.isFinite(amount) || amount < 0 || amount > 100000 || Number(amount.toFixed(2)) !== amount) throw orderError("Enter a valid shipping charge.");
      order.shipping = amount;
      order.total = (Math.round(order.subtotal * 100) + Math.round(amount * 100)) / 100;
    }
    return order.save({ session });
  });
  return res.json({ order: updated });
});

function normalizeProductInput(input = {}) {
  if (!input || typeof input !== "object") throw orderError("Enter valid product details.");
  const name = String(input?.name || "").trim();
  const category = String(input?.category || "");
  const price = Number(input?.price);
  const compareAtPrice = input.compareAtPrice === "" || input.compareAtPrice == null ? null : Number(input.compareAtPrice);
  const description = String(input?.description || "").trim();
  const images = Array.isArray(input?.images) ? input.images.filter((image) => image?.url && image?.publicId).map((image) => ({ url: String(image.url), publicId: String(image.publicId) })) : [];
  const colors = Array.isArray(input?.colors) ? input.colors.filter((color) => color?.name).map((color) => ({ name: String(color.name).trim(), hex: /^#[0-9a-fA-F]{6}$/.test(color.hex) ? color.hex : "#b9ae9c" })) : [];
  const variants = Array.isArray(input?.variants) ? input.variants.filter((variant) => variant?.size && variant?.color).map((variant) => ({ size: String(variant.size).trim(), color: String(variant.color).trim(), sku: String(variant.sku || "").trim(), stock: Number(variant.stock) })) : [];
  if (!name || !description || !category || !Number.isFinite(price) || price < 0 || price > 1000000 || Number(price.toFixed(2)) !== price) throw Object.assign(new Error("Enter a name, category, valid price and description."), { status: 400 });
  if (images.length > 12 || images.some((image) => {
    if (isLocalImage(image, "products")) return false;
    try { return new URL(image.url).protocol !== "https:"; } catch { return true; }
  })) throw orderError("Use up to 12 valid product images.");
  if (!images.length) throw Object.assign(new Error("Upload at least one product image."), { status: 400 });
  if (!colors.length) throw Object.assign(new Error("Add at least one product colour."), { status: 400 });
  if (!variants.length) throw Object.assign(new Error("Add at least one size and colour stock variant."), { status: 400 });
  if (variants.length > 200 || colors.length > 30 || new Set(colors.map(({ name }) => name)).size !== colors.length || new Set(variants.map(({ size, color }) => JSON.stringify([size, color]))).size !== variants.length) throw orderError("Use unique colours and unique size-and-colour variants.");
  if (variants.some(({ size, color, stock, sku }) => !size || size.length > 30 || !color || color.length > 60 || !Number.isSafeInteger(stock) || stock < 0 || stock > 100000 || sku.length > 80)) throw orderError("Enter valid variant sizes, colours, stock and SKUs.");
  if (variants.some((variant) => !colors.some((color) => color.name === variant.color))) throw Object.assign(new Error("Every inventory variant must use a colour listed above."), { status: 400 });
  if (input.price == null || String(input.price).trim() === "") throw Object.assign(new Error("Enter a product price."), { status: 400 });
  if (compareAtPrice !== null && (!Number.isFinite(compareAtPrice) || compareAtPrice <= price || compareAtPrice > 1000000 || Number(compareAtPrice.toFixed(2)) !== compareAtPrice)) throw Object.assign(new Error("Compare at price must be higher than the selling price, or left blank."), { status: 400 });
  return {
    name,
    category,
    price,
    compareAtPrice,
    tag: String(input.tag || "").trim(),
    description,
    details: {
      material: String(input.details?.material || "").trim(),
      fit: String(input.details?.fit || "").trim(),
      care: String(input.details?.care || "").trim(),
    },
    images,
    colors,
    variants,
    published: Boolean(input.published),
    featured: Boolean(input.featured),
  };
}

function normalizeStoryImage(input) {
  if (input == null) return null;
  const url = typeof input.url === "string" ? input.url : "";
  const publicId = typeof input.publicId === "string" ? input.publicId : "";
  const alt = typeof input.alt === "string" ? input.alt.trim() : "";
  let parsedUrl;
  try { parsedUrl = new URL(url); } catch { parsedUrl = null; }
  const cloudinaryStory = parsedUrl?.protocol === "https:" && parsedUrl.hostname === "res.cloudinary.com"
    && /^d2\/stories\/[A-Za-z0-9_-]+$/.test(publicId);
  if (alt.length > 250 || (!cloudinaryStory && !isLocalImage({ url, publicId }, "stories"))) {
    throw orderError("Upload a valid story image and enter image description text up to 250 characters.");
  }
  return { url, publicId, alt };
}

async function uniqueSlug(name) {
  const base = productSlug(name);
  let slug = base;
  let suffix = 2;
  while (await Product.exists({ slug })) slug = `${base}-${suffix++}`;
  return slug;
}

export default router;
