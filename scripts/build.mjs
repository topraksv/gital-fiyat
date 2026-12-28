// Bundles the extension into dist/, which Edge loads unpacked. Usage: node scripts/build.mjs [--watch]
import { build, context } from 'esbuild';
import { access, cp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import manifest from '../public/manifest.json' with { type: 'json' };

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outdir = path.join(root, 'dist');
const watch = process.argv.includes('--watch');

/** @type {import('esbuild').BuildOptions} */
const options = {
  absWorkingDir: root,
  entryPoints: {
    background: 'src/app/background.ts',
    paint: 'src/app/paint.ts',
    content: 'src/app/content.ts',
    sidepanel: 'src/app/sidepanel.ts',
    offscreen: 'src/app/offscreen.ts',
    bench: 'src/app/bench.ts',
    // The kit's look, copied as it is: the pages link both before their own stylesheet.
    tokens: 'src/kit/ui/tokens.css',
    parts: 'src/kit/ui/parts.css',
  },
  loader: { '.css': 'copy' },
  outdir,
  bundle: true,
  // Content scripts cannot be ES modules; IIFE works for every entry.
  format: 'iife',
  target: `chrome${manifest.minimum_chrome_version}`,
  sourcemap: true,
  minify: !watch,
  logLevel: 'info',
};

await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });
await cp(path.join(root, 'public'), outdir, { recursive: true });
// The test mode's product list (bench.ts); a build without one just has no test mode to run.
const benchSet = path.join(root, 'bench', 'edge-set.json');
if (await access(benchSet).then(() => true, () => false)) await cp(benchSet, path.join(outdir, 'bench-set.json'));

if (watch) {
  const ctx = await context(options);
  await ctx.watch();
} else {
  await build(options);
}
