import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { mirrorStoreToDatabase } from "./database.mjs";
import { createSeedStore } from "./sampleData.mjs";

const __dirname = dirname(fileURLToPath(import.meta.url));
const rootDir = resolve(__dirname, "..");
const defaultDataPath = resolve(rootDir, "data", "store.json");
export const dataPath = process.env.FUND_TRACKER_DATA || defaultDataPath;
let storeUpdateQueue = Promise.resolve();

export async function loadStore() {
  assertProductionStoreConfigured();
  try {
    const store = JSON.parse(await readFile(dataPath, "utf8"));
    if (!store.catalog?.length || !store.users?.length) {
      const seed = createSeedStore();
      await saveStore(seed);
      return seed;
    }
    return migrateStore(store);
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    const seed = createSeedStore();
    await saveStore(seed);
    return seed;
  }
}

function migrateStore(store) {
  store.providerStatus = {
    active: "eastmoney-tianti-fund",
    mode: "live",
    lastRunAt: null,
    nextRunAt: null,
    health: "ready",
    lastError: null,
    sourceUrls: [],
    ...store.providerStatus
  };
  if (store.providerStatus.active === "mock-quarterly-disclosure") {
    store.providerStatus.active = "eastmoney-tianti-fund";
  }
  if (store.providerStatus.mode === "sample") {
    store.providerStatus.mode = "live";
  }
  store.settings = {
    organizationName: "AlphaFund Monitor",
    defaultPeriod: "quarterly",
    retentionQuarters: 12,
    alertThreshold: 0.5,
    cloudRegion: "cn-east",
    providerMode: "eastmoney",
    autoSyncEnabled: true,
    autoSyncIntervalMinutes: 360,
    autoSyncStaleHours: 24,
    autoSyncMaxFundsPerRun: 12,
    fundDiscoveryEnabled: false,
    fundDiscoveryReturnPeriod: "year",
    fundDiscoveryMinReturnPct: 300,
    fundDiscoverySectors: [],
    fundDiscoveryIndustries: [],
    fundDiscoveryConcepts: [],
    fundDiscoveryMaxFundsPerRun: 5,
    fundDiscoveryMaxRankRecords: 300,
    quarterlyArchiveEnabled: false,
    quarterlyArchiveMaxFundsPerRun: 50,
    quarterlyArchiveTopline: 10,
    quarterlyArchiveRetryDelayMs: 0,
    ...store.settings
  };
  if (store.settings.providerMode === "mock") {
    store.settings.providerMode = "eastmoney";
  }
  store.trackedFunds = store.trackedFunds || [];
  const fallbackOwnerId = resolveFallbackOwnerId(store);
  store.trackedFunds = dedupeTrackedFunds(store.trackedFunds.map((tracked) => ({
    ...tracked,
    ownerId: tracked.ownerId || fallbackOwnerId
  })));
  store.alerts = store.alerts || [];
  store.roles = store.roles || [];
  store.catalog = store.catalog || [];
  return store;
}

function resolveFallbackOwnerId(store) {
  return (
    store.users?.find((user) => user.role === "analyst" && user.status === "active")?.id ||
    store.users?.find((user) => user.status === "active")?.id ||
    store.users?.[0]?.id ||
    "system"
  );
}

function dedupeTrackedFunds(trackedFunds) {
  const byOwnerAndCode = new Map();
  for (const tracked of trackedFunds) {
    if (!tracked?.code) continue;
    const key = `${tracked.ownerId || "system"}:${tracked.code}`;
    const current = byOwnerAndCode.get(key);
    if (!current) {
      byOwnerAndCode.set(key, { ...tracked, labels: [...(tracked.labels || [])] });
      continue;
    }
    const lastSyncAt = maxIsoDate(current.lastSyncAt, tracked.lastSyncAt);
    byOwnerAndCode.set(key, {
      ...current,
      ...tracked,
      createdAt: minIsoDate(current.createdAt, tracked.createdAt),
      lastSyncAt,
      labels: [...new Set([...(current.labels || []), ...(tracked.labels || [])])],
      discovery: { ...(current.discovery || {}), ...(tracked.discovery || {}) }
    });
  }
  return [...byOwnerAndCode.values()];
}

function minIsoDate(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return String(a) <= String(b) ? a : b;
}

function maxIsoDate(a, b) {
  if (!a) return b || null;
  if (!b) return a;
  return String(a) >= String(b) ? a : b;
}

export async function saveStore(store) {
  assertProductionStoreConfigured();
  await mkdir(dirname(dataPath), { recursive: true });
  const tempPath = `${dataPath}.${process.pid}.${Date.now()}.tmp`;
  await writeFile(tempPath, `${JSON.stringify(store, null, 2)}\n`, "utf8");
  await rename(tempPath, dataPath);
  await mirrorStoreToDatabase(store, { reason: "store-save" });
}

export async function updateStore(mutator) {
  const run = async () => {
    const store = await loadStore();
    const result = await mutator(store);
    await saveStore(store);
    return result ?? store;
  };
  const next = storeUpdateQueue.then(run, run);
  storeUpdateQueue = next.catch(() => {});
  return next;
}

export function assertProductionStoreConfigured() {
  if (
    process.env.NODE_ENV === "production" &&
    !process.env.FUND_TRACKER_DATA &&
    process.env.ALLOW_EMBEDDED_FILE_STORE !== "true"
  ) {
    throw new Error("生产环境必须配置 FUND_TRACKER_DATA 指向持久化卷，或迁移到数据库存储");
  }
}
