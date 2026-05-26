import crypto from "node:crypto";

export const DEFAULT_SESSION_TTL_SECONDS = 86400;

export function resolveSessionSecret(env = process.env) {
  const secret = String(env.SESSION_SECRET || "").trim();
  if (secret) return secret;
  if (env.NODE_ENV === "production") {
    throw new Error("生产环境必须配置 SESSION_SECRET，避免多实例部署时登录态不可验证");
  }
  return "fund-tracker-dev-session-secret";
}

export function createSessionToken(payload, options = {}) {
  const secret = options.secret || resolveSessionSecret(options.env);
  const now = Math.floor((options.nowMs ?? Date.now()) / 1000);
  const ttlSeconds = Number(options.ttlSeconds || DEFAULT_SESSION_TTL_SECONDS);
  const session = {
    ...payload,
    iat: now,
    exp: now + ttlSeconds
  };
  const encodedPayload = Buffer.from(JSON.stringify(session), "utf8").toString("base64url");
  return `${encodedPayload}.${sign(encodedPayload, secret)}`;
}

export function verifySessionToken(token, options = {}) {
  const secret = options.secret || resolveSessionSecret(options.env);
  const [encodedPayload, signature] = String(token || "").split(".");
  if (!encodedPayload || !signature) return null;
  if (!safeEqual(signature, sign(encodedPayload, secret))) return null;

  try {
    const payload = JSON.parse(Buffer.from(encodedPayload, "base64url").toString("utf8"));
    const now = Math.floor((options.nowMs ?? Date.now()) / 1000);
    if (!payload.userId || !payload.exp || payload.exp <= now) return null;
    return payload;
  } catch {
    return null;
  }
}

function sign(value, secret) {
  return crypto.createHmac("sha256", secret).update(value).digest("base64url");
}

function safeEqual(left, right) {
  const leftBuffer = Buffer.from(String(left));
  const rightBuffer = Buffer.from(String(right));
  if (leftBuffer.length !== rightBuffer.length) return false;
  return crypto.timingSafeEqual(leftBuffer, rightBuffer);
}
