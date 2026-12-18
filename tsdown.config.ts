/**
 * Standalone bundle wiring. The client bundle preset is the copy in
 * build/tsdown.client.ts (see its header for why the copy exists); the
 * decorator lowering comes from the DeepSeek Harness checkout at
 * ../deepseek-harness. Together they keep the browser bundle's
 * module-table externals, CSS module handling, and closure-factory
 * shape identical to the in-tree build, and the Host half runs the
 * decorator plugin the workspace Host preset applies.
 */
import { clientBundle } from './build/tsdown.client.ts'
import { decoratorPlugin } from '../deepseek-harness/packages/typert/generator/lib/types/tsdown-plugin.js'

export default clientBundle(import.meta.dirname, ['lib/types/index.js'], {
  hostPhase: true,
  lib: { plugins: [decoratorPlugin()] },
})
