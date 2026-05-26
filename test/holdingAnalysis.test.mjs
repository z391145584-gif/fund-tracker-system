import test from "node:test";
import assert from "node:assert/strict";
import { compareHoldings, summarizeChanges, normalizeFundCode, buildDashboard } from "../src/holdingAnalysis.mjs";
import { createSeedStore } from "../src/sampleData.mjs";

test("normalizes fund codes to six digits", () => {
  assert.equal(normalizeFundCode("5827"), "005827");
  assert.equal(normalizeFundCode("基金 161725"), "161725");
});

test("classifies new, increased, decreased and exited holdings", () => {
  const current = [
    { stockCode: "A", stockName: "Alpha", market: "SH", industry: "Tech", weight: 4.2, shares: 120, marketValue: 1200 },
    { stockCode: "B", stockName: "Beta", market: "SZ", industry: "Bank", weight: 1.4, shares: 60, marketValue: 600 },
    { stockCode: "D", stockName: "Delta", market: "HK", industry: "Auto", weight: 2.1, shares: 20, marketValue: 300 }
  ];
  const previous = [
    { stockCode: "A", stockName: "Alpha", market: "SH", industry: "Tech", weight: 3.1, shares: 100, marketValue: 900 },
    { stockCode: "B", stockName: "Beta", market: "SZ", industry: "Bank", weight: 2.5, shares: 100, marketValue: 1000 },
    { stockCode: "C", stockName: "Gamma", market: "SH", industry: "Drug", weight: 1.2, shares: 80, marketValue: 500 }
  ];

  const changes = compareHoldings(current, previous);
  assert.equal(changes.find((item) => item.stockCode === "A").action, "increase");
  assert.equal(changes.find((item) => item.stockCode === "B").action, "decrease");
  assert.equal(changes.find((item) => item.stockCode === "C").action, "exit");
  assert.equal(changes.find((item) => item.stockCode === "D").action, "new");
  assert.equal(changes.find((item) => item.stockCode === "A").marketValueChange, 300);
  assert.equal(changes.find((item) => item.stockCode === "B").marketValueChange, -400);
  assert.equal(changes.find((item) => item.stockCode === "C").marketValueChange, -500);
  assert.equal(changes.find((item) => item.stockCode === "D").marketValueChange, 300);
  assert.deepEqual(summarizeChanges(changes), {
    total: 4,
    active: 4,
    new: 1,
    increase: 1,
    decrease: 1,
    exit: 1,
    unchanged: 0
  });
});

test("sums tracked fund asset scale into dashboard metrics", () => {
  const store = createSeedStore();
  const trackedCodes = new Set(store.trackedFunds.map((item) => item.code));
  const expectedAum = store.catalog
    .filter((fund) => trackedCodes.has(fund.code))
    .reduce((total, fund) => total + Number(fund.aum || 0), 0);

  assert.equal(buildDashboard(store).metrics.totalFundAum, Number(expectedAum.toFixed(2)));
});

test("filters dashboard analysis by disclosure period", () => {
  const store = createSeedStore();
  const dashboard = buildDashboard(store, { period: "2025Q4" });

  assert.equal(dashboard.filters.period, "2025Q4");
  assert.ok(dashboard.filters.availablePeriods.some((period) => period.value === "2026Q1" && period.label === "2026Q1 一季报"));
  assert.ok(dashboard.filters.availablePeriods.some((period) => period.value === "2025Q4" && period.label === "2025Q4 年报"));
  assert.equal(dashboard.filters.periodLabel, "2025Q4 年报 · 2025-12-31");
  assert.ok(dashboard.funds.length > 0);
  assert.ok(dashboard.funds.every((fund) => fund.latestSnapshot.period === "2025Q4"));
  assert.ok(dashboard.funds.every((fund) => fund.latestSnapshot.reportType === "年报"));
  assert.ok(dashboard.allChanges.every((change) => change.currentPeriod === "2025Q4"));
});

test("defaults dashboard analysis to latest available disclosure quarter", () => {
  const store = createSeedStore();
  const dashboard = buildDashboard(store);
  const latestPeriod = dashboard.filters.availablePeriods[0];

  assert.equal(dashboard.filters.period, latestPeriod.value);
  assert.ok(dashboard.funds.length > 0);
  assert.ok(dashboard.funds.every((fund) => fund.latestSnapshot.period === latestPeriod.value));
  assert.ok(dashboard.allChanges.every((change) => change.currentPeriod === latestPeriod.value));
});

test("keeps tracked fund count stable while period filters disclosed funds", () => {
  const store = createSeedStore();
  const latest = buildDashboard(store, { ownerId: "u_analyst" });
  const q4 = buildDashboard(store, { ownerId: "u_analyst", period: "2025Q4" });

  assert.equal(latest.metrics.trackedFunds, 2);
  assert.equal(q4.metrics.trackedFunds, 2);
  assert.equal(q4.metrics.disclosedFunds, q4.funds.length);
  assert.ok(q4.metrics.disclosedFunds <= q4.metrics.trackedFunds);
});

test("filters dashboard funds and stock signals by owner", () => {
  const store = createSeedStore();
  const analystDashboard = buildDashboard(store, { ownerId: "u_analyst" });
  const ownerDashboard = buildDashboard(store, { ownerId: "u_owner" });

  assert.deepEqual(analystDashboard.funds.map((fund) => fund.code).sort(), ["005827", "161725"]);
  assert.deepEqual(ownerDashboard.funds.map((fund) => fund.code), ["110011"]);
  assert.ok(analystDashboard.allChanges.every((change) => ["005827", "161725"].includes(change.fundCode)));
  assert.ok(ownerDashboard.allChanges.every((change) => change.fundCode === "110011"));
  assert.ok(analystDashboard.stockFocus.every((stock) => stock.funds <= analystDashboard.funds.length));
});
