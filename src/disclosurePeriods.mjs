export const reportTypeByQuarter = {
  1: "一季报",
  2: "中期报",
  3: "三季报",
  4: "年报"
};

export function periodFromAsOfDate(asOfDate) {
  const [year, month] = String(asOfDate || "").split("-").map((item) => Number(item));
  if (!Number.isFinite(year) || !Number.isFinite(month)) return "";
  return `${year}Q${Math.max(1, Math.min(4, Math.ceil(month / 3)))}`;
}

export function quarterFromDisclosure(value) {
  const text = String(value || "").trim();
  const periodQuarter = Number(text.match(/Q([1-4])$/i)?.[1] || 0);
  if (periodQuarter) return periodQuarter;

  const dateMonth = Number(text.match(/^\d{4}-(\d{1,2})-/)?.[1] || 0);
  if (dateMonth) return Math.max(1, Math.min(4, Math.ceil(dateMonth / 3)));

  const chineseQuarter = text.match(/([一二三四1-4])\s*季/);
  if (chineseQuarter) return chineseQuarterToNumber(chineseQuarter[1]);

  if (/中期|半年|半年度/.test(text)) return 2;
  if (/年报|年度/.test(text)) return 4;
  return 0;
}

export function disclosureReportType(value) {
  return reportTypeByQuarter[quarterFromDisclosure(value)] || "";
}

export function disclosurePeriodLabel(period, reportType = "") {
  const value = String(period || "").trim();
  if (!value) return "";
  if (/(一季报|中期报|三季报|年报)$/.test(value)) return value;
  const type = reportType || disclosureReportType(value);
  return type ? `${value} ${type}` : value;
}

export function disclosureFromTitle(title) {
  const text = String(title || "").replace(/\s+/g, "");
  const year = Number(text.match(/(\d{4})年/)?.[1] || 0);
  if (!Number.isFinite(year) || !year) return null;

  const quarterText = text.match(/(?:第)?([一二三四1-4])季度/)?.[1];
  const quarter = quarterText ? chineseQuarterToNumber(quarterText) : quarterFromDisclosure(text);
  if (!quarter) return null;

  const period = `${year}Q${quarter}`;
  return {
    period,
    quarter,
    reportType: disclosureReportType(period)
  };
}

function chineseQuarterToNumber(value) {
  return {
    "一": 1,
    "二": 2,
    "三": 3,
    "四": 4,
    "1": 1,
    "2": 2,
    "3": 3,
    "4": 4
  }[String(value || "")] || 0;
}
