import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { InputState, TokenSpan } from '@deepseek-ai/dsh-client-ui-conversation/client';
import type { EnhanceMode, PromptTemplatesStore } from './store.ts';
/** Live input access one whole-draft replacement drives. */
export interface ReplaceDraftDeps {
    /**
     * Read the current input snapshot.
     * @returns the fresh snapshot, or undefined when the Session scope is gone.
     */
    getState(): InputState | undefined;
    /**
     * Replace one detect-coordinate span with plain text.
     * @param text - replacement text.
     * @param span - captured span and draft revision.
     * @returns whether the editor applied the edit.
     */
    insertText(text: string, span: TokenSpan): boolean;
}
/**
 * Replace the whole draft with plain text in one revision-guarded edit,
 * then verify the published draft equals the replacement (minus the
 * characters the editor strips from inserts).
 * @param deps - live input access.
 * @param text - replacement draft text.
 * @returns whether the replacement landed exactly as predicted.
 */
export declare function replaceWholeDraft(deps: ReplaceDraftDeps, text: string): boolean;
/** Business callbacks injected into the enhance card entry. */
export interface EnhanceCardInjected {
    /**
     * Select the rewrite style; the next run uses it, nothing runs yet.
     * @param mode - chosen rewrite style.
     */
    setMode: (mode: EnhanceMode) => void;
    /**
     * Select whether runs include bounded session context.
     * @param includeContext - chosen toggle value.
     */
    setIncludeContext: (includeContext: boolean) => void;
    /** Re-run the rewrite against the captured original draft with the current selection. */
    enhanceAgain: () => void;
    /** Abort the in-flight run and close the card without touching the draft. */
    cancelEnhance: () => void;
    /** Close the card and drop the preview without touching the draft. */
    discardEnhance: () => void;
    /**
     * Read the Session's current input snapshot for one apply run.
     * @returns the fresh snapshot, or undefined when the Session scope is gone.
     */
    getInputState: () => InputState | undefined;
    /** Return the keyboard to the Session's composer. */
    focusComposer: () => void;
    /**
     * Surface one failure on the Session's composer.
     * @param text - localized notice body.
     */
    notify: (text: string) => void;
}
/** Full card props: overlay runtime share + declared store + injected face + locale seat. */
export type EnhanceCardProps = PropsRuntime<'conversation.input.overlay'> & PropsStore<PromptTemplatesStore> & InjectFace<EnhanceCardInjected> & PropsLocale<'prompt-templates'>;
/**
 * Render the enhance preview while a run is active.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the card, or null while idle.
 */
export declare function EnhanceCard({ useStore, actions, useInput, inputActions, setMode, setIncludeContext, enhanceAgain, cancelEnhance, discardEnhance, getInputState, focusComposer, notify, t, }: EnhanceCardProps): import("react").JSX.Element | null;
/** Business callbacks injected into the restore dock entry. */
export interface EnhanceRestoreInjected {
    /**
     * Read the Session's current input snapshot for one restore run.
     * @returns the fresh snapshot, or undefined when the Session scope is gone.
     */
    getInputState: () => InputState | undefined;
    /** Return the keyboard to the Session's composer. */
    focusComposer: () => void;
    /**
     * Surface one failure on the Session's composer.
     * @param text - localized notice body.
     */
    notify: (text: string) => void;
}
/** Full restore props: dock runtime share + declared store + injected face + locale seat. */
export type EnhanceRestoreProps = PropsRuntime<'conversation.input.dock'> & PropsStore<PromptTemplatesStore> & InjectFace<EnhanceRestoreInjected> & PropsLocale<'prompt-templates'>;
/**
 * Render the restore chip while an applied enhance can still be undone.
 * The chip retires itself once the draft empties, which is how a sent
 * message ends the restore window.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the chip while a restore is pending; null otherwise.
 */
export declare function EnhanceRestoreDock({ useStore, actions, useInput, inputActions, getInputState, focusComposer, notify, t, }: EnhanceRestoreProps): import("react").JSX.Element | null;
//# sourceMappingURL=EnhanceCard.d.ts.map