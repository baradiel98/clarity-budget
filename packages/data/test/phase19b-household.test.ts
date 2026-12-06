import { describe, expect, it } from 'vitest';
import { buildDashboard } from '@clarity/engine';
import type { WorkspaceData } from '@clarity/shared';
import {
  addPerson, applyOps, householdPeople, createAccount, createHolding, defaultSettings, emptyWorkspace, engineInput, inverseOps, MAX_PEOPLE, netWorthView, ownerFilters,
  removePerson, renamePerson, setAccountOwner, setHoldingOwner, updateAccount, type Ctx,
} from '../src';

/**
 * Phase 19b: household owners. Same setup as phase19a-net-worth.test.ts: Checking $5,000.00 and Visa owing $1,000.00
 * (opened Sep 1), a house worth $300,000.00 and a mortgage of $250,000.00 (values dated Oct 15). Today Nov 13, 2026.
 * Checking belongs to Alex, Visa to Sam, the house and mortgage are shared. Hand-worked:
 *   Alex:   own 5,000                    net  $5,000.00   cash minus cards  5,000
 *   Sam:    owe 1,000                    net −$1,000.00   cash minus cards −1,000
 *   Shared: own 300,000, owe 250,000     net $50,000.00   cash minus cards      0
 *   Everyone: 5,000 − 1,000 + 50,000 =   net $54,000.00 (unchanged from 19a)
 */
const TODAY = '2026-11-13';
const NOW = Date.UTC(2026, 10, 13, 12);
let seq = 0;
const ctxOf = (data: WorkspaceData, today = TODAY): Ctx => ({ data, now: NOW, today, newId: (p) => `${p}_${++seq}` });

function setup() {
  let data = emptyWorkspace(defaultSettings(NOW));
  const alex = addPerson(ctxOf(data), 'Alex');
  data = applyOps(data, alex.ops);
  const sam = addPerson({ ...ctxOf(data), now: NOW + 60_000 }, '  Sam '); // added a minute after Alex
  data = applyOps(data, sam.ops);
  const checking = createAccount(ctxOf(data, '2026-09-01'), { name: 'Checking', type: 'checking', currentBalanceCents: 500000, ownerId: alex.person.id });
  data = applyOps(data, checking.ops);
  const visa = createAccount(ctxOf(data, '2026-09-01'), { name: 'Visa', type: 'credit_card', currentBalanceCents: 100000, ownerId: sam.person.id });
  data = applyOps(data, visa.ops);
  const house = createHolding(ctxOf(data), { name: 'House', kind: 'home', valueCents: 30000000, date: '2026-10-15' });
  data = applyOps(data, house.ops);
  const mortgage = createHolding(ctxOf(data), { name: 'Mortgage', kind: 'mortgage', valueCents: 25000000, date: '2026-10-15', ownerId: null });
  data = applyOps(data, mortgage.ops);
  return { data, alexId: alex.person.id, samId: sam.person.id, checkingId: checking.account.id, visaId: visa.account.id, houseId: house.holding.id, mortgageId: mortgage.holding.id };
}

describe('people', () => {
  it('names are trimmed; owners are stored only for a person; shared stores nothing', () => {
    const s = setup();
    expect(s.data.people.map((p) => p.name)).toEqual(['Alex', 'Sam']);
    expect(s.data.accounts.find((a) => a.id === s.checkingId)!.ownerId).toBe(s.alexId);
    expect('ownerId' in s.data.holdings.find((h) => h.id === s.houseId)!).toBe(false);
    expect('ownerId' in s.data.holdings.find((h) => h.id === s.mortgageId)!).toBe(false);
  });

  it('refuses an empty name, a repeated name (any case), "Shared", and more than the limit', () => {
    const { data } = setup();
    expect(() => addPerson(ctxOf(data), '   ')).toThrow('Enter a name.');
    expect(() => addPerson(ctxOf(data), 'alex')).toThrow('Someone in your household already has that name.');
    expect(() => addPerson(ctxOf(data), 'shared')).toThrow(/is used for things that belong to everyone/);
    let d = data;
    for (let i = d.people.length; i < MAX_PEOPLE; i++) d = applyOps(d, addPerson(ctxOf(d), `P${i}`).ops);
    expect(d.people).toHaveLength(MAX_PEOPLE);
    expect(() => addPerson(ctxOf(d), 'One more')).toThrow(`A household can have up to ${MAX_PEOPLE} people.`);
  });

  it('rename keeps the id; renaming to your own name in another case is allowed', () => {
    const s = setup();
    const d = applyOps(s.data, renamePerson(ctxOf(s.data), s.alexId, 'ALEX'));
    expect(d.people.find((p) => p.id === s.alexId)!.name).toBe('ALEX');
    expect(() => renamePerson(ctxOf(d), s.alexId, 'sam')).toThrow('Someone in your household already has that name.');
  });

  it('an owner that is not a person is refused (account, holding, create)', () => {
    const s = setup();
    expect(() => setAccountOwner(ctxOf(s.data), s.checkingId, 'person_gone')).toThrow('That person is no longer in your household.');
    expect(() => setHoldingOwner(ctxOf(s.data), s.houseId, 'person_gone')).toThrow('That person is no longer in your household.');
    expect(() => createAccount(ctxOf(s.data), { name: 'X', type: 'checking', currentBalanceCents: 0, ownerId: 'person_gone' })).toThrow('That person is no longer in your household.');
  });
});

describe('editing an account keeps or changes its owner', () => {
  it('renaming alone keeps the owner; ownerId null makes it shared; a person makes it theirs', () => {
    const s = setup();
    const renamed = applyOps(s.data, updateAccount(ctxOf(s.data), s.checkingId, { name: 'Joint checking' }));
    expect(renamed.accounts.find((a) => a.id === s.checkingId)).toMatchObject({ name: 'Joint checking', ownerId: s.alexId });
    const shared = applyOps(renamed, updateAccount(ctxOf(renamed), s.checkingId, { ownerId: null }));
    expect('ownerId' in shared.accounts.find((a) => a.id === s.checkingId)!).toBe(false);
    const sams = applyOps(shared, updateAccount(ctxOf(shared), s.checkingId, { name: 'Sam checking', ownerId: s.samId }));
    expect(sams.accounts.find((a) => a.id === s.checkingId)).toMatchObject({ name: 'Sam checking', ownerId: s.samId });
    expect(() => updateAccount(ctxOf(sams), s.checkingId, { ownerId: 'person_gone' })).toThrow('That person is no longer in your household.');
  });
});

describe('net worth by person', () => {
  it('everyone is unchanged; each person and Shared add up to it', () => {
    const { data, alexId, samId } = setup();
    const all = netWorthView(data, TODAY);
    expect(all.netCents).toBe(5400000);
    const alex = netWorthView(data, TODAY, alexId);
    expect([alex.assetsCents, alex.debtsCents, alex.netCents, alex.liquidCents]).toEqual([500000, 0, 500000, 500000]);
    const sam = netWorthView(data, TODAY, samId);
    expect([sam.assetsCents, sam.debtsCents, sam.netCents, sam.liquidCents]).toEqual([0, 100000, -100000, -100000]);
    const shared = netWorthView(data, TODAY, 'shared');
    expect([shared.assetsCents, shared.debtsCents, shared.netCents, shared.liquidCents]).toEqual([30000000, 25000000, 5000000, 0]);
    expect(alex.netCents + sam.netCents + shared.netCents).toBe(all.netCents);
    // groups only hold that part
    expect(alex.groups.map((g) => g.key)).toEqual(['cash']);
    expect(sam.groups.map((g) => g.key)).toEqual(['cards']);
    expect(shared.groups.map((g) => g.key)).toEqual(['home', 'mortgage']);
  });

  it('each item says whose it is once people exist; nothing is said before', () => {
    const s = setup();
    const items = netWorthView(s.data, TODAY).groups.flatMap((g) => g.items).map((i) => [i.name, i.owner]);
    expect(items).toEqual([['Checking', 'Alex'], ['House', 'Shared'], ['Visa', 'Sam'], ['Mortgage', 'Shared']]);
    let d = emptyWorkspace(defaultSettings(NOW));
    d = applyOps(d, createAccount(ctxOf(d), { name: 'Solo', type: 'checking', currentBalanceCents: 100 }).ops);
    expect(netWorthView(d, TODAY).groups[0]!.items[0]!.owner).toBeUndefined();
    expect(ownerFilters(d)).toEqual([]);
    expect(ownerFilters(s.data).map((f) => f.label)).toEqual(['Everyone', 'Alex', 'Sam', 'Shared']);
  });

  it('the trend is per person too: Alex has only Checking, flat at $5,000.00 since Sep 1', () => {
    const { data, alexId } = setup();
    const t = netWorthView(data, TODAY, alexId).trend;
    expect(t.since).toBe('2026-09-01');
    expect(t.points.every((p) => p.netCents === 500000)).toBe(true);
    expect(t.changeCents).toBe(0);
  });

  it('moving the house to Alex: Alex 5,000 + 300,000 = $305,000.00; Shared −$250,000.00; everyone still $54,000.00', () => {
    const s = setup();
    const d = applyOps(s.data, setHoldingOwner(ctxOf(s.data), s.houseId, s.alexId));
    expect(netWorthView(d, TODAY, s.alexId).netCents).toBe(30500000);
    expect(netWorthView(d, TODAY, 'shared').netCents).toBe(-25000000);
    expect(netWorthView(d, TODAY).netCents).toBe(5400000);
    // back to shared removes the field
    const back = applyOps(d, setHoldingOwner(ctxOf(d), s.houseId, null));
    expect('ownerId' in back.holdings.find((h) => h.id === s.houseId)!).toBe(false);
  });
});

describe('removing a person', () => {
  it('their things become Shared in one step; undo restores the person and the owner', () => {
    const s = setup();
    const ops = removePerson(ctxOf(s.data), s.alexId);
    const d = applyOps(s.data, ops);
    expect(d.people.map((p) => p.name)).toEqual(['Sam']);
    expect('ownerId' in d.accounts.find((a) => a.id === s.checkingId)!).toBe(false);
    // Shared: 50,000 + Checking 5,000 = $55,000.00
    expect(netWorthView(d, TODAY, 'shared').netCents).toBe(5500000);
    expect(netWorthView(d, TODAY).netCents).toBe(5400000);
    const undone = applyOps(d, inverseOps(s.data, ops));
    expect(householdPeople(undone).map((p) => p.name)).toEqual(['Alex', 'Sam']);
    expect(undone.accounts.find((a) => a.id === s.checkingId)!.ownerId).toBe(s.alexId);
  });
});

describe('owners never change the budget', () => {
  it('Safe to Spend and the recorded balance are the same with or without owners', () => {
    const s = setup();
    const noOwners = applyOps(s.data, [...removePerson(ctxOf(s.data), s.alexId), ...removePerson(ctxOf(applyOps(s.data, removePerson(ctxOf(s.data), s.alexId))), s.samId)]);
    const a = buildDashboard(engineInput(s.data, TODAY));
    const b = buildDashboard(engineInput(noOwners, TODAY));
    expect(a.safeToSpend.cents).toBe(b.safeToSpend.cents);
    expect(a.balances.availableCashCents).toBe(b.balances.availableCashCents);
    expect(a.balances.availableCashCents).toBe(500000);
  });
});
