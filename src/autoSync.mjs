import { disclosureReportType } from "./disclosurePeriods.mjs";

const DAY_MS = 24 * 60 * 60 * 1000;

const disclosureRules = [
  { month: 2, day: 31, quarter: 1, lagDays: 20 },
  { month: 5, day: 30, quarter: 2, lagDays: 60 },
  { month: 8, day: 30, quarter: 3, lagDays: 20 },
  { month: 11, day: 31, quarter: 4, lagDays: 31 }
];

export const defaultAutoSyncOptions = {
  enabled: true,
  intervalMinutes: 360,
  staleHours: 24,
  maxFundsPerRun: 12,
  watchWindowDays: 45
};

export function buildAutoSyncPlan(store, now = new Date(), options = {}) {
  const config = { ...defaultAutoSyncOptions, ...options };
  const expected = getExpectedDisclosure(now);
  const expectedDisclosureAsOfDate = expected?.asOfDate || null;
  const watchWindow = expected ? isInWatchWindow(now, expected, config.watchWindowDays) : false;
  const catalogByCode = new Map((store.catalog || []).map((fund) => [fund.code, fund]));
  const staleMs = Number(config.staleHours) * 60 * 60 * 1000;
  const trackedFunds = uniqueTrackedFundsByCode(store.trackedFunds || []);

  const candidates = trackedFunds.map((tracked) => {
    const fund = catalogByCode.get(tracked.code);
    const latestSnapshot = latestSnapshotOf(fund);
    const latestAsOfDate = latestSnapshot?.asOfDate || null;
    const lastSyncAt = tracked.lastSyncAt ? new Date(tracked.lastSyncAt) : null;
    const missingSnapshot = !latestAsOfDate;
    const behindDisclosure = Boolean(expectedDisclosureAsOfDate && latestAsOfDate && latestAsOfDate < expectedDisclosureAsOfDate);
    const staleInWatchWindow = Boolean(watchWindow && (!lastSyncAt || now - lastSyncAt >= staleMs));
    const due = config.enabled && (missingSnapshot || behindDisclosure || staleInWatchWindow);
    const reason = missingSnapshot ? "missing-snapshot" : behindDisclosure ? "behind-disclosure" : staleInWatchWindow ? "watch-window-stale" : "fresh";

    return {
      code: tracked.code,
      latestAsOfDate,
      lastSyncAt: tracked.lastSyncAt || null,
      due,
      reason,
      priority: reason === "missing-snapshot" ? 0 : reason === "behind-disclosure" ? 1 : reason === "watch-window-stale" ? 2 : 9
    };
  });

  const dueFunds = candidates
    .filter((item) => item.due)
    .sort((a, b) => a.priority - b.priority || String(a.lastSyncAt || "").localeCompare(String(b.lastSyncAt || "")))
    .slice(0, Number(config.maxFundsPerRun));

  return {
    enabled: Boolean(config.enabled),
    expectedDisclosurePeriod: expected?.period || null,
    expectedDisclosureReportType: expected?.reportType || null,
    expectedDisclosureAsOfDate,
    disclosureWatchWindow: watchWindow,
    dueFunds,
    dueCount: candidates.filter((item) => item.due).length,
    checkedCount: candidates.length,
    nextRunAt: computeNextRunAt(now, config.intervalMinutes).toISOString()
  };
}

function uniqueTrackedFundsByCode(trackedFunds) {
  const byCode = new Map();
  for (const tracked of trackedFunds) {
    if (!tracked?.code) continue;
    const current = byCode.get(tracked.code);
    if (!current || String(tracked.lastSyncAt || "") < String(current.lastSyncAt || "")) {
      byCode.set(tracked.code, tracked);
    }
  }
  return [...byCode.values()];
}

export function getExpectedDisclosure(now = new Date()) {
  const year = now.getUTCFullYear();
  const candidates = [];
  for (const currentYear of [year - 1, year]) {
    for (const rule of disclosureRules) {
      const asOf = new Date(Date.UTC(currentYear, rule.month, rule.day));
      const watchStart = new Date(asOf.getTime() + rule.lagDays * DAY_MS);
      if (watchStart <= now) {
        const period = `${currentYear}Q${rule.quarter}`;
        candidates.push({
          period,
          reportType: disclosureReportType(period),
          asOfDate: toDateString(asOf),
          watchStartAt: watchStart.toISOString()
        });
      }
    }
  }
  return candidates.at(-1) || null;
}

export function computeNextRunAt(now = new Date(), intervalMinutes = defaultAutoSyncOptions.intervalMinutes) {
  return new Date(now.getTime() + Number(intervalMinutes) * 60 * 1000);
}

function latestSnapshotOf(fund) {
  return [...(fund?.snapshots || [])].sort((a, b) => String(b.asOfDate || "").localeCompare(String(a.asOfDate || "")))[0] || null;
}

function isInWatchWindow(now, disclosure, watchWindowDays) {
  const startedAt = new Date(disclosure.watchStartAt);
  return now >= startedAt && now - startedAt <= Number(watchWindowDays) * DAY_MS;
}

function toDateString(date) {
  return date.toISOString().slice(0, 10);
}
