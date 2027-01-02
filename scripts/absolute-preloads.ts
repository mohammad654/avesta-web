/**
 * Gives every `modulepreload` link an absolute path. Angular writes `href="chunk-….js"` and relies on
 * `<base href="/">`, but Cloudflare Pages copies these links into a `Link` response header, which
 * knows no base: on `/nl/` the browser then asks for `/nl/chunk-….js` and gets a 404.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { htmlFiles } from './lib/site';

const RELATIVE_PRELOAD = /(<link rel="modulepreload" href=")(?![/]|https?:)/g;

for (const file of htmlFiles()) {
  writeFileSync(file, readFileSync(file, 'utf8').replace(RELATIVE_PRELOAD, '$1/'));
}
console.log('modulepreload links made absolute.');
