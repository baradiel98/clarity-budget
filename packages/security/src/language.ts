/**
 * Phase 20b: the language for the few messages this package shows people (wrong passphrase, backup problems, passphrase
 * strength). The package stays free of other workspace packages, so the apps set it next to `setLocale`.
 */
let spanish = false;
export function setSecurityLanguage(locale: string): void {
  spanish = locale === 'es';
}
/** The message for the current language (English, es-419 Spanish). */
export const st = (en: string, es: string): string => (spanish ? es : en);
