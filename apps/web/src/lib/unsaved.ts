import { tr } from '@clarity/shared';

/**
 * Phase 12B: work that would be lost. Screens say so with `data-unsaved` on an element, only while there is some:
 *  - "page": lost by reloading, closing the tab or going to another screen;
 *  - "dialog": something was entered in an open dialog (set by Dialog itself);
 *  - "reload": kept while moving around Clarity, lost by a reload.
 * `data-leave` on it can replace the question. Unlike `data-draft`, it never holds back another tab's changes.
 */
export type Unsaved = 'page' | 'dialog' | 'reload';
/** Entered in a dialog that this page opened. On phones that is a sheet, drawn outside the page's own element (ui/Sheet.tsx). */
const IN_DIALOG = '.main-inner [data-unsaved="dialog"], [data-of-page][data-unsaved="dialog"], [data-of-page] [data-unsaved="dialog"]';
const LOST_ON_RELOAD = '[data-unsaved], [data-draft]';
let letGo = false;
let saving: () => boolean = () => false;

/** Changes still being written also count: a reload could stop them. */
export const setSaving = (fn: () => boolean) => { saving = fn; };
/** The person already chose to reload (the update message asks first): don't ask twice. */
export const allowReload = () => { letGo = true; };
export const lostOnReload = () => saving() || !!document.querySelector(LOST_ON_RELOAD);

/** The browser's own question before a reload, a closed tab or another address; its wording can't be changed. */
export function watchUnload(): void {
  window.addEventListener('beforeunload', (e) => {
    if (letGo || !lostOnReload()) return;
    e.preventDefault();
    e.returnValue = ''; // browsers from before 2023 need this
  });
}

/** Whether to leave this screen: asks if that would lose something. `back`: the browser's Back or Forward, which also closes dialogs. */
export function mayLeave(back: boolean): boolean {
  const el = document.querySelector<HTMLElement>(`[data-unsaved="page"]${back ? `, ${IN_DIALOG}` : ''}`);
  return !el || window.confirm(el.dataset.leave || tr('Leave this screen? What you haven’t saved here will be lost.', '¿Salir de esta pantalla? Se perderá lo que no guardaste aquí.'));
}

/** Phase 37: Back inside one screen (a Settings section) leaves only what is open in a dialog, so only that can be lost. */
export function mayLeaveDialog(): boolean {
  const el = document.querySelector<HTMLElement>(`${IN_DIALOG}, .main-inner [role="dialog"] [data-unsaved="page"], [data-of-page] [data-unsaved="page"]`);
  return !el || window.confirm(el.dataset.leave || tr('Leave this screen? What you haven’t saved here will be lost.', '¿Salir de esta pantalla? Se perderá lo que no guardaste aquí.'));
}
