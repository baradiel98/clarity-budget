import { tr } from '@clarity/shared';
import type { Account, Holding, ID, Person, WorkspaceData } from '@clarity/shared';
import { CommandError, type Ctx } from './commands';
import type { Op } from './ops';

/**
 * Phase 19b (owner: "household owners"): the people in a household, and who each account and asset belongs to.
 * An owner is a label: absent means "Shared". Only net worth reads it (to show one person's, or the shared, part);
 * Safe to Spend, forecasts, budgets and imports ignore it. Nothing is split or divided between people.
 */

export const MAX_PEOPLE = 8;
const MAX_NAME = 40;

const fail = (message: string, field = 'form'): never => {
  throw new CommandError([{ field, message }]);
};

function checkName(data: WorkspaceData, name: string, exceptId?: ID): string {
  const n = name.trim();
  if (!n) fail(tr('Enter a name.', 'Ingresa un nombre.'), 'name');
  if (n.length > MAX_NAME) fail(tr(`Keep the name to ${MAX_NAME} characters or fewer.`, `Usa un nombre de ${MAX_NAME} caracteres o menos.`), 'name');
  if (n.toLowerCase() === HOUSEHOLD_UI.shared.toLowerCase()) fail(tr(`“${HOUSEHOLD_UI.shared}” is used for things that belong to everyone. Choose another name.`, `“${HOUSEHOLD_UI.shared}” se usa para lo que es de todos. Elige otro nombre.`), 'name');
  if (data.people.some((p) => p.id !== exceptId && p.name.toLowerCase() === n.toLowerCase())) fail(tr('Someone in your household already has that name.', 'Alguien en tu hogar ya tiene ese nombre.'), 'name');
  return n;
}

/** The owner to store: a person who exists, or undefined (shared). An unknown id is refused, never stored. */
export function checkOwner(data: WorkspaceData, ownerId: ID | null | undefined): ID | undefined {
  if (ownerId === null || ownerId === undefined || ownerId === '') return undefined;
  if (!data.people.some((p) => p.id === ownerId)) fail(tr('That person is no longer in your household.', 'Esa persona ya no está en tu hogar.'), 'owner');
  return ownerId;
}

export function addPerson(ctx: Ctx, name: string): { ops: Op[]; person: Person } {
  if (ctx.data.people.length >= MAX_PEOPLE) fail(tr(`A household can have up to ${MAX_PEOPLE} people.`, `Un hogar puede tener hasta ${MAX_PEOPLE} personas.`), 'name');
  const person: Person = { id: ctx.newId('person'), name: checkName(ctx.data, name), createdAt: ctx.now, updatedAt: ctx.now };
  return { ops: [{ t: 'put', table: 'people', value: person }], person };
}

function findPerson(ctx: Ctx, id: ID): Person {
  return ctx.data.people.find((p) => p.id === id) ?? fail(tr('Not found. They may have been removed in another window.', 'No encontrado. Puede que se haya eliminado en otra ventana.'));
}

export function renamePerson(ctx: Ctx, id: ID, name: string): Op[] {
  const p = findPerson(ctx, id);
  return [{ t: 'put', table: 'people', value: { ...p, name: checkName(ctx.data, name, id), updatedAt: ctx.now } }];
}

const withoutOwner = <T extends { ownerId?: ID }>(x: T): T => {
  const { ownerId: _drop, ...rest } = x;
  return rest as T;
};

/** Remove a person: everything that was theirs becomes Shared (nothing is deleted). One step, so Undo restores all. */
export function removePerson(ctx: Ctx, id: ID): Op[] {
  findPerson(ctx, id);
  return [
    ...ctx.data.accounts.filter((a) => a.ownerId === id).map((a): Op => ({ t: 'put', table: 'accounts', value: { ...withoutOwner(a), updatedAt: ctx.now } })),
    ...ctx.data.holdings.filter((h) => h.ownerId === id).map((h): Op => ({ t: 'put', table: 'holdings', value: { ...withoutOwner(h), updatedAt: ctx.now } })),
    { t: 'del', table: 'people', id },
  ];
}

/** Set who an account belongs to (`null` = shared). */
export function setAccountOwner(ctx: Ctx, accountId: ID, ownerId: ID | null): Op[] {
  const a: Account = ctx.data.accounts.find((x) => x.id === accountId) ?? fail(tr('Account not found.', 'No se encontró la cuenta.'));
  const owner = checkOwner(ctx.data, ownerId);
  return [{ t: 'put', table: 'accounts', value: { ...withoutOwner(a), ...(owner ? { ownerId: owner } : {}), updatedAt: ctx.now } }];
}

/** Set who an asset or debt belongs to (`null` = shared). */
export function setHoldingOwner(ctx: Ctx, holdingId: ID, ownerId: ID | null): Op[] {
  const h: Holding = ctx.data.holdings.find((x) => x.id === holdingId) ?? fail(tr('Not found. It may have been removed in another window.', 'No encontrado. Puede que se haya eliminado en otra ventana.'));
  const owner = checkOwner(ctx.data, ownerId);
  return [{ t: 'put', table: 'holdings', value: { ...withoutOwner(h), ...(owner ? { ownerId: owner } : {}), updatedAt: ctx.now } }];
}

/** Which part of the household to show: everyone, only shared things, or one person's. */
export type OwnerFilter = 'all' | 'shared' | ID;

/** The owner id as net worth counts it: one that no longer matches a person counts as shared. */
export function ownerOf(data: Pick<WorkspaceData, 'people'>, item: { ownerId?: ID }): ID | undefined {
  return item.ownerId && data.people.some((p) => p.id === item.ownerId) ? item.ownerId : undefined;
}

export function matchesOwner(data: Pick<WorkspaceData, 'people'>, item: { ownerId?: ID }, filter: OwnerFilter): boolean {
  if (filter === 'all') return true;
  const o = ownerOf(data, item);
  return filter === 'shared' ? o === undefined : o === filter;
}

/** "Shared", or the person's name. */
export function ownerName(data: Pick<WorkspaceData, 'people'>, item: { ownerId?: ID }): string {
  const o = ownerOf(data, item);
  return o ? data.people.find((p) => p.id === o)!.name : HOUSEHOLD_UI.shared;
}

/** People in the order they were added (an undo can put a person back at the end of the list in memory). */
export function householdPeople(data: Pick<WorkspaceData, 'people'>): Person[] {
  return [...data.people].sort((a, b) => a.createdAt - b.createdAt); // stable: same-millisecond adds keep their order
}

/** The filter choices to offer (none when no one has been added): Everyone, each person, Shared. */
export function ownerFilters(data: Pick<WorkspaceData, 'people'>): { value: OwnerFilter; label: string }[] {
  if (data.people.length === 0) return [];
  return [{ value: 'all', label: HOUSEHOLD_UI.everyone }, ...householdPeople(data).map((p) => ({ value: p.id, label: p.name })), { value: 'shared', label: HOUSEHOLD_UI.shared }];
}

/** Phase 19b: the words both apps show. */
export const HOUSEHOLD_UI = {
  // Phase 20: getters, read in the current language
  get title() { return tr('Household', 'Hogar'); },
  get shared() { return tr('Shared', 'Compartido'); },
  get everyone() { return tr('Everyone', 'Todos'); },
  get owner() { return tr('Belongs to', 'Pertenece a'); },
  get intro() { return tr('Add the people in your household to mark accounts and assets as theirs or shared, and see net worth for each person. Budgets and Safe to Spend still include everything.', 'Agrega a las personas de tu hogar para marcar cuentas y bienes como suyos o compartidos, y ver el patrimonio neto de cada persona. Los presupuestos y Disponible para gastar siguen incluyendo todo.'); },
  get add() { return tr('Add person', 'Agregar persona'); },
  get placeholder() { return tr('Name', 'Nombre'); },
  get empty() { return tr('Just you so far. Everything counts as shared.', 'Por ahora solo tú. Todo cuenta como compartido.'); },
  removeConfirm: (name: string) => tr(`Remove ${name}? Their accounts and assets become Shared. Nothing else changes.`, `¿Quitar a ${name}? Sus cuentas y bienes pasan a Compartido. No cambia nada más.`),
  get filterLabel() { return tr('Show net worth for', 'Mostrar patrimonio neto de'); },
  filteredNote: (label: string) => (label === HOUSEHOLD_UI.shared
    ? tr('Only accounts and assets marked Shared. Nothing is split between people.', 'Solo cuentas y bienes marcados como Compartido. No se reparte nada entre personas.')
    : tr(`Only accounts and assets that belong to ${label}. Shared ones aren’t included or split.`, `Solo cuentas y bienes que pertenecen a ${label}. Los compartidos no se incluyen ni se reparten.`)),
} as const;
