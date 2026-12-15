import test from "node:test";
import assert from "node:assert/strict";
import {
  isSamePortalOrigin,
  resolveExpectedPortalOrigin
} from "../../src/lib/portal-origin.ts";

function makeRequest({
  nextUrlOrigin = "http://0.0.0.0:3000",
  headers = {}
} = {}) {
  return {
    nextUrl: { origin: nextUrlOrigin },
    headers: new Headers(headers)
  };
}

test("Portal same-origin validation", async (t) => {
  await t.test("accepts HTTPS Cloudflare Quick Tunnel requests behind trusted staging proxy", () => {
    const req = makeRequest({
      nextUrlOrigin: "http://0.0.0.0:3000",
      headers: {
        origin: "https://clothing-suppliers-settings-pgp.trycloudflare.com",
        host: "clothing-suppliers-settings-pgp.trycloudflare.com",
        "x-forwarded-host": "clothing-suppliers-settings-pgp.trycloudflare.com",
        "x-forwarded-proto": "https"
      }
    });

    assert.equal(
      resolveExpectedPortalOrigin(req, { PORTAL_TRUST_PROXY: "true" }),
      "https://clothing-suppliers-settings-pgp.trycloudflare.com"
    );
    assert.equal(isSamePortalOrigin(req, { PORTAL_TRUST_PROXY: "true" }), true);
  });

  await t.test("supports dynamic Cloudflare Tunnel hostnames and default port normalization without hardcoding", () => {
    const rotated = makeRequest({
      nextUrlOrigin: "http://0.0.0.0:3000",
      headers: {
        origin: "https://another-random-tunnel.trycloudflare.com",
        host: "another-random-tunnel.trycloudflare.com:443",
        "x-forwarded-host": "another-random-tunnel.trycloudflare.com:443",
        "x-forwarded-proto": "https"
      }
    });

    assert.equal(isSamePortalOrigin(rotated, { PORTAL_TRUST_PROXY: "true" }), true);
  });

  await t.test("accepts local HTTP requests both directly and behind trusted Nginx proxy", () => {
    const directLocal = makeRequest({
      nextUrlOrigin: "http://localhost:3000",
      headers: {
        origin: "http://localhost:3000",
        host: "localhost:3000"
      }
    });
    assert.equal(isSamePortalOrigin(directLocal, {}), true);

    const proxiedLocal = makeRequest({
      nextUrlOrigin: "http://0.0.0.0:3000",
      headers: {
        origin: "http://127.0.0.1:8080",
        host: "127.0.0.1:8080",
        "x-forwarded-host": "127.0.0.1:8080",
        "x-forwarded-proto": "http"
      }
    });
    assert.equal(isSamePortalOrigin(proxiedLocal, { PORTAL_TRUST_PROXY: "true" }), true);
  });

  await t.test("rejects origin mismatches (cross-origin, scheme mismatch, port mismatch, subdomain spoof)", () => {
    const env = { PORTAL_TRUST_PROXY: "true" };
    const baseHeaders = {
      host: "app-staging.trycloudflare.com",
      "x-forwarded-host": "app-staging.trycloudflare.com",
      "x-forwarded-proto": "https"
    };

    const mismatchedOrigins = [
      "https://evil.example",
      "http://app-staging.trycloudflare.com",
      "https://app-staging.trycloudflare.com:8443",
      "https://sub.app-staging.trycloudflare.com",
      "https://app-staging.trycloudflare.com.evil.example",
      "*"
    ];

    for (const origin of mismatchedOrigins) {
      const req = makeRequest({ headers: { ...baseHeaders, origin } });
      assert.equal(isSamePortalOrigin(req, env), false, `Expected rejection for origin ${origin}`);
    }

    const httpToHttpsMismatch = makeRequest({
      headers: {
        origin: "https://localhost:8080",
        host: "localhost:8080",
        "x-forwarded-host": "localhost:8080",
        "x-forwarded-proto": "http"
      }
    });
    assert.equal(isSamePortalOrigin(httpToHttpsMismatch, env), false);
  });

  await t.test("rejects missing, empty, null, or malformed Origin headers", () => {
    const env = { PORTAL_TRUST_PROXY: "true" };
    const baseHeaders = {
      host: "app-staging.trycloudflare.com",
      "x-forwarded-host": "app-staging.trycloudflare.com",
      "x-forwarded-proto": "https"
    };

    assert.equal(isSamePortalOrigin(makeRequest({ headers: baseHeaders }), env), false);

    for (const badOrigin of [
      "",
      "null",
      "https://app-staging.trycloudflare.com/portal",
      "https://app-staging.trycloudflare.com/",
      "javascript://app-staging.trycloudflare.com"
    ]) {
      const req = makeRequest({ headers: { ...baseHeaders, origin: badOrigin } });
      assert.equal(isSamePortalOrigin(req, env), false, `Expected rejection for bad origin ${badOrigin}`);
    }
  });

  await t.test("ignores client-supplied forwarded headers when PORTAL_TRUST_PROXY is not enabled", () => {
    const spoofed = makeRequest({
      nextUrlOrigin: "http://localhost:3000",
      headers: {
        origin: "https://evil.example",
        host: "evil.example",
        "x-forwarded-host": "evil.example",
        "x-forwarded-proto": "https"
      }
    });

    assert.equal(isSamePortalOrigin(spoofed, {}), false);
    assert.equal(isSamePortalOrigin(spoofed, { PORTAL_TRUST_PROXY: "false" }), false);
  });

  await t.test("rejects malicious forwarded headers even when PORTAL_TRUST_PROXY is enabled", () => {
    const env = { PORTAL_TRUST_PROXY: "true" };

    const attacks = [
      {
        name: "X-Forwarded-Host differs from Host",
        headers: {
          origin: "https://evil.example",
          host: "app-staging.trycloudflare.com",
          "x-forwarded-host": "evil.example",
          "x-forwarded-proto": "https"
        }
      },
      {
        name: "comma-chained X-Forwarded-Host",
        headers: {
          origin: "https://evil.example",
          host: "evil.example, app-staging.trycloudflare.com",
          "x-forwarded-host": "evil.example, app-staging.trycloudflare.com",
          "x-forwarded-proto": "https"
        }
      },
      {
        name: "comma-chained X-Forwarded-Proto",
        headers: {
          origin: "https://app-staging.trycloudflare.com",
          host: "app-staging.trycloudflare.com",
          "x-forwarded-host": "app-staging.trycloudflare.com",
          "x-forwarded-proto": "https, http"
        }
      },
      {
        name: "invalid X-Forwarded-Proto scheme",
        headers: {
          origin: "https://app-staging.trycloudflare.com",
          host: "app-staging.trycloudflare.com",
          "x-forwarded-host": "app-staging.trycloudflare.com",
          "x-forwarded-proto": "javascript"
        }
      },
      {
        name: "userinfo injection in X-Forwarded-Host",
        headers: {
          origin: "https://evil.example",
          host: "app-staging.trycloudflare.com@evil.example",
          "x-forwarded-host": "app-staging.trycloudflare.com@evil.example",
          "x-forwarded-proto": "https"
        }
      },
      {
        name: "path injection in X-Forwarded-Host",
        headers: {
          origin: "https://evil.example",
          host: "evil.example/app",
          "x-forwarded-host": "evil.example/app",
          "x-forwarded-proto": "https"
        }
      },
      {
        name: "wildcard in X-Forwarded-Host",
        headers: {
          origin: "https://app-staging.trycloudflare.com",
          host: "*.trycloudflare.com",
          "x-forwarded-host": "*.trycloudflare.com",
          "x-forwarded-proto": "https"
        }
      }
    ];

    for (const attack of attacks) {
      const req = makeRequest({ headers: attack.headers });
      assert.equal(isSamePortalOrigin(req, env), false, `Expected rejection for ${attack.name}`);
    }
  });

  await t.test("rejects requests with different hostnames across tunnels or hosts", () => {
    const env = { PORTAL_TRUST_PROXY: "true" };

    const crossTunnel = makeRequest({
      headers: {
        origin: "https://tunnel-a.trycloudflare.com",
        host: "tunnel-b.trycloudflare.com",
        "x-forwarded-host": "tunnel-b.trycloudflare.com",
        "x-forwarded-proto": "https"
      }
    });
    assert.equal(isSamePortalOrigin(crossTunnel, env), false);

    const localhostVsIp = makeRequest({
      headers: {
        origin: "http://localhost:8080",
        host: "127.0.0.1:8080",
        "x-forwarded-host": "127.0.0.1:8080",
        "x-forwarded-proto": "http"
      }
    });
    assert.equal(isSamePortalOrigin(localhostVsIp, env), false);
  });

  await t.test("enforces explicit PORTAL_ORIGIN strictly and rejects wildcard PORTAL_ORIGIN", () => {
    const req = makeRequest({
      headers: {
        origin: "https://portal.clinic.vn",
        host: "other.trycloudflare.com",
        "x-forwarded-host": "other.trycloudflare.com",
        "x-forwarded-proto": "https"
      }
    });

    assert.equal(
      isSamePortalOrigin(req, { PORTAL_ORIGIN: "https://portal.clinic.vn", PORTAL_TRUST_PROXY: "true" }),
      true
    );
    assert.equal(
      isSamePortalOrigin(req, { PORTAL_ORIGIN: "https://*.clinic.vn", PORTAL_TRUST_PROXY: "true" }),
      false
    );
    assert.equal(
      isSamePortalOrigin(req, { PORTAL_ORIGIN: "*", PORTAL_TRUST_PROXY: "true" }),
      false
    );
  });
});
