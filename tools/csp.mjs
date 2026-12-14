// Keeps the Content-Security-Policy <meta> tag in index.html in step with its inline <script> blocks.
// The policy lets the browser run only scripts whose SHA-256 hash is listed, so any edit to an inline script
// changes its hash and needs this run again, or the app won't start:
//   node tools/csp.mjs          rewrite the tag
//   node tools/csp.mjs --check  exit 1 if it is out of date (tests/csp.test.mjs runs this on every push)
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';

const FILE = new URL('../app/index.html', import.meta.url);

export function policy(html) {
  const hashes = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
    .map(m => `'sha256-${createHash('sha256').update(m[1], 'utf8').digest('base64')}'`);
  return [
    "default-src 'self'",
    `script-src 'self' ${hashes.join(' ')}`,
    "style-src 'self' 'unsafe-inline'",              // many style="" attributes; styles can't run code
    "img-src 'self' data: blob:",
    "connect-src 'self' https://api.sailhack.com https://overturemaps-extras-us-west-2.s3.us-west-2.amazonaws.com", // pinned Overture beta archive + SailHack API
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
  ].join('; ');
}

const TAG = /<meta http-equiv="Content-Security-Policy" content="[^"]*">/;
export const tagFor = html => `<meta http-equiv="Content-Security-Policy" content="${policy(html)}">`;

if (import.meta.url === `file://${process.argv[1]}`) {
  const html = readFileSync(FILE, 'utf8');
  const want = tagFor(html), got = (html.match(TAG) || [''])[0];
  if (process.argv.includes('--check')) {
    if (got !== want) { console.error('index.html CSP is out of date: run node tools/csp.mjs'); process.exit(1); }
  } else if (got !== want) {
    writeFileSync(FILE, got ? html.replace(TAG, want) : html.replace('<meta charset="utf-8">\n', `<meta charset="utf-8">\n${want}\n`));
    console.log('index.html CSP updated');
  } else console.log('index.html CSP already up to date');
}
