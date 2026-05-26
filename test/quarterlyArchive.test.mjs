import test from "node:test";
import assert from "node:assert/strict";
import {
  buildQuarterlyArchiveCandidates,
  normalizeQuarterlyArchiveOptions,
  periodFromAsOfDate,
  resolveQuarterlyArchiveTarget
} from "../src/quarterlyArchive.mjs";

test("resolves quarterly archive target from disclosure calendar", () => {
  const target = resolveQuarterlyArchiveTarget(new Date("2026-05-26T00:00:00Z"));
  assert.equal(target.period, "2026Q1");
  assert.equal(target.reportType, "一季报");
  assert.equal(target.asOfDate, "2026-03-31");
  assert.equal(periodFromAsOfDate("2026-06-30"), "2026Q2");
  assert.equal(periodFromAsOfDate("2026-09-30"), "2026Q3");
  assert.equal(periodFromAsOfDate("2026-12-31"), "2026Q4");
});

test("builds archive candidates from full fund catalog and skips completed funds", () => {
  const candidates = buildQuarterlyArchiveCandidates([
    { code: "000002", name: "基金 B" },
    { code: "000001", name: "基金 A" },
    { code: "000001", name: "基金 A 重复" },
    { code: "abc", name: "非法代码" },
    { code: "000003", name: "基金 C" }
  ], new Set(["000002"]));

  assert.deepEqual(candidates.map((item) => item.code), ["000001", "000003"]);
});

test("normalizes quarterly archive settings with env override", () => {
  const options = normalizeQuarterlyArchiveOptions({
    quarterlyArchiveEnabled: false,
    quarterlyArchiveMaxFundsPerRun: 50,
    quarterlyArchiveTopline: 10
  }, {
    QUARTERLY_ARCHIVE_ENABLED: "true",
    QUARTERLY_ARCHIVE_MAX_FUNDS_PER_RUN: "200",
    QUARTERLY_ARCHIVE_TOPLINE: "20",
    QUARTERLY_ARCHIVE_RETRY_DELAY_MS: "300"
  });

  assert.equal(options.enabled, true);
  assert.equal(options.maxFundsPerRun, 200);
  assert.equal(options.topline, 20);
  assert.equal(options.retryDelayMs, 300);
});
