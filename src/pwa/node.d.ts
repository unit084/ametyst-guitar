/** Only what the build plugin needs; the app itself carries no Node types. */
declare module "node:fs" {
  export function readFileSync(path: string): Uint8Array;
}
