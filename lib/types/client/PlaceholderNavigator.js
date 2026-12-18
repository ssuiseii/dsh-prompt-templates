import { jsxs as _jsxs, jsx as _jsx } from "react/jsx-runtime";
/**
 * Placeholder navigator in the composer dock: while an inserted template
 * still holds `[name]` tokens in the draft, one row per remaining name
 * fills every occurrence in place. The remaining list derives from the
 * live draft, so manual edits in the composer update it immediately.
 */
import { useMemo, useState } from 'react';
import { IconCloseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { fillPlaceholder, remainingPlaceholders } from "./fill.js";
import css from './PlaceholderNavigator.module.css';
/** One placeholder row: token label, value input, and its Fill button. */
function PlaceholderRow({ name, inputActions, getInputState, notify, t }) {
    const [value, setValue] = useState('');
    const fill = () => {
        const filled = fillPlaceholder({ getState: getInputState, insertText: (text, span) => inputActions.insertText(text, span) }, name, value);
        if (!filled)
            notify(t('notice.fillFailed'));
    };
    return (_jsxs("li", { className: css.row, children: [_jsxs("span", { className: css.token, children: ["[", name, "]"] }), _jsx("input", { className: css.input, type: "text", "aria-label": t('navigator.inputAria', { name }), placeholder: `[${name}]`, value: value, onChange: (ev) => { setValue(ev.currentTarget.value); }, onKeyDown: (ev) => {
                    // Enter fills a typed value; deleting the token with an empty
                    // value takes the deliberate Fill press.
                    if (ev.key === 'Enter' && value !== '') {
                        ev.preventDefault();
                        fill();
                    }
                } }), _jsx("button", { type: "button", className: css.fill, onClick: fill, children: t('navigator.fill') })] }));
}
/**
 * Render the placeholder rows of the active template, or nothing.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the navigator panel while placeholders remain; null otherwise.
 */
export function PlaceholderNavigator({ useStore, actions, useInput, inputActions, getInputState, notify, t, }) {
    const active = useStore(state => state.active);
    const draft = useInput(state => state.draft);
    const occurrences = useInput(state => state.occurrences);
    const claim = useInput(state => state.claim);
    const remaining = useMemo(() => {
        if (active === null)
            return [];
        return remainingPlaceholders({ draft, occurrences, claim }, active.placeholders);
    }, [active, draft, occurrences, claim]);
    if (active === null || remaining.length === 0)
        return null;
    return (_jsx("section", { className: css.root, "aria-label": t('navigator.regionAria'), children: _jsxs("div", { className: css.body, children: [_jsxs("div", { className: css.header, children: [_jsx("span", { className: css.title, children: t('navigator.title', { name: active.templateName }) }), _jsx("button", { type: "button", className: css.dismiss, "aria-label": t('navigator.dismiss'), title: t('navigator.dismiss'), onClick: () => { actions.clearActive(); }, children: _jsx(IconCloseOutlineRegular, { size: 14 }) })] }), _jsx("ul", { className: css.list, children: remaining.map(name => (_jsx(PlaceholderRow, { name: name, inputActions: inputActions, getInputState: getInputState, notify: notify, t: t }, name))) })] }) }));
}
//# sourceMappingURL=PlaceholderNavigator.js.map