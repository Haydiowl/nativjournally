/**
 * Minimal ambient declarations for the Node test/assert builtins used by the
 * edge test suite. The repo carries no @types/node (and needs none); these
 * cover exactly what the tests call so `tsc --noEmit` stays green.
 * (If @types/node is ever added, remove the `process` declaration below to
 * avoid a duplicate-identifier conflict.)
 */
declare const process: {
  env: Record<string, string | undefined>
}

declare module 'node:test' {  export interface TestContext {
    test(name: string, fn: (t: TestContext) => void | Promise<void>): Promise<void>
  }
  export function test(name: string, fn: (t: TestContext) => void | Promise<void>): Promise<void>
  export function describe(name: string, fn: () => void | Promise<void>): void
  export function it(name: string, fn: (t: TestContext) => void | Promise<void>): void
  export function before(fn: () => void | Promise<void>): void
  export function after(fn: () => void | Promise<void>): void
}

declare module 'node:assert/strict' {
  export function equal(actual: unknown, expected: unknown, message?: string): void
  export function strictEqual(actual: unknown, expected: unknown, message?: string): void
  export function deepEqual(actual: unknown, expected: unknown, message?: string): void
  export function deepStrictEqual(actual: unknown, expected: unknown, message?: string): void
  export function ok(value: unknown, message?: string): void
  const assert: {
    equal(actual: unknown, expected: unknown, message?: string): void
    strictEqual(actual: unknown, expected: unknown, message?: string): void
    deepEqual(actual: unknown, expected: unknown, message?: string): void
    deepStrictEqual(actual: unknown, expected: unknown, message?: string): void
    ok(value: unknown, message?: string): void
  }
  export default assert
}
