import assert from "node:assert/strict";
import { createHmac, randomUUID } from "node:crypto";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { catalogOptions, catalogUrl, isCatalogPath } from "../../frontend/src/lib/catalog.js";
import { getMetadata } from "../../frontend/src/lib/seo.js";

test("catalog links normalize filters and preserve browseable collection routes", () => {
  const path = "/collections/women";
  const options = catalogOptions(path, new URLSearchParams("q=+cotton+&size=M&available=1&page=2&sort=price-asc"));
  assert.equal(isCatalogPath(path), true);
  assert.equal(isCatalogPath("/collections/constructor"), false);
  assert.equal(options.category, "Women");
  assert.equal(catalogUrl(path, options), "/collections/women?q=cotton&sort=price-asc&size=M&available=1&page=2");
  const data = { origin: "https://shop.example.com", catalog: { total: 25 } };
  assert.equal(getMetadata(catalogUrl(path, options), data).robots, "noindex, follow");
  assert.equal(getMetadata(catalogUrl(path, options), data).canonical, "https://shop.example.com/collections/women");
  assert.equal(getMetadata(`${path}?page=2`, data).canonical, "https://shop.example.com/collections/women?page=2");
});

test("D2 catalog, checkout, stock and fulfilment against a replica set", {
  skip: !process.env.D2_TEST_MONGODB_URI && "Set D2_TEST_MONGODB_URI to run the database integration suite",
  timeout: 45000,
}, async (t) => {
  const password = "test-only-password-2026";
  const uploadDirectory = await mkdtemp(join(tmpdir(), "d2-uploads-"));
  t.after(() => rm(uploadDirectory, { recursive: true, force: true }));
  process.env.D2_LOCAL_IMAGE_DIR = uploadDirectory;
  for (const key of ["CLOUDINARY_URL", "CLOUDINARY_CLOUD_NAME", "CLOUDINARY_API_KEY", "CLOUDINARY_API_SECRET"]) {
    process.env[key] = "";
  }
  process.env.NODE_ENV = "test";
  process.env.JWT_SECRET = randomUUID() + randomUUID();
  process.env.STOREFRONT_URL = "http://127.0.0.1:4000";
  process.env.ADMIN_ALLOWED_ORIGINS = "https://admin-test.example";
  process.env.ADMIN_URL = "";
  const canonicalOrigin = "https://d2-test.onrender.com";
  process.env.RENDER_EXTERNAL_URL = canonicalOrigin;
  process.env.SEO_SITE_URL = "";
  process.env.ADMIN_EMAIL = "owner@example.com";
  process.env.ADMIN_PASSWORD_HASH = await bcrypt.hash(password, 10);
  process.env.STRIPE_SECRET_KEY = "";
  process.env.STRIPE_WEBHOOK_SECRET = "";
  process.env.SHIPPING_FEE = "79";

  const { createApp } = await import("../src/index.js");
  const { default: Product } = await import("../src/models/Product.js");
  const { default: Order } = await import("../src/models/Order.js");
  const database = await mongoose.connect(process.env.D2_TEST_MONGODB_URI, {
    dbName: `d2_test_${randomUUID().replace(/-/g, "")}`,
    serverSelectionTimeoutMS: 5000,
  });
  t.after(async () => {
    await database.connection.dropDatabase();
    await mongoose.disconnect();
  });
  for (const model of Object.values(mongoose.models)) await model.init();
  const app = await createApp();
  const server = await new Promise((resolve, reject) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
    listener.once("error", reject);
  });
  t.after(() => new Promise((resolve) => server.close(resolve)));

  const base = `http://127.0.0.1:${server.address().port}`;
  const httpFetch = globalThis.fetch;
  const request = (method, path, { body, token, headers = {} } = {}) => {
    const multipart = body instanceof FormData;
    return httpFetch(base + path, {
      method,
      redirect: "manual",
      headers: { ...(body !== undefined && !multipart && { "Content-Type": "application/json" }), ...(token && { Authorization: `Bearer ${token}` }), ...headers },
      body: multipart ? body : JSON.stringify(body),
    });
  };

  await t.test("development requests can use the same proxy host and port", async () => {
    const preflight = (origin) => request("OPTIONS", "/api/admin/uploads", {
      headers: { Origin: origin, "Access-Control-Request-Method": "POST" },
    });
    for (const origin of [base, process.env.ADMIN_ALLOWED_ORIGINS]) {
      const allowed = await preflight(origin);
      assert.equal(allowed.status, 204);
      assert.equal(allowed.headers.get("access-control-allow-origin"), origin);
    }

    for (const origin of ["http://127.0.0.1:5199", "https://unlisted-test.example"]) {
      const rejected = await preflight(origin);
      assert.equal(rejected.status, 403);
      assert.equal(rejected.headers.get("access-control-allow-origin"), null);
    }

    const ownOrigin = await request("POST", "/api/admin/uploads", { headers: { Origin: base } });
    assert.equal(ownOrigin.status, 401);
  });

  const login = await request("POST", "/api/admin/auth/login", { body: { email: process.env.ADMIN_EMAIL, password } });
  assert.equal(login.status, 200);
  const admin = (await login.json()).token;
  const signup = await request("POST", "/api/account/signup", { body: {
    email: "customer@example.com", password, firstName: "Sample", lastName: "Customer", phone: "+919876543210",
  } });
  assert.equal(signup.status, 201);
  const customer = (await signup.json()).token;
  assert.equal((await request("GET", "/api/admin/products", { token: customer })).status, 401);

  await t.test("admins can publish and update the storefront story", async () => {
    const read = async () => (await (await request("GET", "/api/story")).json()).story;
    const publish = (body, token = admin) => request("PUT", "/api/admin/story", { body, token });
    assert.match((await read()).heading, /A wardrobe that/);

    const story = {
      heading: "How D2 began",
      body: "Our first pieces.\n\nMade for <everyday> wear.",
      image: {
        url: "https://res.cloudinary.com/demo/image/upload/v1/d2/stories/story-cover.jpg",
        publicId: "d2/stories/story-cover",
        alt: "The first D2 collection",
      },
    };
    assert.equal((await publish(story, customer)).status, 401);
    assert.equal((await publish({ ...story, body: " " })).status, 400);
    assert.equal((await publish({ ...story, image: { ...story.image, url: "http://example.com/image.jpg" } })).status, 400);
    const saved = await publish(story);
    assert.equal(saved.status, 200);
    assert.deepEqual((await saved.json()).story, story);
    assert.deepEqual(await read(), story);

    const homepage = await request("GET", "/");
    assert.equal(homepage.status, 200);
    assert.equal(homepage.headers.get("cache-control"), "no-store");
    const html = await homepage.text();
    assert.match(html, /id="story"/);
    assert.match(html, /<h2>How D2 began<\/h2>/);
    assert.match(html, /Our first pieces\.\n\nMade for &lt;everyday&gt; wear\./);
    assert.match(html, /class="d2-story-image"[^>]*alt="The first D2 collection"/);
    assert.match(html, /src="https:\/\/res\.cloudinary\.com\/demo\/image\/upload\/v1\/d2\/stories\/story-cover\.jpg"/);

    const updated = { ...story, heading: "D2 today" };
    assert.equal((await publish(updated)).status, 200);
    assert.deepEqual(await read(), updated);
    const updatedHomepage = await request("GET", "/");
    assert.match(await updatedHomepage.text(), /<h2>D2 today<\/h2>/);

    const withoutImage = { ...updated, image: null };
    assert.equal((await publish(withoutImage)).status, 200);
    assert.deepEqual(await read(), withoutImage);
    const homepageWithoutImage = await request("GET", "/");
    assert.doesNotMatch(await homepageWithoutImage.text(), /class="d2-story-image"/);
  });

  const garment = {
    name: "Everyday Overshirt",
    category: "Women",
    description: "Unlined cotton layer for warm evenings.",
    price: 1500,
    details: { material: "Cotton" },
    images: [{ url: "https://example.com/overshirt.jpg", publicId: "d2/products/test" }],
    colors: [{ name: "Stone", hex: "#a29787" }],
    variants: [{ size: "M", color: "Stone", sku: "D2-EOS-M", stock: 1 }, { size: "L", color: "Stone", sku: "D2-EOS-L", stock: 0 }],
    published: true,
    featured: true,
  };
  const productResponse = await request("POST", "/api/admin/products", { token: admin, body: garment });
  assert.equal(productResponse.status, 201);
  const product = (await productResponse.json()).product;
  const draftData = { ...garment, name: "Hidden Piece", published: false };
  const draftResponse = await request("POST", "/api/admin/products", { token: admin, body: draftData });
  assert.equal(draftResponse.status, 201);
  const { product: draft } = await draftResponse.json();
  const search = await request("GET", "/api/products?search=cotton+stone&category=Women&size=M&available=1");
  const catalog = await search.json();
  assert.deepEqual(catalog.products.map(({ slug }) => slug), [product.slug]);
  assert.equal(catalog.products[0].imageAssets, undefined);
  const unavailable = await request("GET", "/api/products?size=L&available=1");
  assert.equal((await unavailable.json()).total, 0);

  const page = await request("GET", `/product/${product.slug}`);
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.match(html, /<h1>Everyday Overshirt<\/h1>/);
  const canonicalProductUrl = `${canonicalOrigin}/product/${product.slug}`;
  assert.ok(html.includes(`<link rel="canonical" href="${canonicalProductUrl}">`));
  const { offers } = JSON.parse(html.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1]);
  assert.equal(offers.url, canonicalProductUrl);
  assert.equal(offers.price, 1500);
  assert.equal(offers.priceCurrency, "INR");
  assert.equal(offers.availability, "https://schema.org/InStock");
  assert.equal((await request("GET", "/product/missing")).status, 404);
  const sitemap = await (await request("GET", "/sitemap.xml")).text();
  assert.ok(sitemap.includes(`<loc>${canonicalOrigin}/collections/women</loc>`));
  assert.ok(sitemap.includes(`<loc>${canonicalProductUrl}</loc>`));
  assert.ok(!sitemap.includes(`/product/${draft.slug}`));
  const robots = await (await request("GET", "/robots.txt")).text();
  assert.ok(robots.includes(`Sitemap: ${canonicalOrigin}/sitemap.xml`));
  const configResponse = await request("GET", "/api/store-config");
  assert.equal(configResponse.headers.get("X-Robots-Tag"), "noindex");
  assert.equal((await configResponse.json()).seoOrigin, canonicalOrigin);
  assert.equal((await request("GET", "/admin")).headers.get("X-Robots-Tag"), "noindex, nofollow");

  const item = { productId: product.id, quantity: 1, size: "M", color: "Stone" };
  const orderBody = { shippingAddress: { address: "Test Road", city: "Delhi", state: "Delhi", postalCode: "110001" }, items: [item], expectedTotal: 1579 };
  const postOrder = (key, body = orderBody) => request("POST", "/api/orders", { token: customer, body, headers: { "Idempotency-Key": key } });
  assert.equal((await postOrder(randomUUID(), { ...orderBody, expectedTotal: 1 })).status, 409);
  assert.equal((await postOrder(randomUUID(), { ...orderBody, items: [item, item] })).status, 409);
  const keys = [randomUUID(), randomUUID()];
  const orders = await Promise.all(keys.map((key) => postOrder(key)));
  assert.deepEqual(orders.map(({ status }) => status).sort(), [201, 409]);
  const successful = orders.findIndex(({ status }) => status === 201);
  const { order } = await orders[successful].json();
  assert.equal((await (await postOrder(keys[successful])).json()).order.id, order.id);
  assert.equal(await Order.countDocuments(), 1);
  assert.equal((await Product.findById(product.id)).variants[0].stock, 0);
  assert.equal((await request("PUT", `/api/admin/products/${product.id}`, { token: admin, body: { ...garment, revision: product.revision } })).status, 409);
  const tracked = await request("POST", "/api/orders/track", { token: customer, body: { number: order.orderNumber } });
  assert.equal(tracked.status, 200);
  const deleteOrder = (token = admin) => request("DELETE", `/api/admin/orders/${order.id}`, { token });
  assert.equal((await deleteOrder()).status, 409);
  assert.equal((await request("POST", `/api/account/orders/${order.orderNumber}/cancellation-request`, { token: customer, body: { reason: "Ordered the wrong size." } })).status, 201);
  const review = () => request("PATCH", `/api/admin/orders/${order.id}/cancellation-request`, { token: admin, body: { decision: "approve" } });
  const reviews = await Promise.all([review(), review()]);
  assert.deepEqual(reviews.map(({ status }) => status).sort(), [200, 409]);
  assert.equal((await Product.findById(product.id)).variants[0].stock, 1);

  await t.test("admins can remove a resolved order from the list while preserving its history", async () => {
    const list = async () => (await request("GET", `/api/admin/orders?status=cancelled&search=${order.orderNumber}&page=2&limit=1`, { token: admin })).json();
    const visible = await list();
    assert.deepEqual(visible.orders.map(({ orderNumber }) => orderNumber), [order.orderNumber]);
    assert.equal(visible.page, 1);
    assert.equal((await deleteOrder(customer)).status, 401);
    const removals = await Promise.all([deleteOrder(), deleteOrder()]);
    assert.deepEqual(removals.map(({ status }) => status), [204, 204]);
    assert.deepEqual(await list(), { orders: [], total: 0, page: 1, pages: 0 });
    assert.equal((await request("PATCH", `/api/admin/orders/${order.id}`, { token: admin, body: { trackingNumber: "NEW" } })).status, 404);

    const history = await (await request("GET", "/api/account/orders", { token: customer })).json();
    assert.equal(history.orders.find(({ orderNumber }) => orderNumber === order.orderNumber).status, "cancelled");
    assert.equal((await postOrder(keys[successful])).status, 409);
    assert.equal((await Product.findById(product.id)).variants[0].stock, 1);
  });

  process.env.STRIPE_SECRET_KEY = "sk_test_stub";
  process.env.STRIPE_WEBHOOK_SECRET = "whsec_test_stub";
  let stripeSession;
  globalThis.fetch = async (url, options) => {
    if (String(url) !== "https://api.stripe.com/v1/checkout/sessions") return httpFetch(url, options);
    const body = new URLSearchParams(options.body);
    assert.equal(new URL(body.get("success_url")).origin, process.env.STOREFRONT_URL);
    stripeSession = {
      id: "cs_test_d2", status: "open", payment_status: "unpaid", currency: "inr", amount_total: 157900,
      url: "https://checkout.stripe.com/test", metadata: { orderId: body.get("metadata[orderId]"), customerId: body.get("metadata[customerId]") },
    };
    return Response.json(stripeSession);
  };
  t.after(() => { globalThis.fetch = httpFetch; });
  const stripeOrder = await postOrder(randomUUID(), { ...orderBody, paymentMethod: "stripe" });
  assert.equal(stripeOrder.status, 201);
  const stripePayload = await stripeOrder.json();
  assert.equal(stripePayload.checkoutUrl, stripeSession.url);
  assert.equal((await Product.findById(product.id)).variants[0].stock, 0);

  const event = { type: "checkout.session.expired", data: { object: { ...stripeSession, status: "expired" } } };
  const timestamp = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", process.env.STRIPE_WEBHOOK_SECRET).update(`${timestamp}.${JSON.stringify(event)}`).digest("hex");
  const deliverEvent = () => request("POST", "/api/webhooks/stripe", { body: event, headers: { "Stripe-Signature": `t=${timestamp},v1=${signature}` } });
  assert.equal((await request("POST", "/api/webhooks/stripe", { body: event })).status, 400);
  const events = await Promise.all([deliverEvent(), deliverEvent()]);
  assert.deepEqual(events.map(({ status }) => status), [200, 200]);
  assert.equal((await Product.findById(product.id)).variants[0].stock, 1);
  assert.equal((await Order.findById(stripePayload.order.id)).paymentStatus, "failed");

  for (const [slug, category] of [["jackets", "Jackets"], ["pants", "Pants"], ["caps", "Caps"], ["perfume", "Perfume"]]) {
    const name = `Sample ${category}`;
    const created = await request("POST", "/api/admin/products", { token: admin, body: { ...garment, name, category } });
    assert.equal(created.status, 201);
    const { product: item } = await created.json();
    const catalogResponse = await request("GET", `/api/products?category=${category}`);
    assert.equal(catalogResponse.status, 200);
    assert.deepEqual((await catalogResponse.json()).products.map(({ id }) => id), [item.id]);

    const collection = await request("GET", `/collections/${slug}`);
    assert.equal(collection.status, 200);
    const html = await collection.text();
    assert.ok(html.includes(`<h1>${category}</h1>`));
    assert.ok(html.includes(`href="/product/${item.slug}"`));
  }

  const edited = await request("PUT", `/api/admin/products/${product.id}`, { token: admin, body: { ...garment, category: "Jackets" } });
  assert.equal(edited.status, 200);
  assert.equal((await edited.json()).product.category, "Jackets");
  assert.equal((await (await request("GET", "/api/products?category=Women")).json()).total, 0);
  assert.equal((await (await request("GET", "/api/products?category=Jackets")).json()).total, 2);

  await t.test("local uploads preview, publish, and clean up without Cloudinary credentials", async () => {
    const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aDmQAAAAASUVORK5CYII=", "base64");
    const uploadImage = (path, field, files = [png], token = admin) => {
      const body = new FormData();
      for (const bytes of files) body.append(field, new Blob([bytes], { type: "image/png" }), "fixture.png");
      return request("POST", path, { body, token });
    };
    const uploadPath = "/api/admin/uploads";
    assert.equal((await uploadImage(uploadPath, "images", [png], customer)).status, 401);

    const uploaded = await uploadImage(uploadPath, "images");
    assert.equal(uploaded.status, 201);
    const { images: [image] } = await uploaded.json();
    assert.match(image.url, /^\/api\/media\/products\//);
    const preview = await request("GET", image.url);
    assert.equal(preview.status, 200);
    assert.equal(preview.headers.get("content-type"), "image/png");
    assert.deepEqual(Buffer.from(await preview.arrayBuffer()), png);

    const productDirectory = join(uploadDirectory, "products");
    const before = await readdir(productDirectory);
    const mixed = await uploadImage(uploadPath, "images", [png, Buffer.from("not a PNG")]);
    assert.equal(mixed.status, 400);
    assert.deepEqual(await readdir(productDirectory), before);

    const created = await request("POST", "/api/admin/products", {
      token: admin, body: { ...garment, name: "Local photo fixture", images: [image] },
    });
    assert.equal(created.status, 201);
    const { product: localProduct } = await created.json();
    const page = await request("GET", `/product/${localProduct.slug}`);
    assert.equal(page.status, 200);
    const html = await page.text();
    assert.ok(html.includes(`src="${image.url}"`));
    assert.ok(html.includes(`content="${canonicalOrigin}${image.url}"`));
    assert.equal((await request("DELETE", uploadPath, { token: admin, body: { publicId: image.publicId } })).status, 409);

    const draft = await uploadImage(uploadPath, "images");
    const { images: [draftImage] } = await draft.json();
    assert.deepEqual(await (await request("DELETE", uploadPath, { token: admin, body: { publicId: draftImage.publicId } })).json(), { deleted: true });
    assert.equal((await request("GET", draftImage.url)).status, 404);

    const uploadedStory = await uploadImage("/api/admin/story/image", "image");
    assert.equal(uploadedStory.status, 201);
    const { image: storyImage } = await uploadedStory.json();
    const savedStory = await request("PUT", "/api/admin/story", {
      token: admin, body: { heading: "Local story fixture", body: "Our local story image.", image: storyImage },
    });
    assert.equal(savedStory.status, 200);
    assert.ok((await (await request("GET", "/")).text()).includes(`src="${storyImage.url}"`));

    process.env.NODE_ENV = "production";
    try {
      const missingCredentials = await uploadImage(uploadPath, "images");
      assert.equal(missingCredentials.status, 503);
      assert.match((await missingCredentials.json()).error, /Configure CLOUDINARY_CLOUD_NAME/);
      assert.equal((await request("GET", image.url)).status, 404);
    } finally {
      process.env.NODE_ENV = "test";
    }
  });

  await t.test("publishing an existing draft makes it visible in the storefront", async () => {
    const path = `/product/${draft.slug}`;
    assert.equal((await request("GET", path)).status, 404);
    const response = await request("PUT", `/api/admin/products/${draft.id}`, {
      token: admin,
      body: { ...draftData, revision: draft.revision, published: true },
    });
    assert.equal(response.status, 200);
    const catalog = await (await request("GET", "/api/products?search=Hidden+Piece")).json();
    assert.deepEqual(catalog.products.map(({ id }) => id), [draft.id]);
    const page = await request("GET", path);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /<h1>Hidden Piece<\/h1>/);
  });
});
