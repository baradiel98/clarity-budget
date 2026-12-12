import * as SecureStore from 'expo-secure-store';
import { createContext, Fragment, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { AppState } from 'react-native';
import { isLanguagePref, resolveLanguage, setLocale, type LanguagePref, type Locale } from '@clarity/shared';
import { setSecurityLanguage } from '@clarity/security';

/**
 * Phase 20: the app language (System / English / Español), as on the web. Kept on this device (SecureStore, as the
 * biometric flag is), not in the encrypted budget, so Welcome, the lock screen and setup are already in the chosen
 * language before anything is unlocked. A display preference only: no financial data. "System" follows the phone's
 * language, read through Intl (no extra package), and is read again when the app returns to the foreground.
 */
const KEY = 'clarity.language';

export const deviceLanguageTag = (): string | undefined => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().locale;
  } catch {
    return undefined;
  }
};

function apply(pref: LanguagePref): Locale {
  const l = resolveLanguage(pref, deviceLanguageTag());
  setLocale(l);
  setSecurityLanguage(l);
  return l;
}

type LanguageApi = { pref: LanguagePref; locale: Locale; setPref: (p: LanguagePref, returnTo?: string) => void };

/**
 * Re-creating the tree also re-creates the navigators, which start on Home. A screen that changes the language passes
 * where to come back to (Settings); the tab layout opens it once it has mounted again.
 */
let returnPath: string | null = null;
export const takeReturnPath = (): string | null => {
  const p = returnPath;
  returnPath = null;
  return p;
};
const Ctx = createContext<LanguageApi>({ pref: 'system', locale: 'en', setPref: () => undefined });
export const useLanguage = () => useContext(Ctx);

/**
 * Waits for the stored choice (a moment, at start), then re-creates everything below it whenever the language changes,
 * so every text (including figures worked out once with useMemo) is read again. The session sits above this, so a change
 * never locks the app.
 */
export function LanguageRoot({ children }: { children: ReactNode }) {
  const [state, setState] = useState<{ pref: LanguagePref; locale: Locale } | null>(null);
  useEffect(() => {
    let live = true;
    SecureStore.getItemAsync(KEY)
      .catch(() => null)
      .then((v) => {
        const pref: LanguagePref = isLanguagePref(v) ? v : 'system';
        if (live) setState({ pref, locale: apply(pref) });
      });
    return () => {
      live = false;
    };
  }, []);
  const setPref = useCallback((p: LanguagePref, returnTo?: string) => {
    const save = p === 'system' ? SecureStore.deleteItemAsync(KEY) : SecureStore.setItemAsync(KEY, p);
    save.catch(() => undefined); // not saved: still applied until the app closes
    setState((cur) => {
      const locale = apply(p);
      returnPath = cur && cur.locale !== locale ? (returnTo ?? null) : null; // only when the tree is re-created
      return { pref: p, locale };
    });
  }, []);
  const pref = state?.pref;
  useEffect(() => {
    if (pref !== 'system') return;
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setState((cur) => (cur ? { ...cur, locale: apply('system') } : cur));
    });
    return () => sub.remove();
  }, [pref]);
  if (!state) return null;
  return (
    <Ctx.Provider value={{ pref: state.pref, locale: state.locale, setPref }}>
      <Fragment key={state.locale}>{children}</Fragment>
    </Ctx.Provider>
  );
}
