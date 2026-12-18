/**
 * Placeholder navigator in the composer dock: while an inserted template
 * still holds `[name]` tokens in the draft, one row per remaining name
 * fills every occurrence in place. The remaining list derives from the
 * live draft, so manual edits in the composer update it immediately.
 */
import { useMemo, useState } from 'react'
import { IconCloseOutlineRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type { InjectFace, PropsLocale, PropsRuntime, PropsStore } from '@deepseek-ai/dsh-client-ui-slots/client'
import type { InputActions, InputState } from '@deepseek-ai/dsh-client-ui-conversation/client'
import { fillPlaceholder, remainingPlaceholders } from './fill.ts'
import type { PromptTemplatesStore } from './store.ts'
import css from './PlaceholderNavigator.module.css'

/** Business callbacks injected into the navigator entry. */
export interface PlaceholderNavigatorInjected {
  /**
   * Read the Session's current input snapshot for one fill run.
   * @returns the fresh snapshot, or undefined when the Session scope is gone.
   */
  getInputState: () => InputState | undefined
  /**
   * Surface one failure on the Session's composer.
   * @param text - localized notice body.
   */
  notify: (text: string) => void
}

/** Full navigator props: dock runtime share + declared store + injected face + locale seat. */
export type PlaceholderNavigatorProps = PropsRuntime<'conversation.input.dock'>
  & PropsStore<PromptTemplatesStore>
  & InjectFace<PlaceholderNavigatorInjected>
  & PropsLocale<'prompt-templates'>

/** One placeholder row: token label, value input, and its Fill button. */
function PlaceholderRow({ name, inputActions, getInputState, notify, t }: {
  name: string
  inputActions: InputActions
  getInputState: PlaceholderNavigatorInjected['getInputState']
  notify: PlaceholderNavigatorInjected['notify']
  t: PlaceholderNavigatorProps['t']
}) {
  const [value, setValue] = useState('')
  const fill = (): void => {
    const filled = fillPlaceholder(
      { getState: getInputState, insertText: (text, span) => inputActions.insertText(text, span) },
      name,
      value,
    )
    if (!filled) notify(t('notice.fillFailed'))
  }
  return (
    <li className={css.row}>
      <span className={css.token}>[{name}]</span>
      <input
        className={css.input}
        type="text"
        aria-label={t('navigator.inputAria', { name })}
        placeholder={`[${name}]`}
        value={value}
        onChange={(ev) => { setValue(ev.currentTarget.value) }}
        onKeyDown={(ev) => {
          // Enter fills a typed value; deleting the token with an empty
          // value takes the deliberate Fill press.
          if (ev.key === 'Enter' && value !== '') { ev.preventDefault(); fill() }
        }}
      />
      <button type="button" className={css.fill} onClick={fill}>{t('navigator.fill')}</button>
    </li>
  )
}

/**
 * Render the placeholder rows of the active template, or nothing.
 * @param props - runtime, store, injected, and locale shares.
 * @returns the navigator panel while placeholders remain; null otherwise.
 */
export function PlaceholderNavigator({
  useStore, actions, useInput, inputActions, getInputState, notify, t,
}: PlaceholderNavigatorProps) {
  const active = useStore(state => state.active)
  const draft = useInput(state => state.draft)
  const occurrences = useInput(state => state.occurrences)
  const claim = useInput(state => state.claim)
  const remaining = useMemo(() => {
    if (active === null) return []
    return remainingPlaceholders({ draft, occurrences, claim }, active.placeholders)
  }, [active, draft, occurrences, claim])
  if (active === null || remaining.length === 0) return null
  return (
    <section className={css.root} aria-label={t('navigator.regionAria')}>
      <div className={css.body}>
        <div className={css.header}>
          <span className={css.title}>{t('navigator.title', { name: active.templateName })}</span>
          <button
            type="button"
            className={css.dismiss}
            aria-label={t('navigator.dismiss')}
            title={t('navigator.dismiss')}
            onClick={() => { actions.clearActive() }}
          >
            <IconCloseOutlineRegular size={14} />
          </button>
        </div>
        <ul className={css.list}>
          {remaining.map(name => (
            <PlaceholderRow
              key={name}
              name={name}
              inputActions={inputActions}
              getInputState={getInputState}
              notify={notify}
              t={t}
            />
          ))}
        </ul>
      </div>
    </section>
  )
}
