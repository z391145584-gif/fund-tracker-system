# AlphaFund Monitor

公募基金持仓跟踪系统 MVP。输入基金代码加入跟踪池，系统对比最新披露期与上一期持仓，识别新增、加仓、减仓、退出，并提供 PC 端研究工作台、角色权限、告警、数据源和部署设置。

## Quick Start

```bash
cd fund-tracker-system
npm test
npm start
```

访问 http://localhost:4173

本地开发需要自动刷新预览时使用：

```bash
npm run preview
```

该模式会在本机启用页面自动刷新；`npm start` 和生产部署不会注入预览脚本。

演示账号：

- 研究员：`demo@fund.local` / `demo1234`
- 管理员：`admin@fund.local` / `admin1234`

## 功能范围

- 用户登录、会话 Cookie、角色权限：Owner、Admin、Analyst、Viewer
- 基金代码添加跟踪、同步、移除
- 主动选基规则：按涨幅阈值和板块偏好自动发现基金并加入跟踪池
- 最新披露期 vs 上期持仓对比
- 新增、加仓、减仓、退出、持平分类
- 跟踪池、持仓明细、跨基金个股信号、告警
- 用户架构、权限矩阵、邀请成员
- 数据源 Provider 状态和云端部署参数
- 季度披露后全市场基金档案、持仓快照和持仓明细 PostgreSQL 归档

## 目录

```text
fund-tracker-system/
  server.mjs                  # Node 标准库 API + 静态服务
  src/holdingAnalysis.mjs     # 持仓变动核心算法
  src/sampleData.mjs          # 样例基金目录和披露快照
  src/store.mjs               # JSON store，后续可替换数据库
  public/                     # PC 端后台界面
  docs/                       # 架构和部署说明
  test/                       # node:test 单元测试
```

## 数据说明

当前版本已接入天天基金/东方财富公开页面作为真实数据源：

- 基金代码目录：`https://fund.eastmoney.com/js/fundcode_search.js`
- 基金基本概况：`https://fundf10.eastmoney.com/jbgk_<基金代码>.html`
- 股票持仓明细：`https://fundf10.eastmoney.com/FundArchivesDatas.aspx?type=jjcc&code=<基金代码>`

系统会拉取最新年度和上一年度的披露快照，按披露截止日期排序，再用最新一期和上一期做新增、加仓、减仓、退出识别。公募基金持仓天然存在披露滞后，产品页保留披露期和截止日期，不把季报数据表达成实时仓位。

后端内置自动同步调度，会根据当前日期推算预期披露截止日，并结合每只基金的最新披露日和最近同步时间自动检查数据源，不再依赖用户手动点击同步。上线时可通过 `AUTO_SYNC_ENABLED`、`AUTO_SYNC_INTERVAL_MINUTES`、`AUTO_SYNC_STALE_HOURS` 和 `AUTO_SYNC_MAX_FUNDS_PER_RUN` 调整调度节奏。

主动选基规则可通过设置页配置，或用 `FUND_DISCOVERY_ENABLED`、`FUND_DISCOVERY_MIN_RETURN_PCT`、`FUND_DISCOVERY_SECTORS`、`FUND_DISCOVERY_INDUSTRIES`、`FUND_DISCOVERY_CONCEPTS` 等环境变量控制。生产环境建议只在单独 scheduler/worker 实例开启，避免多实例重复加入基金。

季度全量归档可通过设置页或 `QUARTERLY_ARCHIVE_ENABLED=true` 开启。任务从天天基金全基金目录分批抓取基金档案、披露快照和持仓明细，只写入 PostgreSQL 的 `fund_archive_*` 独立表，不写入本地 JSON store；生产环境建议放在单独 scheduler/worker 上执行。

## 部署

本项目无外部运行依赖，支持 Node 20+ 或 Docker 部署：

```bash
cp .env.example .env
# 编辑 .env，至少替换 SESSION_SECRET、POSTGRES_PASSWORD
docker compose up -d --build
```

Compose 会启动 Web/API 和 PostgreSQL，并把过渡 JSON store 挂载到 Docker volume，访问 `http://localhost:4173`。上线到云服务器时，把同一套 Compose 放到服务器，配置 `.env`、域名、HTTPS 反向代理即可。

生产环境需要配置 `SESSION_SECRET`、持久化存储、PostgreSQL、HTTPS 和定时任务。登录态使用签名 Cookie，不依赖本地进程内存；Docker 镜像默认把 `FUND_TRACKER_DATA` 指向 `/data/store.json`，请确保 `/data` 是持久化卷。自动同步默认关闭，需要在单独 scheduler 实例显式设置 `AUTO_SYNC_ENABLED=true`。股票行情、概念和实控人洞察缓存不要放在本地进程内，配置 `CACHE_BACKEND=upstash`、`UPSTASH_REDIS_REST_URL`、`UPSTASH_REDIS_REST_TOKEN` 接云端 Redis/KV；如果暂时没有远端缓存，生产环境可设 `CACHE_BACKEND=none`，系统会直接跳过缓存。
