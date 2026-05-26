import { compareHoldings } from "./holdingAnalysis.mjs";

const DEFAULT_SCHEMA = "public";

let pgModulePromise = null;

export function databaseConfigured() {
  return Boolean(databaseUrl());
}

export function databaseStatus() {
  return {
    enabled: databaseConfigured(),
    provider: databaseConfigured() ? "postgresql" : "not-configured",
    schema: databaseSchema(),
    required: process.env.DATABASE_SYNC_REQUIRED === "true"
  };
}

export async function mirrorStoreToDatabase(store, options = {}) {
  if (!databaseConfigured()) return { enabled: false, ok: true };
  try {
    return await syncStoreToDatabase(store, options);
  } catch (error) {
    if (process.env.DATABASE_SYNC_REQUIRED === "true") throw error;
    console.warn(`数据库镜像写入失败：${error.message}`);
    return { enabled: true, ok: false, error: error.message };
  }
}

export async function syncStoreToDatabase(store, options = {}) {
  if (!databaseConfigured()) {
    return { enabled: false, ok: true, message: "未配置 DATABASE_URL" };
  }

  const client = await createPgClient();
  const snapshot = buildDatabaseSnapshot(store);
  const startedAt = new Date().toISOString();
  const runId = `db_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const schema = quoteIdent(databaseSchema());

  try {
    await client.query("BEGIN");
    await ensureSchema(client);
    await client.query(
      `INSERT INTO ${schema}.database_sync_runs (id, reason, status, started_at, source_stats)
       VALUES ($1, $2, $3, $4, $5::jsonb)`,
      [runId, options.reason || "manual", "running", startedAt, JSON.stringify(snapshot.counts)]
    );

    await clearMirrorTables(client);
    await insertMirrorRows(client, snapshot);

    const finishedAt = new Date().toISOString();
    await client.query(
      `UPDATE ${schema}.database_sync_runs
       SET status = $2, finished_at = $3, synced_stats = $4::jsonb
       WHERE id = $1`,
      [runId, "success", finishedAt, JSON.stringify(snapshot.counts)]
    );
    await client.query("COMMIT");

    return {
      enabled: true,
      ok: true,
      runId,
      startedAt,
      finishedAt,
      counts: snapshot.counts
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await client.end().catch(() => {});
  }
}

export async function getQuarterlyArchiveStatus(period = null) {
  if (!databaseConfigured()) {
    return {
      enabled: false,
      provider: "not-configured",
      message: "未配置 DATABASE_URL"
    };
  }

  const client = await createPgClient();
  const schema = quoteIdent(databaseSchema());
  const values = [];
  const where = period ? "WHERE period = $1" : "";
  if (period) values.push(period);

  try {
    await ensureSchema(client);
    const latestRun = await client.query(
      `SELECT id, period, as_of_date, trigger, status, started_at, finished_at,
              source, source_url, total_funds, checked_funds, synced_funds,
              stale_funds, failed_funds, last_error, options
       FROM ${schema}.fund_archive_runs
       ${where}
       ORDER BY started_at DESC
       LIMIT 1`,
      values
    );
    const run = latestRun.rows[0] || null;
    const targetPeriod = period || run?.period || null;
    let progress = null;

    if (targetPeriod) {
      const progressResult = await client.query(
        `SELECT
           COUNT(*)::int AS tracked,
           COUNT(*) FILTER (WHERE status = 'success')::int AS success,
           COUNT(*) FILTER (WHERE status = 'stale')::int AS stale,
           COUNT(*) FILTER (WHERE status = 'failed')::int AS failed,
           MAX(last_attempt_at) AS last_attempt_at,
           MAX(last_success_at) AS last_success_at
         FROM ${schema}.fund_archive_progress
         WHERE period = $1`,
        [targetPeriod]
      );
      progress = progressResult.rows[0] || null;
    }

    return {
      enabled: true,
      provider: "postgresql",
      schema: databaseSchema(),
      period: targetPeriod,
      latestRun: run ? mapArchiveRun(run) : null,
      progress: progress ? mapArchiveProgress(progress) : null
    };
  } finally {
    await client.end().catch(() => {});
  }
}

export async function listQuarterlyArchiveCompletedCodes(period) {
  if (!databaseConfigured()) return new Set();
  const client = await createPgClient();
  const schema = quoteIdent(databaseSchema());

  try {
    await ensureSchema(client);
    const result = await client.query(
      `SELECT fund_code
       FROM ${schema}.fund_archive_progress
       WHERE period = $1 AND status = 'success'`,
      [period]
    );
    return new Set(result.rows.map((row) => row.fund_code));
  } finally {
    await client.end().catch(() => {});
  }
}

export async function startQuarterlyArchiveRun(options = {}) {
  if (!databaseConfigured()) {
    return { enabled: false, ok: false, message: "未配置 DATABASE_URL" };
  }

  const client = await createPgClient();
  const schema = quoteIdent(databaseSchema());
  const startedAt = new Date().toISOString();
  const runId = options.id || `archive_${options.period || "latest"}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

  try {
    await ensureSchema(client);
    await client.query(
      `INSERT INTO ${schema}.fund_archive_runs
       (id, period, as_of_date, trigger, status, started_at, source, source_url, total_funds, options)
       VALUES ($1, $2, $3, $4, 'running', $5, $6, $7, $8, $9::jsonb)`,
      [
        runId,
        options.period,
        options.asOfDate,
        options.trigger || "manual",
        startedAt,
        options.source || "eastmoney-tianti-fund",
        options.sourceUrl || null,
        Number(options.totalFunds || 0),
        json(options.options || {})
      ]
    );
    return { enabled: true, ok: true, runId, startedAt };
  } finally {
    await client.end().catch(() => {});
  }
}

export async function recordQuarterlyArchiveFundSuccess({ runId, period, asOfDate, fund }) {
  if (!databaseConfigured()) return { enabled: false, ok: false };
  const client = await createPgClient();
  const schema = quoteIdent(databaseSchema());
  const attemptedAt = new Date().toISOString();
  const snapshots = Array.isArray(fund?.snapshots) ? fund.snapshots : [];
  const hasTargetSnapshot = snapshots.some((snapshot) => snapshot.period === period || snapshot.asOfDate === asOfDate);
  const status = hasTargetSnapshot ? "success" : "stale";
  const statusError = hasTargetSnapshot ? null : `天天基金暂未披露 ${period} / ${asOfDate} 持仓`;
  let holdingCount = 0;

  try {
    await ensureSchema(client);
    await client.query("BEGIN");
    await upsertArchiveFund(client, fund);

    for (const snapshot of snapshots) {
      await client.query(
        `INSERT INTO ${schema}.fund_archive_snapshots
         (fund_code, period, as_of_date, published_at, total_market_value, source_url, raw)
         VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)
         ON CONFLICT (fund_code, as_of_date)
         DO UPDATE SET
           period = EXCLUDED.period,
           published_at = EXCLUDED.published_at,
           total_market_value = EXCLUDED.total_market_value,
           source_url = EXCLUDED.source_url,
           raw = EXCLUDED.raw,
           updated_at = now()`,
        [
          fund.code,
          snapshot.period || null,
          snapshot.asOfDate,
          snapshot.publishedAt || null,
          numberOrNull(snapshot.totalMarketValue),
          snapshot.sourceUrl || null,
          json(snapshot)
        ]
      );
      await client.query(
        `DELETE FROM ${schema}.fund_archive_holdings
         WHERE fund_code = $1 AND as_of_date = $2`,
        [fund.code, snapshot.asOfDate]
      );
      for (const holding of snapshot.holdings || []) {
        holdingCount += 1;
        await client.query(
          `INSERT INTO ${schema}.fund_archive_holdings
           (fund_code, as_of_date, stock_code, stock_name, market, industry, weight, shares, market_value, rank, raw)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)
           ON CONFLICT (fund_code, as_of_date, stock_code)
           DO UPDATE SET
             stock_name = EXCLUDED.stock_name,
             market = EXCLUDED.market,
             industry = EXCLUDED.industry,
             weight = EXCLUDED.weight,
             shares = EXCLUDED.shares,
             market_value = EXCLUDED.market_value,
             rank = EXCLUDED.rank,
             raw = EXCLUDED.raw,
             updated_at = now()`,
          [
            fund.code,
            snapshot.asOfDate,
            holding.stockCode,
            holding.stockName || null,
            holding.market || null,
            holding.industry || null,
            numberOrNull(holding.weight),
            numberOrNull(holding.shares),
            numberOrNull(holding.marketValue),
            Number.isFinite(Number(holding.rank)) ? Number(holding.rank) : null,
            json(holding)
          ]
        );
      }
    }

    await upsertArchiveProgress(client, {
      period,
      fundCode: fund.code,
      status,
      runId,
      attemptedAt,
      successAt: status === "success" ? attemptedAt : null,
      error: statusError
    });
    await bumpArchiveRun(client, runId, {
      checked: 1,
      synced: status === "success" ? 1 : 0,
      stale: status === "stale" ? 1 : 0,
      failed: 0,
      error: statusError
    });
    await client.query("COMMIT");
    return {
      enabled: true,
      ok: true,
      status,
      snapshotCount: snapshots.length,
      holdingCount,
      message: statusError
    };
  } catch (error) {
    await client.query("ROLLBACK").catch(() => {});
    throw error;
  } finally {
    await client.end().catch(() => {});
  }
}

export async function recordQuarterlyArchiveFundFailure({ runId, period, fundCode, error }) {
  if (!databaseConfigured()) return { enabled: false, ok: false };
  const client = await createPgClient();
  const attemptedAt = new Date().toISOString();
  const message = error?.message || String(error || "抓取失败");

  try {
    await ensureSchema(client);
    await client.query("BEGIN");
    await upsertArchiveProgress(client, {
      period,
      fundCode,
      status: "failed",
      runId,
      attemptedAt,
      successAt: null,
      error: message
    });
    await bumpArchiveRun(client, runId, {
      checked: 1,
      synced: 0,
      stale: 0,
      failed: 1,
      error: message
    });
    await client.query("COMMIT");
    return { enabled: true, ok: true, status: "failed", message };
  } catch (failure) {
    await client.query("ROLLBACK").catch(() => {});
    throw failure;
  } finally {
    await client.end().catch(() => {});
  }
}

export async function finishQuarterlyArchiveRun({ runId, status = "success", error = null }) {
  if (!databaseConfigured()) return { enabled: false, ok: false };
  const client = await createPgClient();
  const schema = quoteIdent(databaseSchema());
  const finishedAt = new Date().toISOString();

  try {
    await ensureSchema(client);
    await client.query(
      `UPDATE ${schema}.fund_archive_runs
       SET status = $2, finished_at = $3, last_error = COALESCE($4, last_error)
       WHERE id = $1`,
      [runId, status, finishedAt, error]
    );
    return { enabled: true, ok: true, runId, status, finishedAt };
  } finally {
    await client.end().catch(() => {});
  }
}

export function buildDatabaseSnapshot(store = {}) {
  const catalog = Array.isArray(store.catalog) ? store.catalog : [];
  const trackedFunds = Array.isArray(store.trackedFunds) ? store.trackedFunds : [];
  const users = Array.isArray(store.users) ? store.users : [];
  const roles = Array.isArray(store.roles) ? store.roles : [];
  const alerts = Array.isArray(store.alerts) ? store.alerts : [];
  const funds = catalog.map((fund) => ({
    code: fund.code,
    name: fund.name,
    company: fund.company,
    manager: fund.manager,
    type: fund.type,
    riskLevel: fund.riskLevel,
    inceptionDate: fund.inceptionDate || null,
    aum: numberOrNull(fund.aum),
    raw: fund,
    dataSource: fund.dataSource || null
  }));

  const snapshots = [];
  const holdings = [];
  const holdingChanges = [];
  for (const fund of catalog) {
    const fundSnapshots = [...(fund.snapshots || [])]
      .filter((snapshot) => snapshot.asOfDate)
      .sort((a, b) => String(b.asOfDate || "").localeCompare(String(a.asOfDate || "")));
    for (let index = 0; index < fundSnapshots.length; index += 1) {
      const snapshot = fundSnapshots[index];
      const previousSnapshot = fundSnapshots[index + 1] || { holdings: [] };
      snapshots.push({
        fundCode: fund.code,
        period: snapshot.period,
        asOfDate: snapshot.asOfDate,
        publishedAt: snapshot.publishedAt || null,
        totalMarketValue: numberOrNull(snapshot.totalMarketValue),
        raw: snapshot
      });
      for (const holding of snapshot.holdings || []) {
        holdings.push({
          fundCode: fund.code,
          asOfDate: snapshot.asOfDate,
          stockCode: holding.stockCode,
          stockName: holding.stockName,
          market: holding.market,
          industry: holding.industry,
          weight: numberOrNull(holding.weight),
          shares: numberOrNull(holding.shares),
          marketValue: numberOrNull(holding.marketValue),
          rank: Number.isFinite(Number(holding.rank)) ? Number(holding.rank) : null,
          raw: holding
        });
      }
      for (const change of compareHoldings(snapshot.holdings || [], previousSnapshot.holdings || [])) {
        holdingChanges.push({
          fundCode: fund.code,
          period: snapshot.period,
          asOfDate: snapshot.asOfDate,
          previousPeriod: previousSnapshot.period || null,
          previousAsOfDate: previousSnapshot.asOfDate || null,
          ...change
        });
      }
    }
  }

  return {
    settings: store.settings || {},
    providerStatus: store.providerStatus || {},
    users,
    roles,
    trackedFunds,
    funds,
    snapshots,
    holdings,
    holdingChanges,
    alerts,
    counts: {
      users: users.length,
      roles: roles.length,
      trackedFunds: trackedFunds.length,
      funds: funds.length,
      snapshots: snapshots.length,
      holdings: holdings.length,
      holdingChanges: holdingChanges.length,
      alerts: alerts.length
    }
  };
}

async function createPgClient() {
  const { Client } = await loadPgModule();
  const client = new Client({
    connectionString: databaseUrl(),
    ssl: postgresSslOptions()
  });
  await client.connect();
  return client;
}

async function loadPgModule() {
  pgModulePromise ||= import("pg").catch((error) => {
    throw new Error(`DATABASE_URL 已配置，但缺少 pg 依赖或 PostgreSQL 驱动不可用：${error.message}`);
  });
  return pgModulePromise;
}

async function ensureSchema(client) {
  const schemaName = databaseSchema();
  const schema = quoteIdent(schemaName);
  await client.query(`CREATE SCHEMA IF NOT EXISTS ${schema}`);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.database_sync_runs (
      id text PRIMARY KEY,
      reason text NOT NULL,
      status text NOT NULL,
      started_at timestamptz NOT NULL,
      finished_at timestamptz,
      source_stats jsonb NOT NULL DEFAULT '{}'::jsonb,
      synced_stats jsonb NOT NULL DEFAULT '{}'::jsonb,
      error text
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.users (
      id text PRIMARY KEY,
      name text NOT NULL,
      email text NOT NULL,
      password_hash text,
      role text,
      team text,
      status text,
      last_login_at timestamptz,
      raw jsonb NOT NULL DEFAULT '{}'::jsonb
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.roles (
      key text PRIMARY KEY,
      name text NOT NULL,
      scope text,
      raw jsonb NOT NULL DEFAULT '{}'::jsonb
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.funds (
      code text PRIMARY KEY,
      name text NOT NULL,
      company text,
      manager text,
      type text,
      risk_level text,
      inception_date date,
      aum numeric,
      data_source jsonb NOT NULL DEFAULT '{}'::jsonb,
      raw jsonb NOT NULL DEFAULT '{}'::jsonb,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.tracked_funds (
      code text NOT NULL REFERENCES ${schema}.funds(code) ON DELETE CASCADE,
      owner_id text NOT NULL DEFAULT 'system',
      labels jsonb NOT NULL DEFAULT '[]'::jsonb,
      source text,
      created_at timestamptz,
      last_sync_at timestamptz,
      discovery jsonb NOT NULL DEFAULT '{}'::jsonb,
      raw jsonb NOT NULL DEFAULT '{}'::jsonb
    )
  `);
  await client.query(`ALTER TABLE ${schema}.tracked_funds ADD COLUMN IF NOT EXISTS owner_id text`);
  await client.query(`UPDATE ${schema}.tracked_funds SET owner_id = 'system' WHERE owner_id IS NULL OR owner_id = ''`);
  await client.query(`ALTER TABLE ${schema}.tracked_funds ALTER COLUMN owner_id SET DEFAULT 'system'`);
  await client.query(`ALTER TABLE ${schema}.tracked_funds ALTER COLUMN owner_id SET NOT NULL`);
  await client.query(`ALTER TABLE ${schema}.tracked_funds DROP CONSTRAINT IF EXISTS tracked_funds_pkey`);
  await client.query(`
    ALTER TABLE ${schema}.tracked_funds
    ADD CONSTRAINT tracked_funds_owner_code_pkey PRIMARY KEY (owner_id, code)
  `).catch((error) => {
    if (!String(error.message || "").includes("already exists")) throw error;
  });
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.fund_snapshots (
      fund_code text NOT NULL REFERENCES ${schema}.funds(code) ON DELETE CASCADE,
      period text,
      as_of_date date NOT NULL,
      published_at timestamptz,
      total_market_value numeric,
      raw jsonb NOT NULL DEFAULT '{}'::jsonb,
      PRIMARY KEY (fund_code, as_of_date)
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.fund_holdings (
      fund_code text NOT NULL,
      as_of_date date NOT NULL,
      stock_code text NOT NULL,
      stock_name text,
      market text,
      industry text,
      weight numeric,
      shares numeric,
      market_value numeric,
      rank integer,
      raw jsonb NOT NULL DEFAULT '{}'::jsonb,
      PRIMARY KEY (fund_code, as_of_date, stock_code),
      FOREIGN KEY (fund_code, as_of_date)
        REFERENCES ${schema}.fund_snapshots(fund_code, as_of_date)
        ON DELETE CASCADE
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.holding_changes (
      fund_code text NOT NULL,
      as_of_date date NOT NULL,
      stock_code text NOT NULL,
      period text,
      previous_period text,
      previous_as_of_date date,
      stock_name text,
      market text,
      industry text,
      action text,
      action_label text,
      current_weight numeric,
      previous_weight numeric,
      weight_change numeric,
      market_value_change numeric,
      current_shares numeric,
      previous_shares numeric,
      share_change_pct numeric,
      current_market_value numeric,
      previous_market_value numeric,
      rank integer,
      raw jsonb NOT NULL DEFAULT '{}'::jsonb,
      PRIMARY KEY (fund_code, as_of_date, stock_code),
      FOREIGN KEY (fund_code, as_of_date)
        REFERENCES ${schema}.fund_snapshots(fund_code, as_of_date)
        ON DELETE CASCADE
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.alerts (
      id text PRIMARY KEY,
      level text,
      title text,
      body text,
      created_at timestamptz,
      unread boolean,
      raw jsonb NOT NULL DEFAULT '{}'::jsonb
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.app_settings (
      key text PRIMARY KEY,
      value jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.provider_status (
      id text PRIMARY KEY,
      value jsonb NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.fund_archive_runs (
      id text PRIMARY KEY,
      period text NOT NULL,
      as_of_date date NOT NULL,
      trigger text NOT NULL,
      status text NOT NULL,
      started_at timestamptz NOT NULL,
      finished_at timestamptz,
      source text NOT NULL,
      source_url text,
      total_funds integer NOT NULL DEFAULT 0,
      checked_funds integer NOT NULL DEFAULT 0,
      synced_funds integer NOT NULL DEFAULT 0,
      stale_funds integer NOT NULL DEFAULT 0,
      failed_funds integer NOT NULL DEFAULT 0,
      last_error text,
      options jsonb NOT NULL DEFAULT '{}'::jsonb
    )
  `);
  await client.query(`ALTER TABLE ${schema}.fund_archive_runs ADD COLUMN IF NOT EXISTS stale_funds integer NOT NULL DEFAULT 0`);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.fund_archive_funds (
      code text PRIMARY KEY,
      name text NOT NULL,
      company text,
      manager text,
      type text,
      risk_level text,
      inception_date date,
      aum numeric,
      data_source jsonb NOT NULL DEFAULT '{}'::jsonb,
      raw jsonb NOT NULL DEFAULT '{}'::jsonb,
      updated_at timestamptz NOT NULL DEFAULT now()
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.fund_archive_snapshots (
      fund_code text NOT NULL REFERENCES ${schema}.fund_archive_funds(code) ON DELETE CASCADE,
      period text,
      as_of_date date NOT NULL,
      published_at timestamptz,
      total_market_value numeric,
      source_url text,
      raw jsonb NOT NULL DEFAULT '{}'::jsonb,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (fund_code, as_of_date)
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.fund_archive_holdings (
      fund_code text NOT NULL,
      as_of_date date NOT NULL,
      stock_code text NOT NULL,
      stock_name text,
      market text,
      industry text,
      weight numeric,
      shares numeric,
      market_value numeric,
      rank integer,
      raw jsonb NOT NULL DEFAULT '{}'::jsonb,
      updated_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (fund_code, as_of_date, stock_code),
      FOREIGN KEY (fund_code, as_of_date)
        REFERENCES ${schema}.fund_archive_snapshots(fund_code, as_of_date)
        ON DELETE CASCADE
    )
  `);
  await client.query(`
    CREATE TABLE IF NOT EXISTS ${schema}.fund_archive_progress (
      period text NOT NULL,
      fund_code text NOT NULL,
      status text NOT NULL,
      last_run_id text REFERENCES ${schema}.fund_archive_runs(id) ON DELETE SET NULL,
      last_attempt_at timestamptz,
      last_success_at timestamptz,
      error text,
      attempts integer NOT NULL DEFAULT 0,
      PRIMARY KEY (period, fund_code)
    )
  `);
  await client.query(`CREATE INDEX IF NOT EXISTS fund_holdings_stock_idx ON ${schema}.fund_holdings(stock_code, as_of_date DESC)`);
  await client.query(`CREATE INDEX IF NOT EXISTS holding_changes_period_idx ON ${schema}.holding_changes(period, action, stock_code)`);
  await client.query(`CREATE INDEX IF NOT EXISTS holding_changes_stock_idx ON ${schema}.holding_changes(stock_code, as_of_date DESC)`);
  await client.query(`CREATE INDEX IF NOT EXISTS fund_snapshots_as_of_idx ON ${schema}.fund_snapshots(as_of_date DESC)`);
  await client.query(`CREATE INDEX IF NOT EXISTS tracked_funds_owner_idx ON ${schema}.tracked_funds(owner_id)`);
  await client.query(`CREATE INDEX IF NOT EXISTS fund_archive_snapshots_as_of_idx ON ${schema}.fund_archive_snapshots(as_of_date DESC)`);
  await client.query(`CREATE INDEX IF NOT EXISTS fund_archive_holdings_stock_idx ON ${schema}.fund_archive_holdings(stock_code, as_of_date DESC)`);
  await client.query(`CREATE INDEX IF NOT EXISTS fund_archive_progress_status_idx ON ${schema}.fund_archive_progress(period, status)`);
}

async function clearMirrorTables(client) {
  const schema = quoteIdent(databaseSchema());
  for (const table of [
    "fund_holdings",
    "holding_changes",
    "fund_snapshots",
    "tracked_funds",
    "funds",
    "alerts",
    "roles",
    "users",
    "app_settings",
    "provider_status"
  ]) {
    await client.query(`DELETE FROM ${schema}.${quoteIdent(table)}`);
  }
}

async function insertMirrorRows(client, snapshot) {
  const schema = quoteIdent(databaseSchema());

  for (const user of snapshot.users) {
    await client.query(
      `INSERT INTO ${schema}.users (id, name, email, password_hash, role, team, status, last_login_at, raw)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
      [user.id, user.name, user.email, user.passwordHash || null, user.role, user.team, user.status, user.lastLoginAt || null, json(user)]
    );
  }

  for (const role of snapshot.roles) {
    await client.query(
      `INSERT INTO ${schema}.roles (key, name, scope, raw)
       VALUES ($1, $2, $3, $4::jsonb)`,
      [role.key, role.name, role.scope || null, json(role)]
    );
  }

  for (const fund of snapshot.funds) {
    await client.query(
      `INSERT INTO ${schema}.funds
       (code, name, company, manager, type, risk_level, inception_date, aum, data_source, raw)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb)`,
      [
        fund.code,
        fund.name,
        fund.company || null,
        fund.manager || null,
        fund.type || null,
        fund.riskLevel || null,
        fund.inceptionDate || null,
        fund.aum,
        json(fund.dataSource || {}),
        json(fund.raw)
      ]
    );
  }

  for (const tracked of snapshot.trackedFunds) {
    await client.query(
      `INSERT INTO ${schema}.tracked_funds
       (code, owner_id, labels, source, created_at, last_sync_at, discovery, raw)
       VALUES ($1, $2, $3::jsonb, $4, $5, $6, $7::jsonb, $8::jsonb)`,
      [
        tracked.code,
        tracked.ownerId || "system",
        json(tracked.labels || []),
        tracked.source || null,
        tracked.createdAt || null,
        tracked.lastSyncAt || null,
        json(tracked.discovery || {}),
        json(tracked)
      ]
    );
  }

  for (const fundSnapshot of snapshot.snapshots) {
    await client.query(
      `INSERT INTO ${schema}.fund_snapshots
       (fund_code, period, as_of_date, published_at, total_market_value, raw)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb)`,
      [
        fundSnapshot.fundCode,
        fundSnapshot.period || null,
        fundSnapshot.asOfDate,
        fundSnapshot.publishedAt || null,
        fundSnapshot.totalMarketValue,
        json(fundSnapshot.raw)
      ]
    );
  }

  for (const holding of snapshot.holdings) {
    await client.query(
      `INSERT INTO ${schema}.fund_holdings
       (fund_code, as_of_date, stock_code, stock_name, market, industry, weight, shares, market_value, rank, raw)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11::jsonb)`,
      [
        holding.fundCode,
        holding.asOfDate,
        holding.stockCode,
        holding.stockName || null,
        holding.market || null,
        holding.industry || null,
        holding.weight,
        holding.shares,
        holding.marketValue,
        holding.rank,
        json(holding.raw)
      ]
    );
  }

  for (const change of snapshot.holdingChanges) {
    await client.query(
      `INSERT INTO ${schema}.holding_changes
       (fund_code, as_of_date, stock_code, period, previous_period, previous_as_of_date,
        stock_name, market, industry, action, action_label, current_weight, previous_weight,
        weight_change, market_value_change, current_shares, previous_shares, share_change_pct,
        current_market_value, previous_market_value, rank, raw)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22::jsonb)`,
      [
        change.fundCode,
        change.asOfDate,
        change.stockCode,
        change.period || null,
        change.previousPeriod || null,
        change.previousAsOfDate || null,
        change.stockName || null,
        change.market || null,
        change.industry || null,
        change.action || null,
        change.actionLabel || null,
        numberOrNull(change.currentWeight),
        numberOrNull(change.previousWeight),
        numberOrNull(change.weightChange),
        numberOrNull(change.marketValueChange),
        numberOrNull(change.currentShares),
        numberOrNull(change.previousShares),
        numberOrNull(change.shareChangePct),
        numberOrNull(change.currentMarketValue),
        numberOrNull(change.previousMarketValue),
        Number.isFinite(Number(change.rank)) ? Number(change.rank) : null,
        json(change)
      ]
    );
  }

  for (const alert of snapshot.alerts) {
    await client.query(
      `INSERT INTO ${schema}.alerts (id, level, title, body, created_at, unread, raw)
       VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
      [alert.id, alert.level || null, alert.title || null, alert.body || null, alert.createdAt || null, Boolean(alert.unread), json(alert)]
    );
  }

  await client.query(
    `INSERT INTO ${schema}.app_settings (key, value)
     VALUES ($1, $2::jsonb)`,
    ["default", json(snapshot.settings)]
  );
  await client.query(
    `INSERT INTO ${schema}.provider_status (id, value)
     VALUES ($1, $2::jsonb)`,
    ["default", json(snapshot.providerStatus)]
  );
}

async function upsertArchiveFund(client, fund) {
  const schema = quoteIdent(databaseSchema());
  await client.query(
    `INSERT INTO ${schema}.fund_archive_funds
     (code, name, company, manager, type, risk_level, inception_date, aum, data_source, raw)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb, $10::jsonb)
     ON CONFLICT (code)
     DO UPDATE SET
       name = EXCLUDED.name,
       company = EXCLUDED.company,
       manager = EXCLUDED.manager,
       type = EXCLUDED.type,
       risk_level = EXCLUDED.risk_level,
       inception_date = EXCLUDED.inception_date,
       aum = EXCLUDED.aum,
       data_source = EXCLUDED.data_source,
       raw = EXCLUDED.raw,
       updated_at = now()`,
    [
      fund.code,
      fund.name || `基金 ${fund.code}`,
      fund.company || null,
      fund.manager || null,
      fund.type || null,
      fund.riskLevel || null,
      fund.inceptionDate || null,
      numberOrNull(fund.aum),
      json(fund.dataSource || {}),
      json(fund)
    ]
  );
}

async function upsertArchiveProgress(client, item) {
  const schema = quoteIdent(databaseSchema());
  await client.query(
    `INSERT INTO ${schema}.fund_archive_progress AS progress
     (period, fund_code, status, last_run_id, last_attempt_at, last_success_at, error, attempts)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 1)
     ON CONFLICT (period, fund_code)
     DO UPDATE SET
       status = EXCLUDED.status,
       last_run_id = EXCLUDED.last_run_id,
       last_attempt_at = EXCLUDED.last_attempt_at,
       last_success_at = COALESCE(EXCLUDED.last_success_at, progress.last_success_at),
       error = EXCLUDED.error,
       attempts = progress.attempts + 1`,
    [
      item.period,
      item.fundCode,
      item.status,
      item.runId,
      item.attemptedAt,
      item.successAt,
      item.error
    ]
  );
}

async function bumpArchiveRun(client, runId, delta = {}) {
  const schema = quoteIdent(databaseSchema());
  await client.query(
    `UPDATE ${schema}.fund_archive_runs
     SET checked_funds = checked_funds + $2,
         synced_funds = synced_funds + $3,
         stale_funds = stale_funds + $4,
         failed_funds = failed_funds + $5,
         last_error = COALESCE($6, last_error)
     WHERE id = $1`,
    [
      runId,
      Number(delta.checked || 0),
      Number(delta.synced || 0),
      Number(delta.stale || 0),
      Number(delta.failed || 0),
      delta.error || null
    ]
  );
}

function mapArchiveRun(row) {
  return {
    id: row.id,
    period: row.period,
    asOfDate: formatDbDate(row.as_of_date),
    trigger: row.trigger,
    status: row.status,
    startedAt: row.started_at?.toISOString?.() || row.started_at || null,
    finishedAt: row.finished_at?.toISOString?.() || row.finished_at || null,
    source: row.source,
    sourceUrl: row.source_url,
    totalFunds: Number(row.total_funds || 0),
    checkedFunds: Number(row.checked_funds || 0),
    syncedFunds: Number(row.synced_funds || 0),
    staleFunds: Number(row.stale_funds || 0),
    failedFunds: Number(row.failed_funds || 0),
    lastError: row.last_error,
    options: row.options || {}
  };
}

function mapArchiveProgress(row) {
  return {
    tracked: Number(row.tracked || 0),
    success: Number(row.success || 0),
    stale: Number(row.stale || 0),
    failed: Number(row.failed || 0),
    lastAttemptAt: row.last_attempt_at?.toISOString?.() || row.last_attempt_at || null,
    lastSuccessAt: row.last_success_at?.toISOString?.() || row.last_success_at || null
  };
}

function formatDbDate(value) {
  if (!value) return null;
  if (typeof value === "string") return value.slice(0, 10);
  return value.toISOString?.().slice(0, 10) || String(value).slice(0, 10);
}

function databaseUrl() {
  return String(process.env.DATABASE_URL || "").trim();
}

function databaseSchema() {
  return String(process.env.DATABASE_SCHEMA || DEFAULT_SCHEMA).trim() || DEFAULT_SCHEMA;
}

function postgresSslOptions() {
  const explicit = String(process.env.DATABASE_SSL || "").trim().toLowerCase();
  if (explicit === "false" || explicit === "0" || explicit === "off") return false;
  if (explicit === "true" || explicit === "1" || explicit === "on") {
    return { rejectUnauthorized: process.env.DATABASE_SSL_REJECT_UNAUTHORIZED !== "false" };
  }
  return /(?:localhost|127\.0\.0\.1)(?::\d+)?\//.test(databaseUrl()) ? false : { rejectUnauthorized: false };
}

function quoteIdent(value) {
  return `"${String(value).replaceAll('"', '""')}"`;
}

function json(value) {
  return JSON.stringify(value ?? null);
}

function numberOrNull(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}
