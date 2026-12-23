import { describe, expect, it } from 'vitest';
import { budgetAmount, budgetColumnChoices, budgetLineAmount, budgetTotalCheck, readBudgetPdf, suggestBudgetColumn, type PdfText } from '../src';

/** Lays rows out as a page would: each cell at its column's x, right-aligned when it is an amount. */
function page(rows: (string | null)[][], cols: number[], size = 11): PdfText[] {
  return rows.flatMap((r, i) => r.flatMap((s, c): PdfText[] => {
    if (!s) return [];
    const w = s.length * size * 0.5, num = /^[($€-]*[\d.,]+\)?$|^\$ ?-$/.test(s);
    return [{ s, x: num ? cols[c]! + 70 - w : cols[c]!, y: 60 + i * 20, w, h: size, page: 1 }];
  }));
}
const read = (items: PdfText[], month = 12) => {
  const pdf = readBudgetPdf(items, 'USD'), col = suggestBudgetColumn(pdf.columns, month) ?? '';
  return { pdf, col, lines: pdf.lines.map((l) => [l.kind, l.name, budgetLineAmount(l, pdf.columns, col, month)?.cents ?? null]), check: budgetTotalCheck(pdf, col, month) };
};

describe('Phase 43: amounts as people write them', () => {
  it.each([
    ['1,450', 145000], ['1.450', 145000], ['1.450,50', 145050], ['1,450.50', 145050], ['$ 90', 9000], ['90.5', 9050], ['18.000,00', 1800000], ['1,234,567.89', 123456789], ['$ -', 0],
  ])('%s', (text, cents) => expect(budgetAmount(text, 'USD')).toBe(cents));
  it('is not an amount: a word, a date, a percentage', () => {
    for (const t of ['Rent', '3/12', '10%', '']) expect(budgetAmount(t, 'USD')).toBeNull();
  });
});

describe('Phase 43: reading a budget', () => {
  it('uses the planned column, knows income, savings and totals, and checks the sum', () => {
    const r = read(page([
      ['Category', 'Budget', 'Actual'], ['INCOME', null, null], ['Paycheck', '4,200', '4,200'], ['EXPENSES', null, null],
      ['Rent', '1,450', '1,450'], ['Food', '450', '512'], ['Savings', '300', '300'], ['Total expenses', '2,200', '2,262'],
    ], [40, 200, 300]));
    expect(r.lines).toEqual([['income', 'Paycheck', 420000], ['spending', 'Rent', 145000], ['spending', 'Food', 45000], ['saving', 'Savings', 30000], ['total', 'Total expenses', 220000]]);
    expect(r.check).toEqual({ ok: true, statedCents: 220000, readCents: 220000 });
    expect(budgetColumnChoices(r.pdf).map((c) => c.label)).toEqual(['Budget', 'Actual']);
  });
  it('says so when the lines do not add up to the stated total', () => {
    const r = read(page([['Category', 'Budget'], ['Rent', '1,450'], ['Food', '450'], ['Total expenses', '2,000']], [40, 200]));
    expect(r.check).toEqual({ ok: false, statedCents: 200000, readCents: 190000 });
    // a bare "Total" may be of anything: without a match, nothing is claimed
    expect(read(page([['Category', 'Budget'], ['Rent', '1,450'], ['Food', '450'], ['Total', '2,000']], [40, 200])).check).toBeNull();
  });
  it('takes this month from a year of months', () => {
    const m = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const items = page([['Category', ...m], ['Rent', ...m.map((_, i) => String(1000 + i))], ['Food', ...m.map((_, i) => String(400 + i))], ['Gym', ...m.map(() => '30')]], [20, ...m.map((_, i) => 100 + i * 80)]);
    expect(read(items, 2).lines).toEqual([['spending', 'Rent', 100100], ['spending', 'Food', 40100], ['spending', 'Gym', 3000]]);
    expect(read(items, 12).lines[0]).toEqual(['spending', 'Rent', 101100]);
  });
  it('keeps each amount under its own heading when numbers stand on the right of their cells and some are blank', () => {
    const pdf = readBudgetPdf(page([['Category', 'Jan', 'Feb', 'Mar', 'Apr'], ['Rent', '1,000', null, '1,002', null], ['Food', null, '401', null, '403']], [20, 100, 180, 260, 340]), 'USD');
    expect(pdf.lines.map((l) => l.amounts)).toEqual([{ jan: 100000, mar: 100200 }, { feb: 40100, apr: 40300 }]);
    const blank = readBudgetPdf(page([['Category', 'Budget', 'Actual', 'Difference'], ['Rent', '1,450', null, null], ['Food', '450', null, null]], [20, 100, 180, 260]), 'USD');
    expect(blank.columns.map((c) => c.label)).toEqual(['Budget']);
  });
  it('turns weekly and yearly amounts into a month, and notices due dates', () => {
    const r = read(page([['Bill', 'Due date', 'Amount'], ['Rent', '1st', '$1,450'], ['Car insurance', '15', '$1,200/yr'], ['Cleaning', null, '$50 a week'], ['Netflix', '3/12', '$15.99']], [40, 160, 260]));
    expect(r.lines).toEqual([['spending', 'Rent', 145000], ['spending', 'Car insurance', 10000], ['spending', 'Cleaning', 21667], ['spending', 'Netflix', 1599]]);
    expect(r.pdf.lines.map((l) => l.due)).toEqual([true, true, false, true]);
  });
  it('reads plain lines, in English and Spanish, and a card payment for what it is', () => {
    expect(read(page([['Rent - $1,450'], ['Groceries: 400'], ['Credit card payment 200']], [40])).lines).toEqual([['spending', 'Rent', 145000], ['spending', 'Groceries', 40000], ['card', 'Credit card payment', 20000]]);
    expect(read(page([['Sueldo', '18.000,00'], ['Renta', '6.500,00'], ['Luz', '450,00'], ['Total de gastos', '6.950,00']], [40, 200])).lines).toEqual([['income', 'Sueldo', 1800000], ['spending', 'Renta', 650000], ['spending', 'Luz', 45000], ['total', 'Total de gastos', 695000]]);
  });
  it('a letter has no budget lines', () => expect(read(page([['Hello'], ['We want to save about 10% this year.']], [40])).lines).toEqual([]));
});
