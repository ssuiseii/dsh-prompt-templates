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
import { useEffect, useState } from 'react'
import clsx from 'clsx'
import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { InputState, TokenSpan } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { EnhanceMode, EnhanceStatus, PromptTemplatesStore } from './store.ts'
import css from './EnhanceCard.module.css'

/** Rewrite styles the picker offers, in display order. */
const MODES: readonly EnhanceMode[] = ['rapikan', 'detail', 'singkat']

/** Preview sections the tab row offers, in display order. */
const TABS = ['enhance.enhanced', 'enhance.original', 'enhance.changes'] as const

/** One preview section selected by the tab row. */
export type EnhancePreviewTab = typeof TABS[number]

/** Characters the editor strips from inserted text (its reference placeholders). */
const STRIPPED_FROM_INSERT = /[\uE100-\uE11D\uFFFC]/gu

/** Live input access one whole-draft replacement drives. */
export interface ReplaceDraftDeps {
  /**
   * Read the current input snapshot.
   * @returns the fresh snapshot, or undefined when the Session scope is gone.
   */
  getState(): InputState | undefined
  /**
   * Replace one detect-coordinate span with plain text.
   * @param text - replacement text.
   * @param span - captured span and draft revision.
   * @returns whether the editor applied the edit.
   */
  insertText(text: string, span: TokenSpan): boolean
}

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
function detectLength(state: InputState): number {
  let length = state.draft.length
  for (const occurrence of state.occurrences) length -= occurrence.length - 1
  const token = state.claim?.token.trimEnd()
  if (token !== undefined && token !== '' && state.draft.startsWith(token)) length -= token.length - 1
  return length
}

/**
 * Replace the whole draft with plain text in one revision-guarded edit,
 * then verify the published draft equals the replacement (minus the
 * characters the editor strips from inserts).
 * @param deps - live input access.
 * @param text - replacement draft text.
 * @returns whether the replacement landed exactly as predicted.
 */
export function replaceWholeDraft(deps: ReplaceDraftDeps, text: string): boolean {
  const state = deps.getState()
  if (state === undefined) return false
  const clean = text.replace(STRIPPED_FROM_INSERT, '')
  const applied = deps.insertText(text, { start: 0, end: detectLength(state), draftRev: state.draftRev })
  if (!applied) return false
  return deps.getState()?.draft === clean
}

/** Business callbacks injected into the modal host entry. */
export interface EnhanceCardInjected {
  /**
   * Select the rewrite style; the next run uses it, nothing runs yet.
   * @param mode - chosen rewrite style.
   */
  setMode: (mode: EnhanceMode) => void
  /**
   * Select whether runs include bounded session context.
   * @param includeContext - chosen toggle value.
   */
  setIncludeContext: (includeContext: boolean) => void
  /** Re-run the rewrite against the captured original draft with the current selection. */
  enhanceAgain: () => void
  /** Abort the in-flight run and close the preview without touching the draft. */
  cancelEnhance: () => void
  /** Close the preview and drop it without touching the draft. */
  discardEnhance: () => void
  /**
   * Read the Session's current input snapshot for one apply run.
   * @returns the fresh snapshot, or undefined when the Session scope is gone.
   */
  getInputState: () => InputState | undefined
  /** Return the keyboard to the Session's composer. */
  focusComposer: () => void
  /**
   * Surface one failure on the Session's composer.
   * @param text - localized notice body.
   */
  notify: (text: string) => void
}

/** Full preview props: overlay runtime share + declared store + injected face + locale seat. */
export type EnhanceCardProps = PropsRuntime<'conversation.input.overlay'>
  & PropsStore<PromptTemplatesStore>
  & InjectFace<EnhanceCardInjected>
  & PropsLocale<'prompt-templates'>

/** Preview state and commands the dialog body and footer share. */
export interface EnhancePreviewController {
  /** Current run lifecycle. */
  status: EnhanceStatus
  /** Selected rewrite style. */
  mode: EnhanceMode
  /** Whether runs include bounded session context. */
  includeContext: boolean
  /** Draft text the current run captured. */
  original: string
  /** Rewritten text of the settled run. */
  enhanced: string
  /** Change notes of the settled run. */
  changes: readonly string[]
  /** Placeholder names the settled run added. */
  addedPlaceholders: readonly string[]
  /** Whether the captured draft held reference chips. */
  hasReferences: boolean
  /** Host failure message of the current run, or null outside the error state. */
  errorMessage: string | null
  /** Whether the live draft revision moved past the capture. */
  stale: boolean
  /** Whether the last apply attempt failed verification. */
  applyFailed: boolean
  /** Whether the enhanced text was copied during this preview. */
  copied: boolean
  /** Preview section currently shown. */
  tab: EnhancePreviewTab
  /**
   * Show one preview section.
   * @param tab - section to show.
   */
  setTab: (tab: EnhancePreviewTab) => void
  /** Cancel a running enhance or discard a settled preview. */
  dismiss: () => void
  /** Apply the rewrite when the draft revision still matches the capture. */
  apply: () => void
  /** Copy the enhanced text to the clipboard. */
  copyEnhanced: () => void
}

/**
 * Bind the enhance preview state and commands for the dialog host.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the preview controller.
 */
export function useEnhancePreviewController({
  useStore, actions, useInput, inputActions,
  cancelEnhance, discardEnhance, getInputState, notify, t,
}: EnhanceCardProps): EnhancePreviewController {
  const status = useStore(state => state.enhanceStatus)
  const mode = useStore(state => state.enhanceMode)
  const includeContext = useStore(state => state.enhanceIncludeContext)
  const original = useStore(state => state.enhanceOriginal)
  const enhanced = useStore(state => state.enhanceEnhanced)
  const changes = useStore(state => state.enhanceChanges)
  const addedPlaceholders = useStore(state => state.enhanceAddedPlaceholders)
  const active = useStore(state => state.active)
  const capturedRev = useStore(state => state.enhanceDraftRev)
  const hasReferences = useStore(state => state.enhanceHasReferences)
  const errorMessage = useStore(state => state.enhanceErrorMessage)
  const liveRev = useInput(state => state.draftRev)
  const [applyFailed, setApplyFailed] = useState(false)
  const [copied, setCopied] = useState(false)
  const [tab, setTab] = useState<EnhancePreviewTab>('enhance.enhanced')
  // A fresh run or result returns to the result section and clears the
  // previous apply and copy notes.
  useEffect(() => {
    setApplyFailed(false)
    setCopied(false)
    setTab('enhance.enhanced')
  }, [status, enhanced])

  const stale = status === 'preview' && liveRev !== capturedRev
  const dismiss = (): void => {
    if (status === 'running') cancelEnhance()
    else discardEnhance()
  }
  const apply = (): void => {
    // The revision guard is re-read at click time: typing after the last
    // render must not slip an overwrite past the stale notice.
    const fresh = getInputState()
    if (fresh === undefined || fresh.draftRev !== capturedRev) return
    const applied = replaceWholeDraft(
      { getState: getInputState, insertText: (text, span) => inputActions.insertText(text, span) },
      enhanced,
    )
    if (!applied) {
      setApplyFailed(true)
      notify(t('notice.enhanceApplyFailed'))
      return
    }
    actions.markApplied(original)
    // Placeholders the rewrite added for missing facts join the active
    // instance, so the navigator offers them for filling right away.
    if (addedPlaceholders.length > 0) {
      const merged = [...(active?.placeholders ?? [])]
      for (const name of addedPlaceholders) {
        if (!merged.includes(name)) merged.push(name)
      }
      actions.setActive({ templateName: active?.templateName ?? t('enhance.title'), placeholders: merged })
    }
  }
  const copyEnhanced = (): void => {
    void (async () => {
      try {
        await navigator.clipboard.writeText(enhanced)
        setCopied(true)
      } catch {
        notify(t('notice.copyFailed'))
      }
    })()
  }
  return {
    status, mode, includeContext, original, enhanced, changes, addedPlaceholders,
    hasReferences, errorMessage, stale, applyFailed, copied, tab, setTab,
    dismiss, apply, copyEnhanced,
  }
}

/** Preview body props: the shared controller plus selection callbacks and locale seat. */
export interface EnhancePreviewBodyProps {
  /** Preview state and commands from the dialog host. */
  controller: EnhancePreviewController
  /**
   * Select the rewrite style; the next run uses it, nothing runs yet.
   * @param mode - chosen rewrite style.
   */
  setMode: (mode: EnhanceMode) => void
  /**
   * Select whether runs include bounded session context.
   * @param includeContext - chosen toggle value.
   */
  setIncludeContext: (includeContext: boolean) => void
  /** Locale seat for the preview copy. */
  t: EnhanceCardProps['t']
}

/**
 * Render the enhance controls, section tabs, and the selected section.
 * @param props - controller, selection callbacks, and locale seat.
 * @returns the preview body.
 */
export function EnhancePreviewBody({ controller, setMode, setIncludeContext, t }: EnhancePreviewBodyProps) {
  const {
    status, mode, includeContext, original, enhanced, changes, addedPlaceholders,
    hasReferences, errorMessage, stale, applyFailed, tab, setTab,
  } = controller
  const tabId = (candidate: EnhancePreviewTab): string => candidate.slice('enhance.'.length)
  const moveTab = (delta: number): void => {
    const from = TABS.indexOf(tab)
    const next = TABS[(from + delta + TABS.length) % TABS.length] as EnhancePreviewTab
    setTab(next)
  }
  const onTabKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>): void => {
    switch (ev.key) {
      case 'ArrowRight':
        ev.preventDefault()
        moveTab(1)
        return
      case 'ArrowLeft':
        ev.preventDefault()
        moveTab(-1)
        return
      case 'Home':
        ev.preventDefault()
        setTab('enhance.enhanced')
        return
      case 'End':
        ev.preventDefault()
        setTab('enhance.changes')
        return
      default:
    }
  }
  return (
    <div className={css.root}>
      <div className={css.sticky}>
        <div className={css.controls}>
          <div className={css.modeGroup} role="group" aria-label={t('enhance.mode.aria')}>
            {MODES.map(candidate => (
              <button
                key={candidate}
                type="button"
                aria-pressed={candidate === mode}
                className={clsx(css.modeButton, candidate === mode && css.modeButtonActive)}
                onClick={() => { setMode(candidate) }}
              >
                {t(`enhance.mode.${candidate}`)}
              </button>
            ))}
          </div>
          <label className={css.contextToggle}>
            <input
              type="checkbox"
              checked={includeContext}
              onChange={(ev) => { setIncludeContext(ev.currentTarget.checked) }}
            />
            <span>{t('enhance.context.label')}</span>
          </label>
        </div>
        <div className={css.contextHint}>{t('enhance.context.hint')}</div>
        <div className={css.tabs} role="tablist" aria-label={t('enhance.tabs.aria')} onKeyDown={onTabKeyDown}>
          {TABS.map(candidate => (
            <button
              key={candidate}
              type="button"
              role="tab"
              id={`prompt-enhance-tab-${tabId(candidate)}`}
              aria-selected={candidate === tab}
              aria-controls={`prompt-enhance-panel-${tabId(candidate)}`}
              tabIndex={candidate === tab ? 0 : -1}
              className={clsx(css.tab, candidate === tab && css.tabActive)}
              onClick={() => { setTab(candidate) }}
            >
              {t(candidate)}
            </button>
          ))}
        </div>
        {status === 'error' && (
          <div className={css.error} role="alert">
            <span className={css.errorText}>{t('enhance.error.title')}: {errorMessage}</span>
          </div>
        )}
        {status === 'preview' && hasReferences && (
          <div className={css.notice} role="status">{t('enhance.referencesNotice')}</div>
        )}
        {status === 'preview' && stale && (
          <div className={css.notice} role="status">{t('enhance.staleNotice')}</div>
        )}
        {applyFailed && (
          <div className={css.error} role="alert">
            <span className={css.errorText}>{t('notice.enhanceApplyFailed')}</span>
          </div>
        )}
      </div>
      <div
        role="tabpanel"
        id={`prompt-enhance-panel-${tabId(tab)}`}
        aria-labelledby={`prompt-enhance-tab-${tabId(tab)}`}
        className={css.panel}
      >
        {tab === 'enhance.enhanced' && status === 'running' && (
          <div className={css.progress} role="status">
            <span className={css.spinner} aria-hidden="true" />
            <span>{t('enhance.running')}</span>
          </div>
        )}
        {tab === 'enhance.enhanced' && status === 'preview' && (
          <>
            <div className={css.textBlock}>{enhanced}</div>
            {addedPlaceholders.length > 0 && (
              <div className={css.notice} role="status">
                {t('enhance.addedPlaceholders', { names: addedPlaceholders.map(name => `[${name}]`).join(', ') })}
              </div>
            )}
          </>
        )}
        {tab === 'enhance.original' && <div className={css.textBlock}>{original}</div>}
        {tab === 'enhance.changes' && status === 'preview' && changes.length > 0 && (
          <ul className={css.changes}>
            {changes.map((change, index) => (
              <li key={index}>{change}</li>
            ))}
          </ul>
        )}
        {tab === 'enhance.changes' && status === 'running' && (
          <div className={css.status} role="status">{t('enhance.running')}</div>
        )}
        {tab === 'enhance.changes' && status !== 'running' && changes.length === 0 && (
          <div className={css.status}>{t('enhance.noChanges')}</div>
        )}
      </div>
    </div>
  )
}

/** Business callbacks injected into the restore dock entry. */
export interface EnhanceRestoreInjected {
  /**
   * Read the Session's current input snapshot for one restore run.
   * @returns the fresh snapshot, or undefined when the Session scope is gone.
   */
  getInputState: () => InputState | undefined
  /** Return the keyboard to the Session's composer. */
  focusComposer: () => void
  /**
   * Surface one failure on the Session's composer.
   * @param text - localized notice body.
   */
  notify: (text: string) => void
}

/** Full restore props: dock runtime share + declared store + injected face + locale seat. */
export type EnhanceRestoreProps = PropsRuntime<'conversation.input.dock'>
  & PropsStore<PromptTemplatesStore>
  & InjectFace<EnhanceRestoreInjected>
  & PropsLocale<'prompt-templates'>

/**
 * Render the restore chip while an applied enhance can still be undone.
 * The chip retires itself once the draft empties, which is how a sent
 * message ends the restore window.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the chip while a restore is pending; null otherwise.
 */
export function EnhanceRestoreDock({
  useStore, actions, useInput, inputActions, getInputState, focusComposer, notify, t,
}: EnhanceRestoreProps) {
  const appliedOriginal = useStore(state => state.appliedOriginal)
  const draft = useInput(state => state.draft)
  useEffect(() => {
    if (appliedOriginal !== null && draft === '') actions.clearApplied()
  }, [appliedOriginal, draft, actions])
  if (appliedOriginal === null) return null
  const restore = (): void => {
    const restored = replaceWholeDraft(
      { getState: getInputState, insertText: (text, span) => inputActions.insertText(text, span) },
      appliedOriginal,
    )
    if (!restored) {
      notify(t('notice.restoreFailed'))
      return
    }
    actions.clearApplied()
    focusComposer()
  }
  return (
    <section className={css.restoreRoot} aria-label={t('enhance.restoreRegionAria')}>
      <div className={css.restoreBody}>
        <span className={css.restoreText}>{t('enhance.restoreRegionAria')}</span>
        <button type="button" className={css.restoreButton} onClick={restore}>{t('enhance.restore')}</button>
      </div>
    </section>
  )
}
