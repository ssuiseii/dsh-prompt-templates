import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots/client';
import type { InputState, TokenSpan } from '@deepseek-ai/dsh-client-ui-conversation/client';
import type { EnhanceMode, EnhanceStatus, PromptTemplatesStore } from './store.ts';
/** Preview sections the tab row offers, in display order. */
declare const TABS: readonly ["enhance.enhanced", "enhance.original", "enhance.changes"];
/** One preview section selected by the tab row. */
export type EnhancePreviewTab = typeof TABS[number];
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
/** Business callbacks injected into the modal host entry. */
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
    /** Abort the in-flight run and close the preview without touching the draft. */
    cancelEnhance: () => void;
    /** Close the preview and drop it without touching the draft. */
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
/** Full preview props: overlay runtime share + declared store + injected face + locale seat. */
export type EnhanceCardProps = PropsRuntime<'conversation.input.overlay'> & PropsStore<PromptTemplatesStore> & InjectFace<EnhanceCardInjected> & PropsLocale<'prompt-templates'>;
/** Preview state and commands the dialog body and footer share. */
export interface EnhancePreviewController {
    /** Current run lifecycle. */
    status: EnhanceStatus;
    /** Selected rewrite style. */
    mode: EnhanceMode;
    /** Whether runs include bounded session context. */
    includeContext: boolean;
    /** Draft text the current run captured. */
    original: string;
    /** Rewritten text of the settled run. */
    enhanced: string;
    /** Change notes of the settled run. */
    changes: readonly string[];
    /** Placeholder names the settled run added. */
    addedPlaceholders: readonly string[];
    /** Whether the captured draft held reference chips. */
    hasReferences: boolean;
    /** Host failure message of the current run, or null outside the error state. */
    errorMessage: string | null;
    /** Whether the live draft revision moved past the capture. */
    stale: boolean;
    /** Whether the last apply attempt failed verification. */
    applyFailed: boolean;
    /** Whether the enhanced text was copied during this preview. */
    copied: boolean;
    /** Preview section currently shown. */
    tab: EnhancePreviewTab;
    /**
     * Show one preview section.
     * @param tab - section to show.
     */
    setTab: (tab: EnhancePreviewTab) => void;
    /** Cancel a running enhance or discard a settled preview. */
    dismiss: () => void;
    /** Apply the rewrite when the draft revision still matches the capture. */
    apply: () => void;
    /** Copy the enhanced text to the clipboard. */
    copyEnhanced: () => void;
}
/**
 * Bind the enhance preview state and commands for the dialog host.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the preview controller.
 */
export declare function useEnhancePreviewController({ useStore, actions, useInput, inputActions, cancelEnhance, discardEnhance, getInputState, notify, t, }: EnhanceCardProps): EnhancePreviewController;
/** Preview body props: the shared controller plus selection callbacks and locale seat. */
export interface EnhancePreviewBodyProps {
    /** Preview state and commands from the dialog host. */
    controller: EnhancePreviewController;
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
    /** Locale seat for the preview copy. */
    t: EnhanceCardProps['t'];
}
/**
 * Render the enhance controls, section tabs, and the selected section.
 * @param props - controller, selection callbacks, and locale seat.
 * @returns the preview body.
 */
export declare function EnhancePreviewBody({ controller, setMode, setIncludeContext, t }: EnhancePreviewBodyProps): import("react").JSX.Element;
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
export {};
//# sourceMappingURL=EnhanceCard.d.ts.map