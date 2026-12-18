/**
 * Enhance preview card in the composer overlay and the restore chip in
 * the composer dock. The card shows the captured draft beside its
 * rewrite and applies the rewrite only while the input revision still
 * matches the capture, so typing during a run is never overwritten; a
 * stale preview stays readable and copyable instead. Applying and
 * restoring both replace the whole draft through one revision-guarded
 * insert over the full detect-coordinate span, verified against the
 * published draft before either claims success.
 */
import { useEffect, useRef, useState } from 'react'
import clsx from 'clsx'
import {
  IconCloseOutlineRegular, MenuSurface, useAnchoredMaxHeight,
} from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { InputState, TokenSpan } from '@deepseek-ai/dsh-client-ui-conversation/client'
import type { EnhanceMode, PromptTemplatesStore } from './store.ts'
import css from './EnhanceCard.module.css'

/** Design cap on the card height; the body scrolls past it. */
const MAX_HEIGHT = 480

/** Rewrite styles the picker offers, in display order. */
const MODES: readonly EnhanceMode[] = ['rapikan', 'detail', 'singkat']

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

/** Business callbacks injected into the enhance card entry. */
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
  /** Abort the in-flight run and close the card without touching the draft. */
  cancelEnhance: () => void
  /** Close the card and drop the preview without touching the draft. */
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

/** Full card props: overlay runtime share + declared store + injected face + locale seat. */
export type EnhanceCardProps = PropsRuntime<'conversation.input.overlay'>
  & PropsStore<PromptTemplatesStore>
  & InjectFace<EnhanceCardInjected>
  & PropsLocale<'prompt-templates'>

/**
 * Render the enhance preview while a run is active.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the card, or null while idle.
 */
export function EnhanceCard({
  useStore, actions, useInput, inputActions,
  setMode, setIncludeContext, enhanceAgain, cancelEnhance, discardEnhance,
  getInputState, focusComposer, notify, t,
}: EnhanceCardProps) {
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
  const cardRef = useRef<HTMLDivElement>(null)
  // The card is bottom-anchored above the composer; clamp the design cap
  // to the space above it, re-measured as the preview content changes.
  const maxHeight = useAnchoredMaxHeight(cardRef, MAX_HEIGHT, `${status}:${enhanced.length}`)
  // A fresh run or result clears the previous apply failure note.
  useEffect(() => { setApplyFailed(false) }, [status, enhanced])

  if (status === 'idle') return null

  const stale = status === 'preview' && liveRev !== capturedRev
  const dismiss = (): void => {
    if (status === 'running') cancelEnhance()
    else discardEnhance()
    focusComposer()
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
    focusComposer()
  }
  const onKeyDown = (ev: React.KeyboardEvent<HTMLDivElement>): void => {
    if (ev.key !== 'Escape') return
    ev.preventDefault()
    dismiss()
  }

  return (
    <MenuSurface
      ref={cardRef}
      className={css.card}
      style={{ maxHeight }}
      aria-label={t('enhance.card.aria')}
      onKeyDown={onKeyDown}
    >
      <div className={css.header}>
        <span className={css.title}>{t('enhance.title')}</span>
        <button
          type="button"
          className={css.headerButton}
          aria-label={t('close')}
          title={t('close')}
          onClick={dismiss}
        >
          <IconCloseOutlineRegular size={14} />
        </button>
      </div>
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
      <div className={css.body}>
        {status === 'running' && (
          <div className={css.status} role="status">{t('enhance.running')}</div>
        )}
        {status === 'error' && (
          <div className={css.error} role="alert">
            <span className={css.errorText}>{t('enhance.error.title')}: {errorMessage}</span>
          </div>
        )}
        <div className={css.sectionLabel}>{t('enhance.original')}</div>
        <div className={css.textBlock}>{original}</div>
        {status === 'preview' && (
          <>
            <div className={css.sectionLabel}>{t('enhance.enhanced')}</div>
            <div className={css.textBlock}>{enhanced}</div>
            {changes.length > 0 && (
              <>
                <div className={css.sectionLabel}>{t('enhance.changes')}</div>
                <ul className={css.changes}>
                  {changes.map((change, index) => (
                    <li key={index}>{change}</li>
                  ))}
                </ul>
              </>
            )}
            {addedPlaceholders.length > 0 && (
              <div className={css.notice} role="status">
                {t('enhance.addedPlaceholders', { names: addedPlaceholders.map(name => `[${name}]`).join(', ') })}
              </div>
            )}
            {hasReferences && (
              <div className={css.notice} role="status">{t('enhance.referencesNotice')}</div>
            )}
            {stale && (
              <div className={css.notice} role="status">{t('enhance.staleNotice')}</div>
            )}
            {applyFailed && (
              <div className={css.error} role="alert">
                <span className={css.errorText}>{t('notice.enhanceApplyFailed')}</span>
              </div>
            )}
          </>
        )}
      </div>
      <div className={css.footer}>
        {status === 'running' && (
          <button type="button" className={css.button} onClick={dismiss}>{t('enhance.cancel')}</button>
        )}
        {status === 'error' && (
          <>
            <button type="button" className={css.primaryButton} onClick={() => { enhanceAgain() }}>{t('retry')}</button>
            <button type="button" className={css.button} onClick={dismiss}>{t('enhance.discard')}</button>
          </>
        )}
        {status === 'preview' && (
          <>
            {!stale && (
              <button type="button" className={css.primaryButton} onClick={apply}>{t('enhance.apply')}</button>
            )}
            <button type="button" className={css.button} onClick={() => { enhanceAgain() }}>{t('enhance.again')}</button>
            <button type="button" className={css.button} onClick={dismiss}>{t('enhance.discard')}</button>
          </>
        )}
      </div>
    </MenuSurface>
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
