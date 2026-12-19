import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
/**
 * Template picker content for the centered prompt-templates dialog:
 * search over the Session catalog and pick one row to insert its body
 * at the caret. The dialog host owns the modal frame, Escape and mask
 * dismissal, and focus return; this content owns search, highlight,
 * picking, and catalog states.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import clsx from 'clsx';
import { IconRefreshOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client';
import { TextSearchIndex } from '@deepseek-ai/dsh-util-text-search';
import css from './TemplateCard.module.css';
/**
 * Render the searchable template list inside the dialog scroll region.
 * @param props - runtime, store, injected, locale, and close shares.
 * @returns the picker content.
 */
export function TemplatePicker({ actions, inputActions, useCatalog, refresh, notify, t, onClose, }) {
    const catalogState = useCatalog(state => state);
    const [query, setQuery] = useState('');
    const [highlight, setHighlight] = useState(0);
    const rootRef = useRef(null);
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
    // The search input keeps focus while arrows move a virtual highlight, so
    // the browser never scrolls the active row into view — do it here.
    useEffect(() => {
        if (active < 0)
            return;
        rootRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' });
    }, [active, rows]);
    const pick = (template) => {
        const span = inputActions.captureInsertion();
        if (!inputActions.insertText(template.body, span)) {
            notify(t('notice.insertFailed'));
            return;
        }
        actions.setActive({ templateName: template.name, placeholders: template.placeholders });
        onClose();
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
        // its native caret movement. Escape and Tab belong to the modal layer.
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
            default:
        }
    };
    const diagnostics = catalog?.diagnostics ?? [];
    // Rows highlight on mousemove, not mouseenter: real pointer motion moves
    // the highlight, while keyboard scrolling under a resting pointer must
    // not steal it back.
    return (_jsxs("div", { ref: rootRef, className: css.root, onKeyDown: onKeyDown, children: [_jsxs("div", { className: css.searchRow, children: [_jsx("input", { "data-modal-autofocus": true, className: css.search, type: "text", role: "combobox", "aria-expanded": rows.length > 0, "aria-controls": "prompt-template-listbox", "aria-activedescendant": active >= 0 ? `prompt-template-option-${active}` : undefined, placeholder: t('search.placeholder'), "aria-label": t('search.aria'), value: query, onChange: (ev) => { setQuery(ev.currentTarget.value); setHighlight(0); } }), _jsx("button", { type: "button", className: css.refreshButton, "aria-label": t('refresh'), title: t('refresh'), onClick: () => { refresh(); }, children: _jsx(IconRefreshOutlineRegular, { size: 16 }) })] }), catalogState.status === 'error' && (_jsxs("div", { className: css.error, role: "alert", children: [_jsxs("span", { className: css.errorText, children: [t('error.title'), ": ", catalogState.message] }), _jsx("button", { type: "button", className: css.retry, onClick: () => { refresh(); }, children: t('retry') })] })), (catalogState.status === 'idle' || catalogState.status === 'loading') && (_jsx("div", { className: css.status, role: "status", children: t('loading') })), catalog !== undefined && catalog.templates.length === 0 && (_jsx("div", { className: css.status, children: t('empty') })), catalog !== undefined && catalog.templates.length > 0 && rows.length === 0 && (_jsx("div", { className: css.status, children: t('noResults') })), catalog !== undefined && rows.length > 0 && (_jsx("div", { id: "prompt-template-listbox", role: "listbox", "aria-label": t('listbox.aria'), className: css.list, children: rows.map((template, index) => (_jsxs("div", { id: `prompt-template-option-${index}`, role: "option", "aria-selected": index === active, className: clsx(css.row, index === active && css.rowActive), onClick: () => { pick(template); }, onMouseMove: index === active ? undefined : () => { setHighlight(index); }, children: [_jsxs("span", { className: css.rowHead, children: [_jsx("span", { className: css.name, children: template.name }), _jsx("span", { className: css.source, children: t(template.source === 'project' ? 'source.project' : 'source.user') })] }), template.description !== '' && _jsx("span", { className: css.description, children: template.description })] }, template.name))) })), diagnostics.length > 0 && (_jsxs("details", { className: css.diagnostics, children: [_jsx("summary", { className: css.diagnosticsSummary, children: diagnostics.length === 1
                            ? t('diagnostics.summaryOne')
                            : t('diagnostics.summaryMany', { count: diagnostics.length }) }), _jsx("ul", { className: css.diagnosticsList, children: diagnostics.map(diagnostic => (_jsxs("li", { children: [diagnostic.path, ": ", diagnostic.message] }, diagnostic.path))) })] }))] }));
}
//# sourceMappingURL=TemplateCard.js.map