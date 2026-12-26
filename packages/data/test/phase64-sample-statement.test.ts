import { afterEach, describe, expect, it } from 'vitest';
import { setLocale } from '@clarity/shared';
import { parseCsv } from '@clarity/import';
import { buildDemoWorkspace, sampleStatementCsv } from '../src';

/** Phase 64 (review L16): the made-up statement matches what the page says about it, on any day and in both languages. */
afterEach(() => setLocale('en'));

describe('the sample statement', () => {
  for (const today of ['2026-12-26', '2027-01-02', '2028-03-01'] as const)
    for (const lang of ['en', 'es'] as const)
      it(`has five rows, two of them purchases the sample already has (${today}, ${lang})`, () => {
        setLocale(lang);
        const rows = parseCsv(sampleStatementCsv(today)).rows.filter((r) => r.length === 3 && r[0] !== 'Date');
        expect(rows).toHaveLength(5);
        const data = buildDemoWorkspace(today, Date.parse(`${today}T10:00:00`));
        const checking = data.accounts.find((a) => a.type === 'checking')!.id;
        const cents = (s: string) => Math.round(Number(s) * 100);
        const already = rows.filter(([date, name, amount]) => data.transactions.some((t) => t.accountId === checking && t.date === date && t.merchant === name && t.amountCents === cents(amount!)));
        expect(already.map((r) => r[1])).toEqual(['Trader Joe’s', 'Shell']);
        for (const [date] of rows) expect(date! < today).toBe(true);
      });
});
