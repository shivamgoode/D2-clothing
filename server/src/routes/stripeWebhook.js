import { createHmac, timingSafeEqual } from "node:crypto";
import { syncStripeCheckoutSession } from "../services/stripePayments.js";

const signatureToleranceSeconds = 300;

function verifyStripeSignature(rawBody, header, secret) {
  const values = String(header || "").split(",").map((part) => part.split("=", 2));
  const timestamp = values.find(([key]) => key === "t")?.[1];
  const signatures = values.filter(([key]) => key === "v1").map(([, value]) => value);
  if (!timestamp || !/^\d+$/.test(timestamp) || !signatures.length) return false;
  if (Math.abs(Date.now() / 1000 - Number(timestamp)) > signatureToleranceSeconds) return false;
  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody.toString("utf8")}`).digest();
  return signatures.some((signature) => {
    if (!/^[a-f0-9]{64}$/i.test(signature)) return false;
    const supplied = Buffer.from(signature, "hex");
    return supplied.length === expected.length && timingSafeEqual(supplied, expected);
  });
}

export async function stripeWebhook(req, res) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return res.status(503).json({ error: "Stripe webhook is not configured." });
  if (!Buffer.isBuffer(req.body) || !verifyStripeSignature(req.body, req.get("stripe-signature"), secret)) {
    return res.status(400).json({ error: "Stripe signature verification failed." });
  }

  let event;
  try { event = JSON.parse(req.body.toString("utf8")); }
  catch { return res.status(400).json({ error: "Invalid Stripe event payload." }); }

  if (["checkout.session.completed", "checkout.session.async_payment_succeeded", "checkout.session.async_payment_failed", "checkout.session.expired"].includes(event.type)) {
    await syncStripeCheckoutSession(event.data?.object, { paymentFailed: event.type === "checkout.session.async_payment_failed" });
  }
  return res.json({ received: true });
}
