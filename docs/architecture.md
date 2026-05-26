# 架构说明

## 云端部署约束

- 功能设计默认按无状态 Web/API 处理，登录态使用签名 Cookie，不能依赖单个 Node 进程内存。
- 用户、跟踪任务、披露快照、同步结果和告警必须进入持久化存储；本地 JSON 仅用于演示或挂载持久化卷的过渡方案。
- 股票行情、概念、实控人和基金档案等缓存必须支持云端 Redis/KV；生产环境不允许使用进程内缓存。
- 自动同步、批量抓取和失败重试必须按单独 scheduler/worker 设计，多实例 Web 服务默认不重复执行定时任务。
- 所有云端差异通过环境变量配置，前端不写死部署环境、存储地址或密钥。

## 产品模块

1. 账户与组织
   - 用户、角色、团队、邀请状态
   - RBAC：Owner、Admin、Analyst、Viewer

2. 基金跟踪
   - 输入基金代码加入跟踪池
   - 每只基金保存多个披露快照
   - 跟踪任务保存创建人、标签、最近同步时间
   - 主动选基规则可按涨幅阈值和板块偏好自动发现基金，拉取持仓后加入跟踪池

3. 持仓分析
   - 以股票代码做两期快照对齐
   - 当前有、上期无：新增
   - 当前无、上期有：退出
   - 权重变化大于阈值：加仓
   - 权重变化小于负阈值：减仓
   - 其余：持平

4. 告警与工作台
   - 按基金、个股和跨基金聚合变动
   - 形成研究员可跟进的告警列表

5. 数据源
   - Provider Adapter 抽象：目录、披露抓取、标准化、快照入库
   - 当前 `eastmoney-tianti-fund` 接入天天基金/东方财富公开页面
   - 样例 Provider 保留在 `src/sampleData.mjs`，用于离线初始化

## 后端 API

- `POST /api/login`
- `POST /api/logout`
- `GET /api/session`
- `GET /api/dashboard`
- `GET /api/database/status`
- `POST /api/database/sync`
- `GET /api/funds/catalog`
- `GET /api/provider/auto-sync-plan`
- `POST /api/provider/archive-quarter`
- `POST /api/tracked-funds`
- `POST /api/tracked-funds/:code/sync`
- `POST /api/provider/sync-all`
- `DELETE /api/tracked-funds/:code`
- `POST /api/users/invite`
- `PATCH /api/settings`

## 数据库表

- `users`
- `roles`
- `funds`
- `tracked_funds`
- `fund_snapshots`
- `fund_holdings`
- `holding_changes`
- `alerts`
- `app_settings`
- `provider_status`
- `database_sync_runs`
- `fund_archive_runs`
- `fund_archive_funds`
- `fund_archive_snapshots`
- `fund_archive_holdings`
- `fund_archive_progress`

当前版本先实现 PostgreSQL 镜像入库：服务仍可在本地 JSON store 上运行，但只要配置 `DATABASE_URL`，每次基金加入、同步、主动选基、设置保存等写入 store 的操作都会同步写入数据库。数据库会保存每只基金的全部披露快照、持仓明细，以及每个披露期相对上一期计算出的 `holding_changes`，这样可以按 `2026Q1` 等披露期直接筛选联动。后续再把 `GET /api/dashboard` 的聚合读取逐步切到 SQL 侧，减少前端页面临时拉接口和大 JSON 计算。

季度全量归档使用独立的 `fund_archive_*` 表，不参与 JSON store 镜像清空流程。每个季度披露窗口打开后，scheduler/worker 从天天基金全基金目录读取候选，跳过 `fund_archive_progress` 中已成功归档的基金，分批抓取基金档案、披露快照和持仓明细并写入 PostgreSQL。归档任务可重复调用，直到当前披露期的全市场基金全部完成；暂未披露目标季度的基金会标记为 `stale`，后续任务继续重试。

`GET /api/dashboard` 支持披露期参数：

```text
/api/dashboard?period=2026Q1
```

前端全局披露期筛选会把总览、基金跟踪、持仓变动、股票视角等模块统一切到同一披露期口径；未选择时使用每只基金的最新披露快照。

## 真实数据源接入位置

当前 Provider：

```text
src/providers/eastmoneyProvider.mjs
```

后续如改成公告 PDF 或商业数据商，可以新增 Provider：

```text
providers/
  disclosureProvider.mjs
  normalizeHolding.mjs
```

Provider 输出保持为：

```js
{
  code,
  name,
  company,
  manager,
  snapshots: [
    {
      period,
      asOfDate,
      publishedAt,
      holdings: [
        { stockCode, stockName, market, industry, weight, shares, marketValue }
      ]
    }
  ]
}
```

## 当前真实接口

- 基金目录：`https://fund.eastmoney.com/js/fundcode_search.js`
- 基金概况：`https://fundf10.eastmoney.com/jbgk_<code>.html`
- 股票持仓：`https://fundf10.eastmoney.com/FundArchivesDatas.aspx?type=jjcc&code=<code>&topline=10`

股票持仓接口返回 JS 变量，`content` 字段里包 HTML 表格；系统会解析表格尾部三列：占净值比例、持股数、持仓市值。

## 自动同步

自动同步规划位于：

```text
src/autoSync.mjs
```

服务启动后会按配置定时检查跟踪基金。判断逻辑不是简单全量刷新，而是结合：

- 当前日期对应的预期披露截止日
- 每只基金当前最新快照的 `asOfDate`
- 每只跟踪任务的 `lastSyncAt`
- 披露观察窗口内的过期重查策略

默认配置会在披露窗口内每 24 小时重查过期基金，并限制单次同步数量，避免对真实数据源造成过高压力。

季度全量归档可通过 `QUARTERLY_ARCHIVE_ENABLED=true` 或设置页开启。生产环境建议仅在独立 scheduler/worker 实例开启，并通过 `QUARTERLY_ARCHIVE_MAX_FUNDS_PER_RUN` 控制单次批量，避免 Web 多实例重复抓取。

## 主动选基

主动选基使用东方财富开放式基金排行榜作为候选池，支持配置：

- 涨幅周期：近一月、近三月、近六月、近一年、今年以来、成立以来
- 涨幅阈值：例如近一年收益大于 300%
- 板块：科技、新能源、医药、消费、金融、高端制造、港股
- 行业：半导体、通信、计算机、电力设备、医药生物、消费、金融、军工、机械、新材料等
- 概念：人工智能、AI 算力、机器人、低空经济、芯片国产替代、固态电池、储能、光伏、创新药、国企改革、红利低波、沪港深、QDII 等
- 单次加入上限和候选池扫描量

当前板块、行业、概念匹配采用基金名称/类型关键词；同组条件取并集，不同组条件同时生效。命中后会调用真实持仓 Provider 拉取披露快照，并以 `自动选基` 及命中标签加入跟踪池。生产环境建议放在独立 scheduler/worker 中执行。
