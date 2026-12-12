import { getLocale, localizedCategory, type WorkspaceData } from '@clarity/shared';

/**
 * Phase 20b: the workspace as the screens show it in the current language. Only built-in category names and groups
 * still in their English defaults change (see `localizedCategory`); nothing else is touched. Display only: commands
 * always run on the store's own data, so this view is never written back. Cached per data object, so a
 * `useSyncExternalStore` snapshot stays stable between renders.
 */
const cache = new WeakMap<WorkspaceData, { locale: string; view: WorkspaceData }>();
export function localizeWorkspace(data: WorkspaceData): WorkspaceData {
  const locale = getLocale();
  if (locale === 'en') return data;
  const hit = cache.get(data);
  if (hit && hit.locale === locale) return hit.view;
  const categories = data.categories.map(localizedCategory);
  const view = categories.every((c, i) => c === data.categories[i]) ? data : { ...data, categories };
  cache.set(data, { locale, view });
  return view;
}
