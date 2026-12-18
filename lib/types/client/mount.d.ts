/** Source-safe lifecycle for the optional prompt-templates Remote and browser UI. */
import type { Context } from '@deepseek-ai/cordis';
import type { TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol';
declare module '@deepseek-ai/dsh-api-session-controller/client' {
    interface SessionReferenceSourceMap {
        /** A prompt-template catalog fetch waiting for initial history and its RPC result. */
        promptTemplateCatalog: unknown;
    }
}
export declare const inject: string[];
/**
 * Mount this experimental namespace without adding it to stable API Remotes.
 * @param ctx - Client runtime owning the Remote, dictionaries and slots.
 * @param contribution - generated prompt-templates Remote definitions.
 * @returns disposer joining UI and Remote withdrawal.
 */
export declare function mountPromptTemplates(ctx: Context, contribution: TypertRemoteContribution): Promise<() => Promise<void>>;
//# sourceMappingURL=mount.d.ts.map