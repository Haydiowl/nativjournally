import { register } from 'node:module'

// Entry point for `node --test --import …/register.mjs`: installs the
// extensionless-import resolve hook before any test file loads.
register('./node-hooks.mjs', import.meta.url)
