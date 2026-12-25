import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

/** The demo pages: built apart from the app (`demo/dist`), so nothing here is ever part of the website. */
const here = dirname(fileURLToPath(import.meta.url));
const CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'";
export default defineConfig({
  root: resolve(here, 'glass-tabbar'), base: './', publicDir: false,
  plugins: [react(), { name: 'demo-csp', apply: 'build', transformIndexHtml: (html) => html.replace('<!--CSP-->', `<meta http-equiv="Content-Security-Policy" content="${CSP}" />`) }],
  build: { outDir: resolve(here, 'dist'), emptyOutDir: true, target: 'es2022', cssTarget: ['chrome111', 'safari16'], assetsInlineLimit: 0, sourcemap: false },
});
