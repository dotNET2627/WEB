import http from "node:http";
import assert from "node:assert/strict";

const token = process.env.DENTAL_OTP_RELAY_TOKEN;
const port = Number(process.env.DENTAL_OTP_RELAY_PORT);
assert.ok(token?.startsWith("synthetic-") && Number.isInteger(port) && port >= 1024 && port <= 65535,
  "Configure the loopback fixture with a synthetic token and a test port.");
const deliveries = new Map();

http.createServer(async (request, response) => {
  if (request.headers.authorization !== "Bearer " + token) {
    response.writeHead(401).end();
    return;
  }
  const url = new URL(request.url, "http://127.0.0.1");
  if (request.method === "GET" && url.pathname === "/deliveries") {
    const phone = url.searchParams.get("phone");
    response.writeHead(200, { "Content-Type": "application/json", "Cache-Control": "no-store" });
    response.end(JSON.stringify([...deliveries.values()].filter((item) => !phone || item.to === phone)));
    return;
  }
  if (request.method !== "POST" || url.pathname !== "/sms") {
    response.writeHead(404).end();
    return;
  }
  try {
    const bytes = [];
    for await (const part of request) bytes.push(part);
    const delivery = JSON.parse(Buffer.concat(bytes).toString());
    assert.equal(request.headers["idempotency-key"], delivery.requestId);
    assert.match(delivery.to, /^\+84\d{9}$/);
    assert.match(delivery.code, /^\d{6}$/);
    deliveries.set(delivery.requestId, delivery);
    response.writeHead(204).end();
  } catch {
    response.writeHead(400).end();
  }
}).listen(port, "127.0.0.1", () => console.log("Loopback OTP capture relay ready."));
