import { createServer } from "node:http";
import { watch } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import crypto from "node:crypto";
import { buildAutoSyncPlan, defaultAutoSyncOptions } from "./src/autoSync.mjs";
import { createCache } from "./src/cache.mjs";
import { databaseStatus, getQuarterlyArchiveStatus, syncStoreToDatabase } from "./src/database.mjs";
import { buildDashboard, normalizeFundCode, scopedTrackedFunds } from "./src/holdingAnalysis.mjs";
import { runQuarterlyArchiveCycle } from "./src/quarterlyArchive.mjs";
import {
  EastmoneyProviderError,
  fetchEastmoneyFund,
  fetchEastmoneyFundPerformance,
  fetchEastmoneyFundProfile,
  fetchEastmoneyFundRanking
} from "./src/providers/eastmoneyProvider.mjs";
import {
  DEFAULT_SESSION_TTL_SECONDS,
  createSessionToken,
  resolveSessionSecret,
  verifySessionToken
} from "./src/session.mjs";
import { assertProductionStoreConfigured, loadStore, updateStore } from "./src/store.mjs";

const __dirname = resolve(fileURLToPath(import.meta.url), "..");
const publicDir = join(__dirname, "public");
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || "127.0.0.1";
const previewLiveReload = process.env.PREVIEW_LIVE_RELOAD === "true" && process.env.NODE_ENV !== "production";
const sessionSecret = resolveSessionSecret();
const sessionTtlSeconds = Number(process.env.SESSION_TTL_SECONDS || DEFAULT_SESSION_TTL_SECONDS);
assertProductionStoreConfigured();
const stockInsightCacheVersion = "v3";
const stockInsightCache = createCache({
  namespace: "fund-tracker:stock-insight",
  ttlSeconds: Number(process.env.STOCK_INSIGHT_CACHE_TTL_SECONDS || 600)
});
const fundProfileCache = createCache({
  namespace: "fund-tracker:fund-profile",
  ttlSeconds: Number(process.env.FUND_PROFILE_CACHE_TTL_SECONDS || 3600)
});
const fundPerformanceCache = createCache({
  namespace: "fund-tracker:fund-performance",
  ttlSeconds: Number(process.env.FUND_PERFORMANCE_CACHE_TTL_SECONDS || 600)
});
let autoSyncTimer = null;
let autoSyncRunning = false;
let fundDiscoveryRunning = false;
let quarterlyArchiveRunning = false;
let previewWatcher = null;
let previewReloadTimer = null;
let previewVersion = Date.now();
let lastPreviewReloadAt = 0;
let lastPreviewReloadReason = "";
const previewClients = new Set();

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml"
};

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    if (url.pathname.startsWith("/__preview/")) {
      routePreview(req, res, url);
      return;
    }
    if (url.pathname.startsWith("/api/")) {
      await routeApi(req, res, url);
      return;
    }
    await serveStatic(res, url.pathname);
  } catch (error) {
    console.error(error);
    sendJson(res, 500, { error: "SERVER_ERROR", message: "服务暂时不可用" });
  }
});

server.listen(port, host, () => {
  console.log(`Fund Tracker running at http://${host}:${port}`);
  startPreviewLiveReload();
  startAutoSyncScheduler();
});

async function routeApi(req, res, url) {
  if (req.method === "GET" && url.pathname === "/api/health") {
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/login") {
    const { email, password } = await readJson(req);
    const store = await loadStore();
    const user = store.users.find((item) => item.email.toLowerCase() === String(email || "").toLowerCase());
    if (!user || user.status !== "active" || user.passwordHash !== hashPassword(password)) {
      sendJson(res, 401, { error: "INVALID_LOGIN", message: "邮箱或密码不正确" });
      return;
    }

    const token = createSessionToken(
      { userId: user.id },
      { secret: sessionSecret, ttlSeconds: sessionTtlSeconds }
    );
    await updateStore((draft) => {
      const found = draft.users.find((item) => item.id === user.id);
      if (found) found.lastLoginAt = new Date().toISOString();
    });

    setSessionCookie(res, token);
    sendJson(res, 200, { user: publicUser(user) });
    return;
  }

  const auth = await requireAuth(req, res);
  if (!auth) return;

  if (req.method === "POST" && url.pathname === "/api/logout") {
    clearSessionCookie(res);
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/session") {
    sendJson(res, 200, { user: publicUser(auth.user) });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/dashboard") {
    const store = await loadStore();
    const dashboard = buildDashboard(store, { period: url.searchParams.get("period"), ownerId: auth.user.id });
    const quarterlyArchive = await getQuarterlyArchiveStatus(url.searchParams.get("period")).catch((error) => ({
      enabled: false,
      provider: "postgresql",
      message: error.message
    }));
    sendJson(res, 200, {
      user: publicUser(auth.user),
      ...dashboard,
      providerStatus: {
        ...dashboard.providerStatus,
        database: databaseStatus(),
        quarterlyArchive
      }
    });
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/database/status") {
    sendJson(res, 200, databaseStatus());
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/database/sync") {
    if (!can(auth.user.role, "sync")) {
      sendJson(res, 403, { error: "FORBIDDEN", message: "当前角色不能执行数据入库" });
      return;
    }
    try {
      const store = await loadStore();
      sendJson(res, 200, await syncStoreToDatabase(store, { reason: "manual-api" }));
    } catch (error) {
      sendJson(res, 500, { error: "DATABASE_SYNC_FAILED", message: error.message });
    }
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/provider/auto-sync-plan") {
    const store = await loadStore();
    const plan = buildAutoSyncPlan(store, new Date(), readAutoSyncOptions(store));
    sendJson(res, 200, plan);
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/funds/catalog") {
    const store = await loadStore();
    const query = String(url.searchParams.get("query") || "").trim().toLowerCase();
    const trackedCodes = new Set(scopedTrackedFunds(store, auth.user.id).map((item) => item.code));
    const funds = store.catalog
      .filter((fund) => !query || `${fund.code}${fund.name}${fund.company}${fund.manager}`.toLowerCase().includes(query))
      .map(({ snapshots, ...fund }) => ({ ...fund, tracked: trackedCodes.has(fund.code) }));
    sendJson(res, 200, { funds });
    return;
  }

  const fundProfileMatch = url.pathname.match(/^\/api\/funds\/(\d{6})\/profile$/);
  if (req.method === "GET" && fundProfileMatch) {
    const code = normalizeFundCode(fundProfileMatch[1]);
    const store = await loadStore();
    const fund = store.catalog.find((item) => item.code === code);
    if (!fund) {
      sendJson(res, 404, { error: "FUND_NOT_FOUND", message: "基金不在当前目录中" });
      return;
    }
    sendJson(res, 200, await fetchFundProfile(code, fund));
    return;
  }

  const fundPerformanceMatch = url.pathname.match(/^\/api\/funds\/(\d{6})\/performance$/);
  if (req.method === "GET" && fundPerformanceMatch) {
    const code = normalizeFundCode(fundPerformanceMatch[1]);
    const store = await loadStore();
    const fund = store.catalog.find((item) => item.code === code);
    if (!fund) {
      sendJson(res, 404, { error: "FUND_NOT_FOUND", message: "基金不在当前目录中" });
      return;
    }
    sendJson(res, 200, await fetchFundPerformance(code, fund));
    return;
  }

  if (req.method === "GET" && url.pathname === "/api/stocks/insight") {
    const code = String(url.searchParams.get("code") || "").trim();
    const market = String(url.searchParams.get("market") || "").trim();
    const name = String(url.searchParams.get("name") || "").trim();
    const fromDates = parseDateList(url.searchParams.get("fromDates"));
    if (!code || !market) {
      sendJson(res, 400, { error: "INVALID_STOCK", message: "缺少股票代码或市场" });
      return;
    }
    const insight = await fetchStockInsight({ code, market, name, fromDates });
    sendJson(res, 200, insight);
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/tracked-funds") {
    if (!can(auth.user.role, "track")) {
      sendJson(res, 403, { error: "FORBIDDEN", message: "当前角色不能添加跟踪任务" });
      return;
    }
    const body = await readJson(req);
    const digits = String(body.code || "").trim().replace(/\D/g, "");
    const code = normalizeFundCode(digits);
    if (!/^\d{1,6}$/.test(digits)) {
      sendJson(res, 400, { error: "INVALID_FUND_CODE", message: "请输入有效基金代码" });
      return;
    }
    const liveResult = await fetchLiveFund(code);
    const result = await updateStore((draft) => {
      const fund = liveResult.fund || draft.catalog.find((item) => item.code === code);
      if (!fund) return { error: "NOT_FOUND" };
      if (liveResult.fund) upsertCatalogFund(draft, liveResult.fund);
      if (draft.trackedFunds.some((item) => item.code === code && item.ownerId === auth.user.id)) {
        return { alreadyTracked: true };
      }
      const now = new Date().toISOString();
      draft.trackedFunds.push({
        code,
        ownerId: auth.user.id,
        labels: body.labels || [],
        source: liveResult.fund ? "eastmoney-tianti-fund" : "sample",
        createdAt: now,
        lastSyncAt: now
      });
      draft.alerts.unshift({
        id: `a_${Date.now()}`,
        level: "low",
        title: `${code} 已加入跟踪`,
        body: `${fund.name} 已进入基金持仓监控池${liveResult.fund ? "，并已拉取天天基金披露持仓。" : "。"}`,
        ownerId: auth.user.id,
        createdAt: now,
        unread: true
      });
      updateProviderStatus(draft, liveResult, now);
      return { ok: true };
    });
    if (result?.error === "NOT_FOUND") {
      sendJson(res, 404, {
        error: "FUND_NOT_FOUND",
        message: liveResult.error?.message || "基金代码未收录，真实数据源也暂未返回该基金"
      });
      return;
    }
    sendJson(res, 200, {
      ok: true,
      alreadyTracked: Boolean(result?.alreadyTracked),
      provider: liveResult.fund?.dataSource || null
    });
    return;
  }

  const trackMatch = url.pathname.match(/^\/api\/tracked-funds\/(\d{6})(?:\/sync)?$/);
  if (trackMatch && req.method === "POST" && url.pathname.endsWith("/sync")) {
    if (!can(auth.user.role, "sync")) {
      sendJson(res, 403, { error: "FORBIDDEN", message: "当前角色不能同步基金数据" });
      return;
    }
    const code = trackMatch[1];
    const store = await loadStore();
    if (!userTracksFund(store, auth.user.id, code)) {
      sendJson(res, 404, { error: "TRACK_NOT_FOUND", message: "未找到当前用户的跟踪任务" });
      return;
    }
    const liveResult = await fetchLiveFund(code);
    if (!liveResult.fund) {
      sendJson(res, 502, {
        error: "PROVIDER_ERROR",
        message: liveResult.error?.message || "真实数据源同步失败"
      });
      return;
    }
    const result = await updateStore((draft) => {
      const trackedItems = draft.trackedFunds.filter((item) => item.code === code && item.ownerId === auth.user.id);
      const fund = liveResult.fund;
      if (!trackedItems.length || !fund) return { error: "NOT_FOUND" };
      const now = new Date().toISOString();
      upsertCatalogFund(draft, fund);
      for (const tracked of trackedItems) {
        tracked.source = "eastmoney-tianti-fund";
        tracked.lastSyncAt = now;
      }
      updateProviderStatus(draft, liveResult, now);
      draft.alerts.unshift({
        id: `a_${Date.now()}`,
        level: "low",
        title: `${code} 同步完成`,
        body: `${fund.name} 已从天天基金拉取 ${fund.snapshots.length} 个披露快照。`,
        ownerId: auth.user.id,
        createdAt: now,
        unread: true
      });
      return { ok: true };
    });
    if (result?.error) {
      sendJson(res, 404, { error: "TRACK_NOT_FOUND", message: "未找到跟踪任务" });
      return;
    }
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/provider/sync-all") {
    if (!can(auth.user.role, "sync")) {
      sendJson(res, 403, { error: "FORBIDDEN", message: "当前角色不能同步基金数据" });
      return;
    }
    const store = await loadStore();
    const codes = [...new Set(scopedTrackedFunds(store, auth.user.id).map((item) => item.code))];
    const fetched = [];
    const failed = [];
    for (const code of codes) {
      const liveResult = await fetchLiveFund(code);
      if (liveResult.fund) fetched.push(liveResult.fund);
      else failed.push({ code, message: liveResult.error?.message || "同步失败" });
    }
    const now = new Date().toISOString();
    await updateStore((draft) => {
      for (const fund of fetched) {
        upsertCatalogFund(draft, fund);
        for (const tracked of draft.trackedFunds.filter((item) => item.code === fund.code && item.ownerId === auth.user.id)) {
          tracked.source = "eastmoney-tianti-fund";
          tracked.lastSyncAt = now;
        }
      }
      draft.providerStatus = {
        ...draft.providerStatus,
        active: "eastmoney-tianti-fund",
        mode: "live",
        health: failed.length ? "degraded" : "ready",
        lastRunAt: now,
        lastError: failed[0]?.message || null,
        sourceUrls: fetched[0]?.dataSource?.sourceUrls || draft.providerStatus?.sourceUrls || []
      };
      if (fetched.length) {
        draft.alerts.unshift({
          id: `a_${Date.now()}`,
          level: failed.length ? "medium" : "low",
          title: "真实数据源同步完成",
          body: `成功 ${fetched.length} 只，失败 ${failed.length} 只。`,
          ownerId: auth.user.id,
          createdAt: now,
          unread: true
        });
      }
    });
    sendJson(res, 200, { ok: true, synced: fetched.length, failed });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/fund-discovery/run") {
    if (!can(auth.user.role, "discover")) {
      sendJson(res, 403, { error: "FORBIDDEN", message: "当前角色不能执行自动选基" });
      return;
    }
    const result = await runFundDiscoveryCycle("manual", auth.user);
    sendJson(res, 200, result);
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/provider/archive-quarter") {
    if (!can(auth.user.role, "sync")) {
      sendJson(res, 403, { error: "FORBIDDEN", message: "当前角色不能执行季度归档" });
      return;
    }
    const store = await loadStore();
    const result = await runQuarterlyArchiveOnce("manual", {
      settings: store.settings,
      force: true
    });
    await updateStore((draft) => {
      draft.providerStatus = {
        ...draft.providerStatus,
        quarterlyArchive: summarizeQuarterlyArchiveResult(result)
      };
    });
    sendJson(res, 200, result);
    return;
  }

  if (trackMatch && req.method === "DELETE") {
    if (!can(auth.user.role, "track")) {
      sendJson(res, 403, { error: "FORBIDDEN", message: "当前角色不能移除跟踪任务" });
      return;
    }
    const code = trackMatch[1];
    await updateStore((draft) => {
      draft.trackedFunds = draft.trackedFunds.filter((item) => !(item.code === code && item.ownerId === auth.user.id));
    });
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === "POST" && url.pathname === "/api/users/invite") {
    if (!can(auth.user.role, "manage")) {
      sendJson(res, 403, { error: "FORBIDDEN", message: "当前角色不能邀请成员" });
      return;
    }
    const body = await readJson(req);
    const email = String(body.email || "").trim().toLowerCase();
    if (!email.includes("@")) {
      sendJson(res, 400, { error: "INVALID_EMAIL", message: "请输入有效邮箱" });
      return;
    }
    await updateStore((draft) => {
      if (draft.users.some((item) => item.email.toLowerCase() === email)) return;
      draft.users.push({
        id: `u_${Date.now()}`,
        name: email.split("@")[0],
        email,
        passwordHash: "",
        role: body.role || "viewer",
        team: body.team || "待分配",
        status: "invited",
        lastLoginAt: null
      });
    });
    sendJson(res, 200, { ok: true });
    return;
  }

  if (req.method === "PATCH" && url.pathname === "/api/settings") {
    if (!can(auth.user.role, "manage") && !can(auth.user.role, "discover")) {
      sendJson(res, 403, { error: "FORBIDDEN", message: "当前角色不能修改设置" });
      return;
    }
    const body = await readJson(req);
    const patch = can(auth.user.role, "manage") ? body : discoverySettingsPatch(body);
    await updateStore((draft) => {
      draft.settings = { ...draft.settings, ...patch };
    });
    sendJson(res, 200, { ok: true });
    return;
  }

  sendJson(res, 404, { error: "NOT_FOUND", message: "接口不存在" });
}

async function requireAuth(req, res) {
  const token = getCookie(req, "fund_session");
  const session = token ? verifySessionToken(token, { secret: sessionSecret }) : null;
  if (!session) {
    sendJson(res, 401, { error: "UNAUTHORIZED", message: "请先登录" });
    return null;
  }
  const store = await loadStore();
  const user = store.users.find((item) => item.id === session.userId);
  if (!user || user.status !== "active") {
    sendJson(res, 401, { error: "UNAUTHORIZED", message: "账号不可用" });
    return null;
  }
  return { user };
}

function userTracksFund(store, userId, code) {
  return scopedTrackedFunds(store, userId).some((tracked) => tracked.code === code);
}

async function serveStatic(res, pathname) {
  const cleanPath = pathname === "/" ? "/index.html" : pathname;
  const requested = normalize(cleanPath).replace(/^(\.\.[/\\])+/, "");
  const filePath = resolve(publicDir, `.${requested}`);
  if (!filePath.startsWith(publicDir)) {
    sendText(res, 403, "Forbidden");
    return;
  }
  try {
    const info = await stat(filePath);
    const target = info.isDirectory() ? join(filePath, "index.html") : filePath;
    const data = await readStaticFile(target);
    res.writeHead(200, staticHeaders(target));
    res.end(data);
  } catch {
    const target = join(publicDir, "index.html");
    const data = await readStaticFile(target);
    res.writeHead(200, staticHeaders(target));
    res.end(data);
  }
}

async function readStaticFile(target) {
  const data = await readFile(target);
  if (!previewLiveReload || target !== join(publicDir, "app.js")) return data;
  return `${data.toString("utf8")}\n\n${previewClientScript()}\n`;
}

function staticHeaders(target) {
  return {
    "Content-Type": mimeTypes[extname(target)] || "application/octet-stream",
    ...(previewLiveReload ? { "Cache-Control": "no-store" } : {})
  };
}

function routePreview(req, res, url) {
  if (!previewLiveReload) {
    sendText(res, 404, "Not found");
    return;
  }

  if (req.method === "GET" && url.pathname === "/__preview/client.js") {
    res.writeHead(200, {
      "Content-Type": "text/javascript; charset=utf-8",
      "Cache-Control": "no-store"
    });
    res.end(previewClientScript());
    return;
  }

  if (req.method === "GET" && url.pathname === "/__preview/events") {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Connection": "keep-alive",
      "X-Accel-Buffering": "no"
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ at: Date.now() })}\n\n`);
    previewClients.add(res);
    req.on("close", () => previewClients.delete(res));
    return;
  }

  if (req.method === "GET" && url.pathname === "/__preview/version") {
    res.writeHead(200, {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store"
    });
    res.end(JSON.stringify({ version: previewVersion }));
    return;
  }

  sendText(res, 404, "Not found");
}

function previewClientScript() {
  return `
(() => {
  if (window.__alphaFundPreviewReload) return;
  window.__alphaFundPreviewReload = true;

  let currentVersion = null;
  let source = null;
  let reconnectTimer = null;

  const reload = () => window.location.reload();

  const connectEventSource = () => {
    source = new EventSource("/__preview/events");

    source.addEventListener("reload", () => {
      source.close();
      reload();
    });

    source.onerror = () => {
      source.close();
      window.clearTimeout(reconnectTimer);
      reconnectTimer = window.setTimeout(connectEventSource, 1500);
    };
  };

  const pollVersion = () => {
    const xhr = new XMLHttpRequest();
    xhr.open("GET", "/__preview/version?t=" + Date.now(), true);
    xhr.onreadystatechange = () => {
      if (xhr.readyState !== 4) return;
      if (xhr.status >= 200 && xhr.status < 300) {
        const payload = JSON.parse(xhr.responseText || "{}");
        if (currentVersion === null) {
          currentVersion = payload.version;
        } else if (payload.version !== currentVersion) {
          reload();
          return;
        }
      }
      window.setTimeout(pollVersion, 1500);
    };
    xhr.onerror = () => {
      window.setTimeout(pollVersion, 1500);
    };
    xhr.send();
  };

  if (typeof EventSource === "function") {
    connectEventSource();
  } else if (typeof XMLHttpRequest === "function") {
    pollVersion();
  }
})();
`.trim();
}

function startPreviewLiveReload() {
  if (!previewLiveReload) return;
  try {
    previewWatcher = watch(publicDir, { recursive: true }, (_eventType, filename) => {
      queuePreviewReload(filename);
    });
  } catch {
    previewWatcher = watch(publicDir, (_eventType, filename) => {
      queuePreviewReload(filename);
    });
  }
  previewWatcher.on?.("error", (error) => console.error("Preview watcher failed", error));
  console.log("Preview live reload enabled.");
}

function queuePreviewReload(filename) {
  const changed = String(filename || "");
  if (changed && !/\.(html|css|js)$/i.test(changed)) return;
  clearTimeout(previewReloadTimer);
  previewReloadTimer = setTimeout(() => {
    broadcastPreviewReload(changed || "public");
  }, 80);
  previewReloadTimer.unref?.();
}

function broadcastPreviewReload(reason) {
  const now = Date.now();
  if (reason === lastPreviewReloadReason && now - lastPreviewReloadAt < 2000) return;
  lastPreviewReloadAt = now;
  lastPreviewReloadReason = reason;
  previewVersion = now;
  if (!previewClients.size) return;
  const payload = JSON.stringify({ version: previewVersion, reason });
  for (const client of previewClients) {
    client.write(`event: reload\ndata: ${payload}\n\n`);
  }
}

function can(role, action) {
  const permissions = {
    owner: ["manage", "track", "sync", "discover"],
    admin: ["manage", "track", "sync", "discover"],
    analyst: ["track", "sync", "discover"],
    viewer: []
  };
  return permissions[role]?.includes(action);
}

function discoverySettingsPatch(body = {}) {
  const allowedKeys = [
    "fundDiscoveryEnabled",
    "fundDiscoveryReturnPeriod",
    "fundDiscoveryMinReturnPct",
    "fundDiscoverySectors",
    "fundDiscoveryIndustries",
    "fundDiscoveryConcepts",
    "fundDiscoveryMaxFundsPerRun",
    "fundDiscoveryMaxRankRecords"
  ];
  return allowedKeys.reduce((patch, key) => {
    if (Object.hasOwn(body, key)) patch[key] = body[key];
    return patch;
  }, {});
}

function startAutoSyncScheduler() {
  if (!shouldEnableAutoSyncScheduler()) {
    console.log("Auto sync disabled; set AUTO_SYNC_ENABLED=true on a single scheduler instance to enable it.");
    return;
  }
  scheduleAutoSync(Number(process.env.AUTO_SYNC_START_DELAY_MS || 60000));
}

function scheduleAutoSync(delayMs) {
  if (autoSyncTimer) clearTimeout(autoSyncTimer);
  autoSyncTimer = setTimeout(async () => {
    try {
      const result = await runAutoSyncCycle("scheduled");
      scheduleAutoSync(result.nextDelayMs);
    } catch (error) {
      console.error("Auto sync failed", error);
      scheduleAutoSync(defaultAutoSyncOptions.intervalMinutes * 60 * 1000);
    }
  }, Math.max(1000, delayMs));
  autoSyncTimer.unref?.();
}

async function runAutoSyncCycle(trigger = "scheduled") {
  if (autoSyncRunning) {
    return { ok: false, skipped: "running", nextDelayMs: defaultAutoSyncOptions.intervalMinutes * 60 * 1000 };
  }
  autoSyncRunning = true;
  const checkedAt = new Date();

  try {
    const discoveryResult = await runFundDiscoveryCycle(trigger);
    const store = await loadStore();
    const options = readAutoSyncOptions(store);
    const plan = buildAutoSyncPlan(store, checkedAt, options);
    const nextDelayMs = Number(options.intervalMinutes) * 60 * 1000;
    const archiveResult = await runQuarterlyArchiveOnce(trigger, {
      settings: store.settings,
      force: false
    });

    await updateStore((draft) => {
      draft.providerStatus = {
        ...draft.providerStatus,
        nextRunAt: plan.nextRunAt,
        quarterlyArchive: summarizeQuarterlyArchiveResult(archiveResult),
        autoSync: {
          enabled: plan.enabled,
          trigger,
          lastCheckedAt: checkedAt.toISOString(),
          expectedDisclosureAsOfDate: plan.expectedDisclosureAsOfDate,
          disclosureWatchWindow: plan.disclosureWatchWindow,
          dueCount: plan.dueCount,
          checkedCount: plan.checkedCount,
          maxFundsPerRun: options.maxFundsPerRun
        }
      };
    });

    if (!plan.enabled || !plan.dueFunds.length) {
      return { ok: true, synced: 0, failed: 0, discovery: discoveryResult, archive: archiveResult, nextDelayMs };
    }

    const fetched = [];
    const failed = [];
    for (const item of plan.dueFunds) {
      const liveResult = await fetchLiveFund(item.code);
      if (liveResult.fund) {
        fetched.push({ fund: liveResult.fund, reason: item.reason });
      } else {
        failed.push({ code: item.code, reason: item.reason, message: liveResult.error?.message || "同步失败" });
      }
    }

    const finishedAt = new Date().toISOString();
    await updateStore((draft) => {
      for (const { fund } of fetched) {
        upsertCatalogFund(draft, fund);
        for (const tracked of draft.trackedFunds.filter((item) => item.code === fund.code)) {
          tracked.source = "eastmoney-tianti-fund";
          tracked.lastSyncAt = finishedAt;
        }
      }
      draft.providerStatus = {
        ...draft.providerStatus,
        active: "eastmoney-tianti-fund",
        mode: "live",
        health: failed.length ? "degraded" : "ready",
        lastRunAt: fetched.length ? finishedAt : draft.providerStatus.lastRunAt,
        nextRunAt: plan.nextRunAt,
        lastError: failed[0]?.message || null,
        sourceUrls: fetched[0]?.fund?.dataSource?.sourceUrls || draft.providerStatus?.sourceUrls || [],
        autoSync: {
          ...draft.providerStatus.autoSync,
          lastRunAt: finishedAt,
          lastSynced: fetched.length,
          lastFailed: failed.length,
          lastFailedItems: failed.slice(0, 5)
        }
      };
      if (fetched.length || failed.length) {
        draft.alerts.unshift({
          id: `a_${Date.now()}`,
          level: failed.length ? "medium" : "low",
          title: "自动同步披露数据完成",
          body: `根据披露窗口检查 ${plan.checkedCount} 只基金，已同步 ${fetched.length} 只，失败 ${failed.length} 只。`,
          createdAt: finishedAt,
          unread: true
        });
      }
    });

    return { ok: true, synced: fetched.length, failed: failed.length, discovery: discoveryResult, archive: archiveResult, nextDelayMs };
  } finally {
    autoSyncRunning = false;
  }
}

async function runFundDiscoveryCycle(trigger = "scheduled", user = null) {
  if (fundDiscoveryRunning) {
    return { ok: false, skipped: "running", added: 0, failed: 0 };
  }
  fundDiscoveryRunning = true;
  const checkedAt = new Date().toISOString();

  try {
    const store = await loadStore();
    const options = readFundDiscoveryOptions(store);
    if (!options.enabled) {
      await updateStore((draft) => {
        draft.providerStatus = {
          ...draft.providerStatus,
          fundDiscovery: {
            ...(draft.providerStatus.fundDiscovery || {}),
            enabled: false,
            trigger,
            lastCheckedAt: checkedAt
          }
        };
      });
      return { ok: true, enabled: false, added: 0, failed: 0, candidates: 0 };
    }

    const ranking = await fetchEastmoneyFundRanking({
      period: options.returnPeriod,
      minReturnPct: options.minReturnPct,
      sectors: options.sectors,
      industries: options.industries,
      concepts: options.concepts,
      limit: options.maxRankRecords
    });
    const ownerIds = resolveFundDiscoveryOwnerIds(store, user);
    const trackedCodesByOwner = new Map(ownerIds.map((ownerId) => [
      ownerId,
      new Set(scopedTrackedFunds(store, ownerId).map((item) => item.code))
    ]));
    const candidates = ranking.funds
      .filter((fund) => ownerIds.some((ownerId) => !trackedCodesByOwner.get(ownerId).has(fund.code)))
      .slice(0, options.maxFundsPerRun);
    const fetched = [];
    const failed = [];

    for (const candidate of candidates) {
      const liveResult = await fetchLiveFund(candidate.code);
      if (liveResult.fund) {
        fetched.push({ fund: liveResult.fund, candidate });
      } else {
        failed.push({ code: candidate.code, name: candidate.name, message: liveResult.error?.message || "同步失败" });
      }
    }

    const finishedAt = new Date().toISOString();
    await updateStore((draft) => {
      for (const { fund, candidate } of fetched) {
        upsertCatalogFund(draft, fund);
        for (const ownerId of ownerIds) {
          if (draft.trackedFunds.some((item) => item.code === fund.code && item.ownerId === ownerId)) continue;
          draft.trackedFunds.push({
            code: fund.code,
            ownerId,
            labels: ["自动选基", ...(candidate.matchedTags || candidate.matchedSectors || [])],
            source: "eastmoney-fund-ranking",
            createdAt: finishedAt,
            lastSyncAt: finishedAt,
            discovery: {
              trigger,
              returnPeriod: options.returnPeriod,
              returnPct: candidate.returnPct,
              thresholdPct: options.minReturnPct,
              sectors: candidate.matchedSectors || [],
              industries: candidate.matchedIndustries || [],
              concepts: candidate.matchedConcepts || []
            }
          });
        }
      }
      draft.providerStatus = {
        ...draft.providerStatus,
        active: "eastmoney-tianti-fund",
        mode: "live",
        health: failed.length ? "degraded" : "ready",
        lastRunAt: fetched.length ? finishedAt : draft.providerStatus.lastRunAt,
        lastError: failed[0]?.message || null,
        sourceUrls: [ranking.sourceUrl, ...(draft.providerStatus?.sourceUrls || [])].filter(Boolean).slice(0, 5),
        fundDiscovery: {
          enabled: true,
          trigger,
          lastCheckedAt: checkedAt,
          lastRunAt: finishedAt,
          period: options.returnPeriod,
          periodLabel: ranking.periodLabel,
          thresholdPct: options.minReturnPct,
          sectors: options.sectors,
          industries: options.industries,
          concepts: options.concepts,
          candidateCount: ranking.funds.length,
          checkedCount: candidates.length,
          lastAdded: fetched.length,
          lastFailed: failed.length,
          lastAddedFunds: fetched.slice(0, 8).map(({ fund, candidate }) => ({
            code: fund.code,
            name: fund.name,
            returnPct: candidate.returnPct,
            sectors: candidate.matchedSectors || [],
            industries: candidate.matchedIndustries || [],
            concepts: candidate.matchedConcepts || []
          })),
          lastFailedItems: failed.slice(0, 5)
        }
      };
      if (fetched.length || failed.length) {
        draft.alerts.unshift({
          id: `a_${Date.now()}`,
          level: failed.length ? "medium" : "low",
          title: "自动选基规则执行完成",
          body: `按${ranking.periodLabel}涨幅不低于 ${options.minReturnPct}% 筛选，新增 ${fetched.length} 只，失败 ${failed.length} 只。`,
          ownerId: ownerIds.length === 1 ? ownerIds[0] : null,
          createdAt: finishedAt,
          unread: true
        });
      }
    });

    return {
      ok: true,
      enabled: true,
      added: fetched.length,
      failed: failed.length,
      candidates: ranking.funds.length,
      addedFunds: fetched.map(({ fund, candidate }) => ({
        code: fund.code,
        name: fund.name,
        returnPct: candidate.returnPct,
        sectors: candidate.matchedSectors || [],
        industries: candidate.matchedIndustries || [],
        concepts: candidate.matchedConcepts || []
      })),
      failedItems: failed
    };
  } catch (error) {
    const failedAt = new Date().toISOString();
    await updateStore((draft) => {
      draft.providerStatus = {
        ...draft.providerStatus,
        health: "degraded",
        lastError: error.message,
        fundDiscovery: {
          ...(draft.providerStatus.fundDiscovery || {}),
          enabled: true,
          trigger,
          lastCheckedAt: checkedAt,
          lastRunAt: failedAt,
          lastAdded: 0,
          lastFailed: 1,
          lastError: error.message
        }
      };
    });
    return { ok: false, enabled: true, added: 0, failed: 1, candidates: 0, error: error.message };
  } finally {
    fundDiscoveryRunning = false;
  }
}

function resolveFundDiscoveryOwnerIds(store, user = null) {
  if (user?.id) return [user.id];
  const activeUsers = (store.users || []).filter((item) => item.status === "active");
  const researchUsers = activeUsers.filter((item) => item.role === "analyst");
  if (researchUsers.length) return researchUsers.map((item) => item.id);
  const operatorUsers = activeUsers.filter((item) => ["owner", "admin"].includes(item.role));
  if (operatorUsers.length) return operatorUsers.map((item) => item.id);
  return ["system"];
}

async function runQuarterlyArchiveOnce(trigger = "scheduled", options = {}) {
  if (quarterlyArchiveRunning) {
    return { ok: false, enabled: true, skipped: "running", synced: 0, stale: 0, failed: 0 };
  }
  quarterlyArchiveRunning = true;
  try {
    return await runQuarterlyArchiveCycle({ trigger, ...options });
  } finally {
    quarterlyArchiveRunning = false;
  }
}

function summarizeQuarterlyArchiveResult(result = {}) {
  return {
    enabled: result.enabled !== false,
    ok: result.ok !== false,
    skipped: result.skipped || null,
    runId: result.runId || null,
    period: result.period || null,
    asOfDate: result.asOfDate || null,
    status: result.status || null,
    totalFunds: result.totalFunds ?? null,
    completedBeforeRun: result.completedBeforeRun ?? null,
    checked: result.checked ?? 0,
    synced: result.synced ?? 0,
    stale: result.stale ?? 0,
    failed: result.failed ?? 0,
    remaining: result.remaining ?? null,
    message: result.message || null
  };
}

function readAutoSyncOptions(store) {
  const settings = store.settings || {};
  return {
    enabled: resolveAutoSyncEnabled(settings),
    intervalMinutes: positiveNumber(process.env.AUTO_SYNC_INTERVAL_MINUTES, settings.autoSyncIntervalMinutes, defaultAutoSyncOptions.intervalMinutes),
    staleHours: positiveNumber(process.env.AUTO_SYNC_STALE_HOURS, settings.autoSyncStaleHours, defaultAutoSyncOptions.staleHours),
    maxFundsPerRun: positiveNumber(process.env.AUTO_SYNC_MAX_FUNDS_PER_RUN, settings.autoSyncMaxFundsPerRun, defaultAutoSyncOptions.maxFundsPerRun),
    watchWindowDays: positiveNumber(process.env.AUTO_SYNC_WATCH_WINDOW_DAYS, settings.autoSyncWatchWindowDays, defaultAutoSyncOptions.watchWindowDays)
  };
}

function readFundDiscoveryOptions(store) {
  const settings = store.settings || {};
  return {
    enabled: process.env.FUND_DISCOVERY_ENABLED
      ? process.env.FUND_DISCOVERY_ENABLED !== "false"
      : settings.fundDiscoveryEnabled === true,
    returnPeriod: process.env.FUND_DISCOVERY_RETURN_PERIOD || settings.fundDiscoveryReturnPeriod || "year",
    minReturnPct: finiteNumber(process.env.FUND_DISCOVERY_MIN_RETURN_PCT, settings.fundDiscoveryMinReturnPct, 300),
    sectors: parseList(process.env.FUND_DISCOVERY_SECTORS || settings.fundDiscoverySectors || []),
    industries: parseList(process.env.FUND_DISCOVERY_INDUSTRIES || settings.fundDiscoveryIndustries || []),
    concepts: parseList(process.env.FUND_DISCOVERY_CONCEPTS || settings.fundDiscoveryConcepts || []),
    maxFundsPerRun: positiveNumber(process.env.FUND_DISCOVERY_MAX_FUNDS_PER_RUN, settings.fundDiscoveryMaxFundsPerRun, 5),
    maxRankRecords: positiveNumber(process.env.FUND_DISCOVERY_MAX_RANK_RECORDS, settings.fundDiscoveryMaxRankRecords, 300)
  };
}

function finiteNumber(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number)) return number;
  }
  return 0;
}

function parseList(value = []) {
  if (Array.isArray(value)) return value.map((item) => String(item).trim()).filter(Boolean);
  return String(value || "").split(",").map((item) => item.trim()).filter(Boolean);
}

function shouldEnableAutoSyncScheduler() {
  if (process.env.QUARTERLY_ARCHIVE_ENABLED && process.env.QUARTERLY_ARCHIVE_ENABLED !== "false") return true;
  return resolveAutoSyncEnabled({});
}

function resolveAutoSyncEnabled(settings = {}) {
  if (process.env.AUTO_SYNC_ENABLED) return process.env.AUTO_SYNC_ENABLED !== "false";
  if (process.env.NODE_ENV === "production") return false;
  return settings.autoSyncEnabled !== false;
}

function positiveNumber(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) return number;
  }
  return 1;
}

async function fetchLiveFund(code) {
  try {
    return { fund: await fetchEastmoneyFund(code, { topline: 10 }) };
  } catch (error) {
    if (error instanceof EastmoneyProviderError) {
      return { error };
    }
    return { error: new Error("真实数据源连接失败") };
  }
}

async function fetchFundProfile(code, fallbackFund) {
  const cached = await fundProfileCache.get(code);
  if (cached) return cached;

  try {
    const profile = await fetchEastmoneyFundProfile(code);
    await fundProfileCache.set(code, profile);
    return profile;
  } catch (error) {
    const fallback = buildFallbackFundProfile(fallbackFund, error);
    await fundProfileCache.set(code, fallback, 300);
    return fallback;
  }
}

async function fetchFundPerformance(code, fallbackFund) {
  const cached = await fundPerformanceCache.get(code);
  if (cached) return cached;

  try {
    const performance = await fetchEastmoneyFundPerformance(code);
    await fundPerformanceCache.set(code, performance);
    return performance;
  } catch (error) {
    const fallback = buildFallbackFundPerformance(fallbackFund, error);
    await fundPerformanceCache.set(code, fallback, 300);
    return fallback;
  }
}

function buildFallbackFundPerformance(fund, error) {
  return {
    code: fund.code,
    name: fund.name,
    source: "catalog-fallback",
    updatedAt: new Date().toISOString(),
    latestDate: null,
    latestNav: null,
    returns: {
      day1: null,
      day3: null,
      day7: null,
      day30: null,
      quarter: null,
      year: null
    },
    error: error?.message || "基金净值表现暂不可用"
  };
}

function buildFallbackFundProfile(fund, error) {
  return {
    code: fund.code,
    name: fund.name,
    source: "catalog-fallback",
    updatedAt: new Date().toISOString(),
    sourceUrls: fund.dataSource?.sourceUrls || [],
    error: error?.message || "基金档案数据暂不可用",
    basic: {
      code: fund.code,
      name: fund.name,
      fullName: fund.name,
      shortName: fund.name,
      type: fund.type || "",
      issueDate: "",
      inceptionDate: fund.inceptionDate || "",
      inceptionScale: null,
      aum: fund.aum ?? null,
      aumDate: fund.snapshots?.[0]?.asOfDate || "",
      shareScale: null,
      shareScaleDate: "",
      company: fund.company || "",
      custodian: "",
      managers: String(fund.manager || "").split(/[、,，\s]+/).filter(Boolean),
      dividend: "",
      fees: {},
      benchmark: "",
      trackingTarget: ""
    },
    strategy: {},
    managers: String(fund.manager || "").split(/[、,，\s]+/).filter(Boolean).map((name) => ({
      name,
      id: "",
      url: "",
      avatar: "",
      startDate: "",
      bio: "",
      officeFunds: [],
      stats: {
        totalFunds: null,
        currentFunds: null,
        bestReturnPct: null,
        currentFundReturnPct: null,
        currentFundPeerAvgPct: null,
        currentFundPeerRank: ""
      }
    })),
    managerChanges: []
  };
}

function upsertCatalogFund(draft, fund) {
  const existingIndex = draft.catalog.findIndex((item) => item.code === fund.code);
  if (existingIndex >= 0) {
    draft.catalog[existingIndex] = {
      ...draft.catalog[existingIndex],
      ...fund,
      snapshots: fund.snapshots
    };
    return;
  }
  draft.catalog.push(fund);
}

function updateProviderStatus(draft, liveResult, timestamp) {
  if (!liveResult.fund) {
    draft.providerStatus = {
      ...draft.providerStatus,
      health: "degraded",
      lastError: liveResult.error?.message || "真实数据源同步失败"
    };
    return;
  }
  draft.providerStatus = {
    ...draft.providerStatus,
    active: "eastmoney-tianti-fund",
    mode: "live",
    health: "ready",
    lastRunAt: timestamp,
    lastError: null,
    sourceUrls: liveResult.fund.dataSource?.sourceUrls || []
  };
  draft.settings = {
    ...draft.settings,
    providerMode: "eastmoney"
  };
}

async function fetchStockInsight(stock) {
  const requestedDates = [...new Set(stock.fromDates || [])].sort();
  const key = `${stockInsightCacheVersion}:${stock.market}.${stock.code}:${requestedDates.join("|")}`;
  const cached = await stockInsightCache.get(key);
  if (cached) return cached;

  const payload = {
    code: stock.code,
    market: stock.market,
    name: stock.name,
    source: "eastmoney",
    updatedAt: new Date().toISOString(),
    returns: {
      day1: null,
      day3: null,
      day7: null,
      day30: null,
      quarter: null,
      year: null
    },
    disclosureReturns: {},
    concepts: [],
    ownership: {
      label: "待核验",
      detail: "暂无实控人数据",
      stateOwned: null,
      source: "eastmoney-f10"
    },
    fundamentals: null,
    latestClose: null,
    error: null
  };

  const [klinesResult, fundamentalsResult, conceptsResult, ownershipResult] = await Promise.allSettled([
    fetchStockKlines(stock),
    fetchStockFundamentals(stock),
    fetchStockConcepts(stock),
    fetchStockOwnership(stock)
  ]);

  if (klinesResult.status === "fulfilled") {
    const klines = klinesResult.value;
    if (klines.length) {
      Object.assign(payload, buildReturnPayload(klines));
      payload.disclosureReturns = buildDisclosureReturns(klines, requestedDates);
    }
  } else {
    payload.error = "行情数据暂不可用";
  }

  if (fundamentalsResult.status === "fulfilled") payload.fundamentals = fundamentalsResult.value;
  if (conceptsResult.status === "fulfilled") payload.concepts = conceptsResult.value;
  if (ownershipResult.status === "fulfilled") payload.ownership = ownershipResult.value;

  if (!payload.error) {
    await stockInsightCache.set(key, payload);
  }
  return payload;
}

async function fetchStockFundamentals(stock) {
  const secid = toEastmoneySecid(stock.market, stock.code);
  if (!secid) return null;
  try {
    return await fetchEastmoneyStockFundamentals(stock, secid);
  } catch (error) {
    return fetchTencentStockFundamentals(stock);
  }
}

async function fetchEastmoneyStockFundamentals(stock, secid) {
  const fields = [
    "f43",
    "f44",
    "f45",
    "f46",
    "f48",
    "f57",
    "f58",
    "f60",
    "f116",
    "f117",
    "f152",
    "f162",
    "f167",
    "f168",
    "f169",
    "f170"
  ].join(",");
  const params = new URLSearchParams({ secid, fields });
  const response = await fetch(`https://push2.eastmoney.com/api/qt/stock/get?${params}`, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error("quote request failed");
  const data = await response.json();
  const quote = data.data || null;
  if (!quote) throw new Error("quote response empty");
  const precision = normalizeQuoteNumber(quote.f152) ?? (stock.market === "HK" ? 3 : 2);

  return {
    source: "eastmoney-quote",
    currency: stock.market === "HK" ? "HKD" : "CNY",
    latestPrice: scaleQuotePrice(quote.f43, precision),
    open: scaleQuotePrice(quote.f46, precision),
    high: scaleQuotePrice(quote.f44, precision),
    low: scaleQuotePrice(quote.f45, precision),
    previousClose: scaleQuotePrice(quote.f60, precision),
    change: scaleQuotePrice(quote.f169, precision),
    changePct: scaleQuoteRatio(quote.f170),
    marketCap: normalizeQuoteNumber(quote.f116),
    floatMarketCap: normalizeQuoteNumber(quote.f117),
    peDynamic: scaleQuoteRatio(quote.f162, { zeroAsNull: true }),
    pb: scaleQuoteRatio(quote.f167, { zeroAsNull: true }),
    turnoverRate: scaleQuoteRatio(quote.f168),
    amount: normalizeQuoteNumber(quote.f48)
  };
}

async function fetchTencentStockFundamentals(stock) {
  const symbol = toTencentSymbol(stock.market, stock.code);
  if (!symbol) return null;
  const response = await fetch(`https://qt.gtimg.cn/q=${symbol}`, {
    headers: {
      "User-Agent": "Mozilla/5.0",
      "Referer": "https://gu.qq.com/"
    },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error("tencent quote request failed");
  const text = await response.text();
  const match = text.match(/="([^"]*)"/);
  if (!match) throw new Error("tencent quote response empty");
  const fields = match[1].split("~");
  const value = (index) => normalizeQuoteNumber(fields[index]);
  const currency = fields.find((field) => field === "CNY" || field === "HKD") || (stock.market === "HK" ? "HKD" : "CNY");
  const isHongKong = stock.market === "HK";
  const floatMarketCapYi = isHongKong ? value(44) : value(44);
  const marketCapYi = isHongKong ? value(45) : value(45);
  const peDynamic = isHongKong ? firstNumber(value(51), value(39)) : firstNumber(value(52), value(39));
  const pb = isHongKong ? firstNumber(value(59), value(47)) : value(46);
  const amount = value(37);

  return {
    source: "tencent-quote",
    currency,
    latestPrice: value(3),
    open: value(5),
    high: value(33),
    low: value(34),
    previousClose: value(4),
    change: value(31),
    changePct: value(32),
    marketCap: marketCapYi === null ? null : marketCapYi * 100_000_000,
    floatMarketCap: floatMarketCapYi === null ? null : floatMarketCapYi * 100_000_000,
    peDynamic,
    pb,
    turnoverRate: isHongKong ? null : value(38),
    amount: amount === null ? null : amount * (isHongKong ? 1 : 10_000)
  };
}

async function fetchStockKlines(stock) {
  const errors = [];
  const secid = toEastmoneySecid(stock.market, stock.code);
  if (secid) {
    try {
      return await fetchEastmoneyStockKlines(secid);
    } catch (error) {
      errors.push(error.message);
    }
  }
  if (["SH", "SZ"].includes(stock.market)) {
    try {
      return await fetchSinaStockKlines(stock);
    } catch (error) {
      errors.push(error.message);
    }
  }
  try {
    return await fetchTencentStockKlines(stock);
  } catch (error) {
    errors.push(error.message);
  }
  throw new Error(errors.filter(Boolean).join("; ") || "stock kline unavailable");
}

async function fetchEastmoneyStockKlines(secid) {
  const fields1 = "f1,f2,f3,f4,f5,f6";
  const fields2 = "f51,f52,f53,f54,f55,f56,f57,f58,f59,f60,f61";
  const params = new URLSearchParams({
    secid,
    fields1,
    fields2,
    klt: "101",
    fqt: "1",
    beg: "0",
    end: "20500101"
  });
  const response = await fetch(`https://push2his.eastmoney.com/api/qt/stock/kline/get?${params}`, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error("kline request failed");
  const data = await response.json();
  const klines = (data.data?.klines || []).map((line) => {
    const [date, open, close, high, low, volume, amount, amplitude, pctChange] = line.split(",");
    return {
      date,
      open: Number(open),
      close: Number(close),
      high: Number(high),
      low: Number(low),
      volume: Number(volume),
      amount: Number(amount),
      amplitude: Number(amplitude),
      pctChange: Number(pctChange)
    };
  }).filter((item) => Number.isFinite(item.close));
  if (!klines.length) throw new Error("kline response empty");
  return klines;
}

async function fetchSinaStockKlines(stock) {
  const symbol = toSinaSymbol(stock.market, stock.code);
  if (!symbol) throw new Error("sina kline unsupported market");
  const params = new URLSearchParams({
    symbol,
    scale: "240",
    ma: "no",
    datalen: "520"
  });
  const response = await fetch(`https://money.finance.sina.com.cn/quotes_service/api/json_v2.php/CN_MarketData.getKLineData?${params}`, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error("sina kline request failed");
  const data = await response.json();
  const klines = (Array.isArray(data) ? data : []).map((item) => ({
    date: item.day,
    open: Number(item.open),
    close: Number(item.close),
    high: Number(item.high),
    low: Number(item.low),
    volume: Number(item.volume),
    amount: null,
    amplitude: null,
    pctChange: null
  })).filter((item) => item.date && Number.isFinite(item.close));
  if (!klines.length) throw new Error("sina kline response empty");
  return klines;
}

async function fetchTencentStockKlines(stock) {
  const symbol = toTencentSymbol(stock.market, stock.code);
  if (!symbol) throw new Error("tencent kline unsupported market");
  const params = new URLSearchParams({
    param: `${symbol},day,,,520,qfq`
  });
  const response = await fetch(`https://web.ifzq.gtimg.cn/appstock/app/fqkline/get?${params}`, {
    headers: {
      "User-Agent": "Mozilla/5.0",
      "Referer": "https://gu.qq.com/"
    },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error("tencent kline request failed");
  const data = await response.json();
  const rows = data.data?.[symbol]?.qfqday || data.data?.[symbol]?.day || [];
  const klines = rows.map((item) => ({
    date: item[0],
    open: Number(item[1]),
    close: Number(item[2]),
    high: Number(item[3]),
    low: Number(item[4]),
    volume: Number(item[5]),
    amount: null,
    amplitude: null,
    pctChange: null
  })).filter((item) => item.date && Number.isFinite(item.close));
  if (!klines.length) throw new Error("tencent kline response empty");
  return klines;
}

async function fetchStockConcepts(stock) {
  const f10Code = toF10Code(stock.market, stock.code);
  if (!f10Code) return [];
  const response = await fetch(`https://emweb.securities.eastmoney.com/PC_HSF10/CoreConception/PageAjax?code=${f10Code}`, {
    headers: {
      "User-Agent": "Mozilla/5.0",
      "Referer": "https://emweb.securities.eastmoney.com/"
    },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error("concept request failed");
  const data = await response.json();
  const boards = data.ssbk || [];
  return boards
    .sort((a, b) => Number(a.BOARD_RANK || 99) - Number(b.BOARD_RANK || 99))
    .map((item) => item.BOARD_NAME)
    .filter(Boolean)
    .filter((name, index, arr) => arr.indexOf(name) === index)
    .slice(0, 14);
}

async function fetchStockOwnership(stock) {
  const f10Code = toF10Code(stock.market, stock.code);
  if (!f10Code) {
    return {
      label: "无",
      detail: "暂不支持该市场实控人数据",
      stateOwned: false,
      ownershipType: "无",
      source: "eastmoney-f10"
    };
  }

  const response = await fetch(`https://emweb.securities.eastmoney.com/PC_HSF10/ShareholderResearch/PageAjax?code=${f10Code}`, {
    headers: {
      "User-Agent": "Mozilla/5.0",
      "Referer": "https://emweb.securities.eastmoney.com/"
    },
    signal: AbortSignal.timeout(12000)
  });
  if (!response.ok) throw new Error("ownership request failed");
  const data = await response.json();
  const controllers = (data.sjkzr || []).map((item) => item.HOLDER_NAME).filter(Boolean);
  const latestController = controllers[0] || "";
  const topHolder = (data.sdltgd || data.sdgd || []).find((item) => item.HOLDER_NAME);

  if (!latestController) {
    if (topHolder?.HOLDER_NAME) {
      const holderOwnershipType = classifyOwnershipType(topHolder.HOLDER_NAME);
      return {
        label: holderOwnershipType,
        detail: `第一大股东：${topHolder.HOLDER_NAME}`,
        stateOwned: holderOwnershipType !== "无",
        ownershipType: holderOwnershipType,
        source: "eastmoney-f10"
      };
    }
    return {
      label: "无",
      detail: "暂无实控人数据",
      stateOwned: false,
      ownershipType: "无",
      source: "eastmoney-f10"
    };
  }

  const ownershipType = classifyOwnershipType(latestController);

  return {
    label: ownershipType,
    detail: `实控人：${latestController}`,
    stateOwned: ownershipType !== "无",
    ownershipType,
    source: "eastmoney-f10"
  };
}

function isStateCapitalControlled(text) {
  return classifyOwnershipType(text) !== "无";
}

function classifyOwnershipType(text) {
  const normalized = String(text || "");
  if (!normalized || /无实际控制人|无控股股东|自然人|公众公司/.test(normalized)) return "无";

  const centralKeywords = [
    "国务院国有资产监督管理委员会",
    "国务院国资委",
    "国务院",
    "中央",
    "财政部",
    "中央汇金",
    "中央企业",
    "中国投资有限责任",
    "全国社会保障基金",
    "国家能源",
    "国家电网",
    "中国烟草",
    "中国海洋石油",
    "中国石油",
    "中国石化",
    "中国移动",
    "中国联通",
    "中国电信",
    "中国中信",
    "招商局集团",
    "华润集团",
    "保利集团",
    "中国兵器",
    "中国电子",
    "中国建材"
  ];
  if (centralKeywords.some((keyword) => normalized.includes(keyword))) return "国资委";

  const localSasacKeywords = [
    "国资委",
    "国有资产监督管理委员会",
    "国有资产管理委员会",
    "国有资产经营",
    "国有资本运营",
    "国有资本投资"
  ];
  if (localSasacKeywords.some((keyword) => normalized.includes(keyword))) return "地方国资委";

  const localGovernmentKeywords = [
    "人民政府",
    "财政厅",
    "财政局",
    "地方政府"
  ];
  if (localGovernmentKeywords.some((keyword) => normalized.includes(keyword))) return "地方政府";

  return "无";
}

function buildReturnPayload(klines) {
  const latest = klines.at(-1);
  const periods = {
    day1: 1,
    day3: 3,
    day7: 7,
    day30: 30,
    quarter: 63,
    year: 250
  };
  const returns = {};
  for (const [key, days] of Object.entries(periods)) {
    returns[key] = calcReturn(klines, days);
  }
  return {
    latestClose: latest?.close ?? null,
    latestTradeDate: latest?.date ?? null,
    returns
  };
}

function calcReturn(klines, days) {
  if (klines.length < days + 1) return null;
  const latest = klines.at(-1).close;
  const previous = klines.at(-1 - days).close;
  if (!previous) return null;
  return Number((((latest - previous) / previous) * 100).toFixed(2));
}

function buildDisclosureReturns(klines, fromDates = []) {
  const latest = klines.at(-1);
  if (!latest) return {};

  return fromDates.reduce((result, fromDate) => {
    const base = klines.find((item) => item.date >= fromDate);
    if (!base || !base.close) {
      result[fromDate] = {
        fromDate,
        baseTradeDate: null,
        latestTradeDate: latest.date,
        returnPct: null,
        baseClose: null,
        latestClose: latest.close
      };
      return result;
    }
    result[fromDate] = {
      fromDate,
      baseTradeDate: base.date,
      latestTradeDate: latest.date,
      returnPct: Number((((latest.close - base.close) / base.close) * 100).toFixed(2)),
      baseClose: base.close,
      latestClose: latest.close
    };
    return result;
  }, {});
}

function normalizeQuoteNumber(value) {
  if (value === null || value === undefined || value === "-" || value === "") return null;
  const numeric = Number(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function scaleQuotePrice(value, precision) {
  const numeric = normalizeQuoteNumber(value);
  if (numeric === null) return null;
  const scale = 10 ** Math.max(0, Number(precision) || 0);
  return Number((numeric / scale).toFixed(Math.max(0, Number(precision) || 0)));
}

function scaleQuoteRatio(value, options = {}) {
  const numeric = normalizeQuoteNumber(value);
  if (numeric === null || (options.zeroAsNull && numeric === 0)) return null;
  return Number((numeric / 100).toFixed(2));
}

function firstNumber(...values) {
  return values.find((value) => value !== null && value !== undefined && !Number.isNaN(Number(value))) ?? null;
}

function toEastmoneySecid(market, code) {
  if (market === "SH") return `1.${code}`;
  if (market === "SZ") return `0.${code}`;
  if (market === "HK") return `116.${code}`;
  return "";
}

function toF10Code(market, code) {
  if (market === "SH") return `SH${code}`;
  if (market === "SZ") return `SZ${code}`;
  return "";
}

function toSinaSymbol(market, code) {
  if (market === "SH") return `sh${code}`;
  if (market === "SZ") return `sz${code}`;
  return "";
}

function toTencentSymbol(market, code) {
  if (market === "SH") return `sh${code}`;
  if (market === "SZ") return `sz${code}`;
  if (market === "HK") return `hk${code}`;
  return "";
}

function hashPassword(password = "") {
  return crypto.createHash("sha256").update(String(password)).digest("hex");
}

function publicUser(user) {
  const { passwordHash, ...safeUser } = user;
  return safeUser;
}

function getCookie(req, name) {
  const cookie = req.headers.cookie || "";
  const parts = cookie.split(";").map((part) => part.trim());
  const found = parts.find((part) => part.startsWith(`${name}=`));
  return found ? decodeURIComponent(found.slice(name.length + 1)) : "";
}

function parseDateList(value = "") {
  return String(value || "")
    .split(",")
    .map((item) => item.trim())
    .filter((item) => /^\d{4}-\d{2}-\d{2}$/.test(item))
    .slice(0, 20);
}

function setSessionCookie(res, token) {
  const secure = shouldUseSecureCookie() ? "; Secure" : "";
  res.setHeader(
    "Set-Cookie",
    `fund_session=${encodeURIComponent(token)}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${sessionTtlSeconds}${secure}`
  );
}

function clearSessionCookie(res) {
  res.setHeader("Set-Cookie", "fund_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0");
}

function shouldUseSecureCookie() {
  if (process.env.COOKIE_SECURE) return process.env.COOKIE_SECURE !== "false";
  return process.env.NODE_ENV === "production";
}

async function readJson(req) {
  const chunks = [];
  for await (const chunk of req) chunks.push(chunk);
  if (!chunks.length) return {};
  return JSON.parse(Buffer.concat(chunks).toString("utf8"));
}

function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(payload));
}

function sendText(res, status, message) {
  res.writeHead(status, { "Content-Type": "text/plain; charset=utf-8" });
  res.end(message);
}
