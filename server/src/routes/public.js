import { Router } from "express";
import rateLimit from "express-rate-limit";
import Order from "../models/Order.js";
import { readStory } from "../models/Story.js";
import { requireCustomer } from "../middleware/customerAuth.js";
import { storeConfig } from "../config/store.js";
import { findCatalog, findPublishedProduct } from "../services/catalog.js";
import { onlinePayments, orderSummary, placeOrder } from "../services/orders.js";
import { checkoutSessionForOrder } from "../services/stripePayments.js";
import { catalogOptions, categories } from "../../../frontend/src/lib/catalog.js";

const router = Router();
const checkoutLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 20, standardHeaders: true, legacyHeaders: false, message: { error: "Too many checkout requests. Try again shortly." } });
const lookupLimiter = rateLimit({ windowMs: 10 * 60 * 1000, limit: 30, standardHeaders: true, legacyHeaders: false, message: { error: "Too many tracking requests. Try again shortly." } });

router.get("/store-config", (_req, res) => res.json(storeConfig()));

router.get("/story", async (_req, res) => {
  const story = await readStory();
  return res.set("Cache-Control", "no-store").json({ story });
});

router.get("/products", async (req, res) => {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(req.query)) if (typeof value === "string") params.set(key, value);
  params.set("q", params.get("search") || "");
  const category = Object.entries(categories).find(([, label]) => label === params.get("category"))?.[0];
  const options = catalogOptions(category ? `/collections/${category}` : "/shop", params);
  const limit = Math.min(60, Math.max(1, Number.parseInt(params.get("limit"), 10) || 24));
  const catalog = await findCatalog({ ...options, limit });
  return res.set("Cache-Control", "public, max-age=15").json(catalog);
});

router.get("/products/:id", async (req, res) => {
  const product = req.params.id.length < 200 && await findPublishedProduct(req.params.id);
  if (!product) return res.status(404).json({ error: "Product not found." });
  return res.set("Cache-Control", "public, max-age=15").json({ product });
});

router.get("/seo/product/:slug", (req, res) => res.redirect(301, `/product/${encodeURIComponent(req.params.slug)}`));

router.post("/orders", checkoutLimiter, requireCustomer, async (req, res) => {
  const order = await placeOrder(req.customer, req.body, req.get("Idempotency-Key"));
  if (onlinePayments.includes(order.paymentMethod) && order.paymentStatus === "pending") {
    const checkout = await checkoutSessionForOrder(order);
    return res.status(201).json({ order: orderSummary(checkout.order), checkoutUrl: checkout.checkoutUrl });
  }
  if (order.status === "cancelled") return res.status(409).json({ error: "This checkout has expired. Start a new checkout." });
  return res.status(201).json({ order: orderSummary(order) });
});

router.post("/orders/track", lookupLimiter, requireCustomer, async (req, res) => {
  const orderNumber = typeof req.body?.number === "string" ? req.body.number.trim().toUpperCase() : "";
  if (!orderNumber || orderNumber.length > 60) return res.status(400).json({ error: "Enter a valid order number." });
  const order = await Order.findOne({ orderNumber, customerId: req.customer._id }).select("orderNumber status paymentMethod paymentStatus trackingNumber createdAt items total").lean();
  if (!order) return res.status(404).json({ error: "We couldn't find an order with those details." });
  return res.json({ order });
});

export default router;
