import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import express from "express";
import Product from "../models/Product.js";
import { readStory } from "../models/Story.js";
import { catalogOptions, catalogUrl, categories, isCatalogPath, productUrl } from "../../../frontend/src/lib/catalog.js";
import { seoOrigin, storeConfig } from "../config/store.js";
import { findCatalog, findPublishedProduct, publishedProducts } from "../services/catalog.js";

const storefrontDist = new URL("../../../frontend/dist/", import.meta.url);
const storefrontIndex = new URL("index.html", storefrontDist);
const rendererUrl = new URL("../../../frontend/dist-ssr/entry-server.js", import.meta.url);
const adminDist = new URL("../../../backend/dist/", import.meta.url);
const adminIndex = new URL("index.html", adminDist);

const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
const serialize = (value) => JSON.stringify(value).replace(/</g, "\\u003c");
const isPrivate = (path) => path === "/account" || path === "/checkout" || /^\/track(?:\/[^/]+)?$/.test(path);

function renderHead(metadata) {
  const { title, description, robots, canonical, type, image, schema } = metadata;
  const tags = [
    ["name", "description", description], ["name", "robots", robots],
    ["property", "og:site_name", "D2"], ["property", "og:title", title], ["property", "og:description", description],
    ["property", "og:url", canonical], ["property", "og:type", type], ["property", "og:image", image],
    ["name", "twitter:card", "summary_large_image"], ["name", "twitter:title", title], ["name", "twitter:description", description], ["name", "twitter:image", image],
  ];
  return [
    `<title>${escapeHtml(title)}</title>`,
    `<link rel="canonical" href="${escapeHtml(canonical)}">`,
    ...tags.map(([attribute, key, value]) => `<meta ${attribute}="${key}" content="${escapeHtml(value)}">`),
    schema ? `<script type="application/ld+json">${serialize(schema)}</script>` : "",
  ].join("\n");
}

export async function sitemap(_req, res) {
  const origin = seoOrigin();
  const [products, activeCategories] = await Promise.all([
    Product.find(publishedProducts).select("slug updatedAt").sort({ updatedAt: -1 }).limit(49990).lean(),
    Product.distinct("category", publishedProducts),
  ]);
  const paths = [
    { path: "/" },
    ...(products.length ? [{ path: "/shop" }] : []),
    ...Object.entries(categories).filter(([, category]) => activeCategories.includes(category)).map(([slug]) => ({ path: `/collections/${slug}` })),
    ...products.filter(({ slug }) => slug).map((product) => ({ path: productUrl(product), updatedAt: product.updatedAt })),
  ];
  const entries = paths.map(({ path, updatedAt }) => `<url><loc>${escapeHtml(origin + path)}</loc>${updatedAt ? `<lastmod>${new Date(updatedAt).toISOString()}</lastmod>` : ""}</url>`);
  res.set("Cache-Control", "public, max-age=300").type("application/xml").send(`<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${entries.join("")}</urlset>`);
}

export async function mountWebApps(app) {
  app.get(["/sitemap.xml", "/api/sitemap.xml"], sitemap);
  app.get("/robots.txt", (_req, res) => res.type("text/plain").send(`User-agent: *\nDisallow: /api/admin/\nDisallow: /api/account/\nSitemap: ${seoOrigin()}/sitemap.xml\n`));
  if (process.env.NODE_ENV === "production") {
    const builds = [
      ["frontend/dist/index.html", storefrontIndex],
      ["frontend/dist-ssr/entry-server.js", rendererUrl],
      ["backend/dist/index.html", adminIndex],
    ];
    const missing = builds.filter(([, file]) => !existsSync(file)).map(([path]) => path);
    if (missing.length) throw new Error(`Missing production build files (${missing.join(", ")}). Run npm run build:all from the repository root.`);
  }
  if (!existsSync(rendererUrl)) return;

  const [template, { renderStorefront, getMetadata }] = await Promise.all([
    readFile(storefrontIndex, "utf8"),
    import(rendererUrl.href),
  ]);
  const adminIndexPath = fileURLToPath(adminIndex);
  const noIndex = (_req, res, next) => { res.set("X-Robots-Tag", "noindex, nofollow"); next(); };
  const assets = (directory) => express.static(fileURLToPath(new URL("assets/", directory)), { immutable: true, maxAge: "1y", fallthrough: false });
  app.use("/admin/assets", noIndex, assets(adminDist));
  app.get(["/admin", "/admin/"], noIndex, (_req, res) => res.set("Cache-Control", "no-store").sendFile(adminIndexPath));
  app.use("/assets", assets(storefrontDist));
  app.use(express.static(fileURLToPath(storefrontDist), { index: false, maxAge: "1h" }));

  app.get("*", async (req, res, next) => {
    if (req.path === "/api" || req.path.startsWith("/api/") || req.path.startsWith("/admin/")) return next();
    const config = storeConfig();
    const url = new URL(req.originalUrl, config.seoOrigin);
    const path = req.path.replace(/\/$/, "") || "/";
    const options = catalogOptions(path, url.searchParams);
    const productMatch = path.match(/^\/product(?:-app)?\/([^/]+)$/);
    const initial = { location: path + url.search, config };

    if (productMatch) {
      let identifier;
      try { identifier = decodeURIComponent(productMatch[1]); }
      catch { identifier = ""; }
      initial.product = identifier && identifier.length < 200 ? await findPublishedProduct(identifier) : null;
      initial.notFound = !initial.product;
      if (initial.product && productUrl(initial.product) !== req.path) return res.redirect(301, productUrl(initial.product));
    } else if (path === "/" || isCatalogPath(path)) {
      if (path !== req.path) return res.redirect(301, path + url.search);
      if (path === "/") {
        [initial.catalog, initial.story] = await Promise.all([findCatalog({ limit: 4 }), readStory()]);
      } else {
        const normalized = catalogUrl(path, options);
        if (initial.location !== normalized) return res.redirect(302, normalized);
        initial.catalog = await findCatalog(options);
        initial.notFound = options.page > Math.max(1, initial.catalog.pages);
      }
    } else {
      initial.notFound = !isPrivate(path);
    }

    const metadata = getMetadata(initial.location, { ...initial, origin: config.seoOrigin });
    const html = template
      .replace(/<!--d2-head-start-->[\s\S]*?<!--d2-head-end-->/, () => renderHead(metadata))
      .replace('<div id="root"></div>', () => `<div id="root">${renderStorefront(initial)}</div>`)
      .replace("<!--d2-page-data-->", () => `<script id="d2-page-data" type="application/json">${serialize(initial)}</script>`);
    res.set("Cache-Control", path === "/" || isPrivate(path) ? "no-store" : "public, max-age=0, s-maxage=30");
    return res.status(initial.notFound ? 404 : 200).type("html").send(html);
  });
}
