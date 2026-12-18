// Package entry (`exports["."]` → lib/index.js). Re-exports the Cordis plugin from the host module.
export { name, inject, Config, apply } from './host/index.ts'
