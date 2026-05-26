import { getExpectedDisclosure } from "./autoSync.mjs";
import { disclosureReportType, periodFromAsOfDate } from "./disclosurePeriods.mjs";
import {
  databaseConfigured,
  finishQuarterlyArchiveRun,
  getQuarterlyArchiveStatus,
  listQuarterlyArchiveCompletedCodes,
  recordQuarterlyArchiveFundFailure,
  recordQuarterlyArchiveFundSuccess,
  startQuarterlyArchiveRun
} from "./database.mjs";
import { fetchEastmoneyFund, fetchEastmoneyFundCatalog } from "./providers/eastmoneyProvider.mjs";

export const defaultQuarterlyArchiveOptions = {
  enabled: false,
  maxFundsPerRun: 50,
  topline: 10,
  retryDelayMs: 0
};

const FUND_INDEX_SOURCE_URL = "https://fund.eastmoney.com/js/fundcode_search.js";

export function resolveQuarterlyArchiveTarget(now = new Date()) {
  const disclosure = getExpectedDisclosure(now);
  if (!disclosure?.asOfDate) return null;
  const period = disclosure.period || periodFromAsOfDate(disclosure.asOfDate);
  return {
    period,
    reportType: disclosure.reportType || disclosureReportType(period),
    asOfDate: disclosure.asOfDate,
    watchStartAt: disclosure.watchStartAt
  };
}
export { periodFromAsOfDate } from "./disclosurePeriods.mjs";

export function normalizeQuarterlyArchiveOptions(settings = {}, env = process.env) {
  return {
    enabled: env.QUARTERLY_ARCHIVE_ENABLED
      ? env.QUARTERLY_ARCHIVE_ENABLED !== "false"
      : settings.quarterlyArchiveEnabled === true,
    maxFundsPerRun: positiveNumber(env.QUARTERLY_ARCHIVE_MAX_FUNDS_PER_RUN, settings.quarterlyArchiveMaxFundsPerRun, defaultQuarterlyArchiveOptions.maxFundsPerRun),
    topline: positiveNumber(env.QUARTERLY_ARCHIVE_TOPLINE, settings.quarterlyArchiveTopline, defaultQuarterlyArchiveOptions.topline),
    retryDelayMs: nonNegativeNumber(env.QUARTERLY_ARCHIVE_RETRY_DELAY_MS, settings.quarterlyArchiveRetryDelayMs, defaultQuarterlyArchiveOptions.retryDelayMs)
  };
}

export function buildQuarterlyArchiveCandidates(catalog = [], completedCodes = new Set()) {
  const byCode = new Map();
  for (const fund of catalog) {
    if (!/^\d{6}$/.test(String(fund.code || ""))) continue;
    if (completedCodes.has(fund.code)) continue;
    if (!byCode.has(fund.code)) byCode.set(fund.code, fund);
  }
  return [...byCode.values()].sort((a, b) => a.code.localeCompare(b.code));
}

export async function runQuarterlyArchiveCycle(options = {}) {
  const settings = options.settings || {};
  const config = {
    ...normalizeQuarterlyArchiveOptions(settings),
    ...options
  };
  const trigger = options.trigger || "manual";
  const force = options.force === true || trigger === "manual";

  if (!force && !config.enabled) {
    return { ok: true, enabled: false, synced: 0, stale: 0, failed: 0, message: "季度全量归档未开启" };
  }

  if (!databaseConfigured()) {
    return { ok: false, enabled: false, synced: 0, stale: 0, failed: 0, message: "季度全量归档需要先配置 DATABASE_URL" };
  }

  const target = options.target || resolveQuarterlyArchiveTarget(options.now || new Date());
  if (!target?.period || !target?.asOfDate) {
    return { ok: false, enabled: true, synced: 0, stale: 0, failed: 0, message: "当前日期无法推算披露季度" };
  }

  const catalog = await fetchEastmoneyFundCatalog();
  const completedCodes = await listQuarterlyArchiveCompletedCodes(target.period);
  const candidates = buildQuarterlyArchiveCandidates(catalog, completedCodes);
  const batch = candidates.slice(0, Number(config.maxFundsPerRun));
  const run = await startQuarterlyArchiveRun({
    period: target.period,
    asOfDate: target.asOfDate,
    trigger,
    totalFunds: catalog.length,
    sourceUrl: FUND_INDEX_SOURCE_URL,
    options: {
      maxFundsPerRun: Number(config.maxFundsPerRun),
      topline: Number(config.topline)
    }
  });

  if (!run.ok) return run;

  const summary = {
    ok: true,
    enabled: true,
    runId: run.runId,
    period: target.period,
    reportType: target.reportType || disclosureReportType(target.period),
    asOfDate: target.asOfDate,
    totalFunds: catalog.length,
    completedBeforeRun: completedCodes.size,
    checked: 0,
    synced: 0,
    stale: 0,
    failed: 0,
    remaining: Math.max(0, candidates.length - batch.length),
    failedItems: [],
    staleItems: []
  };

  try {
    for (const candidate of batch) {
      try {
        const fund = await fetchEastmoneyFund(candidate.code, { topline: config.topline });
        const result = await recordQuarterlyArchiveFundSuccess({
          runId: run.runId,
          period: target.period,
          asOfDate: target.asOfDate,
          fund
        });
        summary.checked += 1;
        if (result.status === "success") summary.synced += 1;
        if (result.status === "stale") {
          summary.stale += 1;
          summary.staleItems.push({ code: candidate.code, name: candidate.name, message: result.message });
        }
      } catch (error) {
        await recordQuarterlyArchiveFundFailure({
          runId: run.runId,
          period: target.period,
          fundCode: candidate.code,
          error
        });
        summary.checked += 1;
        summary.failed += 1;
        summary.failedItems.push({ code: candidate.code, name: candidate.name, message: error.message });
      }

      if (config.retryDelayMs > 0) {
        await sleep(config.retryDelayMs);
      }
    }

    const runStatus = summary.remaining > 0
      ? "partial"
      : summary.failed > 0 && summary.synced === 0 && summary.stale === 0
        ? "failed"
        : "success";
    await finishQuarterlyArchiveRun({ runId: run.runId, status: runStatus });
    summary.status = runStatus;
    summary.archiveStatus = await getQuarterlyArchiveStatus(target.period);
    return summary;
  } catch (error) {
    await finishQuarterlyArchiveRun({ runId: run.runId, status: "failed", error: error.message }).catch(() => {});
    throw error;
  }
}

function positiveNumber(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number) && number > 0) return number;
  }
  return 1;
}

function nonNegativeNumber(...values) {
  for (const value of values) {
    const number = Number(value);
    if (Number.isFinite(number) && number >= 0) return number;
  }
  return 0;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
