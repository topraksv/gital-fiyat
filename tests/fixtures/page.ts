import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

/** A fixture kept gzipped, read as text. */
export const gunzipped = (path: string): string => gunzipSync(readFileSync(new URL(path, import.meta.url))).toString('utf8');

/** A store page saved whole, as the readers met it. */
export const page = (name: string): string => gunzipped(`./pages/${name}.html.gz`);
