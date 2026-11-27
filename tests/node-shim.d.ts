// The extension compiles without Node types so that no Node API slips into the browser code. Tests run in
// Node and read gzipped fixtures with these two functions only.
declare module 'node:fs' {
  export function readFileSync(path: URL | string): Uint8Array;
}
declare module 'node:zlib' {
  export function gunzipSync(data: Uint8Array): { toString(encoding: 'utf8'): string };
}
