import promptTemplatesRemote from '@deepseek-ai/dsh-prompt-templates/remote';
import { mountPromptTemplates } from "./mount.js";
export { inject } from "./mount.js";
/**
 * Activate the experimental prompt-templates contribution.
 * @param ctx - Client runtime.
 * @returns complete UI and Remote disposer.
 */
export async function apply(ctx) {
    return await mountPromptTemplates(ctx, promptTemplatesRemote);
}
//# sourceMappingURL=index.js.map