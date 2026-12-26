function parseOrigin(value, variable) {
  const url = URL.canParse(value) ? new URL(value) : null;
  if (!url || url.pathname !== "/" || url.search || url.hash || url.username || url.password || !["https:", "http:"].includes(url.protocol) || (process.env.NODE_ENV === "production" && url.protocol !== "https:")) {
    throw new Error(`${variable} must be a site origin. Production requires HTTPS.`);
  }
  return url.origin;
}

export function storefrontOrigin() {
  const value = process.env.STOREFRONT_URL || process.env.RENDER_EXTERNAL_URL;
  if (!value && process.env.NODE_ENV !== "production") return "http://localhost:5173";
  return parseOrigin(value, "STOREFRONT_URL");
}

export function seoOrigin() {
  if (process.env.SEO_SITE_URL) return parseOrigin(process.env.SEO_SITE_URL, "SEO_SITE_URL");
  if (process.env.RENDER_EXTERNAL_URL) return parseOrigin(process.env.RENDER_EXTERNAL_URL, "RENDER_EXTERNAL_URL");
  return storefrontOrigin();
}

function optionalHttpsUrl(value) {
  if (!value) return "";
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password) throw new Error("Store policy URLs must use HTTPS.");
  return url.href;
}

export function storeConfig() {
  const stripe = Boolean(process.env.STRIPE_SECRET_KEY && process.env.STRIPE_WEBHOOK_SECRET);
  return {
    shippingFee: Number(process.env.SHIPPING_FEE || 0),
    currency: "INR",
    seoOrigin: seoOrigin(),
    supportEmail: process.env.SUPPORT_EMAIL || "",
    privacyPolicy: optionalHttpsUrl(process.env.PRIVACY_POLICY_URL),
    shippingReturns: optionalHttpsUrl(process.env.SHIPPING_RETURNS_URL),
    payments: { cashOnDelivery: true, stripe, stripeUpi: stripe && process.env.STRIPE_UPI_ENABLED === "true" },
  };
}

export function validateConfig() {
  if (!process.env.MONGODB_URI) throw new Error("MONGODB_URI is required.");
  if (!process.env.JWT_SECRET || process.env.JWT_SECRET.length < 32 || process.env.JWT_SECRET.startsWith("replace-with-")) throw new Error("Set a random JWT_SECRET with at least 32 characters.");
  const { shippingFee, supportEmail } = storeConfig();
  if (!Number.isFinite(shippingFee) || shippingFee < 0 || shippingFee > 100000 || Number(shippingFee.toFixed(2)) !== shippingFee) throw new Error("SHIPPING_FEE must be between 0 and 100000 with at most two decimal places.");
  if (supportEmail && !/^[^\s?&#:]+@[^\s?&#:]+\.[^\s?&#:]+$/.test(supportEmail)) throw new Error("SUPPORT_EMAIL must be a valid email address.");
  if (Boolean(process.env.STRIPE_SECRET_KEY) !== Boolean(process.env.STRIPE_WEBHOOK_SECRET)) throw new Error("Set both Stripe keys to enable online payments.");
  storefrontOrigin();
  if (process.env.NODE_ENV !== "production") return;
  if (!process.env.ADMIN_EMAIL || !/^\$2[aby]\$\d\d\$[./A-Za-z0-9]{53}$/.test(process.env.ADMIN_PASSWORD_HASH || "")) throw new Error("Configure ADMIN_EMAIL and a bcrypt ADMIN_PASSWORD_HASH for production.");
}
