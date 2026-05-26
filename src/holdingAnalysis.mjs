import { disclosurePeriodLabel, disclosureReportType } from "./disclosurePeriods.mjs";

export const CHANGE_THRESHOLD = 0.05;

export const actionLabels = {
  new: "新增",
  increase: "加仓",
  decrease: "减仓",
  exit: "退出",
  unchanged: "持平"
};

export function normalizeFundCode(code) {
  return String(code || "").trim().replace(/\D/g, "").padStart(6, "0").slice(-6);
}

export function compareHoldings(currentHoldings = [], previousHoldings = [], threshold = CHANGE_THRESHOLD) {
  const currentByCode = new Map(currentHoldings.map((holding) => [holding.stockCode, holding]));
  const previousByCode = new Map(previousHoldings.map((holding) => [holding.stockCode, holding]));
  const stockCodes = new Set([...currentByCode.keys(), ...previousByCode.keys()]);

  return [...stockCodes].map((stockCode) => {
    const current = currentByCode.get(stockCode);
    const previous = previousByCode.get(stockCode);
    const base = current || previous;
    const currentWeight = current?.weight ?? 0;
    const previousWeight = previous?.weight ?? 0;
    const currentShares = current?.shares ?? 0;
    const previousShares = previous?.shares ?? 0;
    const currentMarketValue = current?.marketValue ?? 0;
    const previousMarketValue = previous?.marketValue ?? 0;
    const weightChange = round(currentWeight - previousWeight, 2);
    const marketValueChange = round(currentMarketValue - previousMarketValue, 2);
    const shareChangePct = previousShares === 0
      ? (currentShares > 0 ? 100 : 0)
      : round(((currentShares - previousShares) / previousShares) * 100, 2);

    let action = "unchanged";
    if (!previous && current) action = "new";
    else if (previous && !current) action = "exit";
    else if (weightChange > threshold) action = "increase";
    else if (weightChange < -threshold) action = "decrease";

    return {
      stockCode,
      stockName: base.stockName,
      market: base.market,
      industry: base.industry,
      action,
      actionLabel: actionLabels[action],
      currentWeight,
      previousWeight,
      weightChange,
      marketValueChange,
      currentShares,
      previousShares,
      shareChangePct,
      currentMarketValue,
      previousMarketValue,
      rank: current?.rank ?? previous?.rank ?? 99
    };
  }).sort((a, b) => {
    const actionRank = { new: 0, increase: 1, decrease: 2, exit: 3, unchanged: 4 };
    return actionRank[a.action] - actionRank[b.action] || Math.abs(b.weightChange) - Math.abs(a.weightChange);
  });
}

export function summarizeChanges(changes = []) {
  return changes.reduce((summary, change) => {
    summary.total += 1;
    summary[change.action] = (summary[change.action] || 0) + 1;
    if (change.action !== "unchanged") {
      summary.active += 1;
    }
    return summary;
  }, { total: 0, active: 0, new: 0, increase: 0, decrease: 0, exit: 0, unchanged: 0 });
}

export function buildFundAnalysis(fund, options = {}) {
  const snapshots = sortedSnapshots(fund);
  const currentIndex = selectSnapshotIndex(snapshots, options.period);
  if (currentIndex < 0) return null;
  const current = snapshots[currentIndex] || { holdings: [] };
  const previous = snapshots[currentIndex + 1] || { holdings: [] };
  const changes = compareHoldings(current.holdings, previous.holdings);
  const summary = summarizeChanges(changes);

  return {
    ...fund,
    latestSnapshot: {
      period: current.period,
      reportType: current.reportType || disclosureReportType(current.period || current.asOfDate),
      asOfDate: current.asOfDate,
      publishedAt: current.publishedAt,
      totalMarketValue: current.totalMarketValue ?? sum(current.holdings, "marketValue")
    },
    previousSnapshot: previous.period ? {
      period: previous.period,
      reportType: previous.reportType || disclosureReportType(previous.period || previous.asOfDate),
      asOfDate: previous.asOfDate,
      publishedAt: previous.publishedAt,
      totalMarketValue: previous.totalMarketValue ?? sum(previous.holdings, "marketValue")
    } : null,
    currentHoldings: current.holdings || [],
    changes,
    summary
  };
}

export function buildDashboard(store, options = {}) {
  const ownerId = options.ownerId || null;
  const trackedFunds = scopedTrackedFunds(store, ownerId);
  const trackedByCode = new Map(trackedFunds.map((item) => [item.code, item]));
  const trackedCodes = new Set(trackedByCode.keys());
  const availablePeriods = buildAvailablePeriods(store, { ownerId });
  const requestedPeriod = normalizePeriodFilter(options.period);
  const period = requestedPeriod || availablePeriods[0]?.value || "";
  const trackedCatalogFunds = store.catalog.filter((fund) => trackedCodes.has(fund.code));
  const funds = store.catalog
    .filter((fund) => trackedCodes.has(fund.code))
    .map((fund) => {
      const tracked = trackedByCode.get(fund.code);
      return buildFundAnalysis({ ...fund, tracked }, { period });
    })
    .filter(Boolean);

  const allChanges = funds.flatMap((fund) => fund.changes.map((change) => ({
    ...change,
    fundCode: fund.code,
    fundName: fund.name,
    currentPeriod: fund.latestSnapshot.period,
    currentAsOfDate: fund.latestSnapshot.asOfDate,
    previousPeriod: fund.previousSnapshot?.period || null,
    previousAsOfDate: fund.previousSnapshot?.asOfDate || null
  })));

  const stockFocus = aggregateStockFocus(allChanges);
  const metrics = funds.reduce((acc, fund) => {
    acc.disclosedFunds += 1;
    acc.holdings += fund.currentHoldings.length;
    acc.newPositions += fund.summary.new;
    acc.increased += fund.summary.increase;
    acc.decreased += fund.summary.decrease;
    acc.exited += fund.summary.exit;
    acc.activeChanges += fund.summary.active;
    acc.marketValue += fund.latestSnapshot.totalMarketValue || 0;
    return acc;
  }, {
    trackedFunds: trackedFunds.length,
    disclosedFunds: 0,
    holdings: 0,
    newPositions: 0,
    increased: 0,
    decreased: 0,
    exited: 0,
    activeChanges: 0,
    marketValue: 0,
    totalFundAum: round(sum(trackedCatalogFunds, "aum"), 2)
  });

  return {
    metrics,
    funds,
    allChanges,
    stockFocus,
    alerts: visibleAlerts(store.alerts || [], ownerId),
    users: store.users.map(({ passwordHash, ...user }) => user),
    roles: store.roles || [],
    settings: store.settings,
    providerStatus: store.providerStatus,
    filters: {
      period: period || "latest",
      periodLabel: period ? periodLabel(period, availablePeriods) : "最新披露",
      availablePeriods
    }
  };
}

export function buildAvailablePeriods(store, options = {}) {
  const trackedCodes = new Set(scopedTrackedFunds(store, options.ownerId || null).map((item) => item.code));
  const byPeriod = new Map();
  for (const fund of store.catalog || []) {
    if (!trackedCodes.has(fund.code)) continue;
    for (const snapshot of fund.snapshots || []) {
      if (!snapshot.period) continue;
      const current = byPeriod.get(snapshot.period) || {
        value: snapshot.period,
        label: disclosurePeriodLabel(snapshot.period, snapshot.reportType),
        reportType: snapshot.reportType || disclosureReportType(snapshot.period || snapshot.asOfDate),
        asOfDate: snapshot.asOfDate || "",
        funds: 0
      };
      current.funds += 1;
      if ((snapshot.asOfDate || "") > (current.asOfDate || "")) current.asOfDate = snapshot.asOfDate;
      byPeriod.set(snapshot.period, current);
    }
  }
  return [...byPeriod.values()].sort((a, b) => {
    const dateCompare = String(b.asOfDate || "").localeCompare(String(a.asOfDate || ""));
    return dateCompare || String(b.value).localeCompare(String(a.value));
  });
}

export function scopedTrackedFunds(store, ownerId = null) {
  const trackedFunds = (store.trackedFunds || []).filter((item) => item?.code);
  if (!ownerId) return trackedFunds;
  return trackedFunds.filter((item) => item.ownerId === ownerId);
}

function visibleAlerts(alerts, ownerId) {
  if (!ownerId) return alerts;
  return alerts.filter((alert) => !alert.ownerId || alert.ownerId === ownerId);
}

function aggregateStockFocus(changes) {
  const byStock = new Map();
  for (const change of changes) {
    if (change.action === "unchanged") continue;
    const item = byStock.get(change.stockCode) || {
      stockCode: change.stockCode,
      stockName: change.stockName,
      market: change.market,
      industry: change.industry,
      funds: 0,
      netWeightChange: 0,
      currentMarketValue: 0,
      netMarketValueChange: 0,
      actions: { new: 0, increase: 0, decrease: 0, exit: 0 }
    };
    item.funds += 1;
    item.netWeightChange = round(item.netWeightChange + change.weightChange, 2);
    item.currentMarketValue = round(item.currentMarketValue + change.currentMarketValue, 2);
    item.netMarketValueChange = round(item.netMarketValueChange + change.marketValueChange, 2);
    item.actions[change.action] = (item.actions[change.action] || 0) + 1;
    byStock.set(change.stockCode, item);
  }
  return [...byStock.values()].sort((a, b) => Math.abs(b.netWeightChange) - Math.abs(a.netWeightChange));
}

function sortedSnapshots(fund) {
  return [...(fund.snapshots || [])].sort((a, b) => String(b.asOfDate || "").localeCompare(String(a.asOfDate || "")));
}

function selectSnapshotIndex(snapshots, period) {
  if (!snapshots.length) return -1;
  const normalizedPeriod = normalizePeriodFilter(period);
  if (!normalizedPeriod) return 0;
  return snapshots.findIndex((snapshot) => snapshot.period === normalizedPeriod || snapshot.asOfDate === normalizedPeriod);
}

function normalizePeriodFilter(period) {
  const value = String(period || "").trim();
  if (!value || value === "latest" || value === "all") return "";
  return value;
}

function periodLabel(period, availablePeriods) {
  const found = availablePeriods.find((item) => item.value === period);
  return found ? [found.label, found.asOfDate].filter(Boolean).join(" · ") : disclosurePeriodLabel(period);
}

function sum(items, field) {
  return items.reduce((total, item) => total + Number(item[field] || 0), 0);
}

function round(value, digits = 2) {
  return Number(Number(value || 0).toFixed(digits));
}
