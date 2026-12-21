import jwt from "jsonwebtoken";
import Customer from "../models/Customer.js";

export async function requireCustomer(req, res, next) {
  const token = req.headers.authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!token) return res.status(401).json({ error: "Sign in to continue." });
  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET, {
      algorithms: ["HS256"],
      issuer: ["d2-customer-api", "d-and-k-customer-api"],
      audience: ["d2-customer", "d-and-k-customer"],
    });
  } catch {
    return res.status(401).json({ error: "Your session has expired. Please sign in again." });
  }
  if (payload.role !== "customer") return res.status(401).json({ error: "Sign in to continue." });
  const customer = await Customer.findById(payload.sub).select("customerId firstName lastName email phone");
  if (!customer) return res.status(401).json({ error: "Your account session is no longer valid. Please sign in again." });
  req.customer = customer;
  return next();
}
