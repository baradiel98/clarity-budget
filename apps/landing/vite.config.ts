import { mkdirSync, readFileSync, writeFileSync, existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';
import { tokensCss } from '../../packages/design-system/src/css';

const here = dirname(fileURLToPath(import.meta.url));

/** The landing page uses the app's own design tokens (same generator as apps/web). */
function designTokens(): Plugin {
  const out = resolve(here, 'src/tokens.css');
  const write = () => {
    const css = tokensCss();
    mkdirSync(dirname(out), { recursive: true });
    if (!existsSync(out) || readFileSync(out, 'utf8') !== css) writeFileSync(out, css);
  };
  return { name: 'clarity-design-tokens', buildStart: write, configureServer: write };
}

/** Same strict policy as the app, minus what the landing page does not need (no wasm, workers or forms). */
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'none'",
].join('; ');

function csp(): Plugin {
  return {
    name: 'clarity-landing-csp',
    apply: 'build',
    transformIndexHtml: (html) => html.replace('<!--CSP-->', `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`),
  };
}

export default defineConfig({
  plugins: [designTokens(), react(), csp()],
  server: { fs: { allow: ['../..'] } },
  build: { target: 'es2022' },
});
