import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test, type Page } from '@playwright/test';
import { onboard, toDashboard, leaveAnyway, SETTINGS, startOver } from './helpers';

/**
 * Phase 9O: the security headers configured for Render (render.yaml). Render does not read public/_headers, so the
 * Content-Security-Policy (with frame-ancestors, which a meta tag cannot set) and Permissions-Policy must be in
 * render.yaml. This checks the CONFIGURATION and that the app works when that exact policy is served as a response
 * header (added here by request interception on the local preview). It does not, and cannot, prove what Render serves:
 * that needs a deployment, then a fetch of the live site.
 */
const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..', '..');

/** The header entries of each service in render.yaml (`- path / name / value`), values unquoted. */
function renderHeaders(): Record<string, Record<string, string>> {
  const text = readFileSync(join(root, 'render.yaml'), 'utf8');
  const out: Record<string, Record<string, string>> = {};
  for (const block of text.split(/\n {2}- type: web\n/).slice(1)) {
    const name = /^\s+name: (\S+)/m.exec(block)![1]!;
    const headers: Record<string, string> = {};
    for (const m of block.matchAll(/- path: (\S+)\n\s+name: (.+)\n\s+value: (.+)/g)) {
      expect(m[1]).toBe('/*');
      headers[m[2]!.trim()] = m[3]!.trim().replace(/^"(.*)"$/, '$1');
    }
    out[name] = headers;
  }
  return out;
}
/** The `_headers` reference policy (for hosts that read that file). */
function headersFile(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(join(here, '..', 'public', '_headers'), 'utf8').split('\n')) {
    const m = /^\s+([A-Za-z-]+): (.+)$/.exec(line);
    if (m) out[m[1]!] = m[2]!.trim();
  }
  return out;
}
const directives = (csp: string) => new Map(csp.split(';').map((d) => d.trim()).filter(Boolean).map((d) => [d.split(/\s+/)[0]!, d] as const));
const PERMISSIONS = 'camera=(), microphone=(), geolocation=(), payment=(), usb=()';

test.describe('security headers configured for Render (configuration, not the live site)', () => {
  test('both sites set CSP and Permissions-Policy; existing headers kept; no HSTS duplicate (Render sends its own)', () => {
    const h = renderHeaders();
    expect(Object.keys(h).sort()).toEqual(['clarity-budget', 'clarity-budget-test']);
    const prod = h['clarity-budget']!;
    expect(prod).toMatchObject({
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'X-Frame-Options': 'DENY',
      'Cross-Origin-Opener-Policy': 'same-origin',
      'Permissions-Policy': PERMISSIONS,
    });
    expect(h['clarity-budget-test']).toMatchObject({ 'X-Robots-Tag': 'noindex', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Permissions-Policy': PERMISSIONS });
    for (const s of Object.values(h)) {
      expect(s['Strict-Transport-Security']).toBeUndefined();
      expect(s['Content-Security-Policy']).toBe(prod['Content-Security-Policy']);
    }
    // the same policy as the hosts-that-read-_headers reference
    const ref = headersFile();
    expect(prod['Content-Security-Policy']).toBe(ref['Content-Security-Policy']);
    expect(prod['Permissions-Policy']).toBe(ref['Permissions-Policy']);
  });

  test('the header CSP is the build\'s meta CSP plus frame-ancestors, and stays strict', async ({ request }) => {
    const html = await (await request.get('/')).text();
    const meta = /<meta http-equiv="Content-Security-Policy" content="([^"]+)"/.exec(html)![1]!;
    const header = directives(renderHeaders()['clarity-budget']!['Content-Security-Policy']!);
    const fromMeta = directives(meta);
    for (const [k, v] of fromMeta) expect(header.get(k), k).toBe(v); // nothing loosened or dropped
    expect([...header.keys()].filter((k) => !fromMeta.has(k))).toEqual(['frame-ancestors']); // the only addition
    expect(header.get('frame-ancestors')).toBe("frame-ancestors 'none'");
    const all = [...header.values()].join(' ');
    expect(all).not.toContain("'unsafe-inline'");
    expect(all).not.toContain("'unsafe-eval'"); // only 'wasm-unsafe-eval' (hash-wasm Argon2id) is allowed
    const sources = all.split(/[\s;]+/);
    expect(sources).not.toContain('*'); // no wildcard
    expect(sources.filter((t) => /^https?:/.test(t))).toEqual([]); // no network sources: everything is 'self'
    expect(header.get('connect-src')).toBe("connect-src 'self'");
  });
});

/** Serve the configured headers on every response of the local preview, and record any CSP violation in the page. */
async function underConfiguredHeaders(page: Page) {
  const prod = renderHeaders()['clarity-budget']!;
  await page.route('**/*', async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, headers: { ...response.headers(), 'content-security-policy': prod['Content-Security-Policy']!, 'permissions-policy': prod['Permissions-Policy']! } });
  });
  await page.addInitScript(() => {
    const w = window as unknown as { __violations: string[] };
    w.__violations = [];
    document.addEventListener('securitypolicyviolation', (e) => w.__violations.push(`${e.violatedDirective} ${e.blockedURI}`));
  });
  const errors: string[] = [];
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}
const violations = (p: Page) => p.evaluate(() => (window as unknown as { __violations: string[] }).__violations);

test.describe('the app under the configured headers (local preview, headers added by the test)', () => {
  test('create a vault (Argon2id wasm), onboard, import (worker), Insights, What-if, Ask, backup: nothing blocked', async ({ page }) => {
    const errors = await underConfiguredHeaders(page);
    await page.clock.setFixedTime(new Date('2026-09-03T10:00:00'));
    const doc = page.waitForResponse((r) => r.url().endsWith('/') && r.request().resourceType() === 'document');
    await page.goto('/');
    const headers = (await doc).headers();
    expect(headers['content-security-policy']).toContain("frame-ancestors 'none'"); // really served as a header
    expect(headers['permissions-policy']).toBe(PERMISSIONS);
    await onboard(page);
    await toDashboard(page);
    await page.getByRole('link', { name: 'Import Statement' }).click();
    await page.getByTestId('import-file').setInputFiles(join(here, 'statement.csv'));
    await expect(page.locator('[data-unsaved="page"]')).toHaveCount(1);
    await expect(page.getByText(/rows?/i).first()).toBeVisible(); // parsed in the import worker
    await leaveAnyway(page, /^Leave this screen\?/, () => page.evaluate(() => { history.pushState({}, '', '/budget'); dispatchEvent(new PopStateEvent('popstate')); })); // Phase 12B
    for (const path of ['/insights', '/what-if', '/ask', '/reports', ...SETTINGS.filter((s) => s !== '/settings#backup'), '/settings#backup']) {
      await page.evaluate((p) => { history.pushState({}, '', p); dispatchEvent(new PopStateEvent('popstate')); }, path);
      await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
    }
    const dl = page.waitForEvent('download');
    await page.getByTestId('backup-btn').click();
    await dl;
    await page.waitForLoadState('networkidle');
    expect(await violations(page)).toEqual([]);
    expect(errors.filter((e) => /Content Security Policy|Refused to/i.test(e))).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('the sample-data demo and the service worker run under the headers', async ({ page }) => {
    const errors = await underConfiguredHeaders(page);
    await startOver(page);
    await page.goto('/');
    await page.getByRole('button', { name: 'Explore sample data' }).click();
    await expect(page.getByTestId('safe-to-spend')).toBeVisible();
    await expect.poll(() => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())), { timeout: 15000 }).toBe(true);
    expect(await violations(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('frame-ancestors: another page cannot frame Clarity', async ({ page, baseURL }) => {
    await underConfiguredHeaders(page);
    await page.goto('/');
    await page.setContent(`<iframe id="f" src="${baseURL}/" style="width:400px;height:300px"></iframe>`);
    const frame = page.frameLocator('#f');
    await page.waitForTimeout(1500);
    await expect(frame.getByRole('button', { name: 'Get started' })).toHaveCount(0); // the app did not load inside the frame
  });
});
