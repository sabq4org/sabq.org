import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

// These paths bypass Pages Functions. A missing file must fail the build rather
// than fall through to the SPA shell without the middleware's HTML safeguards.
const root = resolve('dist/public');
const read = (name) => readFileSync(resolve(root, name));
const info = JSON.parse(read('build-info.json'));
const html = read('index.html').toString();
if (typeof info.buildId !== 'string' || !info.buildId || !html.includes(`name="sabq-build-id" content="${info.buildId}"`)) {
  throw new Error('Build ID missing or inconsistent with the HTML shell');
}
const favicon = read('favicon.ico');
if (favicon.length < 6 || favicon.readUInt16LE(0) !== 0 || favicon.readUInt16LE(2) !== 1 || favicon.readUInt16LE(4) < 1 || !JSON.parse(read('manifest.webmanifest')).name) {
  throw new Error('Missing favicon or invalid manifest');
}
const headers = read('_headers').toString();
if (!/\/build-info\.json\s*\n\s*Cache-Control:[^\n]*no-store/i.test(headers)) {
  throw new Error('Build ID probe must retain its no-store header');
}
// /fonts/* bypasses Pages Functions (_routes.json), so a missing woff2 would be
// answered with the SPA shell instead of a font. Every font the shell
// references (preloads + inline @font-face) and every font in the shared
// stylesheet (/fonts/v1/fonts.css, linked by web-next and the Mawaeed page)
// must exist and be a real woff2.
const fontsCss = read('fonts/v1/fonts.css').toString();
const fontRefs = (text) => text.match(/\/fonts\/v\d+\/[a-z0-9-]+\.woff2/g) || [];
if (fontRefs(fontsCss).length === 0) {
  throw new Error('fonts/v1/fonts.css references no font file');
}
const fontPaths = [...new Set([...fontRefs(html), ...fontRefs(fontsCss)])];
if (fontPaths.length === 0) {
  throw new Error('No self-hosted font referenced from index.html');
}
for (const p of fontPaths) {
  const font = read(p.slice(1));
  if (font.length < 100 || font.toString('latin1', 0, 4) !== 'wOF2') {
    throw new Error(`Font ${p} is missing or not a woff2 file`);
  }
}
if (/https:\/\/fonts\.(googleapis|gstatic)\.com/.test(html)) {
  throw new Error('index.html must not load fonts from Google; use /fonts/');
}
console.log(`Pages static assets, build ID and ${fontPaths.length} font files verified`);
