# 部署说明

## 本地

```bash
npm start
```

默认端口：`4173`

## Docker

```bash
cp .env.example .env
# 编辑 .env，至少替换 SESSION_SECRET、POSTGRES_PASSWORD
docker compose up -d --build
docker compose ps
```

Compose 默认启动：

- `app`：Node Web/API，端口 `4173`，健康检查 `/api/health`
- `postgres`：PostgreSQL 16，保存镜像入库和季度归档数据
- `fund_tracker_data`：过渡 JSON store 持久化卷
- `fund_tracker_postgres`：PostgreSQL 持久化卷

单镜像运行也可以，但必须提供生产必备变量和持久化 `/data`：

```bash
docker build -t fund-tracker-system .
docker run -d \
  --name fund-tracker-system \
  -p 4173:4173 \
  -v fund_tracker_data:/data \
  -e SESSION_SECRET=replace-with-a-long-secret \
  -e FUND_TRACKER_DATA=/data/store.json \
  -e CACHE_BACKEND=none \
  fund-tracker-system
```

## 云端建议

生产环境建议拆成：

- Web/API：Node 服务，可部署到 ECS、Cloud Run、Render、Fly.io、Railway
- Database：PostgreSQL
- Object Storage：保存公告 PDF、解析结果和审计文件
- Scheduler：每日/每周同步披露数据
- Queue：批量解析任务和失败重试
- Observability：接口日志、Provider 运行日志、告警发送记录

## 必备环境变量

```bash
PORT=4173
HOST=0.0.0.0
NODE_ENV=production
SESSION_SECRET=replace-with-a-long-secret
SESSION_TTL_SECONDS=86400
COOKIE_SECURE=true
DATABASE_URL=postgres://user:password@host:5432/fund_tracker
DATABASE_SCHEMA=public
DATABASE_SSL=true
DATABASE_SYNC_REQUIRED=false
PROVIDER_MODE=eastmoney
FUND_TRACKER_DATA=/data/store.json
AUTO_SYNC_ENABLED=true
AUTO_SYNC_INTERVAL_MINUTES=360
AUTO_SYNC_STALE_HOURS=24
AUTO_SYNC_MAX_FUNDS_PER_RUN=12
FUND_DISCOVERY_ENABLED=false
FUND_DISCOVERY_RETURN_PERIOD=year
FUND_DISCOVERY_MIN_RETURN_PCT=300
FUND_DISCOVERY_SECTORS=technology,newEnergy
FUND_DISCOVERY_INDUSTRIES=semiconductor,communication
FUND_DISCOVERY_CONCEPTS=ai,aiCompute
FUND_DISCOVERY_MAX_FUNDS_PER_RUN=5
FUND_DISCOVERY_MAX_RANK_RECORDS=300
QUARTERLY_ARCHIVE_ENABLED=false
QUARTERLY_ARCHIVE_MAX_FUNDS_PER_RUN=50
QUARTERLY_ARCHIVE_TOPLINE=10
QUARTERLY_ARCHIVE_RETRY_DELAY_MS=0
CACHE_BACKEND=upstash
UPSTASH_REDIS_REST_URL=https://your-redis.upstash.io
UPSTASH_REDIS_REST_TOKEN=replace-with-token
STOCK_INSIGHT_CACHE_TTL_SECONDS=600
```

自动同步会根据当前日期推算应该可见的最新披露截止日，并在披露观察窗口内定时重查。默认规则为：一季报、三季报在季末后约 20 天进入观察窗口，半年报在 6 月末后约 60 天进入观察窗口，四季度/年报持仓在 12 月末后约 31 天进入观察窗口。生产环境可以用外部 Scheduler 调用服务或保持 Node 进程常驻；多实例部署时建议只开启一个调度实例，或迁移到云调度/队列执行。

`NODE_ENV=production` 时，服务默认不会启动进程内自动同步任务，必须显式设置 `AUTO_SYNC_ENABLED=true` 才会启用。多实例部署时只在一个 worker 或独立 scheduler 实例上开启，避免重复抓取和重复写入。

主动选基规则复用同一个 scheduler/worker：先按东方财富开放式基金排行榜筛选涨幅，再按设置中的板块、行业、概念关键词匹配基金名称/类型，随后拉取持仓并加入跟踪池。生产环境同样只在单独 scheduler 实例启用，避免多实例重复加入基金。当前分类是轻量关键词规则，正式上线后可替换为商业基金标签、投研自定义板块或公告解析后的主题分类。

季度全量归档也运行在 scheduler/worker：每个披露窗口打开后，从天天基金全基金目录拉取基金代码，按批次抓取基金档案、季度持仓快照和持仓明细，写入 PostgreSQL 的 `fund_archive_*` 独立表。它不会写入本地 JSON store，也不会被普通数据库镜像任务清空。多实例部署时只在一个 worker 开启 `QUARTERLY_ARCHIVE_ENABLED=true`，Web/API 实例保持关闭；如需手动补跑，可登录后调用 `POST /api/provider/archive-quarter`。

登录态使用 HMAC 签名 Cookie，不依赖本地进程内存；生产环境必须配置 `SESSION_SECRET`。如果部署在 HTTPS 之后，保持 `COOKIE_SECURE=true`，开发或内网 HTTP 调试才可临时设为 `false`。

当前 store 仍保留 JSON 文件作为过渡写入层。生产环境必须配置 `FUND_TRACKER_DATA` 指向持久化卷；如果没有配置，服务会拒绝启动，避免把跟踪任务、用户和同步结果写入容器临时磁盘。配置 `DATABASE_URL` 后，系统会把用户、角色、基金目录、跟踪池、披露快照、持仓明细、披露期持仓变动、告警、设置和数据源状态镜像写入 PostgreSQL。

数据库入库行为：

- `DATABASE_URL`：启用 PostgreSQL 入库。
- `DATABASE_SCHEMA`：默认 `public`，可按环境隔离为 `fund_tracker_prod` 等 schema。
- `DATABASE_SSL`：云端建议 `true`；本地 PostgreSQL 可设为 `false`。
- `DATABASE_SYNC_REQUIRED`：默认 `false`，数据库短暂失败不阻断页面写入；生产割接为数据库主存储后可设为 `true`。

手动入库接口：

```bash
curl -X POST http://127.0.0.1:4173/api/database/sync \
  -H "Cookie: fund_session=<session>"
```

后续割接方向：先保持 JSON store + PostgreSQL 镜像双写，确认数据完整后，将看板查询从 `buildDashboard(store)` 迁移到 SQL 聚合，再逐步移除 JSON store 对生产环境的依赖。当前 API 已支持 `GET /api/dashboard?period=2026Q1`，前端披露期筛选会联动总览、基金跟踪、持仓变动和股票视角。

`CACHE_BACKEND` 支持：

- `upstash`：生产推荐，股票行情、概念和实控人洞察缓存写入云端 Redis/KV。
- `none`：生产可用，关闭缓存，不写入本地进程。

开发环境未配置远端 Redis 时会自动使用内存缓存；`NODE_ENV=production` 时不会默认使用本地内存缓存。如果生产环境显式设置 `CACHE_BACKEND=memory`，服务会拒绝启动，避免上线后出现多实例缓存不一致。

## 上线前任务

- 配置域名、HTTPS 反向代理，并在公网 HTTPS 场景保持 `COOKIE_SECURE=true`
- 生成稳定的 `SESSION_SECRET`，不要每次发版变化
- 确认 `/data` 和 PostgreSQL 都是云端持久化存储
- 生产 Web/API 多实例部署时，只在一个 worker 或 scheduler 上开启自动同步、主动选基、季度归档
- 密码改成带 salt 的 `scrypt` 或 `argon2`
- 将看板读取从 JSON store 切换到 PostgreSQL 聚合查询
- 评估天天基金/东方财富页面抓取的稳定性，生产环境可替换为合规数据商或公告 PDF 解析
- 记录数据来源和披露日期
- 为新增/加仓/减仓阈值做组织级配置
- 增加导出、审计日志、数据源失败重试
