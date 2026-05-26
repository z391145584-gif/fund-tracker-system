import test from "node:test";
import assert from "node:assert/strict";
import { buildAutoSyncPlan, getExpectedDisclosure } from "../src/autoSync.mjs";

test("resolves expected disclosure date from current calendar window", () => {
  assert.deepEqual(
    pickDisclosure(getExpectedDisclosure(new Date("2026-05-26T00:00:00Z"))),
    { period: "2026Q1", reportType: "一季报", asOfDate: "2026-03-31" }
  );
  assert.deepEqual(
    pickDisclosure(getExpectedDisclosure(new Date("2026-09-01T00:00:00Z"))),
    { period: "2026Q2", reportType: "中期报", asOfDate: "2026-06-30" }
  );
  assert.equal(getExpectedDisclosure(new Date("2026-11-01T00:00:00Z")).asOfDate, "2026-09-30");
  assert.deepEqual(
    pickDisclosure(getExpectedDisclosure(new Date("2027-02-05T00:00:00Z"))),
    { period: "2026Q4", reportType: "年报", asOfDate: "2026-12-31" }
  );
});

test("plans due fund sync from disclosure date and stale watch window", () => {
  const store = {
    trackedFunds: [
      { code: "000001", lastSyncAt: "2026-05-26T00:30:00.000Z" },
      { code: "000002", lastSyncAt: "2026-05-24T00:30:00.000Z" },
      { code: "000003", lastSyncAt: "2026-05-26T00:30:00.000Z" }
    ],
    catalog: [
      { code: "000001", snapshots: [{ asOfDate: "2026-03-31" }] },
      { code: "000002", snapshots: [{ asOfDate: "2026-03-31" }] },
      { code: "000003", snapshots: [{ asOfDate: "2025-12-31" }] }
    ]
  };

  const plan = buildAutoSyncPlan(store, new Date("2026-05-26T02:00:00Z"), {
    staleHours: 24,
    maxFundsPerRun: 10
  });

  assert.equal(plan.expectedDisclosureAsOfDate, "2026-03-31");
  assert.equal(plan.expectedDisclosurePeriod, "2026Q1");
  assert.equal(plan.expectedDisclosureReportType, "一季报");
  assert.equal(plan.disclosureWatchWindow, true);
  assert.deepEqual(plan.dueFunds.map((item) => [item.code, item.reason]), [
    ["000003", "behind-disclosure"],
    ["000002", "watch-window-stale"]
  ]);
});

function pickDisclosure(disclosure) {
  return {
    period: disclosure.period,
    reportType: disclosure.reportType,
    asOfDate: disclosure.asOfDate
  };
}
