import type { Page } from '@playwright/test';

import { ALLOW, englishWords, type Finding } from './spanishWords';

export { ALLOW, englishWords, type Finding } from './spanishWords';

/** Every piece of text a person can see or hear on the page now (visible text nodes and accessible names). */
export async function pageTexts(page: Page): Promise<string[]> {
  return page.evaluate(() => {
    const out = new Set<string>();
    const visible = (el: Element) => {
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const r = (el as HTMLElement).getBoundingClientRect?.();
      return !r || r.width > 0 || r.height > 0 || cs.position === 'fixed';
    };
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const t = (n.textContent ?? '').replace(/\s+/g, ' ').trim();
      const p = n.parentElement;
      if (!t || !p || p.closest('script,style,[aria-hidden="true"]')) continue;
      if (p.closest('.sr-only, .visually-hidden') || visible(p)) out.add(t);
    }
    for (const el of document.querySelectorAll('[aria-label],[placeholder],[title],img[alt],[aria-description]')) {
      for (const a of ['aria-label', 'placeholder', 'title', 'alt', 'aria-description']) {
        const v = el.getAttribute(a)?.trim();
        if (v) out.add(v);
      }
    }
    out.add(document.title);
    return [...out];
  });
}

export async function scan(page: Page, where: string, into: Finding[]): Promise<void> {
  for (const text of await pageTexts(page)) {
    if (ALLOW.some((r) => r.test(text))) continue;
    if (/^(?=.*\d)[0-9a-f]{7}$/.test(text)) continue; // the build's commit id on Settings ("1ea3be1" is not the word "be")
    const words = englishWords(text);
    if (words.length) into.push({ where, text, words });
  }
}
