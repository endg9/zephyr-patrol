// Zephyr Patrol - the entry program for make.fun.
//
// game/ beside this file is the whole game: plain static files a desktop browser opens offline
// (index.html and its ES modules, three.js vendored minified under game/vendor/, no network
// request at run time). This program is the one the grader runs: it copies game/ and screenshots/
// beside it into the output directory and writes dossier.json, the summary the judge reads,
// through the vendored make.fun library. Its preflight prints what it measured, so a local run
// answers "did the entry keep its caps, and is anything in it reaching for the network" without
// opening a browser.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { closeSync, cpSync, existsSync, mkdirSync, openSync, readSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps the scorer's own gate.json names: text_max_bytes shapes the bytes the dossier carries,
// the others refuse here an entry the scorer would refuse later.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

const MAGIC: [string, number[]][] = [
  ['JPEG', [0xff, 0xd8, 0xff]],
  ['PNG', [0x89, 0x50, 0x4e, 0x47]],
];

function kib(bytes: number): string {
  return `${(bytes / 1024).toFixed(1)} KiB`;
}

/** The first n bytes of a file, without reading the rest of it. */
function headOf(path: string, n: number): Buffer {
  const fd = openSync(path, 'r');
  try {
    const buf = Buffer.alloc(n);
    return buf.subarray(0, readSync(fd, buf, 0, n, 0));
  } finally {
    closeSync(fd);
  }
}

/** Every file under dir, as paths relative to dir; directories are walked, links are left out. */
function walk(dir: string, rel = ''): string[] {
  const found: string[] = [];
  for (const entry of readdirSync(join(dir, rel), { withFileTypes: true })) {
    const next = rel === '' ? entry.name : `${rel}/${entry.name}`;
    if (entry.isDirectory()) found.push(...walk(dir, next));
    else if (entry.isFile()) found.push(next);
  }
  return found.sort();
}

/** What a screenshot is and where it stands against the cap the judge reads it under. */
function screenshotLine(dir: string, name: string): string {
  const path = join(dir, name);
  const bytes = statSync(path).size;
  const head = headOf(path, 4);
  const kind = MAGIC.find(([, magic]) => magic.every((b, i) => head[i] === b))?.[0] ?? 'not JPEG or PNG';
  const over = bytes > caps.screenshots.max_bytes ? ` OVER by ${kib(bytes - caps.screenshots.max_bytes)}` : '';
  return `  ${name}: ${kind}, ${kib(bytes)} of ${kib(caps.screenshots.max_bytes)}${over}`;
}

function preflight(gameDir: string, shotDir: string): string[] {
  const lines: string[] = [];
  if (!existsSync(join(gameDir, 'index.html'))) lines.push('preflight: game/index.html is missing');
  const files = existsSync(gameDir) ? walk(gameDir) : [];
  const bytes = files.reduce((n, f) => n + statSync(join(gameDir, f)).size, 0);
  const index = join(gameDir, 'index.html');
  lines.push(`preflight: game/ ${files.length} files, ${kib(bytes)}; index.html ${existsSync(index) ? kib(statSync(index).size) : 'missing'} of ${kib(INDEX_HTML_MAX_BYTES)}`);
  const vendored = files.filter((f) => /\.min\.(?:js|mjs|css)$/i.test(f));
  lines.push(`preflight: vendored ${vendored.length} (${vendored.map((f) => f.split('/').pop()).join(', ') || 'none'})`);

  // The game must open offline: an authored file that names a host is a run-time network request.
  const reach = files
    .filter((f) => !/\.min\.(?:js|mjs|css)$/i.test(f) && /\.(?:js|mjs|html|css)$/i.test(f))
    .filter((f) => /https?:\/\//.test(readFileSync(join(gameDir, f), 'utf8')));
  lines.push(reach.length === 0
    ? 'preflight: no http(s) reference in any authored game file'
    : `preflight: ${reach.length} authored game file(s) mention a host: ${reach.join(', ')}`);

  const shots = existsSync(shotDir) ? readdirSync(shotDir).filter((n) => /\.(?:jpe?g|png)$/i.test(n)).sort() : [];
  lines.push(`preflight: screenshots ${shots.length} of ${caps.screenshots.max}, cover ${shots[0] ?? 'none'}`);
  for (const name of shots) lines.push(screenshotLine(shotDir, name));
  if (shots.length > caps.screenshots.max) lines.push(`preflight: ${shots.length - caps.screenshots.max} screenshot(s) over the cap would be refused`);
  return lines;
}

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

for (const line of preflight(join(out, 'game'), join(out, 'screenshots'))) console.log(line);

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, 'dossier.json'), dossier);
  console.log(`dossier.json written: ${dossier.length} bytes (cap ${kib(caps.text_max_bytes)} of text, ${caps.screenshots.max} screenshots)`);
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(`main.ts: no dossier.json written: ${err.message}`);
  console.error('main.ts: fix that file, then run this again; nothing else is handed in until it passes.');
  process.exitCode = 1;
}
