import test from "node:test";
import assert from "node:assert/strict";
import {
  createSessionToken,
  resolveSessionSecret,
  verifySessionToken
} from "../src/session.mjs";

test("creates stateless signed session tokens", () => {
  const token = createSessionToken(
    { userId: "u_demo" },
    { secret: "test-secret", ttlSeconds: 60, nowMs: 1000 }
  );

  assert.equal(
    verifySessionToken(token, { secret: "test-secret", nowMs: 2000 }).userId,
    "u_demo"
  );
});

test("rejects expired or tampered session tokens", () => {
  const token = createSessionToken(
    { userId: "u_demo" },
    { secret: "test-secret", ttlSeconds: 1, nowMs: 1000 }
  );
  const tampered = `${token.slice(0, -1)}${token.endsWith("a") ? "b" : "a"}`;

  assert.equal(verifySessionToken(token, { secret: "test-secret", nowMs: 3000 }), null);
  assert.equal(verifySessionToken(tampered, { secret: "test-secret", nowMs: 1000 }), null);
});

test("requires explicit session secret in production", () => {
  assert.throws(
    () => resolveSessionSecret({ NODE_ENV: "production" }),
    /SESSION_SECRET/
  );
  assert.equal(resolveSessionSecret({ NODE_ENV: "production", SESSION_SECRET: "prod-secret" }), "prod-secret");
});
