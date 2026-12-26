import "dotenv/config";
import "express-async-errors";
import express from "express";
import cors from "cors";
import helmet from "helmet";
import mongoose from "mongoose";
import multer from "multer";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { isIP } from "node:net";
import publicRoutes from "./routes/public.js";
import adminRoutes from "./routes/admin.js";
import customerRoutes from "./routes/customers.js";
import { stripeWebhook } from "./routes/stripeWebhook.js";
import { seoOrigin, storefrontOrigin, validateConfig } from "./config/store.js";
import { reconcileUnlinkedCheckouts } from "./services/stripePayments.js";
import { ImageStorageError, localImagePath, localMediaPrefix } from "./services/imageStorage.js";
import { mountWebApps } from "./storefront/routes.js";
import { apiHealthPath, apiServiceName, isDevApiRunning } from "./utils/apiHealth.js";

const production = process.env.NODE_ENV === "production";
const port = Number(process.env.PORT || 4000);

export async function createApp() {
  const app = express();
  const origins = new Set([
    ...String(process.env.ADMIN_ALLOWED_ORIGINS || "").split(","),
    storefrontOrigin(),
    seoOrigin(),
    process.env.ADMIN_URL,
    process.env.RENDER_EXTERNAL_URL,
    ...(!production ? ["http://localhost:5173", "http://localhost:5174"] : []),
  ].map((origin) => String(origin || "").trim().replace(/\/$/, "")).filter(Boolean));

  app.disable("x-powered-by");
  if (production) app.set("trust proxy", Number(process.env.TRUST_PROXY_HOPS || 1));
  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        "img-src": ["'self'", "https:", "data:", "blob:"],
        "script-src": ["'self'"],
        "frame-ancestors": ["'none'"],
        "upgrade-insecure-requests": production ? [] : null,
      },
    },
    strictTransportSecurity: production ? undefined : false,
  }));
  app.use((req, res, next) => {
    req.id = randomUUID();
    res.set("X-Request-Id", req.id);
    next();
  });
  app.use("/api", (_req, res, next) => { res.set("X-Robots-Tag", "noindex"); next(); });
  app.use("/api", cors((req, callback) => {
    const origin = req.get("origin");
    if (!origin || origins.has(origin)) return callback(null, { origin: true });

    // HTTPS storefront aliases can share /api without being the configured canonical URL.
    // Vite also preserves Host for local HTTP requests.
    const hostname = (req.hostname || "").replace(/^\[|\]$/g, "");
    const localDevHost = !production && (hostname === "localhost" || isIP(hostname) !== 0);
    if ((req.secure || localDevHost) && origin === `${req.protocol}://${req.get("host")}`) {
      return callback(null, { origin: true });
    }

    return callback(Object.assign(new Error("This website is not allowed to access the store API."), { status: 403 }));
  }));
  app.use(["/api/account", "/api/admin", "/api/orders"], (_req, res, next) => { res.set("Cache-Control", "no-store"); next(); });
  app.post("/api/webhooks/stripe", express.raw({ type: "application/json", limit: "256kb" }), stripeWebhook);
  app.use("/api", express.json({ limit: "96kb" }));
  app.get(apiHealthPath, (_req, res) => {
    const ready = mongoose.connection.readyState === 1;
    res.set("Cache-Control", "no-store").status(ready ? 200 : 503).json({ ok: ready, service: apiServiceName, database: ready ? "connected" : "disconnected" });
  });
  if (!production) {
    app.get(`${localMediaPrefix}:folder/:filename`, (req, res, next) => {
      const path = localImagePath(`local/${req.params.folder}/${req.params.filename}`);
      if (!path) return next();
      return res.sendFile(path, { dotfiles: "allow" }, (error) => {
        if (error?.status === 404) return res.status(404).json({ error: "Image not found." });
        if (error) return next(error);
      });
    });
  }
  app.use("/api/admin", adminRoutes);
  app.use("/api/account", customerRoutes);
  app.use("/api", publicRoutes);
  await mountWebApps(app);
  app.use((_req, res) => res.status(404).json({ error: "Route not found." }));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    const status = error.status || (error.name === "ValidationError" || error instanceof multer.MulterError ? 400 : error.code === 11000 || error.name === "VersionError" ? 409 : 500);
    if (status >= 500) console.error("D2 request failed", { id: req.id, method: req.method, status, error: error.name });
    const message = status >= 500 && !(error instanceof ImageStorageError) ? "The store service could not complete that request."
      : error.name === "VersionError" ? "This product changed while you were editing it. Reload and try again."
      : error.type === "entity.parse.failed" ? "Invalid JSON request."
      : error.code === 11000 ? "This record already exists."
      : error.message;
    return res.set("Cache-Control", "no-store").status(status).json({ error: message, requestId: req.id });
  });
  return app;
}

async function reuseDevApi() {
  if (production || !Number.isInteger(port) || port < 1 || port > 65535) return false;
  if (!(await isDevApiRunning(port))) return false;
  console.log(`D2 API is already running at http://localhost:${port}${apiHealthPath}`);
  return true;
}

async function start() {
  if (await reuseDevApi()) return;
  validateConfig();
  const app = await createApp();
  await mongoose.connect(process.env.MONGODB_URI, { serverSelectionTimeoutMS: 10000 });
  const topology = await mongoose.connection.db.admin().command({ hello: 1 });
  if (!topology.setName && topology.msg !== "isdbgrid") throw new Error("MongoDB must use a replica set or sharded cluster for inventory transactions.");
  for (const model of Object.values(mongoose.models)) await model.init();
  const server = app.listen(port, "0.0.0.0");
  try {
    await once(server, "listening");
  } catch (error) {
    if (error.code !== "EADDRINUSE") throw error;
    if (await reuseDevApi()) {
      await mongoose.disconnect();
      return;
    }
    throw new Error(`Port ${port} is already in use. Free it or set PORT to an available port.`);
  }
  console.log(`D2 store listening on port ${server.address().port}`);
  let reconciler;
  if (process.env.STRIPE_SECRET_KEY) {
    let running = false;
    reconciler = setInterval(async () => {
      if (running) return;
      running = true;
      try { await reconcileUnlinkedCheckouts(); }
      catch (error) { console.error("D2 checkout reconciliation failed.", error.name); }
      finally { running = false; }
    }, 5 * 60 * 1000).unref();
  }
  for (const signal of ["SIGINT", "SIGTERM"]) process.once(signal, () => {
    clearInterval(reconciler);
    const timeout = setTimeout(() => process.exit(1), 10000).unref();
    server.close(async () => {
      await mongoose.disconnect();
      clearTimeout(timeout);
    });
  });
}

export async function startServer() {
  try {
    await start();
  } catch (error) {
    console.error("D2 startup failed.", error.syscall === "querySrv" ? "MongoDB SRV lookup failed. Check database network access." : error.message);
    await mongoose.disconnect();
    process.exitCode = 1;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  await startServer();
}
