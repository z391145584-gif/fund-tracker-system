import test from "node:test";
import assert from "node:assert/strict";
import {
  filterRankingFunds,
  parseFundBasicMeta,
  parseFundCodeIndex,
  parseFundHoldingsPayload,
  parseFundManagerProfile,
  parseFundPerformancePayload,
  parseFundProfileBasic,
  parseFundRankingPayload,
  parseFundStrategySections
} from "../src/providers/eastmoneyProvider.mjs";

test("parses Eastmoney fund code index", () => {
  const rows = parseFundCodeIndex('var r = [["005827","YFDBL","易方达蓝筹精选混合","混合型-偏股","YIFANGDA"]];');
  assert.equal(rows[0][0], "005827");
  assert.equal(rows[0][2], "易方达蓝筹精选混合");
});

test("parses Eastmoney fund ranking payload", () => {
  const payload = `var rankData={datas:["022364,永赢科技智选混合发起A,混合型-偏股,2026-05-26,1.1,1.2,1.0,8.0,18.0,66.0,180.0,326.50,350.0,380.0,260.0,410.0","006502,财通集成电路产业股票A,股票型,2026-05-26,1.0,1.1,0.5,6.0,15.0,40.0,120.0,298.00,310.0,320.0,200.0,330.0"],allRecords:2,pageIndex:1,pageNum:1};`;
  const rows = parseFundRankingPayload(payload, { period: "year" });

  assert.equal(rows[0].code, "022364");
  assert.equal(rows[0].name, "永赢科技智选混合发起A");
  assert.equal(rows[0].returnPct, 326.5);
  assert.equal(rows[0].returns.halfYear, 180);
  assert.equal(rows[1].returnPct, 298);
});

test("filters ranking funds by sector industry and concept enums", () => {
  const rows = [
    { code: "000001", name: "华夏人工智能半导体股票A", type: "股票型", returnPct: 320 },
    { code: "000002", name: "华夏人工智能消费股票A", type: "股票型", returnPct: 330 },
    { code: "000003", name: "招商中证白酒指数A", type: "指数型", returnPct: 350 },
    { code: "000004", name: "国泰芯片产业混合A", type: "混合型", returnPct: 180 }
  ];

  const picked = filterRankingFunds(rows, {
    minReturnPct: 300,
    sectors: ["technology"],
    industries: ["semiconductor"],
    concepts: ["ai"],
    limit: 10
  });

  assert.deepEqual(picked.map((fund) => fund.code), ["000001"]);
  assert.deepEqual(picked[0].matchedSectors, ["科技"]);
  assert.deepEqual(picked[0].matchedIndustries, ["半导体"]);
  assert.deepEqual(picked[0].matchedConcepts, ["人工智能"]);
  assert.deepEqual(picked[0].matchedTags, ["科技", "半导体", "人工智能"]);
});

test("parses Eastmoney basic profile table", () => {
  const html = `
    <title>易方达蓝筹精选混合(005827)基金基本概况 _ 基金档案 _ 天天基金网</title>
    <table>
      <tr><th>基金代码</th><td>005827（前端）<th>基金类型</th><td>混合型-偏股</td></tr>
      <tr><th>成立日期/规模</th><td>2018年09月05日 / 26.10亿份</td><th>净资产规模</th><td>267.93亿元（截止至：2026年03月31日）</td></tr>
      <tr><th>基金管理人</th><td><a>易方达基金</a></td><th>基金托管人</th><td>中国银行</td></tr>
      <tr><th>基金经理人</th><td><a>张坤</a>、<a>杨思亮</a></td></tr>
    </table>`;
  const meta = parseFundBasicMeta(html, "005827");
  assert.equal(meta.name, "易方达蓝筹精选混合");
  assert.equal(meta.company, "易方达基金");
  assert.equal(meta.manager, "张坤、杨思亮");
  assert.equal(meta.type, "混合型-偏股");
  assert.equal(meta.inceptionDate, "2018-09-05");
  assert.equal(meta.aum, 267.93);
});

test("parses Eastmoney fund archive details", () => {
  const html = `
    <title>易方达蓝筹精选混合(005827)基金基本概况 _ 基金档案 _ 天天基金网</title>
    <table class="info w790">
      <tr><th>基金全称</th><td>易方达蓝筹精选混合型证券投资基金</td><th>基金简称</th><td>易方达蓝筹精选混合</td></tr>
      <tr><th>基金代码</th><td>005827（前端）<th>基金类型</th><td>混合型-偏股</td></tr>
      <tr><th>发行日期</th><td>2018年08月06日</td><th>成立日期/规模</th><td>2018年09月05日 / 26.142亿份</td></tr>
      <tr><th>净资产规模</th><td>267.93亿元（截止至：2026年03月31日）<th>份额规模</th><td>151.7166亿份（截止至：2026年03月31日）</td></tr>
      <tr><th>基金管理人</th><td><a>易方达基金</a></td><th>基金托管人</th><td><a>中国银行</a></td></tr>
      <tr><th>基金经理人</th><td><a href="//fund.eastmoney.com/manager/30189744.html">张坤</a>、<a href="//fund.eastmoney.com/manager/30570996.html">杨思亮</a></td><th>成立来分红</th><td>每份累计0.00元（0次）</td></tr>
      <tr><th>管理费率</th><td>1.20%（每年）</td><th>托管费率</th><td>0.20%（每年）</td></tr>
      <tr><th>销售服务费率</th><td>---（每年）</td><th>最高申购费率</th><td>1.50%（前端）</td></tr>
      <tr><th>业绩比较基准</th><td>沪深300指数收益率×45%</td><th>跟踪标的</th><td>该基金无跟踪标的</td></tr>
    </table>
    <div class="boxitem"><h4 class="t"><label class="left">投资目标</label></h4><p>本基金在控制风险的前提下,追求超越业绩比较基准的投资回报。</p></div>
    <div class="boxitem"><h4 class="t"><label class="left">风险收益特征</label></h4><p>本基金为混合型基金。</p></div>`;
  const basic = parseFundProfileBasic(html, "005827");
  const strategy = parseFundStrategySections(html);
  assert.equal(basic.fullName, "易方达蓝筹精选混合型证券投资基金");
  assert.equal(basic.inceptionDate, "2018-09-05");
  assert.equal(basic.inceptionScale, 26.142);
  assert.equal(basic.aum, 267.93);
  assert.equal(basic.aumDate, "2026-03-31");
  assert.deepEqual(basic.managers, ["张坤", "杨思亮"]);
  assert.equal(basic.fees.management, "1.20%（每年）");
  assert.equal(strategy.objective, "本基金在控制风险的前提下,追求超越业绩比较基准的投资回报。");
});

test("parses Eastmoney fund manager profile", () => {
  const html = `
    <label class="left">基金经理变动一览</label>
    <table class="w782 comm jloff"><tbody>
      <tr><td>2026-05-23</td><td>至今</td><td><a href='http://fund.eastmoney.com/manager/30189744.html'>张坤</a> <a href='http://fund.eastmoney.com/manager/30570996.html'>杨思亮</a></td><td>3天</td><td class="tor red">0.16%</td></tr>
      <tr><td>2018-09-05</td><td>2026-05-22</td><td><a href='http://fund.eastmoney.com/manager/30189744.html'>张坤</a></td><td>7年又261天</td><td class="tor red">61.84%</td></tr>
    </tbody></table>
    <div class="jl_intro"><a href="//fund.eastmoney.com/manager/30189744.html"><img width="100" src="https://pdf.dfcfw.com/pdf/H8_30189744_1.PNG" /></a><div class="text"><p><strong>姓名：</strong><a href="//fund.eastmoney.com/manager/30189744.html">张坤</a></p><p><strong>上任日期：</strong>2018-09-05</p><p>张坤先生:理学硕士。现任基金经理。</p></div><div class="space0"></div></div><div class="jl_office"><table class="w782 comm jloff"><tbody>
      <tr><td><a href="//fund.eastmoney.com/005827.html">005827</a></td><td class="tol"><a>易方达蓝筹精选混合</a></td><td>混合型-偏股</td><td>2018-09-05</td><td>至今</td><td>7年又265天</td><td class="tor red">62.10%</td><td class="tor red">134.96%</td><td class="tor">1600|2279</td></tr>
      <tr><td><a href="//fund.eastmoney.com/110011.html">110011</a></td><td class="tol"><a>易方达优质精选混合</a></td><td>QDII</td><td>2012-09-28</td><td>至今</td><td>13年又243天</td><td class="tor red">348.84%</td><td class="tor red">54.80%</td><td class="tor">1|10</td></tr>
    </tbody></table></div>`;
  const profile = parseFundManagerProfile(html, "005827");
  assert.equal(profile.managerChanges[0].managers[0].name, "张坤");
  assert.equal(profile.managerChanges[0].returnPct, 0.16);
  assert.equal(profile.managers[0].name, "张坤");
  assert.equal(profile.managers[0].stats.currentFunds, 2);
  assert.equal(profile.managers[0].stats.currentFundReturnPct, 62.1);
  assert.equal(profile.managers[0].stats.bestReturnPct, 348.84);
});

test("parses Eastmoney fund net worth performance", () => {
  const payload = `
    var fS_name = "易方达蓝筹精选混合";var fS_code = "005827";
    var Data_netWorthTrend = [
      {"x":1779206400000,"y":0.98,"equityReturn":0,"unitMoney":""},
      {"x":1779292800000,"y":1.00,"equityReturn":2.04,"unitMoney":""},
      {"x":1779379200000,"y":1.01,"equityReturn":1,"unitMoney":""},
      {"x":1779465600000,"y":1.03,"equityReturn":1.98,"unitMoney":""},
      {"x":1779724800000,"y":1.04,"equityReturn":0.97,"unitMoney":""},
      {"x":1779811200000,"y":1.06,"equityReturn":1.92,"unitMoney":""}
    ];/*累计净值走势*/`;
  const parsed = parseFundPerformancePayload(payload, "005827");
  assert.equal(parsed.name, "易方达蓝筹精选混合");
  assert.equal(parsed.latestDate, "2026-05-26");
  assert.equal(parsed.latestNav, 1.06);
  assert.equal(parsed.returns.day1, 1.92);
  assert.equal(parsed.returns.day3, 2.91);
  assert.equal(parsed.returns.day7, 8.16);
});

test("parses Eastmoney holdings payload", () => {
  const payload = `var apidata={ content:"<div class='box'><div class='boxitem w790'><h4 class='t'><label class='left'><a title='易方达蓝筹精选混合' href='http://fund.eastmoney.com/005827.html'>易方达蓝筹精选混合</a>&nbsp;&nbsp;2026年1季度股票投资明细</label><label class='right lab2 xq505'>&nbsp;&nbsp;&nbsp;&nbsp;来源：天天基金&nbsp;&nbsp;&nbsp;&nbsp;截止至：<font class='px12'>2026-03-31</font></label></h4><table><tbody><tr><td>1</td><td><a href='//quote.eastmoney.com/unify/r/1.600519'>600519</a></td><td class='tol'><a href='//quote.eastmoney.com/unify/r/1.600519'>贵州茅台</a></td><td class='xglj'>股吧</td><td class='tor'>9.91%</td><td class='tor'>183.20</td><td class='tor'>265,640.00</td></tr><tr><td>2</td><td><a href='//quote.eastmoney.com/unify/r/116.00700'>00700</a></td><td class='tol'><a href='//quote.eastmoney.com/unify/r/116.00700'>腾讯控股</a></td><td class='xglj'>股吧</td><td class='tor'>9.60%</td><td class='tor'>601.80</td><td class='tor'>257,177.91</td></tr></tbody></table></div></div></div>",arryear:[2026,2025],curyear:2026};`;
  const parsed = parseFundHoldingsPayload(payload, "https://example.test");
  assert.equal(parsed.fundName, "易方达蓝筹精选混合");
  assert.equal(parsed.currentYear, 2026);
  assert.equal(parsed.snapshots[0].period, "2026Q1");
  assert.equal(parsed.snapshots[0].reportType, "一季报");
  assert.equal(parsed.snapshots[0].holdings[0].stockCode, "600519");
  assert.equal(parsed.snapshots[0].holdings[0].market, "SH");
  assert.equal(parsed.snapshots[0].holdings[0].weight, 9.91);
  assert.equal(parsed.snapshots[0].holdings[1].market, "HK");
});

test("parses Eastmoney mid-year and annual holdings report titles", () => {
  const payload = `var apidata={ content:"<div class='box'><div class='boxitem w790'><h4 class='t'><label class='left'><a title='测试基金' href='http://fund.eastmoney.com/000001.html'>测试基金</a>&nbsp;&nbsp;2026年中期股票投资明细</label><label class='right lab2 xq505'>&nbsp;&nbsp;&nbsp;&nbsp;来源：天天基金&nbsp;&nbsp;&nbsp;&nbsp;截止至：<font class='px12'>2026-06-30</font></label></h4><table><tbody><tr><td>1</td><td><a href='//quote.eastmoney.com/unify/r/1.600519'>600519</a></td><td class='tol'><a href='//quote.eastmoney.com/unify/r/1.600519'>贵州茅台</a></td><td class='xglj'>股吧</td><td class='tor'>9.91%</td><td class='tor'>183.20</td><td class='tor'>265,640.00</td></tr></tbody></table></div></div><div class='box'><div class='boxitem w790'><h4 class='t'><label class='left'><a title='测试基金' href='http://fund.eastmoney.com/000001.html'>测试基金</a>&nbsp;&nbsp;2025年年度股票投资明细</label><label class='right lab2 xq505'>&nbsp;&nbsp;&nbsp;&nbsp;来源：天天基金&nbsp;&nbsp;&nbsp;&nbsp;截止至：<font class='px12'>2025-12-31</font></label></h4><table><tbody><tr><td>1</td><td><a href='//quote.eastmoney.com/unify/r/0.000001'>000001</a></td><td class='tol'><a href='//quote.eastmoney.com/unify/r/0.000001'>平安银行</a></td><td class='xglj'>股吧</td><td class='tor'>8.00%</td><td class='tor'>100.00</td><td class='tor'>80,000.00</td></tr></tbody></table></div></div>",arryear:[2026,2025],curyear:2026};`;
  const parsed = parseFundHoldingsPayload(payload, "https://example.test");

  assert.deepEqual(parsed.snapshots.map((snapshot) => [snapshot.period, snapshot.reportType]), [
    ["2026Q2", "中期报"],
    ["2025Q4", "年报"]
  ]);
});
