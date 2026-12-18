import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Template card in the composer overlay: search over the Session catalog,
 * pick one row to insert its body at the caret. The card holds focus in
 * its search input while open (the popupSelect pattern); rows pick on
 * mousedown so the pick lands before any blur-driven teardown, and every
 * close path returns focus to the composer except an outside pointer
 * dismiss, whose click target takes focus itself.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { IconCloseOutlineRegular, IconRefreshOutlineRegular, isMobileDevice, MenuSurface, useAnchoredMaxHeight, } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { TextSearchIndex } from '@deepseek-ai/dsh-util-text-search';
import css from './TemplateCard.module.css';
/** Design cap on the card height (same menu family as the slash menu). */
const MAX_HEIGHT = 320;
/**
 * Render the template card while the store holds it open.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the card, or null while closed.
 */
export function TemplateCard({ useStore, actions, inputActions, useCatalog, refresh, focusComposer, notify, t, }) {
    const open = useStore(state => state.cardOpen);
    const catalogState = useCatalog(state => state);
    const [query, setQuery] = useState('');
    const [highlight, setHighlight] = useState(0);
    // A fresh opening starts from an unfiltered list; reset during render so
    // the first open frame already shows it.
    const [openSeen, setOpenSeen] = useState(open);
    if (open !== openSeen) {
        setOpenSeen(open);
        if (open) {
            setQuery('');
            setHighlight(0);
        }
    }
    const cardRef = useRef(null);
    const searchRef = useRef(null);
    const catalog = catalogState.status === 'ready' ? catalogState.catalog : undefined;
    const rows = useMemo(() => {
        if (catalog === undefined)
            return [];
        return new TextSearchIndex(catalog.templates, template => ({
            fuzzy: [template.name],
            substring: [template.description],
        })).search(query);
    }, [catalog, query]);
    const active = rows.length === 0 ? -1 : Math.min(highlight, rows.length - 1);
    // The card is bottom-anchored above the composer; clamp the design cap to
    // the space above it, re-measured as the catalog and filter change.
    const maxHeight = useAnchoredMaxHeight(cardRef, MAX_HEIGHT, catalogState);
    // The search input keeps focus while arrows move a virtual highlight, so
    // the browser never scrolls the active row into view — do it here.
    useEffect(() => {
        if (!open || active < 0)
            return;
        cardRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    }, [open, active, rows]);
    // Any outside pointer interaction dismisses — capture phase so a click
    // landing anywhere else closes the card before its own handlers run;
    // that click's target then takes focus naturally, so no focusComposer.
    useEffect(() => {
        if (!open)
            return;
        const onPointerDown = (ev) => {
            if (cardRef.current !== null && cardRef.current.contains(ev.target))
                return;
            actions.closeCard();
        };
        document.addEventListener('pointerdown', onPointerDown, true);
        return () => { document.removeEventListener('pointerdown', onPointerDown, true); };
    }, [open, actions]);
    // Focus the search input once it mounts; phones and tablets require
    // explicit search focus, so the soft keyboard stays down there.
    useEffect(() => {
        if (!open || isMobileDevice())
            return;
        searchRef.current?.focus();
    }, [open]);
    if (!open)
        return null;
    const close = () => {
        actions.closeCard();
        focusComposer();
    };
    const pick = (template) => {
        const span = inputActions.captureInsertion();
        if (!inputActions.insertText(template.body, span)) {
            notify(t('notice.insertFailed'));
            return;
        }
        actions.setActive({ templateName: template.name, placeholders: template.placeholders });
        actions.closeCard();
        focusComposer();
    };
    const move = (delta) => {
        if (rows.length === 0)
            return;
        setHighlight((current) => {
            const from = Math.min(current, rows.length - 1);
            return (from + delta + rows.length) % rows.length;
        });
    };
    const pickActive = () => {
        const template = active >= 0 ? rows[active] : undefined;
        if (template !== undefined)
            pick(template);
    };
    const onKeyDown = (ev) => {
        // ArrowLeft/ArrowRight fall through on purpose: the search input keeps
        // its native caret movement.
        switch (ev.key) {
            case 'ArrowDown':
                ev.preventDefault();
                move(1);
                return;
            case 'ArrowUp':
                ev.preventDefault();
                move(-1);
                return;
            case 'Enter':
                ev.preventDefault();
                pickActive();
                return;
            case 'Tab':
                // With nothing to pick the keystroke stays the browser's, which is
                // how the error strip's retry button remains reachable.
                if (!ev.shiftKey && rows.length === 0)
                    return;
                ev.preventDefault();
                if (ev.shiftKey)
                    close();
                else
                    pickActive();
                return;
            case 'Escape':
                ev.preventDefault();
                close();
                return;
            default:
        }
    };
    const diagnostics = catalog?.diagnostics ?? [];
    const firstDiagnostic = diagnostics[0];
    return (_jsxs(MenuSurface, { ref: cardRef, className: css.card, style: { maxHeight }, "aria-label": t('card.aria'), onKeyDown: onKeyDown, children: [_jsxs("div", { className: css.header, children: [_jsx("input", { ref: searchRef, className: css.search, type: "text", placeholder: t('search.placeholder'), "aria-label": t('search.aria'), value: query, onChange: (ev) => { setQuery(ev.currentTarget.value); setHighlight(0); } }), _jsx("button", { type: "button", className: css.headerButton, "aria-label": t('refresh'), title: t('refresh'), onClick: () => { refresh(); }, children: _jsx(IconRefreshOutlineRegular, { size: 14 }) }), _jsx("button", { type: "button", className: css.headerButton, "aria-label": t('close'), title: t('close'), onClick: close, children: _jsx(IconCloseOutlineRegular, { size: 14 }) })] }), catalogState.status === 'error' && (_jsxs("div", { className: css.error, role: "alert", children: [_jsxs("span", { className: css.errorText, children: [t('error.title'), ": ", catalogState.message] }), _jsx("button", { type: "button", className: css.retry, onClick: () => { refresh(); }, children: t('retry') })] })), (catalogState.status === 'idle' || catalogState.status === 'loading') && (_jsx("div", { className: css.status, role: "status", children: t('loading') })), catalog !== undefined && firstDiagnostic !== undefined && (_jsx("div", { className: css.diagnostics, role: "status", children: diagnostics.length === 1
                    ? t('diagnostics.one', { message: firstDiagnostic.message })
                    : t('diagnostics.many', { count: diagnostics.length, message: firstDiagnostic.message }) })), catalog !== undefined && catalog.templates.length === 0 && (_jsx("div", { className: css.status, children: t('empty') })), catalog !== undefined && catalog.templates.length > 0 && rows.length === 0 && (_jsx("div", { className: css.status, children: t('noResults') })), catalog !== undefined && rows.length > 0 && (_jsx("div", { role: "listbox", "aria-label": t('listbox.aria'), className: css.viewport, children: rows.map((template, index) => (_jsxs("div", { role: "option", "aria-selected": index === active, className: clsx(css.row, index === active && css.rowActive), 
                    // mousedown, not click: the pick runs before any blur-driven
                    // teardown, and preventing default keeps the search focus
                    // until the pick itself returns focus to the composer.
                    onMouseDown: (ev) => { ev.preventDefault(); pick(template); }, 
                    // mousemove, not mouseenter: real pointer motion moves the
                    // highlight; keyboard scrolling rows under a resting pointer
                    // must not steal it back.
                    onMouseMove: index === active ? undefined : () => { setHighlight(index); }, children: [_jsx("span", { className: css.name, children: template.name }), _jsx("span", { className: css.source, children: t(template.source === 'project' ? 'source.project' : 'source.user') }), template.description !== '' && _jsx("span", { className: css.description, children: template.description })] }, template.name))) }))] }));
}
//# sourceMappingURL=TemplateCard.js.map