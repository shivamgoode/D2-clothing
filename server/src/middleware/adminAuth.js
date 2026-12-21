import jwt from "jsonwebtoken";

export function requireAdmin(req, res, next) {
  const token = req.headers.authorization?.replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Admin sign-in required." });
  try {
    req.admin = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"], issuer: ["d2-store-api", "d-and-k-store-api", "arusa-store-api"], audience: ["d2-admin", "d-and-k-admin", "arusa-admin"] });
    if (req.admin.role !== "admin") return res.status(401).json({ error: "Admin sign-in required." });
    return next();
  } catch {
    return res.status(401).json({ error: "Your session has expired. Please sign in again." });
  }
}
