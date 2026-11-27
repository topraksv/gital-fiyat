// Bundles the extension into dist/, which Edge loads unpacked. Usage: node scripts/build.mjs [--watch]
import { build, context } from 'esbuild';
import { cp, mkdir, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const outdir = path.join(root, 'dist');
const watch = process.argv.includes('--watch');

/** @type {import('esbuild').BuildOptions} */
const options = {
  absWorkingDir: root,
  entryPoints: {
    background: 'src/app/background.ts',
    content: 'src/app/content.ts',
    sidepanel: 'src/app/sidepanel.ts',
    offscreen: 'src/app/offscreen.ts',
  },
  outdir,
  bundle: true,
  // Content scripts cannot be ES modules; IIFE works for every entry.
  format: 'iife',
  target: 'chrome116',
  sourcemap: true,
  logLevel: 'info',
};

await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });
await cp(path.join(root, 'public'), outdir, { recursive: true });

if (watch) {
  const ctx = await context(options);
  await ctx.watch();
} else {
  await build(options);
}
