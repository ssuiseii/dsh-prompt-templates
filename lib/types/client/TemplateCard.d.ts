import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store';
import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { CatalogState } from './catalog.ts';
import type { PromptTemplatesStore } from './store.ts';
/** Business callbacks and the catalog source injected into the modal host entry. */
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
/** Picker content props: runtime share + declared store + injected face + locale seat + close command. */
export type TemplatePickerProps = PropsRuntime<'conversation.input.overlay'> & PropsStore<PromptTemplatesStore> & InjectFace<TemplateCardInjected> & PropsLocale<'prompt-templates'> & {
    /** Close the picker dialog without changing the draft. */
    onClose: () => void;
};
/**
 * Render the searchable template list inside the dialog scroll region.
 * @param props - runtime, store, injected, locale, and close shares.
 * @returns the picker content.
 */
export declare function TemplatePicker({ actions, inputActions, useCatalog, refresh, notify, t, onClose, }: TemplatePickerProps): import("react").JSX.Element;
//# sourceMappingURL=TemplateCard.d.ts.map