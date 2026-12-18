import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { InputState } from '@deepseek-ai/dsh-client-ui-conversation/client';
import type { PromptTemplatesStore } from './store.ts';
/** Business callbacks injected into the navigator entry. */
export interface PlaceholderNavigatorInjected {
    /**
     * Read the Session's current input snapshot for one fill run.
     * @returns the fresh snapshot, or undefined when the Session scope is gone.
     */
    getInputState: () => InputState | undefined;
    /**
     * Surface one failure on the Session's composer.
     * @param text - localized notice body.
     */
    notify: (text: string) => void;
}
/** Full navigator props: dock runtime share + declared store + injected face + locale seat. */
export type PlaceholderNavigatorProps = PropsRuntime<'conversation.input.dock'> & PropsStore<PromptTemplatesStore> & InjectFace<PlaceholderNavigatorInjected> & PropsLocale<'prompt-templates'>;
/**
 * Render the placeholder rows of the active template, or nothing.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the navigator panel while placeholders remain; null otherwise.
 */
export declare function PlaceholderNavigator({ useStore, actions, useInput, inputActions, getInputState, notify, t, }: PlaceholderNavigatorProps): import("react").JSX.Element | null;
//# sourceMappingURL=PlaceholderNavigator.d.ts.map