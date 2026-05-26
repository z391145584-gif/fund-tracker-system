const DEFAULT_TIMEOUT_MS = 5000;

export function createCache(options = {}) {
  const namespace = options.namespace || "fund-tracker";
  const ttlSeconds = Number(options.ttlSeconds || 600);
  const backend = resolveCacheBackend();

  if (backend === "upstash") {
    return new UpstashRestCache({ namespace, ttlSeconds });
  }

  if (backend === "memory") {
    return new MemoryCache({ ttlSeconds });
  }

  return new NoopCache();
}

function resolveCacheBackend() {
  const explicit = String(process.env.CACHE_BACKEND || "").trim().toLowerCase();
  const hasUpstash = Boolean(process.env.UPSTASH_REDIS_REST_URL && process.env.UPSTASH_REDIS_REST_TOKEN);
  const isProduction = process.env.NODE_ENV === "production";

  if (explicit) {
    if (explicit === "memory" && isProduction) {
      throw new Error("生产环境不能使用本地内存缓存，请配置 CACHE_BACKEND=upstash 或 CACHE_BACKEND=none");
    }
    if (explicit === "upstash" && !hasUpstash) {
      throw new Error("CACHE_BACKEND=upstash 需要配置 UPSTASH_REDIS_REST_URL 和 UPSTASH_REDIS_REST_TOKEN");
    }
    return explicit;
  }

  if (hasUpstash) return "upstash";
  if (isProduction) return "none";
  return "memory";
}

class UpstashRestCache {
  constructor({ namespace, ttlSeconds }) {
    this.namespace = namespace;
    this.ttlSeconds = ttlSeconds;
    this.url = process.env.UPSTASH_REDIS_REST_URL.replace(/\/$/, "");
    this.token = process.env.UPSTASH_REDIS_REST_TOKEN;
  }

  async get(key) {
    try {
      const result = await this.command(["GET", this.key(key)]);
      return result ? JSON.parse(result) : null;
    } catch (error) {
      console.warn(`远端缓存读取失败：${error.message}`);
      return null;
    }
  }

  async set(key, value, ttlSeconds = this.ttlSeconds) {
    try {
      await this.command(["SET", this.key(key), JSON.stringify(value), "EX", ttlSeconds]);
    } catch (error) {
      console.warn(`远端缓存写入失败：${error.message}`);
    }
  }

  async command(command) {
    const response = await fetch(this.url, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${this.token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(command),
      signal: AbortSignal.timeout(DEFAULT_TIMEOUT_MS)
    });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const payload = await response.json();
    if (payload.error) throw new Error(payload.error);
    return payload.result;
  }

  key(key) {
    return `${this.namespace}:${key}`;
  }
}

class MemoryCache {
  constructor({ ttlSeconds }) {
    this.ttlMs = ttlSeconds * 1000;
    this.items = new Map();
  }

  async get(key) {
    const cached = this.items.get(key);
    if (!cached || Date.now() - cached.cachedAt >= this.ttlMs) {
      this.items.delete(key);
      return null;
    }
    return cached.value;
  }

  async set(key, value) {
    this.items.set(key, { cachedAt: Date.now(), value });
  }
}

class NoopCache {
  async get() {
    return null;
  }

  async set() {}
}
