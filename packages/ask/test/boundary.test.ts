import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * Phase 7A: packages/ask is read-only and local by construction. Its source may import only an allow-list of
 * read-only functions from @clarity/data (never the store, an adapter or a data-changing command), and contains no
 * network, storage, logging, timer or UI code.
 */
const SRC = join(__dirname, '../src');
const files = readdirSync(SRC).filter((f) => f.endsWith('.ts')).map((f) => ({ f, text: readFileSync(join(SRC, f), 'utf8') }));

/** Everything packages/ask may take from @clarity/data: selectors, the in-memory simulation, read-only views and types. */
const DATA_ALLOWED = new Set(['engineInput', 'simulate', 'backupDue', 'queryTransactions', 'recurringAmountView', 'occurrenceChoices', 'validateScenario', 'ScenarioEdit', 'RecurringAmountView', 'type ScenarioEdit', 'type RecurringAmountView', 'compareSafeToSpend', 'type EventChange', 'type TracedTx', 'budgetSplit']); // Phase 8E: compareSafeToSpend only reads; Phase 9A: budgetSplit only reads (the engine's budgetSummary / spendingByCategory)
const CAPTURE_ALLOWED = new Set(['findAmounts', 'type AmountMatch', 'AmountMatch']);
const PACKAGES_ALLOWED = new Set(['@clarity/shared', '@clarity/engine', '@clarity/data', '@clarity/insights', '@clarity/capture']);

function imports(text: string) {
  const out: { from: string; names: string[] }[] = [];
  const re = /import\s+(type\s+)?\{([^}]*)\}\s+from\s+'([^']+)'|import\s+[^'{]*from\s+'([^']+)'|import\s*\(|require\s*\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    if (m[0].startsWith('import (') || m[0].startsWith('import(') || m[0].startsWith('require')) { out.push({ from: '<dynamic>', names: [] }); continue; }
    const from = m[3] ?? m[4]!;
    const names = (m[2] ?? '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => s.replace(/\s+as\s+\w+$/, ''));
    out.push({ from, names: m[1] ? names.map((n) => `type ${n}`) : names });
  }
  return out;
}

describe('packages/ask boundaries', () => {
  it('imports only the allowed packages, and from @clarity/data and @clarity/capture only read-only functions', () => {
    expect(files.length).toBeGreaterThan(8);
    for (const { f, text } of files) {
      for (const imp of imports(text)) {
        expect([f, imp.from === '<dynamic>' ? 'dynamic import' : 'ok']).toEqual([f, 'ok']);
        if (imp.from.startsWith('.')) continue;
        expect([f, PACKAGES_ALLOWED.has(imp.from)]).toEqual([f, true]);
        if (imp.from === '@clarity/data') for (const n of imp.names) expect([f, n, DATA_ALLOWED.has(n)]).toEqual([f, n, true]);
        if (imp.from === '@clarity/capture') for (const n of imp.names) expect([f, n, CAPTURE_ALLOWED.has(n)]).toEqual([f, n, true]);
      }
    }
  });
  it('no store, adapter, command, network, storage, logging, timer or UI code', () => {
    const FORBIDDEN = [
      /WorkspaceStore|StorageAdapter|MemoryAdapter|\.apply\(|applyOps|addTransaction|updateTransaction|deleteTransaction|saveCaptured|setInsightState|clearInsightStates|createRecurring|setOccurrenceException|commitImport/,
      /\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|navigator\./,
      /localStorage|sessionStorage|indexedDB|document\.|window\./,
      /console\.|setTimeout|setInterval/,
      /from 'react|from 'expo|react-native/,
    ];
    for (const { f, text } of files) for (const re of FORBIDDEN) expect([f, re.source, re.test(text)]).toEqual([f, re.source, false]);
  });
  it('the package depends only on Clarity’s own packages', () => {
    const pkg = JSON.parse(readFileSync(join(__dirname, '../package.json'), 'utf8')) as { dependencies: Record<string, string>; devDependencies?: unknown };
    expect(Object.keys(pkg.dependencies).sort()).toEqual(['@clarity/capture', '@clarity/data', '@clarity/engine', '@clarity/insights', '@clarity/shared']);
    expect(pkg.devDependencies).toBeUndefined();
  });
});
