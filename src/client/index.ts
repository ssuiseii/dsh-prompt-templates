/** Browser entry for the optional prompt-templates Remote contribution and composer UI. */
import type { Context } from '@deepseek-ai/cordis'
import promptTemplatesRemote from '@deepseek-ai/dsh-prompt-templates/remote'
import { mountPromptTemplates } from './mount.ts'

export { inject } from './mount.ts'

/**
 * Activate the experimental prompt-templates contribution.
 * @param ctx - Client runtime.
 * @returns complete UI and Remote disposer.
 */
export async function apply(ctx: Context): Promise<() => Promise<void>> {
  return await mountPromptTemplates(ctx, promptTemplatesRemote)
}
