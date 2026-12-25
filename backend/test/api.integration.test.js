import test from "node:test";
import assert from "node:assert/strict";
import http from "node:http";
import { createApp } from "../server.js";

process.env.NODE_ENV = "test";

function request(server, path, headers = {}) {
  const { port } = server.address();
  return new Promise((resolve, reject) => {
    const req = http.request(
      { hostname: "127.0.0.1", port, path, method: "GET", headers },
      (res) => {
        const chunks = [];
        res.on("data", (c) => chunks.push(c));
        res.on("end", () =>
          resolve({
            status: res.statusCode,
            headers: res.headers,
            body: Buffer.concat(chunks),
          })
        );
      }
    );
    req.on("error", reject);
    req.end();
  });
}

test("applies security headers, request IDs, rate limit headers, and protects private routes", async () => {
  const server = createApp().listen(0);
  try {
    const root = await request(server, "/");
    assert.equal(root.status, 200);
    assert.ok(root.headers["x-content-type-options"]);
    assert.ok(root.headers["x-frame-options"]);

    const inv = await request(server, "/api/inventory");
    assert.equal(inv.status, 401);
    assert.ok(inv.headers["x-request-id"]);
    assert.ok(inv.headers["ratelimit-limit"]);

    const metrics = await request(server, "/api/admin/metrics");
    assert.equal(metrics.status, 401);

    const badLogin = await request(server, "/api/nonexistent");
    assert.equal(badLogin.status, 404);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});
