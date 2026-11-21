import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { budgetSummary, buildDashboard, computeSafeToSpend } from '@clarity/engine';
import { encryptRecord } from '@clarity/security';
import { createNobleProvider } from '@clarity/security/noble';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import type { InsightState, Transaction, WorkspaceData } from '@clarity/shared';
import {
  addTransaction, clearInsightStates, deleteTransaction, engineInput, evaluate, exportTransactionsCsv, insightRetentionStart, isStaleInsightState,
  MemoryAdapter, onboard, setInsightState, WorkspaceStore,
} from '../src';

/**
 * Phase 6F: saved insight dismissals and acknowledgements (table `insightStates`), through the real store and real
 * encryption (noble = mobile, WebCrypto = web). No schema version change: older apps skip the table and keep its rows.
 */
const noble = createNobleProvider((n) => new Uint8Array(randomBytes(n)));
const web = createWebCryptoProvider(globalThis.crypto);
const NOW = 1_790_000_000_000;
const TODAY = '2026-11-13';
const PASS = 'correct horse battery';
const KEY = 'recurring:USD:whole foods market:monthly'; // a key with a payee name in it
const opsOf = (r: unknown) => (Array.isArray(r) ? r : (r as { ops: never[] }).ops);

async function fresh(provider = noble, adapter = new MemoryAdapter()) {
  const { store, recoveryKey } = await WorkspaceStore.create(adapter, provider, PASS, { withRecoveryKey: true, now: NOW });
  await store.apply(onboard(store.ctx(NOW, TODAY), {
    checkingBalanceCents: 120000,
    pay: { schedule: { freq: 'weekly', interval: 2, anchor: '2026-11-20' }, amountCents: 180000 },
    bill: { name: 'Rent', amountCents: 140000, date: '2026-12-01', monthly: true },
  }), { now: NOW });
  const acct = store.data.accounts[0]!.id;
  await store.apply(opsOf(addTransaction(store.ctx(NOW, TODAY), { kind: 'expense', accountId: acct, date: '2026-11-10', amountCents: 4210, merchant: 'Whole Foods Market', categoryId: null, notes: '' } as never)), { now: NOW });
  const tx = store.data.transactions.find((t) => t.merchant === 'Whole Foods Market')!;
  return { store, adapter, recoveryKey: recoveryKey!, tx };
}
const dismiss = (store: WorkspaceStore, txIds: string[], key = KEY, fp = 'likely|new|fixed|monthly', period?: string) =>
  store.apply(setInsightState(store.ctx(NOW, TODAY), { insightKey: key, fingerprint: fp, evidenceTxIds: txIds, ...(period ? { period } : {}) }, 'dismissed'), { undoLabel: 'Dismiss insight', now: NOW });

describe('storage and privacy', () => {
  it('a workspace without the table loads it as an empty list', async () => {
    const { store, adapter } = await fresh();
    expect([...adapter.rows.keys()].some((k) => k.startsWith('insightStates/'))).toBe(false);
    const again = await WorkspaceStore.unlock(adapter, noble, { passphrase: PASS });
    expect(again.data.insightStates).toEqual([]);
    expect(store.data.insightStates).toEqual([]);
  });

  it('the row id is random (ins_ + 16 base-36); the key, fingerprint and evidence ids are only in the ciphertext', async () => {
    const { store, adapter, tx } = await fresh();
    await dismiss(store, [tx.id]);
    const rows = [...adapter.rows.values()].filter((r) => r.table === 'insightStates');
    expect(rows).toHaveLength(1);
    expect(rows[0]!.id).toMatch(/^ins_[0-9a-z]{16}$/);
    const stored = JSON.stringify([...adapter.rows.values()]);
    // (transaction ids are already plain-text row ids of the transactions table; the key, payee and fingerprint never are)
    for (const secret of [KEY, 'whole foods', 'likely|new|fixed|monthly']) expect(stored.toLowerCase()).not.toContain(secret.toLowerCase());
    expect(stored).not.toContain('whole foods market:monthly');
    const backup = await store.exportBackup('web', NOW);
    expect(backup.toLowerCase()).not.toContain('whole foods');
    expect(backup).not.toContain(KEY);
    expect(backup).not.toContain('likely|new');
    const s = store.data.insightStates[0]!;
    expect(s).toMatchObject({ insightKey: KEY, status: 'dismissed', fingerprint: 'likely|new|fixed|monthly', evidenceTxIds: [tx.id], createdAt: NOW, updatedAt: NOW });
  });

  it('dismissing and acknowledging don\'t touch settings (the backup reminder count is unchanged)', async () => {
    const { store, tx } = await fresh();
    const before = JSON.stringify(store.data.settings);
    await dismiss(store, [tx.id]);
    await store.apply(setInsightState(store.ctx(NOW, TODAY), { insightKey: 'x', fingerprint: '1', evidenceTxIds: [] }, 'acknowledged'), { now: NOW });
    expect(JSON.stringify(store.data.settings)).toBe(before);
  });

  it('an existing record keeps its row id when the user acts again (one row per finding)', async () => {
    const { store, tx } = await fresh();
    await dismiss(store, [tx.id]);
    const id = store.data.insightStates[0]!.id;
    await store.apply(setInsightState(store.ctx(NOW + 1, TODAY), { insightKey: KEY, fingerprint: 'likely|new|variable|monthly', evidenceTxIds: [tx.id] }, 'acknowledged'), { now: NOW + 1 });
    expect(store.data.insightStates).toHaveLength(1);
    expect(store.data.insightStates[0]).toMatchObject({ id, status: 'acknowledged', fingerprint: 'likely|new|variable|monthly', createdAt: NOW, updatedAt: NOW + 1 });
  });
});

describe('older readers, backup and restore', () => {
  it('a table the app doesn\'t know is skipped on load, kept through ordinary writes, in backups and after restore', async () => {
    const { store, adapter } = await fresh();
    // what an older app sees: a row in a table it doesn't know (Phase 6F's table, to a Phase 6E app)
    const future = await encryptRecord(noble, store.exportMasterKey(), store.vaultId, { table: 'futureTable', id: 'fut_1', value: { id: 'fut_1', x: 1 }, keyVersion: adapter.meta!.keyVersion, updatedAt: NOW, deviceId: 'old' });
    await adapter.writeRows([future]);
    const reopened = await WorkspaceStore.unlock(adapter, noble, { passphrase: PASS });
    expect(Object.keys(reopened.data)).not.toContain('futureTable');
    await reopened.apply(opsOf(addTransaction(reopened.ctx(NOW, TODAY), { kind: 'expense', accountId: reopened.data.accounts[0]!.id, date: '2026-11-11', amountCents: 500, merchant: 'Kiosk', categoryId: null, notes: '' } as never)), { now: NOW });
    expect(adapter.rows.has('futureTable/fut_1')).toBe(true);
    const text = await reopened.exportBackup('test', NOW);
    expect(JSON.parse(text).rows.some((r: { table: string }) => r.table === 'futureTable')).toBe(true);
    const target = new MemoryAdapter('other');
    await WorkspaceStore.restoreBackup(target, noble, text, { passphrase: PASS });
    expect(target.rows.has('futureTable/fut_1')).toBe(true);
  });

  /**
   * The same records, whatever order storage returns them in (rows are read back in an order that depends on their
   * random ids). Each record is keyed by its own unique id and compared in full (every field), so a missing, extra,
   * changed or re-identified record still fails; a duplicate id fails the explicit uniqueness check first (a map would
   * otherwise hide it), and the counts must match.
   */
  const sameRecords = (actual: readonly { id: string }[], expected: readonly { id: string }[]) => {
    expect(new Set(actual.map((r) => r.id)).size).toBe(actual.length);
    expect(new Set(expected.map((r) => r.id)).size).toBe(expected.length);
    expect(actual).toHaveLength(expected.length);
    expect(Object.fromEntries(actual.map((r) => [r.id, r]))).toEqual(Object.fromEntries(expected.map((r) => [r.id, r])));
  };

  it('backup → restore keeps insight state, web → mobile and back (two crypto providers, two adapters)', async () => {
    const { store, recoveryKey, tx } = await fresh(web);
    await dismiss(store, [tx.id]);
    await store.apply(setInsightState(store.ctx(NOW, TODAY), { insightKey: 'unusual:USD:large:x', fingerprint: '12345', evidenceTxIds: [] }, 'acknowledged'), { now: NOW });
    expect(store.data.insightStates).toHaveLength(2); // one dismissed, one acknowledged
    const phone = await WorkspaceStore.restoreBackup(new MemoryAdapter('phone'), noble, await store.exportBackup('web', NOW), { recoveryKey });
    sameRecords(phone.data.insightStates, store.data.insightStates);
    const webAgain = await WorkspaceStore.restoreBackup(new MemoryAdapter('web2'), web, await phone.exportBackup('android', NOW), { passphrase: PASS });
    sameRecords(webAgain.data.insightStates, store.data.insightStates);
  });

  it('restore replaces the state; wipe removes it', async () => {
    const { store, adapter, tx } = await fresh();
    const empty = await store.exportBackup('test', NOW); // before any dismissal
    await dismiss(store, [tx.id]);
    const restored = await WorkspaceStore.restoreBackup(adapter, noble, empty, { passphrase: PASS });
    expect(restored.data.insightStates).toEqual([]);
    await dismiss(restored, [tx.id]);
    await restored.wipe();
    expect([...adapter.rows.keys()]).toEqual([]);
  });

  it('undo brings back the previous state (dismissed → none; acknowledged → dismissed)', async () => {
    const { store, tx } = await fresh();
    await dismiss(store, [tx.id]);
    expect(await store.undo()).toBe('Dismiss insight');
    expect(store.data.insightStates).toEqual([]);
    await dismiss(store, [tx.id]);
    await store.apply(setInsightState(store.ctx(NOW, TODAY), { insightKey: KEY, fingerprint: 'likely|new|fixed|monthly', evidenceTxIds: [tx.id] }, 'acknowledged'), { undoLabel: 'Mark insight as reviewed', now: NOW });
    await store.undo();
    expect(store.data.insightStates[0]!.status).toBe('dismissed');
    await store.apply(clearInsightStates(store.ctx(NOW, TODAY), [KEY]), { undoLabel: 'Show dismissed insights', now: NOW });
    expect(store.data.insightStates).toEqual([]);
    await store.undo();
    expect(store.data.insightStates).toHaveLength(1);
  });
});

describe('stale records', () => {
  const st = (p: Partial<InsightState>): InsightState => ({ id: 'ins_x', insightKey: 'k', status: 'dismissed', fingerprint: 'f', evidenceTxIds: [], createdAt: 0, updatedAt: 0, ...p });
  const data = { transactions: [{ id: 'tx_a' }, { id: 'tx_b' }] as Transaction[] };

  it('13 calendar months including the current one: in Nov 2026, Nov 2025 onward (Jan 2026 → Jan 2025; Dec → Dec)', () => {
    expect(insightRetentionStart('2026-11-13')).toBe('2025-11');
    expect(insightRetentionStart('2026-01-31')).toBe('2025-01');
    expect(insightRetentionStart('2026-12-01')).toBe('2025-12');
    expect(isStaleInsightState(st({ period: '2025-11' }), data, '2026-11-13')).toBe(false);
    expect(isStaleInsightState(st({ period: '2025-10' }), data, '2026-11-13')).toBe(true);
  });
  it('evidence: stale only when every referenced transaction is gone; an empty list never counts as gone', () => {
    expect(isStaleInsightState(st({ evidenceTxIds: [] }), data, TODAY)).toBe(false);
    expect(isStaleInsightState(st({ evidenceTxIds: ['tx_a', 'tx_gone'] }), data, TODAY)).toBe(false);
    expect(isStaleInsightState(st({ evidenceTxIds: ['tx_gone1', 'tx_gone2'] }), data, TODAY)).toBe(true);
  });
  it('stale records are removed in the same write as the next dismiss or acknowledge, never by loading', async () => {
    const { store, adapter, tx } = await fresh();
    await dismiss(store, [tx.id], 'unusual:USD:large:a');
    await dismiss(store, [], 'recurring:USD:kiosk:weekly'); // no evidence ids: kept
    await dismiss(store, [], 'spending:USD:month:2025-09:total:all', 'up', '2025-09'); // older than Nov 2025 (written last, so nothing prunes it yet)
    await store.apply(opsOf(deleteTransaction(store.ctx(NOW, TODAY), tx.id)), { now: NOW });
    const reopened = await WorkspaceStore.unlock(adapter, noble, { passphrase: PASS });
    expect(reopened.data.insightStates).toHaveLength(3); // opening changes nothing
    await reopened.apply(setInsightState(reopened.ctx(NOW, TODAY), { insightKey: 'k:new', fingerprint: '1', evidenceTxIds: [] }, 'acknowledged'), { now: NOW });
    expect(reopened.data.insightStates.map((s) => s.insightKey).sort()).toEqual(['k:new', 'recurring:USD:kiosk:weekly']);
  });
});

describe('financial integrity', () => {
  it('engine input, Safe to Spend, dashboard, What-if starting figures, budgets and CSV are identical with and without insight state', async () => {
    const { store, tx } = await fresh();
    const snap = (d: WorkspaceData) => JSON.stringify([
      engineInput(d, TODAY), computeSafeToSpend(engineInput(d, TODAY)), buildDashboard(engineInput(d, TODAY)), evaluate(d, TODAY),
      budgetSummary(d.categories, d.transactions, '2026-11-01', '2026-11-30'), exportTransactionsCsv(d),
    ]);
    const before = snap(store.data);
    await dismiss(store, [tx.id]);
    await store.apply(setInsightState(store.ctx(NOW, TODAY), { insightKey: 'spending:USD:mtd:2026-11:total:all', fingerprint: 'up|2', evidenceTxIds: [tx.id], period: '2026-11' }, 'acknowledged'), { now: NOW });
    expect(store.data.insightStates).toHaveLength(2);
    expect(snap(store.data)).toBe(before);
    expect(Object.keys(engineInput(store.data, TODAY))).not.toContain('insightStates');
  });
});
