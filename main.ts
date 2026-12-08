// Sepak Tangkis League build entrypoint (Node 22, standard library only).
// Copies game/ and screenshots/ to the output directory, generates 4 real
// gameplay screenshots with headless Chromium (kickoff, play, goal, fulltime),
// and writes dossier.json via the vendored make.fun library.
//
// Usage:
//   MAKEFUN_OUTPUT_DIR=out node --experimental-strip-types main.ts
// Serve locally for development: node serve.ts

import { cpSync, existsSync, mkdirSync, writeFileSync, statSync, readFileSync, unlinkSync } from 'node:fs';
import { closeSync, lstatSync, openSync, readdirSync, readSync } from 'node:fs';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { buildDossier } from './vendor/makefun-game.ts';
import { DOSSIER_MAX_BYTES, DOSSIER_MAX_IMAGES, DossierError, GAME_PATH_MAX_BYTES, INDEX_HTML_MAX_BYTES, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });

// Generate screenshots from the real game before copying them to output.
await generateScreenshots();

mkdirSync(join(out, 'screenshots'), { recursive: true });
if (existsSync(join(here, 'screenshots'))) cpSync(join(here, 'screenshots'), join(out, 'screenshots'), { recursive: true });

// The scorer's own caps (reference/gate.json): only text_max_bytes shapes the bytes; the others refuse an entry the
// scorer would refuse (more than 4 screenshots or one over 256 KiB; more than 993 files in game/ or 48 MiB of game
// files, in all, or a path under game/ over 1000 bytes: game/ counts beside /output's own 1000-entry cap, its
// screenshots/ and dossier.json).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(
    join(out, 'dossier.json'),
    buildDossier(out, caps),
  );
} catch (err) {
  if (!(err instanceof DossierError)) throw err;
  console.error(refusalReport(out, 'game', caps, err));
  process.exitCode = 1;
}

// ---------------------------------------------------------------------------
// Screenshot generation
// ---------------------------------------------------------------------------

async function generateScreenshots(): Promise<void> {
  const shotsDir = join(here, 'screenshots');
  mkdirSync(shotsDir, { recursive: true });

  const chrome = findChrome();
  if (!chrome) {
    console.warn('main.ts: no headless Chromium found, keeping existing screenshots');
    return;
  }

  const server = await serveGame(join(here, 'game'));
  const base = `http://127.0.0.1:${server.port}/`;

  const shots: Array<{ name: string; url: string; wait: number }> = [
    { name: '1-kickoff.jpg',  url: base + '?shot=kickoff',  wait: 1200 },
    { name: '2-play.jpg',     url: base + '?shot=play',     wait: 1400 },
    { name: '3-goal.jpg',     url: base + '?shot=goal',     wait: 1400 },
    { name: '4-fulltime.jpg', url: base + '?shot=fulltime', wait: 1200 },
  ];

  for (const shot of shots) {
    const outPath = join(shotsDir, shot.name);
    const tmpPng = join(shotsDir, `_tmp_${shot.name}.png`);
    try {
      capturePng(chrome, shot.url, tmpPng, shot.wait);
      pngToJpeg(tmpPng, outPath, 256 * 1024);
      console.log(`screenshot: ${shot.name} (${statSync(outPath).size} bytes)`);
    } catch (e) {
      console.error(`screenshot failed for ${shot.name}:`, (e as Error).message);
    } finally {
      try { unlinkSync(tmpPng); } catch {}
    }
  }

  await server.close();
}

function findChrome(): string | null {
  const candidates = [
    '/root/.cache/ms-playwright/chromium-1208/chrome-linux64/chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium-browser',
    '/usr/bin/chromium',
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  // Try globbing playwright cache
  try {
    const base = '/root/.cache/ms-playwright';
    for (const entry of readdirSync(base)) {
      const p = join(base, entry, 'chrome-linux64', 'chrome');
      if (existsSync(p)) return p;
    }
  } catch {}
  return null;
}

function capturePng(chrome: string, url: string, outPath: string, waitMs: number): void {
  // Use --virtual-time-budget to let animations settle; also give real time for load.
  // virtual-time-budget makes timers/rafs run fast; add real budget for rendering.
  const args = [
    '--headless=new',
    '--no-sandbox',
    '--disable-gpu',
    '--disable-dev-shm-usage',
    '--hide-scrollbars',
    '--run-all-compositor-stages-before-draw',
    `--screenshot=${outPath}`,
    '--window-size=1280,720',
    `--virtual-time-budget=${Math.max(2000, waitMs + 1500)}`,
    url,
  ];
  const res = spawnSync(chrome, args, {
    timeout: 30000,
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, HOME: process.env.HOME || '/root' },
  });
  if (res.error) throw res.error;
  if (!existsSync(outPath)) {
    const stderr = (res.stderr || Buffer.alloc(0)).toString('utf8').slice(0, 500);
    throw new Error(`chrome did not produce screenshot. exit=${res.status} stderr=${stderr}`);
  }
}

function pngToJpeg(pngPath: string, jpgPath: string, maxBytes: number): void {
  // Use python3 + PIL to convert PNG to JPEG under size cap.
  const script = `
import sys
from PIL import Image
png, jpg, max_bytes = sys.argv[1], sys.argv[2], int(sys.argv[3])
img = Image.open(png).convert('RGB')
# Ensure 1280x720
if img.size != (1280, 720):
    img = img.resize((1280, 720), Image.LANCZOS)
quality = 88
while quality >= 40:
    img.save(jpg, 'JPEG', quality=quality, optimize=True, progressive=True)
    import os
    if os.path.getsize(jpg) <= max_bytes:
        break
    quality -= 6
# If still too big, scale down slightly
import os
if os.path.getsize(jpg) > max_bytes:
    for scale in [0.9, 0.8, 0.7]:
        w, h = int(1280*scale), int(720*scale)
        im2 = img.resize((w, h), Image.LANCZOS)
        im2.save(jpg, 'JPEG', quality=72, optimize=True, progressive=True)
        if os.path.getsize(jpg) <= max_bytes:
            break
`;
  const res = spawnSync('python3', ['-c', script, pngPath, jpgPath, String(maxBytes)], {
    timeout: 30000,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (res.error) throw res.error;
  if (res.status !== 0) {
    const err = (res.stderr || Buffer.alloc(0)).toString('utf8').slice(0, 800);
    throw new Error(`pngToJpeg failed: ${err}`);
  }
  if (!existsSync(jpgPath)) throw new Error('pngToJpeg did not create output');
  const size = statSync(jpgPath).size;
  if (size > maxBytes) {
    throw new Error(`jpeg too large: ${size} bytes`);
  }
}

function serveGame(root: string): Promise<{ port: number; close: () => Promise<void> }> {
  const MIME: Record<string, string> = {
    '.html': 'text/html; charset=utf-8',
    '.js': 'text/javascript; charset=utf-8',
    '.mjs': 'text/javascript; charset=utf-8',
    '.css': 'text/css; charset=utf-8',
    '.json': 'application/json; charset=utf-8',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.svg': 'image/svg+xml',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
  };

  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', 'http://localhost');
    let pathname: string;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      response.writeHead(400).end('bad request');
      return;
    }
    if (pathname.endsWith('/')) pathname += 'index.html';
    const file = resolve(join(root, normalize(pathname)));
    if (file !== root && !file.startsWith(root + sep)) {
      response.writeHead(403).end('forbidden');
      return;
    }
    let size: number;
    try {
      const st = statSync(file);
      if (!st.isFile()) throw new Error('not a file');
      size = st.size;
    } catch {
      response.writeHead(404).end('not found');
      return;
    }
    response.writeHead(200, {
      'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream',
      'content-length': size,
      'cache-control': 'no-store',
    });
    createReadStream(file).pipe(response);
  });

  return new Promise((resolvePromise, reject) => {
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      resolvePromise({
        port,
        close: () => new Promise<void>((resClose) => server.close(() => resClose())),
      });
    });
  });
}

// ---- dossier refusals: this block is the same in every make.fun game and app kit's main.ts ----

function dossierRefusals(dir: string, root: 'game' | 'app', caps: DossierCaps): string[] {
  const found: string[] = [];
  const n = (v: number): string => v.toLocaleString('en-US');
  const cap = (k: 'max_files' | 'max_bytes' | 'path_max_bytes'): number | undefined => (caps as unknown as Record<string, number | undefined>)[`${root}_${k}`];
  const isDirectory = (path: string): boolean => {
    try {
      return lstatSync(path).isDirectory();
    } catch {
      return false;
    }
  };
  const listing = (path: string, shown: string) => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      found.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  const treeDir = join(dir, root);
  const maxEntries = cap('max_files') ?? Infinity;
  const maxTreeBytes = cap('max_bytes') ?? Infinity;
  const maxPathBytes = cap('path_max_bytes') ?? GAME_PATH_MAX_BYTES;
  if (!isDirectory(treeDir)) found.push(`dossier: ${root}/ is missing or not a directory (it is a directory of static files, its index.html at its root)`);
  else {
    const files: { path: string; bytes: number }[] = [];
    const directories: string[] = [];
    const longPaths: string[] = [];
    const under = new Map<string, number>();
    let entries = 0;
    const stack = [''];
    while (stack.length > 0) {
      const rel = stack.pop()!;
      for (const e of listing(rel === '' ? treeDir : join(treeDir, rel), rel === '' ? `${root}/` : `${root}/${rel}/`)) {
        const path = rel === '' ? e.name : `${rel}/${e.name}`;
        const pathBytes = Buffer.byteLength(path);
        if (pathBytes > maxPathBytes) longPaths.push(`dossier cap: ${root}/${path} is a path of ${n(pathBytes)} bytes (max ${n(maxPathBytes)})`);
        entries++;
        const top = path.split('/')[0]!;
        const st = lstatSync(join(treeDir, path));
        if (st.isDirectory()) {
          directories.push(path);
          stack.push(path);
        } else if (st.isFile()) files.push({ path, bytes: st.size });
        else found.push(`dossier: ${root}/${path} is a symbolic link or special file (${root}/ holds plain files and directories only)`);
        if (rel !== '') under.set(top, (under.get(top) ?? 0) + 1);
      }
    }
    found.push(...longPaths.slice(0, 5));
    if (longPaths.length > 5) found.push(`dossier cap: ... and ${n(longPaths.length - 5)} more paths under ${root}/ over ${n(maxPathBytes)} bytes`);
    if (entries > maxEntries) {
      const most = [...under].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([top, count]) => `${root}/${top}/ (${n(count)})`);
      found.push(`dossier cap: ${root}/ has ${n(entries)} files and directories (max ${n(maxEntries)})${most.length > 0 ? `; the most in ${most.join(', ')}` : ''}`);
    }
    const total = files.reduce((sum, f) => sum + f.bytes, 0);
    if (total > maxTreeBytes) {
      const largest = [...files].sort((a, b) => b.bytes - a.bytes).slice(0, 3).map((f) => `${root}/${f.path} (${n(f.bytes)} bytes)`);
      found.push(`dossier cap: ${root}/'s files come to ${n(total)} bytes (max ${n(maxTreeBytes)}); the largest: ${largest.join(', ')}`);
    }
    const index = files.find((f) => f.path === 'index.html');
    if (directories.includes('index.html')) found.push(`dossier: ${root}/index.html is a directory, not the page`);
    else if (index === undefined) found.push(`dossier: ${root}/index.html is missing (the page a browser opens, at ${root}/'s root)`);
    else if (index.bytes > INDEX_HTML_MAX_BYTES) found.push(`dossier cap: ${root}/index.html is ${n(index.bytes)} bytes (max ${n(INDEX_HTML_MAX_BYTES)})`);
  }

  const shotsDir = join(dir, 'screenshots');
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) found.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
  else {
    const shots = listing(shotsDir, 'screenshots/')
      .filter((e) => e.isFile() && !e.name.startsWith('.'))
      .map((e) => e.name)
      .sort();
    if (shots.length === 0) found.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    if (shots.length > maxShots) found.push(`dossier cap: screenshots/ has ${n(shots.length)} files (max ${n(maxShots)}): ${shots.join(', ')}`);
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    for (const name of shots) {
      const path = join(shotsDir, name);
      if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) found.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
      const bytes = lstatSync(path).size;
      if (bytes > maxShotBytes) found.push(`dossier cap: screenshots/${name} is ${n(bytes)} bytes (max ${n(maxShotBytes)})`);
      const head = Buffer.alloc(8);
      const fd = openSync(path, 'r');
      try {
        readSync(fd, head, 0, 8, 0);
      } finally {
        closeSync(fd);
      }
      if (!head.equals(png) && !(head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff)) {
        found.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
      }
    }
  }
  return found;
}

function refusalReport(dir: string, root: 'game' | 'app', caps: DossierCaps, err: Error): string {
  let found: string[] = [];
  try {
    found = dossierRefusals(dir, root, caps);
  } catch {
  }
  if (found.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  return [
    `main.ts: no dossier.json written: buildDossier refuses this entry (${found.length === 1 ? '1 reason' : `${found.length} reasons`}):`,
    ...found.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}
