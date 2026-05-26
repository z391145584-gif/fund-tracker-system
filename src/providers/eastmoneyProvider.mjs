import { disclosureFromTitle } from "../disclosurePeriods.mjs";

const FUND_INDEX_URL = "https://fund.eastmoney.com/js/fundcode_search.js";
const FUND_BASIC_URL = (code) => `https://fundf10.eastmoney.com/jbgk_${code}.html`;
const FUND_MANAGER_URL = (code) => `https://fundf10.eastmoney.com/jjjl_${code}.html`;
const FUND_PERFORMANCE_URL = (code) => `https://fund.eastmoney.com/pingzhongdata/${code}.js?v=${Date.now()}`;
const FUND_RANKING_URL = "https://fund.eastmoney.com/data/rankhandler.aspx";
const HOLDINGS_URL = "https://fundf10.eastmoney.com/FundArchivesDatas.aspx";
const REQUEST_TIMEOUT_MS = 12000;
const USER_AGENT = "Mozilla/5.0 (Macintosh; Intel Mac OS X) AppleWebKit/537.36 Chrome Safari";

const marketPrefixMap = {
  0: "SZ",
  1: "SH",
  105: "US",
  106: "US",
  116: "HK"
};

let fundIndexCache = null;

const rankingPeriodMap = {
  month: { label: "近一月", sort: "1yzf", fieldIndex: 8, days: 31 },
  quarter: { label: "近三月", sort: "3yzf", fieldIndex: 9, days: 92 },
  halfYear: { label: "近六月", sort: "6yzf", fieldIndex: 10, days: 183 },
  year: { label: "近一年", sort: "1nzf", fieldIndex: 11, days: 365 },
  thisYear: { label: "今年以来", sort: "jnzf", fieldIndex: 14, days: 365 },
  sinceInception: { label: "成立以来", sort: "lnzf", fieldIndex: 15, days: 3650 }
};

export const fundSectorOptions = [
  { key: "technology", label: "科技", keywords: ["科技", "半导体", "芯片", "通信", "计算机", "软件", "人工智能", "互联网", "数字", "TMT", "电子"] },
  { key: "newEnergy", label: "新能源", keywords: ["新能源", "电池", "光伏", "储能", "电力设备", "智能汽车", "汽车"] },
  { key: "healthcare", label: "医药", keywords: ["医药", "医疗", "生物", "创新药", "健康"] },
  { key: "consumer", label: "消费", keywords: ["消费", "食品", "饮料", "白酒", "家电", "农业"] },
  { key: "finance", label: "金融", keywords: ["金融", "银行", "证券", "保险", "非银"] },
  { key: "advancedManufacturing", label: "高端制造", keywords: ["制造", "工业", "军工", "机械", "机器人", "装备", "材料"] },
  { key: "hongKong", label: "港股", keywords: ["港股", "沪港深", "香港", "QDII", "全球"] }
];

export const fundIndustryOptions = [
  { key: "semiconductor", label: "半导体", keywords: ["半导体", "芯片", "集成电路", "国产替代"] },
  { key: "communication", label: "通信", keywords: ["通信", "5G", "光通信", "光模块", "CPO"] },
  { key: "computer", label: "计算机", keywords: ["计算机", "软件", "信创", "云计算", "数据"] },
  { key: "electronics", label: "电子", keywords: ["电子", "消费电子", "元件", "PCB"] },
  { key: "powerEquipment", label: "电力设备", keywords: ["电力设备", "新能源车", "锂电", "电池", "光伏", "储能"] },
  { key: "pharmaBio", label: "医药生物", keywords: ["医药", "生物", "创新药", "CXO", "医疗器械"] },
  { key: "consumer", label: "消费", keywords: ["消费", "食品", "饮料", "白酒", "家电"] },
  { key: "nonBankFinance", label: "非银金融", keywords: ["非银", "证券", "保险", "券商"] },
  { key: "bank", label: "银行", keywords: ["银行", "金融"] },
  { key: "military", label: "国防军工", keywords: ["军工", "国防", "航空", "航天"] },
  { key: "machinery", label: "机械设备", keywords: ["机械", "设备", "机器人", "自动化"] },
  { key: "materials", label: "新材料", keywords: ["材料", "新材料", "有色", "化工"] }
];

export const fundConceptOptions = [
  { key: "ai", label: "人工智能", keywords: ["人工智能", "AI", "智能", "大模型"] },
  { key: "aiCompute", label: "AI算力", keywords: ["算力", "服务器", "数据中心", "光模块", "CPO"] },
  { key: "robotics", label: "机器人", keywords: ["机器人", "自动化", "智能制造"] },
  { key: "lowAltitude", label: "低空经济", keywords: ["低空", "无人机", "航空"] },
  { key: "chipLocalization", label: "芯片国产替代", keywords: ["芯片", "半导体", "集成电路", "国产替代"] },
  { key: "solidBattery", label: "固态电池", keywords: ["固态电池", "锂电", "电池"] },
  { key: "energyStorage", label: "储能", keywords: ["储能", "电池", "新能源"] },
  { key: "photovoltaic", label: "光伏", keywords: ["光伏", "太阳能", "新能源"] },
  { key: "innovativeDrug", label: "创新药", keywords: ["创新药", "医药", "生物医药"] },
  { key: "cxo", label: "CXO", keywords: ["CXO", "医药外包", "CRO", "CDMO"] },
  { key: "stateOwnedReform", label: "国企改革", keywords: ["国企改革", "央企", "国企", "中特估"] },
  { key: "dividend", label: "红利低波", keywords: ["红利", "低波", "价值", "高股息"] },
  { key: "hShares", label: "沪港深", keywords: ["沪港深", "港股通", "港股", "香港"] },
  { key: "qdii", label: "QDII", keywords: ["QDII", "全球", "海外", "美股"] }
];

export class EastmoneyProviderError extends Error {
  constructor(message, details = {}) {
    super(message);
    this.name = "EastmoneyProviderError";
    this.details = details;
  }
}

export async function fetchEastmoneyFund(code, options = {}) {
  const fundCode = normalizeFundCode(code);
  const [catalogMeta, basicMeta, holdings] = await Promise.all([
    fetchFundCatalogItem(fundCode).catch(() => null),
    fetchFundBasicMeta(fundCode).catch(() => null),
    fetchFundHoldings(fundCode, options)
  ]);

  if (!holdings.snapshots.length) {
    throw new EastmoneyProviderError("真实数据源暂未返回可解析的持仓快照", { code: fundCode });
  }

  const fundName = basicMeta?.name || holdings.fundName || catalogMeta?.name || `基金 ${fundCode}`;
  const fetchedAt = new Date().toISOString();

  return {
    code: fundCode,
    name: fundName,
    company: basicMeta?.company || "天天基金",
    manager: basicMeta?.manager || "未披露",
    type: basicMeta?.type || catalogMeta?.type || "基金",
    riskLevel: basicMeta?.riskLevel || "未评级",
    inceptionDate: basicMeta?.inceptionDate || "",
    aum: basicMeta?.aum ?? null,
    snapshots: holdings.snapshots,
    dataSource: {
      provider: "eastmoney-tianti-fund",
      providerName: "天天基金/东方财富",
      mode: "live",
      fetchedAt,
      sourceUrls: holdings.sourceUrls,
      disclosureNote: "基金持仓为定期报告披露数据，存在披露滞后。"
    }
  };
}

export async function fetchFundHoldings(code, options = {}) {
  const fundCode = normalizeFundCode(code);
  const topline = Number(options.topline || 10);
  const currentUrl = buildHoldingsUrl(fundCode, topline);
  const currentPayload = await requestText(currentUrl, {
    Referer: `https://fundf10.eastmoney.com/jjcc_${fundCode}.html`
  });
  const current = parseFundHoldingsPayload(currentPayload, currentUrl);
  const years = current.years || [];
  const previousYear = years.find((year) => Number(year) < Number(current.currentYear));
  const sourceUrls = [currentUrl];
  let snapshots = current.snapshots;
  let fundName = current.fundName;

  if (previousYear) {
    const previousUrl = buildHoldingsUrl(fundCode, topline, previousYear);
    sourceUrls.push(previousUrl);
    const previousPayload = await requestText(previousUrl, {
      Referer: `https://fundf10.eastmoney.com/jjcc_${fundCode}.html`
    });
    const previous = parseFundHoldingsPayload(previousPayload, previousUrl);
    snapshots = mergeSnapshots(snapshots, previous.snapshots);
    fundName ||= previous.fundName;
  }

  return {
    fundName,
    sourceUrls,
    snapshots: snapshots
      .filter((snapshot) => snapshot.holdings.length)
      .sort((a, b) => b.asOfDate.localeCompare(a.asOfDate))
      .slice(0, 8)
  };
}

export async function fetchFundCatalogItem(code) {
  const fundCode = normalizeFundCode(code);
  if (!fundIndexCache) {
    const text = await requestText(FUND_INDEX_URL, {
      Referer: "https://fund.eastmoney.com/"
    });
    fundIndexCache = parseFundCodeIndex(text);
  }
  const row = fundIndexCache.find((item) => item[0] === fundCode);
  if (!row) return null;
  return normalizeFundCatalogRow(row);
}

export async function fetchEastmoneyFundCatalog() {
  if (!fundIndexCache) {
    const text = await requestText(FUND_INDEX_URL, {
      Referer: "https://fund.eastmoney.com/"
    });
    fundIndexCache = parseFundCodeIndex(text);
  }
  return fundIndexCache.map(normalizeFundCatalogRow).filter((item) => item.code && item.name);
}

export async function fetchFundBasicMeta(code) {
  const fundCode = normalizeFundCode(code);
  const url = FUND_BASIC_URL(fundCode);
  const html = await requestText(url, {
    Referer: `https://fund.eastmoney.com/${fundCode}.html`
  });
  return parseFundBasicMeta(html, fundCode);
}

export async function fetchEastmoneyFundPerformance(code) {
  const fundCode = normalizeFundCode(code);
  const sourceUrl = FUND_PERFORMANCE_URL(fundCode);
  const payload = await requestText(sourceUrl, {
    Referer: `https://fund.eastmoney.com/${fundCode}.html`
  });
  return {
    ...parseFundPerformancePayload(payload, fundCode),
    sourceUrl
  };
}

export async function fetchEastmoneyFundProfile(code) {
  const fundCode = normalizeFundCode(code);
  const basicUrl = FUND_BASIC_URL(fundCode);
  const managerUrl = FUND_MANAGER_URL(fundCode);
  const [basicHtml, managerHtml] = await Promise.all([
    requestText(basicUrl, { Referer: `https://fund.eastmoney.com/${fundCode}.html` }),
    requestText(managerUrl, { Referer: `https://fund.eastmoney.com/${fundCode}.html` })
  ]);
  const basic = parseFundProfileBasic(basicHtml, fundCode);
  const managerProfile = parseFundManagerProfile(managerHtml, fundCode);
  return {
    code: fundCode,
    name: basic.shortName || basic.name || `基金 ${fundCode}`,
    source: "eastmoney-fund-f10",
    updatedAt: new Date().toISOString(),
    sourceUrls: [basicUrl, managerUrl],
    basic,
    strategy: parseFundStrategySections(basicHtml),
    managers: managerProfile.managers,
    managerChanges: managerProfile.managerChanges
  };
}

export async function fetchEastmoneyFundRanking(options = {}) {
  const period = normalizeRankingPeriod(options.period);
  const sourceUrl = buildFundRankingUrl({
    period,
    pageSize: Number(options.limit || 300),
    now: options.now || new Date()
  });
  const payload = await requestText(sourceUrl, {
    Referer: "https://fund.eastmoney.com/data/fundranking.html"
  });
  return {
    period,
    periodLabel: rankingPeriodMap[period].label,
    sourceUrl,
    funds: filterRankingFunds(parseFundRankingPayload(payload, { period }), options)
  };
}

export function parseFundRankingPayload(payload, options = {}) {
  const period = normalizeRankingPeriod(options.period);
  const fieldIndex = rankingPeriodMap[period].fieldIndex;
  const normalized = String(payload || "").replace(/^\uFEFF/, "");
  const datas = normalized.match(/datas\s*:\s*\[([\s\S]*?)\]\s*,\s*allRecords/)?.[1];
  if (!datas) {
    throw new EastmoneyProviderError("基金排行榜格式已变化");
  }

  return [...datas.matchAll(/"((?:\\.|[^"\\])*)"/g)]
    .map((match) => decodeJsString(match[1]).split(","))
    .map((row) => ({
      code: normalizeFundCode(row[0]),
      name: cleanText(row[1]),
      type: cleanText(row[2]),
      netValueDate: cleanText(row[3]),
      returnPct: parseRankingNumber(row[fieldIndex]),
      returns: {
        month: parseRankingNumber(row[8]),
        quarter: parseRankingNumber(row[9]),
        halfYear: parseRankingNumber(row[10]),
        year: parseRankingNumber(row[11]),
        thisYear: parseRankingNumber(row[14]),
        sinceInception: parseRankingNumber(row[15])
      }
    }))
    .filter((item) => /^\d{6}$/.test(item.code) && item.name);
}

export function parseFundCodeIndex(text) {
  const match = text.replace(/^\uFEFF/, "").match(/var\s+r\s*=\s*(\[[\s\S]*\]);?\s*$/);
  if (!match) {
    throw new EastmoneyProviderError("基金代码目录格式已变化");
  }
  return JSON.parse(match[1]);
}

function normalizeFundCatalogRow(row = []) {
  return {
    code: normalizeFundCode(row[0]),
    shortName: cleanText(row[1] || ""),
    name: cleanText(row[2] || ""),
    type: cleanText(row[3] || ""),
    pinyin: cleanText(row[4] || "")
  };
}

export function parseFundBasicMeta(html, code = "") {
  const titleMatch = html.match(/<title>([^(<_]+)(?:\(|_)/);
  const company = extractTableCell(html, "基金管理人");
  const manager = extractTableCell(html, "基金经理人") || extractInlineValue(html, "基金经理");
  const type = extractTableCell(html, "基金类型");
  const inceptionText = extractTableCell(html, "成立日期/规模") || extractInlineValue(html, "成立日期");
  const aumText = extractTableCell(html, "净资产规模");
  const aumMatch = aumText.match(/([\d.]+)\s*亿元/);

  return {
    code: normalizeFundCode(code),
    name: cleanText(titleMatch?.[1] || ""),
    company: cleanText(company),
    manager: cleanText(manager),
    type: cleanText(type),
    inceptionDate: normalizeChineseDate(inceptionText),
    aum: aumMatch ? Number(aumMatch[1]) : null
  };
}

export function parseFundPerformancePayload(payload, code = "") {
  const trend = parseNetWorthTrend(payload);
  const latest = trend.at(-1) || null;
  return {
    code: normalizeFundCode(code || extractVarString(payload, "fS_code")),
    name: extractVarString(payload, "fS_name"),
    source: "eastmoney-pingzhongdata",
    updatedAt: new Date().toISOString(),
    latestDate: latest?.date || null,
    latestNav: latest?.nav ?? null,
    returns: buildFundPerformanceReturns(trend)
  };
}

export function buildFundPerformanceReturns(trend = []) {
  return {
    day1: calcFundReturn(trend, { previousPoints: 1 }),
    day3: calcFundReturn(trend, { calendarDays: 3 }),
    day7: calcFundReturn(trend, { calendarDays: 7 }),
    day30: calcFundReturn(trend, { calendarDays: 30 }),
    quarter: calcFundReturn(trend, { calendarDays: 90 }),
    year: calcFundReturn(trend, { calendarDays: 365 })
  };
}

export function parseFundProfileBasic(html, code = "") {
  const fundCode = normalizeFundCode(code);
  const titleMatch = html.match(/<title>([^(<_]+)(?:\(|_)/);
  const pairs = extractTablePairs(html.match(/<table class="info[\s\S]*?<\/table>/)?.[0] || html);
  const inceptionScaleText = pairs.get("成立日期/规模") || "";
  const aum = parseAmountWithDate(pairs.get("净资产规模"));
  const shares = parseShareScaleWithDate(pairs.get("份额规模"));
  const managerCell = pairs.get("_html:基金经理人") || pairs.get("基金经理人") || "";

  return {
    code: fundCode,
    name: cleanText(titleMatch?.[1] || pairs.get("基金简称") || ""),
    fullName: pairs.get("基金全称") || "",
    shortName: pairs.get("基金简称") || cleanText(titleMatch?.[1] || ""),
    type: pairs.get("基金类型") || "",
    issueDate: normalizeChineseDate(pairs.get("发行日期") || ""),
    inceptionDate: normalizeChineseDate(inceptionScaleText),
    inceptionScale: parseShareScale(inceptionScaleText),
    aum: aum.amount,
    aumDate: aum.asOfDate,
    shareScale: shares.amount,
    shareScaleDate: shares.asOfDate,
    company: pairs.get("基金管理人") || "",
    custodian: pairs.get("基金托管人") || "",
    managers: extractLinks(managerCell).map((item) => item.text).filter(Boolean),
    dividend: pairs.get("成立来分红") || "",
    fees: {
      management: pairs.get("管理费率") || "",
      custody: pairs.get("托管费率") || "",
      salesService: pairs.get("销售服务费率") || "",
      subscription: pairs.get("最高认购费率") || "",
      purchase: pairs.get("最高申购费率") || "",
      redemption: pairs.get("最高赎回费率") || ""
    },
    benchmark: pairs.get("业绩比较基准") || "",
    trackingTarget: pairs.get("跟踪标的") || ""
  };
}

export function parseFundStrategySections(html) {
  return {
    objective: extractBoxSection(html, "投资目标"),
    philosophy: extractBoxSection(html, "投资理念"),
    scope: extractBoxSection(html, "投资范围"),
    strategy: extractBoxSection(html, "投资策略"),
    dividendPolicy: extractBoxSection(html, "收益分配原则") || extractBoxSection(html, "分红政策"),
    riskReturn: extractBoxSection(html, "风险收益特征")
  };
}

export function parseFundManagerProfile(html, fundCode = "") {
  const code = normalizeFundCode(fundCode);
  return {
    managerChanges: parseManagerChanges(html),
    managers: parseCurrentManagerIntros(html, code)
  };
}

export function parseFundHoldingsPayload(payload, sourceUrl = "") {
  const normalized = payload.replace(/^\uFEFF/, "");
  const contentMatch = normalized.match(/content:"([\s\S]*?)",arryear:/);
  if (!contentMatch) {
    throw new EastmoneyProviderError("持仓明细格式已变化", { sourceUrl });
  }

  const html = decodeJsString(contentMatch[1]);
  const years = (normalized.match(/arryear:\[([^\]]*)\]/)?.[1] || "")
    .split(",")
    .map((item) => Number(item.trim()))
    .filter(Boolean);
  const currentYear = Number(normalized.match(/curyear:(\d{4})/)?.[1] || years[0] || 0);
  const sections = html.split("<div class='box'>").slice(1).map((section) => `<div class='box'>${section}`);
  const snapshots = [];
  let fundName = "";

  for (const section of sections) {
    if (!section.includes("股票投资明细")) continue;
    const titleMatch = section.match(/<a[^>]*title='([^']+)'[^>]*>[\s\S]*?<\/a>&nbsp;&nbsp;([^<]*股票投资明细)/);
    const asOfDate = section.match(/截止至：<font[^>]*>(\d{4}-\d{2}-\d{2})<\/font>/)?.[1];
    const tbody = section.match(/<tbody>([\s\S]*?)<\/tbody>/)?.[1];
    const disclosure = disclosureFromTitle(titleMatch?.[2]);
    if (!titleMatch || !disclosure || !asOfDate || !tbody) continue;

    fundName ||= cleanText(titleMatch[1]);
    const holdings = [...tbody.matchAll(/<tr>([\s\S]*?)<\/tr>/g)]
      .map((rowMatch) => parseHoldingRow(rowMatch[1]))
      .filter(Boolean);

    snapshots.push({
      period: disclosure.period,
      reportType: disclosure.reportType,
      asOfDate,
      publishedAt: null,
      sourceUrl,
      totalMarketValue: round(holdings.reduce((sum, item) => sum + item.marketValue, 0), 2),
      holdings
    });
  }

  return { fundName, years, currentYear, snapshots };
}

function parseHoldingRow(rowHtml) {
  const cells = [...rowHtml.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((match) => match[1]);
  if (cells.length < 6) return null;

  const rank = parseNumber(cells[0]);
  const stockCode = cleanText(cells[1]);
  const stockName = cleanText(cells[2]);
  const marketPrefix = cells[1].match(/unify\/r\/(\d+)\./)?.[1];
  const tail = cells.slice(-3);

  if (!rank || !stockCode || !stockName) return null;

  return {
    rank,
    stockCode,
    stockName,
    market: marketPrefixMap[marketPrefix] || "CN",
    industry: "未分类",
    weight: parseNumber(tail[0]),
    shares: parseNumber(tail[1]),
    marketValue: parseNumber(tail[2])
  };
}

function parseNetWorthTrend(payload) {
  const json = extractJsonAssignment(payload, "Data_netWorthTrend", "[");
  if (!json) return [];
  return JSON.parse(json)
    .map((item) => ({
      date: formatTimestampDate(item.x),
      timestamp: Number(item.x),
      nav: Number(item.y),
      dailyReturn: Number(item.equityReturn)
    }))
    .filter((item) => item.date && Number.isFinite(item.timestamp) && Number.isFinite(item.nav))
    .sort((a, b) => a.timestamp - b.timestamp);
}

function calcFundReturn(trend, options = {}) {
  const latest = trend.at(-1);
  if (!latest) return null;

  let base = null;
  if (options.previousPoints) {
    base = trend.at(-1 - options.previousPoints);
  } else if (options.calendarDays) {
    const target = latest.timestamp - options.calendarDays * 86400000;
    base = findLastByTimestamp(trend, target);
  }

  if (!base || !base.nav) return null;
  return Number((((latest.nav - base.nav) / base.nav) * 100).toFixed(2));
}

function findLastByTimestamp(items, timestamp) {
  for (let index = items.length - 1; index >= 0; index -= 1) {
    if (items[index].timestamp <= timestamp) return items[index];
  }
  return null;
}

function extractJsonAssignment(text, variable, opener) {
  const pattern = new RegExp(`var\\s+${escapeRegExp(variable)}\\s*=\\s*`);
  const match = String(text || "").match(pattern);
  if (!match) return "";
  const start = (match.index || 0) + match[0].length;
  const openIndex = text.indexOf(opener, start);
  if (openIndex < 0) return "";
  const closer = opener === "[" ? "]" : "}";
  let depth = 0;
  let inString = false;
  let escapeNext = false;

  for (let index = openIndex; index < text.length; index += 1) {
    const char = text[index];
    if (escapeNext) {
      escapeNext = false;
      continue;
    }
    if (char === "\\") {
      escapeNext = true;
      continue;
    }
    if (char === "\"") {
      inString = !inString;
      continue;
    }
    if (inString) continue;
    if (char === opener) depth += 1;
    if (char === closer) depth -= 1;
    if (depth === 0) return text.slice(openIndex, index + 1);
  }
  return "";
}

function extractVarString(text, variable) {
  const pattern = new RegExp(`var\\s+${escapeRegExp(variable)}\\s*=\\s*"([^"]*)"`);
  return cleanText(String(text || "").match(pattern)?.[1] || "");
}

function formatTimestampDate(value) {
  const date = new Date(Number(value));
  if (Number.isNaN(date.getTime())) return "";
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function parseManagerChanges(html) {
  const section = extractSectionAfterLabel(html, "基金经理变动一览");
  const table = section.match(/<table[^>]*class="[^"]*jloff[^"]*"[\s\S]*?<\/table>/)?.[0] || "";
  return parseTableRows(table).map((cells) => {
    const managers = extractLinks(cells[2]?.raw || "").map((item) => ({
      name: item.text,
      id: extractManagerId(item.href),
      url: normalizeUrl(item.href)
    }));
    return {
      startDate: cleanText(cells[0]?.raw || ""),
      endDate: cleanText(cells[1]?.raw || ""),
      managers,
      tenure: cleanText(cells[3]?.raw || ""),
      returnPct: parsePercent(cells[4]?.raw || "")
    };
  }).filter((item) => item.startDate && item.managers.length);
}

function parseCurrentManagerIntros(html, fundCode) {
  const chunks = html.split('<div class="jl_intro">').slice(1);
  return chunks.map((chunk) => {
    const [introHtml, officeRest = ""] = chunk.split('<div class="jl_office">');
    const nameLink = extractLinks(introHtml).find((item) => /manager\//.test(item.href || ""));
    const avatar = introHtml.match(/<img[^>]*src="([^"]+)"/)?.[1] || "";
    const startDate = cleanText(introHtml.match(/上任日期：<\/strong>\s*([^<]+)/)?.[1] || "");
    const paragraphs = [...introHtml.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/g)]
      .map((match) => cleanText(match[1]))
      .filter(Boolean);
    const bio = paragraphs.find((text) => !/^姓名：/.test(text) && !/^上任日期：/.test(text)) || "";
    const officeRows = parseManagerOfficeRows(officeRest);
    const currentFund = officeRows.find((row) => row.code === fundCode) || null;
    const returns = officeRows.map((row) => row.returnPct).filter((value) => Number.isFinite(value));

    return {
      name: nameLink?.text || cleanText(introHtml.match(/姓名：<\/strong>([\s\S]*?)<\/p>/)?.[1] || ""),
      id: extractManagerId(nameLink?.href || ""),
      url: normalizeUrl(nameLink?.href || ""),
      avatar: normalizeUrl(avatar),
      startDate,
      bio,
      officeFunds: officeRows.slice(0, 12),
      stats: {
        totalFunds: officeRows.length,
        currentFunds: officeRows.filter((row) => row.endDate === "至今").length,
        bestReturnPct: returns.length ? Math.max(...returns) : null,
        currentFundReturnPct: currentFund?.returnPct ?? null,
        currentFundPeerAvgPct: currentFund?.peerAvgPct ?? null,
        currentFundPeerRank: currentFund?.peerRank || ""
      }
    };
  }).filter((item) => item.name);
}

function parseManagerOfficeRows(html) {
  const table = html.match(/<table[^>]*class="[^"]*jloff[^"]*"[\s\S]*?<\/table>/)?.[0] || "";
  return parseTableRows(table).map((cells) => ({
    code: cleanText(cells[0]?.raw || ""),
    name: cleanText(cells[1]?.raw || ""),
    type: cleanText(cells[2]?.raw || ""),
    startDate: cleanText(cells[3]?.raw || ""),
    endDate: cleanText(cells[4]?.raw || ""),
    tenure: cleanText(cells[5]?.raw || ""),
    returnPct: parsePercent(cells[6]?.raw || ""),
    peerAvgPct: parsePercent(cells[7]?.raw || ""),
    peerRank: cleanText(cells[8]?.raw || "")
  })).filter((item) => item.code && item.name);
}

function parseTableRows(tableHtml) {
  const body = tableHtml.match(/<tbody[^>]*>([\s\S]*?)<\/tbody>/)?.[1] || tableHtml;
  return [...body.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/g)].map((rowMatch) => {
    return [...rowMatch[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((cellMatch) => ({
      raw: cellMatch[1],
      text: cleanText(cellMatch[1])
    }));
  }).filter((cells) => cells.length);
}

function extractTablePairs(tableHtml) {
  const pairs = new Map();
  const pattern = /<th[^>]*>([\s\S]*?)<\/th>\s*<td[^>]*>([\s\S]*?)(?=<th[^>]*>|<\/tr>)/g;
  for (const match of tableHtml.matchAll(pattern)) {
    const key = cleanText(match[1]);
    const raw = match[2].replace(/<\/td>\s*$/i, "");
    if (!key) continue;
    pairs.set(key, cleanText(raw));
    pairs.set(`_html:${key}`, raw);
  }
  return pairs;
}

function extractBoxSection(html, label) {
  const heading = [...html.matchAll(/<h4[^>]*>[\s\S]*?<\/h4>/g)]
    .find((match) => cleanText(match[0]).includes(label));
  if (!heading) return "";
  const section = html.slice((heading.index || 0) + heading[0].length, (heading.index || 0) + heading[0].length + 12000);
  const paragraph = section.match(/<p[^>]*>([\s\S]*?)<\/p>/)?.[1] || "";
  return cleanText(paragraph);
}

function extractSectionAfterLabel(html, label) {
  const index = html.indexOf(label);
  if (index < 0) return "";
  return html.slice(index, index + 12000);
}

function extractLinks(html = "") {
  return [...String(html).matchAll(/<a[^>]*href=['"]?([^'">\s]+)['"]?[^>]*>([\s\S]*?)<\/a>/g)].map((match) => ({
    href: match[1],
    text: cleanText(match[2])
  })).filter((item) => item.text);
}

function normalizeUrl(value = "") {
  if (!value) return "";
  if (value.startsWith("//")) return `https:${value}`;
  if (value.startsWith("http://")) return value.replace(/^http:\/\//, "https://");
  return value;
}

function extractManagerId(value = "") {
  return String(value).match(/manager\/(\d+)/)?.[1] || "";
}

function parseAmountWithDate(value = "") {
  const text = cleanText(value);
  return {
    amount: Number(text.match(/([\d.]+)\s*亿元/)?.[1] || "") || null,
    asOfDate: normalizeChineseDate(text.match(/截止至[:：]\s*([\d年月-]+)/)?.[1] || "")
  };
}

function parseShareScaleWithDate(value = "") {
  const text = cleanText(value);
  return {
    amount: parseShareScale(text),
    asOfDate: normalizeChineseDate(text.match(/截止至[:：]\s*([\d年月-]+)/)?.[1] || "")
  };
}

function parseShareScale(value = "") {
  const text = cleanText(value);
  const match = text.match(/([\d.]+)\s*亿份/);
  return match ? Number(match[1]) : null;
}

function parsePercent(value = "") {
  const text = cleanText(value).replace(/,/g, "");
  const match = text.match(/[-+]?\d+(?:\.\d+)?(?=%)/);
  return match ? Number(match[0]) : null;
}

async function requestText(url, headers = {}) {
  const response = await fetch(url, {
    headers: {
      "Accept": "*/*",
      "User-Agent": USER_AGENT,
      ...headers
    },
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
  });

  if (!response.ok) {
    throw new EastmoneyProviderError(`数据源请求失败：HTTP ${response.status}`, { url });
  }
  const text = await response.text();
  if (!text.trim()) {
    throw new EastmoneyProviderError("数据源返回为空", { url });
  }
  return text;
}

function buildHoldingsUrl(code, topline, year = "") {
  const params = new URLSearchParams({
    type: "jjcc",
    code,
    topline: String(topline),
    year: year ? String(year) : "",
    month: "",
    rt: String(Date.now())
  });
  return `${HOLDINGS_URL}?${params.toString()}`;
}

function buildFundRankingUrl({ period, pageSize, now }) {
  const config = rankingPeriodMap[period] || rankingPeriodMap.year;
  const end = toDateString(now);
  const start = toDateString(new Date(now.getTime() - config.days * 24 * 60 * 60 * 1000));
  const params = new URLSearchParams({
    op: "ph",
    dt: "kf",
    ft: "all",
    rs: "",
    gs: "0",
    sc: config.sort,
    st: "desc",
    sd: start,
    ed: end,
    qdii: "",
    tabSubtype: ",,,,,",
    pi: "1",
    pn: String(Math.max(1, Math.min(Number(pageSize) || 300, 1000))),
    dx: "1",
    v: String(Date.now())
  });
  return `${FUND_RANKING_URL}?${params.toString()}`;
}

export function filterRankingFunds(funds, options = {}) {
  const minReturnPct = Number(options.minReturnPct);
  const filters = normalizeDiscoveryFilters(options);
  return funds
    .filter((fund) => !Number.isFinite(minReturnPct) || (Number.isFinite(fund.returnPct) && fund.returnPct >= minReturnPct))
    .map((fund) => {
      const matchedSectors = matchFundOptions(fund, fundSectorOptions, filters.sectors);
      const matchedIndustries = matchFundOptions(fund, fundIndustryOptions, filters.industries);
      const matchedConcepts = matchFundOptions(fund, fundConceptOptions, filters.concepts);
      return {
        ...fund,
        matchedSectors,
        matchedIndustries,
        matchedConcepts,
        matchedTags: [...matchedSectors, ...matchedIndustries, ...matchedConcepts]
      };
    })
    .filter((fund) => discoveryFilterMatches(fund, filters))
    .slice(0, Math.max(1, Number(options.limit || 300)));
}

function discoveryFilterMatches(fund, filters) {
  if (filters.sectors.length && !fund.matchedSectors.length) return false;
  if (filters.industries.length && !fund.matchedIndustries.length) return false;
  if (filters.concepts.length && !fund.matchedConcepts.length) return false;
  return true;
}

function matchFundOptions(fund, options, selectedKeys) {
  if (!selectedKeys.length) return [];
  const text = `${fund.name} ${fund.type}`.toLowerCase();
  return options
    .filter((item) => selectedKeys.includes(item.key))
    .filter((item) => item.keywords.some((keyword) => text.includes(keyword.toLowerCase())))
    .map((item) => item.label);
}

function normalizeDiscoveryFilters(options = {}) {
  return {
    sectors: normalizeOptionKeys(options.sectors, fundSectorOptions),
    industries: normalizeOptionKeys(options.industries, fundIndustryOptions),
    concepts: normalizeOptionKeys(options.concepts, fundConceptOptions)
  };
}

function normalizeOptionKeys(value = [], options = []) {
  const values = Array.isArray(value) ? value : String(value || "").split(",");
  const allowed = new Set(options.map((item) => item.key));
  return [...new Set(values.map((item) => String(item).trim()).filter((item) => allowed.has(item)))];
}

function normalizeRankingPeriod(value = "year") {
  return rankingPeriodMap[value] ? value : "year";
}

function mergeSnapshots(...groups) {
  const byDate = new Map();
  for (const snapshot of groups.flat()) {
    if (!byDate.has(snapshot.asOfDate)) {
      byDate.set(snapshot.asOfDate, snapshot);
    }
  }
  return [...byDate.values()];
}

function extractTableCell(html, label) {
  const pattern = new RegExp(`<th>\\s*${escapeRegExp(label)}\\s*<\\/th>\\s*<td[^>]*>([\\s\\S]*?)<\\/td>`);
  return cleanText(html.match(pattern)?.[1] || "");
}

function extractInlineValue(html, label) {
  const pattern = new RegExp(`${escapeRegExp(label)}[:：]\\s*(?:&nbsp;)*([\\s\\S]{0,220}?)(?:<\\/label>|<\\/p>|<br|\\n)`);
  return cleanText(html.match(pattern)?.[1] || "");
}

function cleanText(value = "") {
  return decodeHtml(stripTags(String(value)))
    .replace(/\s+/g, " ")
    .replace(/\s*、\s*/g, "、")
    .trim();
}

function stripTags(value) {
  return value
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ");
}

function decodeHtml(value) {
  return value
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, "\"")
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, codePoint) => String.fromCharCode(Number(codePoint)));
}

function decodeJsString(value) {
  return value
    .replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\"/g, "\"")
    .replace(/\\'/g, "'")
    .replace(/\\r/g, "")
    .replace(/\\n/g, "")
    .replace(/\\t/g, " ")
    .replace(/\\\\/g, "\\");
}

function parseNumber(value) {
  const text = cleanText(value).replace(/,/g, "").replace(/%/g, "");
  const number = Number.parseFloat(text);
  return Number.isFinite(number) ? number : 0;
}

function parseRankingNumber(value) {
  const text = cleanText(value).replace(/,/g, "").replace(/--/g, "");
  if (!text) return null;
  const number = Number.parseFloat(text.replace(/%/g, ""));
  return Number.isFinite(number) ? number : null;
}

function normalizeFundCode(code) {
  return String(code || "").trim().replace(/\D/g, "").padStart(6, "0").slice(-6);
}

function toDateString(date) {
  return date.toISOString().slice(0, 10);
}

function normalizeChineseDate(value = "") {
  const text = cleanText(value);
  const dateMatch = text.match(/(\d{4})[年-](\d{1,2})[月-](\d{1,2})/);
  if (!dateMatch) return "";
  const [, year, month, day] = dateMatch;
  return `${year}-${month.padStart(2, "0")}-${day.padStart(2, "0")}`;
}

function escapeRegExp(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function round(value, digits = 2) {
  return Number(Number(value || 0).toFixed(digits));
}
