import { execSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';
import { tokensCss } from '../../packages/design-system/src/css';

const here = dirname(fileURLToPath(import.meta.url));

/** Generate src/styles/tokens.css from the shared design tokens. */
function designTokens(): Plugin {
  const out = resolve(here, 'src/styles/tokens.css');
  const write = () => {
    const css = tokensCss();
    mkdirSync(dirname(out), { recursive: true });
    if (!existsSync(out) || readFileSync(out, 'utf8') !== css) writeFileSync(out, css);
  };
  return { name: 'clarity-design-tokens', buildStart: write, configureServer: write };
}

/**
 * Strict Content Security Policy for production builds (dev needs inline HMR scripts).
 * 'wasm-unsafe-eval' is required by hash-wasm (Argon2id). frame-ancestors only works as a response header: it is set
 * with this same policy in render.yaml (Render) and public/_headers (hosts that read that file).
 */
const CSP = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

/** Short build id shown on the loading screen, so a device's version can be identified. */
function buildId(): string {
  const fromEnv = process.env.RENDER_GIT_COMMIT || process.env.GIT_COMMIT;
  if (fromEnv) return fromEnv.slice(0, 7);
  try {
    return execSync('git rev-parse --short=7 HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return new Date().toISOString().slice(0, 16);
  }
}

function stamp(): Plugin {
  const id = buildId();
  return { name: 'clarity-build-stamp', transformIndexHtml: (html) => html.replaceAll('%CLARITY_BUILD%', id) };
}

function csp(): Plugin {
  return {
    name: 'clarity-csp',
    apply: 'build',
    transformIndexHtml(html) {
      return html.replace('<!--CSP-->', `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`);
    },
  };
}

/**
 * Phase 57: NumberFlow and Sonner add a <style> tag while running, which the policy above blocks (and must keep blocking).
 * The same styles reach the page in ways it allows: NumberFlow's as a constructed sheet in its own shadow root, Sonner's from
 * the stylesheet it ships (imported in main.tsx). A version that no longer fits stops the build instead of losing its styles.
 */
function libraryStyles(): Plugin {
  const edit = (id: string, code: string, name: string, find: RegExp, put: (...m: string[]) => string) => {
    if (!find.test(code)) throw new Error(`clarity-library-styles: ${name} changed (${id}); see vite.config.ts`);
    return { code: code.replace(find, put), map: null };
  };
  return {
    name: 'clarity-library-styles',
    apply: 'build',
    transform(code, id) {
      if (/\/number-flow\/dist\/lite\.mjs/.test(id)) return edit(id, code, 'number-flow', /const (\w+) = document\.createElement\("style"\);\s*this\.nonce && \(\1\.nonce = this\.nonce\), \1\.textContent = (\w+), this\.shadowRoot\.appendChild\(\1\), /, (_, v, css) => `const ${v} = new CSSStyleSheet(); ${v}.replaceSync(${css}), this.shadowRoot.adoptedStyleSheets = [${v}], `);
      if (/\/sonner\/dist\/index\.mjs/.test(id)) return edit(id, code, 'sonner', /^__insertCSS\(.*$/m, () => '');
      return null;
    },
  };
}

/**
 * Test mode (sample data, no passphrase prompts) exists ONLY in the dev server and in builds made with
 * CLARITY_TEST_MODE=1 (the separate test site). The normal production build compiles it to `false`
 * and the bundler removes that code entirely, so no URL, setting or script can switch it on there.
 */
export default defineConfig(({ command }) => {
  const testMode = command === 'serve' || process.env.CLARITY_TEST_MODE === '1';
  return {
  define: { __CLARITY_TEST_MODE__: JSON.stringify(testMode) },
  plugins: [
    designTokens(),
    react(),
    libraryStyles(),
    csp(),
    stamp(),
    VitePWA({
      // A new version downloads in the background, then waits until the person presses Reload (platform/update.ts).
      registerType: 'prompt',
      injectRegister: 'script',
      includeAssets: ['favicon.svg', 'icon-192.png', 'icon-512.png', 'apple-touch-icon.png'],
      manifest: {
        name: 'Clarity — private budgeting',
        short_name: 'Clarity',
        description: 'Private, local-first budgeting. Your financial data stays on this device.',
        theme_color: '#2559DB',
        background_color: '#F5F7FB',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,webp,woff2,wasm}'],
        // Phase 43: the PDF reader (over 1 MB) is fetched when someone uses it, not with every new version; the starter page's pictures only when it is read
        globIgnores: ['**/budgetPdf.worker-*.js', 'shots/**'],
        navigateFallback: '/index.html',
        // Never cache anything that is not a same-origin app asset.
        runtimeCaching: [],
      },
    }),
  ],
  build: { target: 'es2022', sourcemap: false },
  worker: { format: 'es' },
  server: { port: 5173 },
  };
});
