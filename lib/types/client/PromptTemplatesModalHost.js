import { jsx as _jsx, jsxs as _jsxs, Fragment as _Fragment } from "react/jsx-runtime";
/**
 * Centered dialog host for the template picker and the enhance
 * preview. One slot entry renders the shared modal frame and shows at
 * most one flow at a time: an active enhance run takes the dialog, and
 * the template picker shows otherwise while the store holds it open.
 * Every close path leaves the draft untouched and returns focus to the
 * composer; closing a running enhance cancels the run.
 */
import { useEffect, useRef } from 'react';
import { Modal } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { EnhancePreviewBody, useEnhancePreviewController, } from "./EnhanceCard.js";
import { TemplatePicker } from "./TemplateCard.js";
import css from './PromptTemplatesModalHost.module.css';
/**
 * Render the picker or enhance preview inside the centered dialog.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the dialog, closed while no flow is active.
 */
export function PromptTemplatesModalHost(props) {
    const { useStore, actions, focusComposer, t } = props;
    const cardOpen = useStore(state => state.cardOpen);
    const enhance = useEnhancePreviewController(props);
    const kind = enhance.status !== 'idle' ? 'enhance' : cardOpen ? 'template' : null;
    const open = kind !== null;
    // The modal layer restores focus to the element that opened the
    // dialog; the composer is the one landing spot every close path
    // promises, so the host focuses it once the dialog has closed.
    const wasOpen = useRef(false);
    useEffect(() => {
        if (wasOpen.current && !open)
            focusComposer();
        wasOpen.current = open;
    }, [open, focusComposer]);
    const closeTemplate = () => { actions.closeCard(); };
    const onClose = () => {
        if (kind === 'enhance')
            enhance.dismiss();
        else
            closeTemplate();
    };
    const footer = kind === 'enhance'
        ? enhanceFooter(enhance, props.enhanceAgain, t)
        : (_jsx("button", { type: "button", className: css.button, onClick: closeTemplate, children: t('close') }));
    return (_jsxs(Modal, { open: open, onClose: onClose, title: kind === 'enhance' ? t('enhance.title') : t('card.aria'), description: kind === 'enhance' ? t('enhance.command.description') : t('command.description'), closeLabel: t('close'), className: css.dialog ?? '', contentClassName: css.content ?? '', footer: footer, children: [kind === 'template' && _jsx(TemplatePicker, { ...props, onClose: closeTemplate }), kind === 'enhance' && (_jsx(EnhancePreviewBody, { controller: enhance, setMode: props.setMode, setIncludeContext: props.setIncludeContext, t: t }))] }));
}
/**
 * Build the enhance footer actions for the current run state.
 * @param enhance - preview controller.
 * @param enhanceAgain - re-run command from the injected face.
 * @param t - locale seat.
 * @returns the footer buttons.
 */
function enhanceFooter(enhance, enhanceAgain, t) {
    if (enhance.status === 'running') {
        return (_jsx("button", { type: "button", className: css.button, onClick: enhance.dismiss, children: t('enhance.cancel') }));
    }
    if (enhance.status === 'error') {
        return (_jsxs(_Fragment, { children: [_jsx("button", { type: "button", className: css.button, onClick: enhance.dismiss, children: t('enhance.discard') }), _jsx("button", { type: "button", className: css.primaryButton, onClick: () => { enhanceAgain(); }, children: t('retry') })] }));
    }
    return (_jsxs(_Fragment, { children: [_jsx("button", { type: "button", className: css.button, onClick: enhance.dismiss, children: t('enhance.discard') }), _jsx("button", { type: "button", className: css.button, onClick: () => { enhanceAgain(); }, children: t('enhance.again') }), enhance.stale && (_jsx("button", { type: "button", className: css.button, onClick: enhance.copyEnhanced, children: enhance.copied ? t('enhance.copied') : t('enhance.copy') })), !enhance.stale && (_jsx("button", { type: "button", className: css.primaryButton, onClick: enhance.apply, children: t('enhance.apply') }))] }));
}
//# sourceMappingURL=PromptTemplatesModalHost.js.map