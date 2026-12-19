/**
 * Centered dialog host for the template picker and the enhance
 * preview. One slot entry renders the shared modal frame and shows at
 * most one flow at a time: an active enhance run takes the dialog, and
 * the template picker shows otherwise while the store holds it open.
 * Every close path leaves the draft untouched and returns focus to the
 * composer; closing a running enhance cancels the run.
 */
import { useEffect, useRef } from 'react'
import { Modal } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots/client'
import {
  EnhancePreviewBody, useEnhancePreviewController,
  type EnhanceCardInjected, type EnhancePreviewController,
} from './EnhanceCard.tsx'
import type { PromptTemplatesStore } from './store.ts'
import { TemplatePicker, type TemplateCardInjected } from './TemplateCard.tsx'
import css from './PromptTemplatesModalHost.module.css'

/** Combined business callbacks injected into the modal host entry. */
export interface PromptTemplatesModalHostInjected extends TemplateCardInjected, EnhanceCardInjected {}

/** Full host props: overlay runtime share + declared store + injected face + locale seat. */
export type PromptTemplatesModalHostProps = PropsRuntime<'conversation.input.overlay'>
  & PropsStore<PromptTemplatesStore>
  & InjectFace<PromptTemplatesModalHostInjected>
  & PropsLocale<'prompt-templates'>

/**
 * Render the picker or enhance preview inside the centered dialog.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the dialog, closed while no flow is active.
 */
export function PromptTemplatesModalHost(props: PromptTemplatesModalHostProps) {
  const { useStore, actions, focusComposer, t } = props
  const cardOpen = useStore(state => state.cardOpen)
  const enhance = useEnhancePreviewController(props)
  const kind = enhance.status !== 'idle' ? 'enhance' : cardOpen ? 'template' : null
  const open = kind !== null

  // The modal layer restores focus to the element that opened the
  // dialog; the composer is the one landing spot every close path
  // promises, so the host focuses it once the dialog has closed.
  const wasOpen = useRef(false)
  useEffect(() => {
    if (wasOpen.current && !open) focusComposer()
    wasOpen.current = open
  }, [open, focusComposer])

  const closeTemplate = (): void => { actions.closeCard() }
  const onClose = (): void => {
    if (kind === 'enhance') enhance.dismiss()
    else closeTemplate()
  }
  const footer = kind === 'enhance'
    ? enhanceFooter(enhance, props.enhanceAgain, t)
    : (
      <button type="button" className={css.button} onClick={closeTemplate}>{t('close')}</button>
    )

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={kind === 'enhance' ? t('enhance.title') : t('card.aria')}
      description={kind === 'enhance' ? t('enhance.command.description') : t('command.description')}
      closeLabel={t('close')}
      className={css.dialog ?? ''}
      contentClassName={css.content ?? ''}
      footer={footer}
    >
      {kind === 'template' && <TemplatePicker {...props} onClose={closeTemplate} />}
      {kind === 'enhance' && (
        <EnhancePreviewBody
          controller={enhance}
          setMode={props.setMode}
          setIncludeContext={props.setIncludeContext}
          t={t}
        />
      )}
    </Modal>
  )
}

/**
 * Build the enhance footer actions for the current run state.
 * @param enhance - preview controller.
 * @param enhanceAgain - re-run command from the injected face.
 * @param t - locale seat.
 * @returns the footer buttons.
 */
function enhanceFooter(
  enhance: EnhancePreviewController,
  enhanceAgain: () => void,
  t: PromptTemplatesModalHostProps['t'],
) {
  if (enhance.status === 'running') {
    return (
      <button type="button" className={css.button} onClick={enhance.dismiss}>{t('enhance.cancel')}</button>
    )
  }
  if (enhance.status === 'error') {
    return (
      <>
        <button type="button" className={css.button} onClick={enhance.dismiss}>{t('enhance.discard')}</button>
        <button type="button" className={css.primaryButton} onClick={() => { enhanceAgain() }}>{t('retry')}</button>
      </>
    )
  }
  return (
    <>
      <button type="button" className={css.button} onClick={enhance.dismiss}>{t('enhance.discard')}</button>
      <button type="button" className={css.button} onClick={() => { enhanceAgain() }}>{t('enhance.again')}</button>
      {enhance.stale && (
        <button type="button" className={css.button} onClick={enhance.copyEnhanced}>
          {enhance.copied ? t('enhance.copied') : t('enhance.copy')}
        </button>
      )}
      {!enhance.stale && (
        <button type="button" className={css.primaryButton} onClick={enhance.apply}>{t('enhance.apply')}</button>
      )}
    </>
  )
}
