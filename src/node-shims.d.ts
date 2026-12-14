// Minimal ambient declarations for Node built-ins used by the worker and worker tests
// so `tsc --noEmit` works cleanly with zero npm dependencies (`node_modules/`).
declare const process: {
  pid: number
  env: Record<string, string | undefined>
}

declare module 'node:fs' {
  export function existsSync(p: string): boolean
  export function readFileSync(p: string, encoding: 'utf8'): string
  export function writeFileSync(p: string, data: string, encoding: 'utf8'): void
  export function mkdirSync(p: string, options?: { recursive?: boolean }): void
  export function renameSync(oldPath: string, newPath: string): void
  export function rmSync(p: string, options?: { recursive?: boolean; force?: boolean }): void
  export function mkdtempSync(prefix: string): string
  const fsDefault: {
    existsSync: typeof existsSync
    readFileSync: typeof readFileSync
    writeFileSync: typeof writeFileSync
    mkdirSync: typeof mkdirSync
    renameSync: typeof renameSync
    rmSync: typeof rmSync
    mkdtempSync: typeof mkdtempSync
  }
  export default fsDefault
}

declare module 'node:path' {
  export function join(...paths: string[]): string
  export function resolve(...paths: string[]): string
  export function dirname(p: string): string
  const pathDefault: {
    join: typeof join
    resolve: typeof resolve
    dirname: typeof dirname
  }
  export default pathDefault
}

declare module 'node:os' {
  export function homedir(): string
  export function tmpdir(): string
  const osDefault: {
    homedir: typeof homedir
    tmpdir: typeof tmpdir
  }
  export default osDefault
}

declare module 'node:url' {
  export function fileURLToPath(url: string): string
}

declare module 'node:crypto' {
  export function randomUUID(): string
}
