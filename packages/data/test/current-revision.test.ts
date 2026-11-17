import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createNobleProvider } from '@clarity/security/noble';
import { addTransaction, createAccount, MemoryAdapter, WorkspaceStore } from '../src';

/**
 * Phase 7B: `currentRevision` is a read-only view of the storage revision (for Ask Clarity's out-of-date check). It
 * changes with every saved change and undo, and can't be assigned.
 */
const provider = createNobleProvider((n) => new Uint8Array(randomBytes(n)));

describe('WorkspaceStore.currentRevision', () => {
  it('changes on every saved change and undo, matches the adapter, and is read-only', async () => {
    const adapter = new MemoryAdapter('web');
    const { store } = await WorkspaceStore.create(adapter, provider, 'correct horse battery', { withRecoveryKey: false, now: 0 });
    const r0 = store.currentRevision;
    const ctx = () => store.ctx(Date.UTC(2026, 10, 17), '2026-11-17');
    const acct = createAccount(ctx(), { name: 'Checking', type: 'checking', currentBalanceCents: 10000, spendable: true });
    await store.apply(acct.ops);
    const r1 = store.currentRevision;
    expect(r1).not.toBe(r0);
    expect(r1).toBe(await adapter.loadRevision());
    const tx = addTransaction(ctx(), { accountId: acct.account.id, date: '2026-11-17', amountCents: 500, kind: 'expense', merchant: 'Bakery', categoryId: null, notes: '', status: 'confirmed' });
    await store.apply(tx.ops, { undoLabel: 'Add' });
    const r2 = store.currentRevision;
    expect(r2).not.toBe(r1);
    await store.undo();
    expect(store.currentRevision).not.toBe(r2);
    expect(store.currentRevision).toBe(await adapter.loadRevision());
    expect(() => { (store as unknown as { currentRevision: string }).currentRevision = 'x'; }).toThrow();
  });
});
