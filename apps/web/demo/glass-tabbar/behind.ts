/** What is behind the bar on the demo page, for its lens: the photo as it lies in the window, or the list painted again. */
import type { Backdrop } from './lens';

type Area = { left: number; top: number; width: number; height: number };

/** A photo shown with `object-fit: cover`, at `object-position: 50% 50%`. */
export function photoBehind(img: () => HTMLImageElement | null): () => Backdrop | null {
  return () => {
    const el = img();
    if (!el?.complete || !el.naturalWidth) return null;
    const r = el.getBoundingClientRect(), k = Math.max(r.width / el.naturalWidth, r.height / el.naturalHeight), width = el.naturalWidth * k, height = el.naturalHeight * k;
    return { picture: el, version: 0, width, height, left: r.left + (r.width - width) / 2, top: r.top + (r.height - height) / 2 };
  };
}

/**
 * The rows near the bar, painted from their own places, colours and words. A strip taller than the bar is painted, so that
 * scrolling only moves it; it is painted again once the bar comes near its end.
 */
export function listBehind(list: () => HTMLElement | null): (area: Area) => Backdrop | null {
  const canvas = document.createElement('canvas'), to = canvas.getContext('2d')!, scale = 2, more = 420;
  let version = 0, key = '', from = 0, height = 0;
  return (area) => {
    const el = list();
    if (!el) return null;
    // places are counted from the list's top, which moves with the page
    const top = el.getBoundingClientRect().top, y = area.top - top, now = `${innerWidth},${area.left},${document.fonts.status}`;
    if (now !== key || y < from || y + area.height > from + height) {
      key = now; from = y - more; height = area.height + 2 * more; version++;
      canvas.width = Math.round(area.width * scale); canvas.height = Math.round(height * scale);
      to.setTransform(scale, 0, 0, scale, -area.left * scale, -(from + top) * scale);
      to.fillStyle = getComputedStyle(document.body).backgroundColor;
      to.fillRect(area.left, from + top, area.width, height);
      for (const part of el.querySelectorAll<HTMLElement>('[data-behind]')) {
        const r = part.getBoundingClientRect();
        if (r.bottom < from + top || r.top > from + top + height) continue;
        const css = getComputedStyle(part);
        if (part.dataset.behind === 'box') {
          to.fillStyle = css.backgroundColor; to.beginPath(); to.roundRect(r.left, r.top, r.width, r.height, parseFloat(css.borderTopLeftRadius) || 0); to.fill();
        } else {
          to.fillStyle = css.color; to.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
          const text = part.textContent ?? '', m = to.measureText(text), up = m.fontBoundingBoxAscent, down = m.fontBoundingBoxDescent;
          to.fillText(text, css.textAlign === 'right' ? r.right - m.width : r.left, r.top + (r.height - up - down) / 2 + up);
        }
      }
    }
    return { picture: canvas, version, left: area.left, top: from + top, width: area.width, height };
  };
}
