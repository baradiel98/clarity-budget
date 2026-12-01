import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createNobleProvider } from '@clarity/security/noble';
import { createWebCryptoProvider } from '@clarity/security/webcrypto';
import { darkScheme, oled, dark } from '@clarity/design-system';
import { buildDemoWorkspace, MemoryAdapter, onboard, updateSettings, WorkspaceStore } from '../src';

/**
 * Phase 11A: Settings › Preferences › Dark style (Dim or OLED). An optional setting: a workspace saved before it
 * existed has none, which means Dim, so no migration is needed. Saved like every other setting (encrypted), kept by
 * backups across web and mobile, and checked like the other settings (only Dim or OLED).
 */
const NOW = Date.UTC(2026, 10, 13, 15);
const PASS = 'correct horse battery';
const noble = createNobleProvider((k) => new Uint8Array(randomBytes(k)));
const web = createWebCryptoProvider(globalThis.crypto);

describe('Dark style setting', () => {
  it('a workspace without it reads as Dim; the sample data has none', () => {
    const d = buildDemoWorkspace('2026-11-13', NOW);
    expect(d.settings.darkStyle).toBeUndefined();
    expect(darkScheme(d.settings.darkStyle)).toBe(dark);
  });

  it('only Dim or OLED is accepted; the theme keeps its three values', () => {
    const d = buildDemoWorkspace('2026-11-13', NOW);
    const ctx = { data: d, now: NOW, today: '2026-11-13', newId: (p: string) => `${p}_x` };
    expect(updateSettings(ctx, { darkStyle: 'oled' })[0]).toMatchObject({ t: 'put', table: 'settings', value: { darkStyle: 'oled', theme: d.settings.theme } });
    expect(() => updateSettings(ctx, { darkStyle: 'black' as never })).toThrow('Choose Dim or OLED.');
    expect(() => updateSettings(ctx, { theme: 'blue' as never })).toThrow('Choose System, Light or Dark.');
  });

  it('saved encrypted, kept after lock → unlock and by a backup restored on the other platform', async () => {
    const adapter = new MemoryAdapter();
    const { store, recoveryKey } = await WorkspaceStore.create(adapter, web, PASS, { withRecoveryKey: true, now: NOW });
    await store.apply(onboard(store.ctx(NOW, '2026-11-13'), { checkingBalanceCents: 100000 }), { now: NOW });
    await store.apply(updateSettings(store.ctx(NOW, '2026-11-13'), { theme: 'dark', darkStyle: 'oled' }), { now: NOW });
    expect(JSON.stringify(await adapter.loadRows())).not.toContain('oled'); // only inside the ciphertext
    store.lock();
    const again = await WorkspaceStore.unlock(adapter, web, { passphrase: PASS });
    expect([again.data.settings.theme, again.data.settings.darkStyle]).toEqual(['dark', 'oled']);
    const phone = await WorkspaceStore.restoreBackup(new MemoryAdapter('phone'), noble, await again.exportBackup('web', NOW), { recoveryKey: recoveryKey! });
    expect(darkScheme(phone.data.settings.darkStyle)).toBe(oled);
  });
});
