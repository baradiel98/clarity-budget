import { afterEach, describe, expect, it } from 'vitest';
import { defaultCategories, setLocale, type Category } from '@clarity/shared';
import { budgetCategoryName, matchBudgetLine } from '../src';

const cats = defaultCategories(1);
const m = (name: string, section: string | null = null, list: readonly Category[] = cats) => { const r = matchBudgetLine({ name, section }, list); return r && (r.check ? `${r.categoryId}?` : r.categoryId); };
afterEach(() => setLocale('en'));

describe('Phase 43: which category a line means', () => {
  it.each([
    ['Food', 'cat_groceries'], ['GROCERIES', 'cat_groceries'], ['Eating out', 'cat_dining'], ['Rent', 'cat_housing'], ['Mortgage or rent', 'cat_housing'], ['Electricity', 'cat_utilities'],
    ['Phone', 'cat_internet'], ['Car insurance', 'cat_insurance'], ['Car maintenance', 'cat_transport'], ['Gym', 'cat_health'], ['Netflix', 'cat_subscriptions'], ['Misc', 'cat_other'],
    ['Comida', 'cat_groceries'], ['Renta', 'cat_housing'], ['Luz', 'cat_utilities'], ['Seguro del auto', 'cat_insurance'], ['Teléfono', 'cat_internet'],
  ])('%s', (name, id) => expect(m(name)).toBe(id));
  it('gas is a bill among the utilities and fuel elsewhere', () => { expect(m('Gas', 'Utilities')).toBe('cat_utilities?'); expect(m('Gas', 'Car')).toBe('cat_transport'); });
  it('does not guess a category the person does not have, nor for an unknown word', () => { expect(m('Pet care')).toBeNull(); expect(m('Car payment', 'Transportation')).toBeNull(); expect(m('Zorblax')).toBeNull(); });
  it('only a section is a guess to check', () => expect(m('Zorblax', 'Housing')).toBe('cat_housing?'));
  it("the person's own names come first, archived and income categories never", () => {
    const own: Category = { ...cats[0]!, id: 'c1', name: 'Food', icon: 'tag' };
    expect(m('Food', null, [...cats, own])).toBe('c1');
    expect(m('Food', null, [...cats, { ...own, archived: true }])).toBe('cat_groceries');
    expect(m('Paycheck')).toBeNull();
  });
  it('knows the Spanish names of the built-in categories', () => { setLocale('es'); expect(m('Entretenimiento')).toBe('cat_entertainment'); });
  it('names a new category as written, not in capitals', () => { expect(budgetCategoryName('DOG WALKER')).toBe('Dog walker'); expect(budgetCategoryName('Pet care')).toBe('Pet care'); });
});
