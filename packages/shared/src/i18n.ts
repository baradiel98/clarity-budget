/**
 * Phase 20 (owner: "available in 2 languages … EVERYTHING the landing page too"): English and Latin American / US
 * Spanish (es-419). No library: one current language for the whole app, held here.
 *
 * - Text written in a screen is a pair: `tr('Home', 'Inicio')`. Both are required, so a missing Spanish string fails the
 *   typecheck. `tr` reads the language when it runs (at render), so a screen shows the current language after the app
 *   re-renders its tree.
 * - Shared constants (terms.ts, dates.ts) are module bindings that are reassigned when the language changes (ES module
 *   live bindings), so every place that imports them reads the current language without being edited.
 * - The choice is kept on the device (not in the encrypted budget), because the lock screen, setup and the landing page
 *   must already be in the right language before anything is unlocked.
 *
 * Amounts keep the point for decimals and "$" in both languages (owner decision); dates are written the Spanish way.
 */
export type Locale = 'en' | 'es';
export type LanguagePref = 'system' | Locale;

let current: Locale = 'en';
const listeners = new Set<(l: Locale) => void>();

export const getLocale = (): Locale => current;

/** Sets the language and updates every shared constant. The apps then re-render their tree. */
export function setLocale(l: Locale): void {
  if (l === current) return;
  current = l;
  for (const f of listeners) f(l);
}

/** Runs `f` now and whenever the language changes (shared modules use this to swap their constants). */
export function onLocale(f: (l: Locale) => void): () => void {
  listeners.add(f);
  f(current);
  return () => listeners.delete(f);
}

/** The text for the current language. Both are required; functions work too (same signature). */
export function tr(en: string, es: string): string;
export function tr<T>(en: T, es: NoInfer<T>): T;
export function tr<T>(en: T, es: T): T {
  return current === 'es' ? es : en;
}

/** "system" follows the device: any Spanish (es, es-MX, es-419, es-US…) gives Spanish, anything else English. */
export function resolveLanguage(pref: LanguagePref, deviceTag: string | undefined | null): Locale {
  if (pref === 'en' || pref === 'es') return pref;
  return (deviceTag ?? '').toLowerCase().startsWith('es') ? 'es' : 'en';
}

export const isLanguagePref = (v: unknown): v is LanguagePref => v === 'system' || v === 'en' || v === 'es';

/** The `lang` attribute / accessibility language for the current language. */
export const languageTag = (l: Locale): string => (l === 'es' ? 'es-419' : 'en');

/** Settings → Language. The names of the two languages are written in their own language, as is usual. */
export const LANGUAGE_UI = {
  label: () => tr('Language', 'Idioma'),
  hint: () => tr('Used on this device, including the lock screen.', 'Se usa en este dispositivo, también en la pantalla de bloqueo.'),
  options: () => [
    { value: 'system' as const, label: tr('System', 'Sistema') },
    { value: 'en' as const, label: 'English' },
    { value: 'es' as const, label: 'Español' },
  ],
};

/** Widens literal types to plain strings (and keeps function signatures), so a translation can be typed against English. */
export type Loc<T> = T extends string
  ? string
  : T extends (...a: infer A) => infer R
    ? (...a: A) => Loc<R>
    : T extends readonly (infer E)[]
      ? readonly Loc<E>[]
      : T extends object
        ? { readonly [K in keyof T]: Loc<T[K]> }
        : T;
