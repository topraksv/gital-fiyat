import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';

/** A store page saved whole, as the readers met it, kept gzipped. */
export const page = (name: string): string => gunzipSync(readFileSync(new URL(`./pages/${name}.html.gz`, import.meta.url))).toString('utf8');
