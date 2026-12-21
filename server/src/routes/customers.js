import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import rateLimit from "express-rate-limit";
import mongoose from "mongoose";
import Customer from "../models/Customer.js";
import Order from "../models/Order.js";
import { cancellableStatuses, onlinePayments, orderSummary } from "../services/orders.js";
import { requireCustomer } from "../middleware/customerAuth.js";
import { expireStripeCheckoutSession, retrieveStripeCheckoutSession, syncStripeCheckoutSession } from "../services/stripePayments.js";

const router = Router();
const signInLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: "Too many sign-in attempts. Please wait before trying again." },
});

function publicCustomer(customer) {
  return {
    id: customer.customerId,
    firstName: customer.firstName,
    lastName: customer.lastName,
    email: customer.email,
    phone: customer.phone,
    createdAt: customer.createdAt,
  };
}

function issueToken(customer) {
  return jwt.sign({ role: "customer" }, process.env.JWT_SECRET, {
    subject: String(customer._id),
    expiresIn: "30d",
    issuer: "d2-customer-api",
    audience: "d2-customer",
  });
}

function respondWithSession(res, customer, status = 200) {
  return res.status(status).json({ customer: publicCustomer(customer), token: issueToken(customer) });
}

router.post("/signup", signInLimiter, async (req, res) => {
  const firstName = String(req.body?.firstName || "").trim();
  const lastName = String(req.body?.lastName || "").trim();
  const email = String(req.body?.email || "").trim().toLowerCase();
  const phone = String(req.body?.phone || "").trim();
  const password = String(req.body?.password || "");
  if (!firstName || !lastName || !email || !phone || !password) return res.status(400).json({ error: "Complete all fields to create your account." });
  if (firstName.length > 80 || lastName.length > 80 || phone.length > 30 || email.length > 254) return res.status(400).json({ error: "One or more account fields are too long." });
  if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
  if (password.length < 8) return res.status(400).json({ error: "Choose a password with at least 8 characters." });
  if (Buffer.byteLength(password) > 72) return res.status(400).json({ error: "Use a shorter password." });
  if (await Customer.exists({ email })) return res.status(409).json({ error: "An account with this email already exists. Sign in instead." });

  const passwordHash = await bcrypt.hash(password, 12);
  try {
    const customer = await Customer.create({ firstName, lastName, email, phone, passwordHash });
    return respondWithSession(res, customer, 201);
  } catch (error) {
    if (error.code === 11000 && error.keyPattern?.email) return res.status(409).json({ error: "An account with this email already exists. Sign in instead." });
    throw error;
  }
});

router.post("/login", signInLimiter, async (req, res) => {
  const email = String(req.body?.email || "").trim().toLowerCase();
  const password = String(req.body?.password || "");
  if (!email || email.length > 254 || !password || Buffer.byteLength(password) > 72) return res.status(401).json({ error: "Email or password is incorrect." });
  const customer = await Customer.findOne({ email }).select("+passwordHash");
  if (!customer || !(await bcrypt.compare(password, customer.passwordHash))) {
    return res.status(401).json({ error: "Email or password is incorrect." });
  }
  return respondWithSession(res, customer);
});

router.get("/me", requireCustomer, (req, res) => res.json({ customer: publicCustomer(req.customer) }));

router.get("/orders", requireCustomer, async (req, res) => {
  const orders = await Order.find({ customerId: req.customer._id })
    .select("orderNumber status paymentMethod paymentStatus trackingNumber cancellationRequest createdAt items total")
    .sort({ createdAt: -1 })
    .limit(50)
    .lean();
  return res.json({ orders });
});

router.get("/orders/:orderId/payment-status", requireCustomer, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.orderId)) return res.status(404).json({ error: "We couldn't find that order in your account." });
  let order = await Order.findOne({ _id: req.params.orderId, customerId: req.customer._id });
  if (!order) return res.status(404).json({ error: "We couldn't find that order in your account." });
  if (onlinePayments.includes(order.paymentMethod) && order.paymentStatus === "pending" && order.stripeCheckoutSessionId) {
    const session = await retrieveStripeCheckoutSession(order.stripeCheckoutSessionId);
    await syncStripeCheckoutSession(session);
    order = await Order.findById(order._id);
  }
  return res.json({ order: orderSummary(order) });
});

router.post("/orders/:orderId/payment-cancel", requireCustomer, async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.orderId)) return res.status(404).json({ error: "We couldn't find that order in your account." });
  let order = await Order.findOne({ _id: req.params.orderId, customerId: req.customer._id });
  if (!order) return res.status(404).json({ error: "We couldn't find that order in your account." });
  if (onlinePayments.includes(order.paymentMethod) && ["paid", "failed"].includes(order.paymentStatus)) return res.json({ order: orderSummary(order) });
  if (!onlinePayments.includes(order.paymentMethod) || order.paymentStatus !== "pending" || !order.stripeCheckoutSessionId) {
    return res.status(409).json({ error: "This order does not have a pending Stripe checkout." });
  }
  try {
    await expireStripeCheckoutSession(order.stripeCheckoutSessionId);
  } catch {
    // If Stripe already completed the session, retrieve it below and show the real payment state.
  }
  const session = await retrieveStripeCheckoutSession(order.stripeCheckoutSessionId);
  await syncStripeCheckoutSession(session);
  order = await Order.findById(order._id);
  return res.json({ order: orderSummary(order) });
});

router.post("/orders/:orderNumber/cancellation-request", requireCustomer, async (req, res) => {
  const reason = String(req.body?.reason || "").trim();
  if (reason.length < 3 || reason.length > 500) return res.status(400).json({ error: "Tell us why you are requesting cancellation (3–500 characters)." });
  const orderNumber = String(req.params.orderNumber || "").trim().toUpperCase();
  const order = await Order.findOne({ orderNumber, customerId: req.customer._id });
  if (!order) return res.status(404).json({ error: "We couldn't find that order in your account." });
  if (!["pending", "confirmed", "packed"].includes(order.status)) {
    return res.status(409).json({ error: "A cancellation request is only available before an order ships." });
  }
  if (onlinePayments.includes(order.paymentMethod) && order.paymentStatus !== "paid") {
    return res.status(409).json({ error: "Finish or cancel the pending Stripe checkout before requesting order cancellation." });
  }
  if (order.cancellationRequest?.status === "pending") return res.status(409).json({ error: "A cancellation request is already awaiting review." });
  if (order.cancellationRequest?.status === "approved") return res.status(409).json({ error: "This order has already been cancelled." });

  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: { $in: cancellableStatuses }, "cancellationRequest.status": { $nin: ["pending", "approved"] } },
    { $set: { cancellationRequest: { status: "pending", reason, requestedAt: new Date(), reviewedAt: null, adminNote: "" } } },
    { returnDocument: "after" },
  );
  if (!updated) return res.status(409).json({ error: "This order is no longer eligible for a cancellation request." });
  return res.status(201).json({ cancellationRequest: updated.cancellationRequest });
});

export default router;
