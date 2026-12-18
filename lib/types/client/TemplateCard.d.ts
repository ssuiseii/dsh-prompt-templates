import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store';
import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { CatalogState } from './catalog.ts';
import type { PromptTemplatesStore } from './store.ts';
/** Business callbacks and the catalog source injected into the card entry. */
export interface TemplateCardInjected {
    hooks: {
        catalog: ObservableSnapshot<CatalogState>;
    };
    /** Drop the Session's catalog fetch and list again. */
    refresh: () => void;
    /** Return the keyboard to the Session's composer. */
    focusComposer: () => void;
    /**
     * Surface one failure on the Session's composer.
     * @param text - localized notice body.
     */
    notify: (text: string) => void;
}
/** Full card props: overlay runtime share + declared store + injected face + locale seat. */
export type TemplateCardProps = PropsRuntime<'conversation.input.overlay'> & PropsStore<PromptTemplatesStore> & InjectFace<TemplateCardInjected> & PropsLocale<'prompt-templates'>;
/**
 * Render the template card while the store holds it open.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the card, or null while closed.
 */
export declare function TemplateCard({ useStore, actions, inputActions, useCatalog, refresh, focusComposer, notify, t, }: TemplateCardProps): import("react").JSX.Element | null;
//# sourceMappingURL=TemplateCard.d.ts.map