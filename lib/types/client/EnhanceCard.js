import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/**
 * Enhance preview content for the centered prompt-templates dialog and
 * the restore chip in the composer dock. The preview applies its
 * rewrite only while the input revision still matches the capture, so
 * typing during a run is never overwritten; a stale preview stays
 * readable and copyable instead. Applying and restoring both replace
 * the whole draft through one revision-guarded insert over the full
 * detect-coordinate span, verified against the published draft before
 * either claims success.
 */
import { useEffect, useState } from 'react';
import clsx from 'clsx';
import css from './EnhanceCard.module.css';
/** Rewrite styles the picker offers, in display order. */
const MODES = ['rapikan', 'detail', 'singkat'];
/** Preview sections the tab row offers, in display order. */
const TABS = ['enhance.enhanced', 'enhance.original', 'enhance.changes'];
/** Characters the editor strips from inserted text (its reference placeholders). */
const STRIPPED_FROM_INSERT = /[\uE100-\uE11D\uFFFC]/gu;
/**
 * Detect-coordinate length of one draft: the clipboard length with every
 * published atomic chip (reference occurrences and a leading command
 * claim) folded to the single character it occupies in detect text.
 * Quote chips publish no span, so a draft holding one overshoots here;
 * the post-insert draft check in the caller fails that replacement
 * closed instead of reporting a wrong edit as applied.
 * @param state - current input snapshot.
 * @returns the span end that covers the whole draft.
 */
function detectLength(state) {
    let length = state.draft.length;
    for (const occurrence of state.occurrences)
        length -= occurrence.length - 1;
    const token = state.claim?.token.trimEnd();
    if (token !== undefined && token !== '' && state.draft.startsWith(token))
        length -= token.length - 1;
    return length;
}
/**
 * Replace the whole draft with plain text in one revision-guarded edit,
 * then verify the published draft equals the replacement (minus the
 * characters the editor strips from inserts).
 * @param deps - live input access.
 * @param text - replacement draft text.
 * @returns whether the replacement landed exactly as predicted.
 */
export function replaceWholeDraft(deps, text) {
    const state = deps.getState();
    if (state === undefined)
        return false;
    const clean = text.replace(STRIPPED_FROM_INSERT, '');
    const applied = deps.insertText(text, { start: 0, end: detectLength(state), draftRev: state.draftRev });
    if (!applied)
        return false;
    return deps.getState()?.draft === clean;
}
/**
 * Bind the enhance preview state and commands for the dialog host.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the preview controller.
 */
export function useEnhancePreviewController({ useStore, actions, useInput, inputActions, cancelEnhance, discardEnhance, getInputState, notify, t, }) {
    const status = useStore(state => state.enhanceStatus);
    const mode = useStore(state => state.enhanceMode);
    const includeContext = useStore(state => state.enhanceIncludeContext);
    const original = useStore(state => state.enhanceOriginal);
    const enhanced = useStore(state => state.enhanceEnhanced);
    const changes = useStore(state => state.enhanceChanges);
    const addedPlaceholders = useStore(state => state.enhanceAddedPlaceholders);
    const active = useStore(state => state.active);
    const capturedRev = useStore(state => state.enhanceDraftRev);
    const hasReferences = useStore(state => state.enhanceHasReferences);
    const errorMessage = useStore(state => state.enhanceErrorMessage);
    const liveRev = useInput(state => state.draftRev);
    const [applyFailed, setApplyFailed] = useState(false);
    const [copied, setCopied] = useState(false);
    const [tab, setTab] = useState('enhance.enhanced');
    // A fresh run or result returns to the result section and clears the
    // previous apply and copy notes.
    useEffect(() => {
        setApplyFailed(false);
        setCopied(false);
        setTab('enhance.enhanced');
    }, [status, enhanced]);
    const stale = status === 'preview' && liveRev !== capturedRev;
    const dismiss = () => {
        if (status === 'running')
            cancelEnhance();
        else
            discardEnhance();
    };
    const apply = () => {
        // The revision guard is re-read at click time: typing after the last
        // render must not slip an overwrite past the stale notice.
        const fresh = getInputState();
        if (fresh === undefined || fresh.draftRev !== capturedRev)
            return;
        const applied = replaceWholeDraft({ getState: getInputState, insertText: (text, span) => inputActions.insertText(text, span) }, enhanced);
        if (!applied) {
            setApplyFailed(true);
            notify(t('notice.enhanceApplyFailed'));
            return;
        }
        actions.markApplied(original);
        // Placeholders the rewrite added for missing facts join the active
        // instance, so the navigator offers them for filling right away.
        if (addedPlaceholders.length > 0) {
            const merged = [...(active?.placeholders ?? [])];
            for (const name of addedPlaceholders) {
                if (!merged.includes(name))
                    merged.push(name);
            }
            actions.setActive({ templateName: active?.templateName ?? t('enhance.title'), placeholders: merged });
        }
    };
    const copyEnhanced = () => {
        void (async () => {
            try {
                await navigator.clipboard.writeText(enhanced);
                setCopied(true);
            }
            catch {
                notify(t('notice.copyFailed'));
            }
        })();
    };
    return {
        status, mode, includeContext, original, enhanced, changes, addedPlaceholders,
        hasReferences, errorMessage, stale, applyFailed, copied, tab, setTab,
        dismiss, apply, copyEnhanced,
    };
}
/**
 * Render the enhance controls, section tabs, and the selected section.
 * @param props - controller, selection callbacks, and locale seat.
 * @returns the preview body.
 */
export function EnhancePreviewBody({ controller, setMode, setIncludeContext, t }) {
    const { status, mode, includeContext, original, enhanced, changes, addedPlaceholders, hasReferences, errorMessage, stale, applyFailed, tab, setTab, } = controller;
    const tabId = (candidate) => candidate.slice('enhance.'.length);
    const moveTab = (delta) => {
        const from = TABS.indexOf(tab);
        const next = TABS[(from + delta + TABS.length) % TABS.length];
        setTab(next);
    };
    const onTabKeyDown = (ev) => {
        switch (ev.key) {
            case 'ArrowRight':
                ev.preventDefault();
                moveTab(1);
                return;
            case 'ArrowLeft':
                ev.preventDefault();
                moveTab(-1);
                return;
            case 'Home':
                ev.preventDefault();
                setTab('enhance.enhanced');
                return;
            case 'End':
                ev.preventDefault();
                setTab('enhance.changes');
                return;
            default:
        }
    };
    return (_jsxs("div", { className: css.root, children: [_jsxs("div", { className: css.sticky, children: [_jsxs("div", { className: css.controls, children: [_jsx("div", { className: css.modeGroup, role: "group", "aria-label": t('enhance.mode.aria'), children: MODES.map(candidate => (_jsx("button", { type: "button", "aria-pressed": candidate === mode, className: clsx(css.modeButton, candidate === mode && css.modeButtonActive), onClick: () => { setMode(candidate); }, children: t(`enhance.mode.${candidate}`) }, candidate))) }), _jsxs("label", { className: css.contextToggle, children: [_jsx("input", { type: "checkbox", checked: includeContext, onChange: (ev) => { setIncludeContext(ev.currentTarget.checked); } }), _jsx("span", { children: t('enhance.context.label') })] })] }), _jsx("div", { className: css.contextHint, children: t('enhance.context.hint') }), _jsx("div", { className: css.tabs, role: "tablist", "aria-label": t('enhance.tabs.aria'), onKeyDown: onTabKeyDown, children: TABS.map(candidate => (_jsx("button", { type: "button", role: "tab", id: `prompt-enhance-tab-${tabId(candidate)}`, "aria-selected": candidate === tab, "aria-controls": `prompt-enhance-panel-${tabId(candidate)}`, tabIndex: candidate === tab ? 0 : -1, className: clsx(css.tab, candidate === tab && css.tabActive), onClick: () => { setTab(candidate); }, children: t(candidate) }, candidate))) }), status === 'error' && (_jsx("div", { className: css.error, role: "alert", children: _jsxs("span", { className: css.errorText, children: [t('enhance.error.title'), ": ", errorMessage] }) })), status === 'preview' && hasReferences && (_jsx("div", { className: css.notice, role: "status", children: t('enhance.referencesNotice') })), status === 'preview' && stale && (_jsx("div", { className: css.notice, role: "status", children: t('enhance.staleNotice') })), applyFailed && (_jsx("div", { className: css.error, role: "alert", children: _jsx("span", { className: css.errorText, children: t('notice.enhanceApplyFailed') }) }))] }), _jsxs("div", { role: "tabpanel", id: `prompt-enhance-panel-${tabId(tab)}`, "aria-labelledby": `prompt-enhance-tab-${tabId(tab)}`, className: css.panel, children: [tab === 'enhance.enhanced' && status === 'running' && (_jsxs("div", { className: css.progress, role: "status", children: [_jsx("span", { className: css.spinner, "aria-hidden": "true" }), _jsx("span", { children: t('enhance.running') })] })), tab === 'enhance.enhanced' && status === 'preview' && (_jsxs(_Fragment, { children: [_jsx("div", { className: css.textBlock, children: enhanced }), addedPlaceholders.length > 0 && (_jsx("div", { className: css.notice, role: "status", children: t('enhance.addedPlaceholders', { names: addedPlaceholders.map(name => `[${name}]`).join(', ') }) }))] })), tab === 'enhance.original' && _jsx("div", { className: css.textBlock, children: original }), tab === 'enhance.changes' && status === 'preview' && changes.length > 0 && (_jsx("ul", { className: css.changes, children: changes.map((change, index) => (_jsx("li", { children: change }, index))) })), tab === 'enhance.changes' && status === 'running' && (_jsx("div", { className: css.status, role: "status", children: t('enhance.running') })), tab === 'enhance.changes' && status !== 'running' && changes.length === 0 && (_jsx("div", { className: css.status, children: t('enhance.noChanges') }))] })] }));
}
/**
 * Render the restore chip while an applied enhance can still be undone.
 * The chip retires itself once the draft empties, which is how a sent
 * message ends the restore window.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the chip while a restore is pending; null otherwise.
 */
export function EnhanceRestoreDock({ useStore, actions, useInput, inputActions, getInputState, focusComposer, notify, t, }) {
    const appliedOriginal = useStore(state => state.appliedOriginal);
    const draft = useInput(state => state.draft);
    useEffect(() => {
        if (appliedOriginal !== null && draft === '')
            actions.clearApplied();
    }, [appliedOriginal, draft, actions]);
    if (appliedOriginal === null)
        return null;
    const restore = () => {
        const restored = replaceWholeDraft({ getState: getInputState, insertText: (text, span) => inputActions.insertText(text, span) }, appliedOriginal);
        if (!restored) {
            notify(t('notice.restoreFailed'));
            return;
        }
        actions.clearApplied();
        focusComposer();
    };
    return (_jsx("section", { className: css.restoreRoot, "aria-label": t('enhance.restoreRegionAria'), children: _jsxs("div", { className: css.restoreBody, children: [_jsx("span", { className: css.restoreText, children: t('enhance.restoreRegionAria') }), _jsx("button", { type: "button", className: css.restoreButton, onClick: restore, children: t('enhance.restore') })] }) }));
}
//# sourceMappingURL=EnhanceCard.js.map