import test from "node:test";
import assert from "node:assert/strict";
import { buildDatabaseSnapshot, databaseStatus } from "../src/database.mjs";
import { createSeedStore } from "../src/sampleData.mjs";

test("builds normalized database mirror rows from store", () => {
  const store = createSeedStore();
  const snapshot = buildDatabaseSnapshot(store);

  assert.equal(snapshot.counts.users, store.users.length);
  assert.equal(snapshot.counts.trackedFunds, store.trackedFunds.length);
  assert.equal(snapshot.counts.funds, store.catalog.length);
  assert.ok(snapshot.counts.snapshots > 0);
  assert.ok(snapshot.counts.holdings > 0);
  assert.ok(snapshot.counts.holdingChanges > 0);

  const holding = snapshot.holdings[0];
  assert.ok(holding.fundCode);
  assert.ok(holding.asOfDate);
  assert.ok(holding.stockCode);

  const change = snapshot.holdingChanges[0];
  assert.ok(change.period);
  assert.ok(change.action);
});

test("database status is disabled when DATABASE_URL is not configured", () => {
  const status = databaseStatus();
  assert.equal(status.enabled, Boolean(process.env.DATABASE_URL));
  assert.ok(status.schema);
});
