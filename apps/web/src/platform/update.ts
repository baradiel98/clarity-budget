/**
 * App updates. The service worker (vite-plugin-pwa) downloads a new version in the background; it then WAITS while any
 * Clarity tab is open, because an open page may still need the old version's files. We say when it is waiting, and the
 * Reload button tells it to take over and then reloads this page. We never reload on our own (that would lock the app and
 * could lose typing); other open tabs keep running and are offered the same button.
 */

/** Short build id stamped into index.html at build time (git commit on Render). */
export function buildId(): string {
  return document.querySelector<HTMLMetaElement>('meta[name="clarity-build"]')?.content || 'unknown';
}

let ready = false;
let later = false;
const listeners = new Set<() => void>();
const tell = () => listeners.forEach((l) => l());
function markReady(): void {
  if (ready) return;
  ready = true;
  tell();
}

export function watchForUpdates(): void {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  // Another tab switched versions: this page still runs the old code. (The very first install is not an update.)
  let claimed = !!sw.controller;
  sw.addEventListener('controllerchange', () => {
    if (!claimed) {
      claimed = true;
      return;
    }
    markReady();
  });
  void sw.ready.then((reg) => {
    const follow = (w: ServiceWorker | null) => {
      if (!w) return;
      const check = () => { if (w.state === 'installed') markReady(); };
      w.addEventListener('statechange', check);
      check();
    };
    // Downloaded on an earlier visit, downloading right now, or found later while this page is open.
    follow(reg.waiting);
    follow(reg.installing);
    reg.addEventListener('updatefound', () => follow(reg.installing));
  });
  // Phones keep a tab alive for days without navigating; check again whenever the app comes back.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void checkForUpdate();
  });
}

const SWITCH_TIMEOUT_MS = 5000;

/** The Reload button: lets the waiting version take over, then reloads this page into it. */
export async function reloadIntoUpdate(): Promise<void> {
  try {
    const waiting = (await navigator.serviceWorker?.getRegistration())?.waiting;
    if (waiting) {
      await new Promise<void>((done) => {
        waiting.addEventListener('statechange', () => { if (waiting.state === 'activated' || waiting.state === 'redundant') done(); });
        setTimeout(done, SWITCH_TIMEOUT_MS); // never leave the button dead; if it is still waiting, the banner returns
        waiting.postMessage({ type: 'SKIP_WAITING' });
      });
    }
  } catch {
    // reload anyway
  }
  window.location.reload();
}

/** Whether to offer the new version now: it is downloaded and "Later" was not pressed on this visit. */
export const isUpdateOffered = () => ready && !later;
/** "Later": out of the way until the next visit, or until Settings → Check for updates. */
export function postponeUpdate(): void {
  later = true;
  tell();
}
export function onUpdateChange(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** Asks the server for a newer version (same origin only). `asked`: the person pressed the button, so offer it again after "Later". */
export async function checkForUpdate(asked = false): Promise<'ready' | 'downloading' | 'latest' | 'unavailable'> {
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (!reg) return 'unavailable';
    await reg.update();
    if (ready) {
      if (later && asked) { later = false; tell(); }
      return 'ready';
    }
    return reg.installing || reg.waiting ? 'downloading' : 'latest';
  } catch {
    return 'unavailable';
  }
}
