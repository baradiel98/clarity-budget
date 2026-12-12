import { createContext, Fragment, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { getLocale, isLanguagePref, languageTag, resolveLanguage, setLocale, type LanguagePref, type Locale } from '@clarity/shared';
import { setSecurityLanguage } from '@clarity/security';

/**
 * Phase 20: the app language (System / English / Español). Kept on this device in localStorage, not in the encrypted
 * budget, so the welcome page, lock screen and setup are already in the chosen language before anything is unlocked.
 * It is a display preference only: no financial data. "System" follows the browser's language.
 */
const KEY = 'clarity.language';

function readPref(): LanguagePref {
  try {
    const v = localStorage.getItem(KEY);
    return isLanguagePref(v) ? v : 'system';
  } catch {
    return 'system'; // storage blocked: follow the browser
  }
}

const deviceTag = () => (typeof navigator !== 'undefined' ? navigator.language : undefined);

function apply(pref: LanguagePref): Locale {
  const l = resolveLanguage(pref, deviceTag());
  setLocale(l);
  setSecurityLanguage(l);
  document.documentElement.lang = languageTag(l);
  return l;
}

/** Called once before the first render, so the first screen is already in the right language. */
export function initLanguage(): void {
  apply(readPref());
}

type LanguageApi = { pref: LanguagePref; locale: Locale; setPref: (p: LanguagePref) => void };
const Ctx = createContext<LanguageApi>({ pref: 'system', locale: 'en', setPref: () => undefined });
export const useLanguage = () => useContext(Ctx);

/**
 * Re-creates everything below it when the language changes, so every text (including figures worked out once with
 * useMemo) is read again in the new language. The session sits above this, so changing the language never locks the app
 * or loses unsaved state held by the session; the current screen stays (it is in the address).
 */
export function LanguageRoot({ children }: { children: ReactNode }) {
  const [pref, setPrefState] = useState<LanguagePref>(readPref);
  const [locale, setLocaleState] = useState<Locale>(getLocale);
  const setPref = useCallback((p: LanguagePref) => {
    try {
      if (p === 'system') localStorage.removeItem(KEY);
      else localStorage.setItem(KEY, p);
    } catch {
      /* not saved; still applied for this visit */
    }
    setPrefState(p);
    setLocaleState(apply(p));
  }, []);
  useEffect(() => {
    if (pref !== 'system') return;
    const onChange = () => setLocaleState(apply('system'));
    window.addEventListener('languagechange', onChange);
    return () => window.removeEventListener('languagechange', onChange);
  }, [pref]);
  return (
    <Ctx.Provider value={{ pref, locale, setPref }}>
      <Fragment key={locale}>{children}</Fragment>
    </Ctx.Provider>
  );
}
