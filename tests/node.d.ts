// The one thing tests use from Node, declared here so Node's types are not needed.
declare module 'node:fs' {
  export function readFileSync(path: URL): Uint8Array<ArrayBuffer>
}
