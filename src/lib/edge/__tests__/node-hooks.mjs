import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

/**
 * Test-only ESM resolve hook (no app code depends on this).
 *
 * The repo uses bundler-style extensionless relative imports, which plain
 * Node ESM cannot resolve. This hook retries a failed relative resolution
 * with `.ts` / `.tsx` / `/index.ts` candidates so `node --test` can execute
 * the REAL library modules (no mocks, no copies). Type stripping is native
 * in Node 24; only erasable syntax is allowed (enforced by tsconfig).
 */
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context)
  } catch (err) {
    const code = err && err.code
    if (typeof specifier !== 'string' || !specifier.startsWith('.') || code !== 'ERR_MODULE_NOT_FOUND') {
      throw err
    }
    const parentPath = fileURLToPath(context.parentURL)
    const base = path.resolve(path.dirname(parentPath), specifier)
    const candidates = [`${base}.ts`, `${base}.tsx`, path.join(base, 'index.ts')]
    for (const cand of candidates) {
      try {
        if (fs.existsSync(cand) && fs.statSync(cand).isFile()) {
          return { url: pathToFileURL(cand).href, shortCircuit: true }
        }
      } catch {
        /* try next candidate */
      }
    }
    throw err
  }
}
