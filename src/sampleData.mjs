export function createSeedStore() {
  const now = new Date().toISOString();
  return {
    users: [
      {
        id: "u_owner",
        name: "系统管理员",
        email: "admin@fund.local",
        passwordHash: "ac9689e2272427085e35b9d3e3e8bed88cb3434828b43b86fc0596cad4c6e270",
        role: "owner",
        team: "投资研究部",
        status: "active",
        lastLoginAt: now
      },
      {
        id: "u_analyst",
        name: "研究员演示账号",
        email: "demo@fund.local",
        passwordHash: "0ead2060b65992dca4769af601a1b3a35ef38cfad2c2c465bb160ea764157c5d",
        role: "analyst",
        team: "基金跟踪组",
        status: "active",
        lastLoginAt: now
      },
      {
        id: "u_viewer",
        name: "只读观察员",
        email: "viewer@fund.local",
        passwordHash: "b842c07f3384db40b26fee223040febcd05d8144c576c2113d49280dbb1b0c2d",
        role: "viewer",
        team: "管理层",
        status: "active",
        lastLoginAt: null
      }
    ],
    roles: [
      { key: "owner", name: "Owner", scope: "组织、账单、数据源、用户、跟踪任务" },
      { key: "admin", name: "Admin", scope: "用户、跟踪任务、告警策略" },
      { key: "analyst", name: "Analyst", scope: "基金跟踪、同步、持仓分析" },
      { key: "viewer", name: "Viewer", scope: "只读看板和导出" }
    ],
    trackedFunds: [
      { code: "005827", ownerId: "u_analyst", labels: ["核心池", "主动权益"], createdAt: "2026-04-28T09:00:00.000Z", lastSyncAt: "2026-05-24T16:30:00.000Z" },
      { code: "161725", ownerId: "u_analyst", labels: ["行业指数", "消费"], createdAt: "2026-04-30T09:00:00.000Z", lastSyncAt: "2026-05-24T16:31:00.000Z" },
      { code: "110011", ownerId: "u_owner", labels: ["观察池"], createdAt: "2026-05-02T10:00:00.000Z", lastSyncAt: "2026-05-24T16:32:00.000Z" }
    ],
    providerStatus: {
      active: "eastmoney-tianti-fund",
      mode: "live",
      lastRunAt: "2026-05-24T16:32:00.000Z",
      nextRunAt: "2026-05-27T02:00:00.000Z",
      health: "ready",
      lastError: null,
      sourceUrls: [
        "https://fundf10.eastmoney.com/FundArchivesDatas.aspx"
      ]
    },
    settings: {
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
      quarterlyArchiveRetryDelayMs: 0
    },
    alerts: [
      { id: "a_001", level: "high", title: "005827 新增宁德时代", body: "最新披露期新增 4.6% 权重，进入前十大持仓。", createdAt: "2026-05-24T16:35:00.000Z", unread: true },
      { id: "a_002", level: "medium", title: "161725 减仓贵州茅台", body: "权重环比下降 1.3 个百分点，需要关注白酒指数样本变化。", createdAt: "2026-05-24T16:36:00.000Z", unread: true },
      { id: "a_003", level: "low", title: "数据源任务完成", body: "3 只基金完成披露数据解析。", createdAt: "2026-05-24T16:40:00.000Z", unread: false }
    ],
    catalog: [
      createFund005827(),
      createFund161725(),
      createFund110011(),
      createFund001875(),
      createFund000001()
    ]
  };
}

function createFund005827() {
  return {
    code: "005827",
    name: "易方达蓝筹精选混合",
    company: "易方达基金",
    manager: "张坤",
    type: "混合型",
    riskLevel: "R4",
    inceptionDate: "2018-09-05",
    aum: 431.6,
    snapshots: [
      snapshot("2026Q1", "2026-03-31", "2026-04-22", [
        h(1, "600519", "贵州茅台", "SH", "食品饮料", 8.4, 1460000, 247500),
        h(2, "00700", "腾讯控股", "HK", "互联网", 7.8, 7800000, 228400),
        h(3, "000858", "五粮液", "SZ", "食品饮料", 6.2, 9200000, 182700),
        h(4, "300750", "宁德时代", "SZ", "电力设备", 4.6, 5600000, 135900),
        h(5, "03690", "美团-W", "HK", "互联网", 4.2, 6400000, 122300),
        h(6, "600809", "山西汾酒", "SH", "食品饮料", 3.9, 3600000, 114600),
        h(7, "002415", "海康威视", "SZ", "计算机", 3.1, 12800000, 91200),
        h(8, "601318", "中国平安", "SH", "非银金融", 2.4, 7600000, 70500)
      ]),
      snapshot("2025Q4", "2025-12-31", "2026-01-21", [
        h(1, "600519", "贵州茅台", "SH", "食品饮料", 9.1, 1550000, 263000),
        h(2, "00700", "腾讯控股", "HK", "互联网", 6.4, 6350000, 188200),
        h(3, "000858", "五粮液", "SZ", "食品饮料", 7.0, 10400000, 203100),
        h(4, "03690", "美团-W", "HK", "互联网", 3.5, 5200000, 101800),
        h(5, "600809", "山西汾酒", "SH", "食品饮料", 4.4, 3900000, 125900),
        h(6, "002415", "海康威视", "SZ", "计算机", 3.0, 12400000, 88400),
        h(7, "600276", "恒瑞医药", "SH", "医药生物", 2.2, 8100000, 64300)
      ])
    ]
  };
}

function createFund161725() {
  return {
    code: "161725",
    name: "招商中证白酒指数(LOF)",
    company: "招商基金",
    manager: "侯昊",
    type: "指数型",
    riskLevel: "R4",
    inceptionDate: "2015-05-27",
    aum: 612.3,
    snapshots: [
      snapshot("2026Q1", "2026-03-31", "2026-04-20", [
        h(1, "600519", "贵州茅台", "SH", "食品饮料", 15.2, 4250000, 720800),
        h(2, "000858", "五粮液", "SZ", "食品饮料", 13.8, 21400000, 425500),
        h(3, "000568", "泸州老窖", "SZ", "食品饮料", 10.6, 14200000, 326900),
        h(4, "600809", "山西汾酒", "SH", "食品饮料", 8.5, 9200000, 263000),
        h(5, "603369", "今世缘", "SH", "食品饮料", 4.1, 15400000, 126600),
        h(6, "000596", "古井贡酒", "SZ", "食品饮料", 3.9, 3900000, 120700),
        h(7, "603198", "迎驾贡酒", "SH", "食品饮料", 2.7, 6800000, 83700)
      ]),
      snapshot("2025Q4", "2025-12-31", "2026-01-20", [
        h(1, "600519", "贵州茅台", "SH", "食品饮料", 16.5, 4570000, 768000),
        h(2, "000858", "五粮液", "SZ", "食品饮料", 12.9, 19800000, 397800),
        h(3, "000568", "泸州老窖", "SZ", "食品饮料", 10.8, 14400000, 331400),
        h(4, "600809", "山西汾酒", "SH", "食品饮料", 8.2, 8900000, 253900),
        h(5, "002304", "洋河股份", "SZ", "食品饮料", 4.9, 11100000, 151000),
        h(6, "000596", "古井贡酒", "SZ", "食品饮料", 3.6, 3600000, 111600),
        h(7, "603369", "今世缘", "SH", "食品饮料", 3.4, 12600000, 104800)
      ])
    ]
  };
}

function createFund110011() {
  return {
    code: "110011",
    name: "易方达中小盘混合",
    company: "易方达基金",
    manager: "陈皓",
    type: "混合型",
    riskLevel: "R4",
    inceptionDate: "2008-06-19",
    aum: 228.9,
    snapshots: [
      snapshot("2026Q1", "2026-03-31", "2026-04-23", [
        h(1, "002415", "海康威视", "SZ", "计算机", 6.7, 17300000, 123900),
        h(2, "300760", "迈瑞医疗", "SZ", "医药生物", 5.9, 3900000, 109100),
        h(3, "603259", "药明康德", "SH", "医药生物", 4.8, 9200000, 88700),
        h(4, "688111", "金山办公", "SH", "计算机", 4.3, 2500000, 79200),
        h(5, "600276", "恒瑞医药", "SH", "医药生物", 3.6, 11400000, 66400),
        h(6, "300124", "汇川技术", "SZ", "机械设备", 3.2, 8500000, 59100),
        h(7, "600570", "恒生电子", "SH", "计算机", 2.7, 7400000, 49900)
      ]),
      snapshot("2025Q4", "2025-12-31", "2026-01-22", [
        h(1, "002415", "海康威视", "SZ", "计算机", 5.8, 15000000, 107100),
        h(2, "300760", "迈瑞医疗", "SZ", "医药生物", 6.2, 4100000, 113700),
        h(3, "603259", "药明康德", "SH", "医药生物", 5.1, 9800000, 94100),
        h(4, "688111", "金山办公", "SH", "计算机", 3.6, 2100000, 66300),
        h(5, "300124", "汇川技术", "SZ", "机械设备", 2.9, 7700000, 53300),
        h(6, "002475", "立讯精密", "SZ", "电子", 2.8, 10600000, 51400),
        h(7, "600570", "恒生电子", "SH", "计算机", 2.5, 6900000, 46400)
      ])
    ]
  };
}

function createFund001875() {
  return {
    code: "001875",
    name: "前海开源沪港深优势精选混合",
    company: "前海开源基金",
    manager: "曲扬",
    type: "混合型",
    riskLevel: "R4",
    inceptionDate: "2016-04-19",
    aum: 93.4,
    snapshots: [
      snapshot("2026Q1", "2026-03-31", "2026-04-21", [
        h(1, "00700", "腾讯控股", "HK", "互联网", 9.5, 3600000, 105700),
        h(2, "03690", "美团-W", "HK", "互联网", 6.9, 2900000, 76200),
        h(3, "09988", "阿里巴巴-W", "HK", "互联网", 5.6, 4100000, 61900),
        h(4, "01810", "小米集团-W", "HK", "电子", 4.2, 18800000, 46400),
        h(5, "02269", "药明生物", "HK", "医药生物", 3.4, 7200000, 37600)
      ]),
      snapshot("2025Q4", "2025-12-31", "2026-01-19", [
        h(1, "00700", "腾讯控股", "HK", "互联网", 8.7, 3300000, 96800),
        h(2, "03690", "美团-W", "HK", "互联网", 7.2, 3000000, 79500),
        h(3, "09988", "阿里巴巴-W", "HK", "互联网", 4.8, 3500000, 52900),
        h(4, "02269", "药明生物", "HK", "医药生物", 3.9, 8200000, 43100),
        h(5, "09618", "京东集团-SW", "HK", "互联网", 3.1, 1900000, 34300)
      ])
    ]
  };
}

function createFund000001() {
  return {
    code: "000001",
    name: "华夏成长混合",
    company: "华夏基金",
    manager: "王君正",
    type: "混合型",
    riskLevel: "R3",
    inceptionDate: "2001-12-18",
    aum: 126.7,
    snapshots: [
      snapshot("2026Q1", "2026-03-31", "2026-04-18", [
        h(1, "601318", "中国平安", "SH", "非银金融", 5.2, 12300000, 65700),
        h(2, "600036", "招商银行", "SH", "银行", 4.8, 14000000, 60700),
        h(3, "300750", "宁德时代", "SZ", "电力设备", 4.1, 2800000, 51900),
        h(4, "600519", "贵州茅台", "SH", "食品饮料", 3.6, 380000, 45600),
        h(5, "002594", "比亚迪", "SZ", "汽车", 3.2, 2100000, 40500)
      ]),
      snapshot("2025Q4", "2025-12-31", "2026-01-18", [
        h(1, "601318", "中国平安", "SH", "非银金融", 4.6, 10900000, 58100),
        h(2, "600036", "招商银行", "SH", "银行", 5.1, 14800000, 64600),
        h(3, "600519", "贵州茅台", "SH", "食品饮料", 4.2, 440000, 53200),
        h(4, "002594", "比亚迪", "SZ", "汽车", 2.7, 1770000, 34200),
        h(5, "000333", "美的集团", "SZ", "家用电器", 2.4, 6200000, 30400)
      ])
    ]
  };
}

function snapshot(period, asOfDate, publishedAt, holdings) {
  return {
    period,
    asOfDate,
    publishedAt,
    totalMarketValue: holdings.reduce((sum, item) => sum + item.marketValue, 0),
    holdings
  };
}

function h(rank, stockCode, stockName, market, industry, weight, shares, marketValue) {
  return { rank, stockCode, stockName, market, industry, weight, shares, marketValue };
}
