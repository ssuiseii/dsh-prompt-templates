/**
 * Template picker content for the centered prompt-templates dialog:
 * search over the Session catalog and pick one row to insert its body
 * at the caret. The dialog host owns the modal frame, Escape and mask
 * dismissal, and focus return; this content owns search, highlight,
 * picking, and catalog states.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import clsx from 'clsx'
import { IconRefreshOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { PromptTemplateEntry } from '@deepseek-ai/dsh-prompt-templates/types'
import { TextSearchIndex } from '@deepseek-ai/dsh-util-text-search'
import type { CatalogState } from './catalog.ts'
import type { PromptTemplatesStore } from './store.ts'
import css from './TemplateCard.module.css'

/** Business callbacks and the catalog source injected into the modal host entry. */
export interface TemplateCardInjected {
  hooks: { catalog: ObservableSnapshot<CatalogState> }
  /** Drop the Session's catalog fetch and list again. */
  refresh: () => void
  /** Return the keyboard to the Session's composer. */
  focusComposer: () => void
  /**
   * Surface one failure on the Session's composer.
   * @param text - localized notice body.
   */
  notify: (text: string) => void
}

/** Picker content props: runtime share + declared store + injected face + locale seat + close command. */
export type TemplatePickerProps = PropsRuntime<'conversation.input.overlay'>
  & PropsStore<PromptTemplatesStore>
  & InjectFace<TemplateCardInjected>
  & PropsLocale<'prompt-templates'>
  & {
    /** Close the picker dialog without changing the draft. */
    onClose: () => void
  }

/**
 * Render the searchable template list inside the dialog scroll region.
 * @param props - runtime, store, injected, locale, and close shares.
 * @returns the picker content.
 */
export function TemplatePicker({
  actions, inputActions, useCatalog, refresh, notify, t, onClose,
}: TemplatePickerProps) {
  const catalogState = useCatalog(state => state)
  const [query, setQuery] = useState('')
  const [highlight, setHighlight] = useState(0)
  const rootRef = useRef<HTMLDivElement>(null)
  const catalog = catalogState.status === 'ready' ? catalogState.catalog : undefined
  const rows = useMemo(() => {
    if (catalog === undefined) return []
    return new TextSearchIndex(catalog.templates, template => ({
      fuzzy: [template.name],
      substring: [template.description],
    })).search(query)
  }, [catalog, query])
  const active = rows.length === 0 ? -1 : Math.min(highlight, rows.length - 1)

  // The search input keeps focus while arrows move a virtual highlight, so
  // the browser never scrolls the active row into view — do it here.
  useEffect(() => {
    if (active < 0) return
    rootRef.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [active, rows])

  const pick = (template: PromptTemplateEntry): void => {
    const span = inputActions.captureInsertion()
    if (!inputActions.insertText(template.body, span)) {
      notify(t('notice.insertFailed'))
      return
    }
    actions.setActive({ templateName: template.name, placeholders: template.placeholders })
    onClose()
  }
  const move = (delta: number): void => {
    if (rows.length === 0) return
    setHighlight((current) => {
      const from = Math.min(current, rows.length - 1)
      return (from + delta + rows.length) % rows.length
    })
  }
  const pickActive = (): void => {
    const template = active >= 0 ? rows[active] : undefined
    if (template !== undefined) pick(template)
  }
  const onKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>): void => {
    // ArrowLeft/ArrowRight fall through on purpose: the search input keeps
    // its native caret movement. Escape and Tab belong to the modal layer.
    switch (ev.key) {
      case 'ArrowDown':
        ev.preventDefault()
        move(1)
        return
      case 'ArrowUp':
        ev.preventDefault()
        move(-1)
        return
      case 'Enter':
        ev.preventDefault()
        pickActive()
        return
      default:
    }
  }
  const diagnostics = catalog?.diagnostics ?? []

  // Rows highlight on mousemove, not mouseenter: real pointer motion moves
  // the highlight, while keyboard scrolling under a resting pointer must
  // not steal it back.
  return (
    <div ref={rootRef} className={css.root} onKeyDown={onKeyDown}>
      <div className={css.searchRow}>
        <input
          data-modal-autofocus
          className={css.search}
          type="text"
          role="combobox"
          aria-expanded={rows.length > 0}
          aria-controls="prompt-template-listbox"
          aria-activedescendant={active >= 0 ? `prompt-template-option-${active}` : undefined}
          placeholder={t('search.placeholder')}
          aria-label={t('search.aria')}
          value={query}
          onChange={(ev) => { setQuery(ev.currentTarget.value); setHighlight(0) }}
        />
        <button
          type="button"
          className={css.refreshButton}
          aria-label={t('refresh')}
          title={t('refresh')}
          onClick={() => { refresh() }}
        >
          <IconRefreshOutlineRegular size={16} />
        </button>
      </div>
      {catalogState.status === 'error' && (
        <div className={css.error} role="alert">
          <span className={css.errorText}>{t('error.title')}: {catalogState.message}</span>
          <button type="button" className={css.retry} onClick={() => { refresh() }}>{t('retry')}</button>
        </div>
      )}
      {(catalogState.status === 'idle' || catalogState.status === 'loading') && (
        <div className={css.status} role="status">{t('loading')}</div>
      )}
      {catalog !== undefined && catalog.templates.length === 0 && (
        <div className={css.status}>{t('empty')}</div>
      )}
      {catalog !== undefined && catalog.templates.length > 0 && rows.length === 0 && (
        <div className={css.status}>{t('noResults')}</div>
      )}
      {catalog !== undefined && rows.length > 0 && (
        <div id="prompt-template-listbox" role="listbox" aria-label={t('listbox.aria')} className={css.list}>
          {rows.map((template, index) => (
            <div
              key={template.name}
              id={`prompt-template-option-${index}`}
              role="option"
              aria-selected={index === active}
              className={clsx(css.row, index === active && css.rowActive)}
              onClick={() => { pick(template) }}
              onMouseMove={index === active ? undefined : () => { setHighlight(index) }}
            >
              <span className={css.rowHead}>
                <span className={css.name}>{template.name}</span>
                <span className={css.source}>{t(template.source === 'project' ? 'source.project' : 'source.user')}</span>
              </span>
              {template.description !== '' && <span className={css.description}>{template.description}</span>}
            </div>
          ))}
        </div>
      )}
      {diagnostics.length > 0 && (
        <details className={css.diagnostics}>
          <summary className={css.diagnosticsSummary}>
            {diagnostics.length === 1
              ? t('diagnostics.summaryOne')
              : t('diagnostics.summaryMany', { count: diagnostics.length })}
          </summary>
          <ul className={css.diagnosticsList}>
            {diagnostics.map(diagnostic => (
              <li key={diagnostic.path}>{diagnostic.path}: {diagnostic.message}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}
