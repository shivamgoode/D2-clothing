import assert from "node:assert/strict";
import { once } from "node:events";
import { request } from "node:http";
import test from "node:test";

test("signup accepts the HTTPS storefront host behind a proxy and rejects unrelated origins", async (t) => {
  process.env.NODE_ENV = "test";
  process.env.STOREFRONT_URL = "https://d2-test.onrender.com";
  const { createApp } = await import("../src/index.js");
  const app = await createApp();
  app.set("trust proxy", 1);
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => new Promise((resolve) => server.close(resolve)));

  async function signup(origin) {
    const req = request({
      hostname: "127.0.0.1", port: server.address().port, method: "POST", path: "/api/account/signup",
      headers: { Host: "shop.example.com", Origin: origin, "X-Forwarded-Proto": "https", "Content-Type": "application/json" },
    });
    req.end("{}");
    const [res] = await once(req, "response");
    let body = "";
    for await (const chunk of res) body += chunk;
    return { status: res.statusCode, error: JSON.parse(body).error };
  }

  // An empty form should reach signup validation without needing a database.
  assert.deepEqual(await signup("https://shop.example.com"), {
    status: 400, error: "Complete all fields to create your account.",
  });
  for (const origin of ["https://other.example.com", "http://shop.example.com", "https://shop.example.com:8443"]) {
    assert.equal((await signup(origin)).status, 403);
  }
});
