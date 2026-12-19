import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots/client';
import { type EnhanceCardInjected } from './EnhanceCard.tsx';
import type { PromptTemplatesStore } from './store.ts';
import { type TemplateCardInjected } from './TemplateCard.tsx';
/** Combined business callbacks injected into the modal host entry. */
export interface PromptTemplatesModalHostInjected extends TemplateCardInjected, EnhanceCardInjected {
}
/** Full host props: overlay runtime share + declared store + injected face + locale seat. */
export type PromptTemplatesModalHostProps = PropsRuntime<'conversation.input.overlay'> & PropsStore<PromptTemplatesStore> & InjectFace<PromptTemplatesModalHostInjected> & PropsLocale<'prompt-templates'>;
/**
 * Render the picker or enhance preview inside the centered dialog.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the dialog, closed while no flow is active.
 */
export declare function PromptTemplatesModalHost(props: PromptTemplatesModalHostProps): import("react").JSX.Element;
//# sourceMappingURL=PromptTemplatesModalHost.d.ts.map