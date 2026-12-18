/** Source-safe lifecycle for the optional prompt-templates Remote and browser UI. */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type { ISessions } from '@deepseek-ai/dsh-api-session-controller/client'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type { BoundActions } from '@deepseek-ai/dsh-client-store'
import type {} from '@deepseek-ai/dsh-client-ui-commands/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
import type {} from '@deepseek-ai/dsh-client-ui-input-trigger/client'
import { IconListPenOutlineRegular, IconSparkleRegular } from '@deepseek-ai/dsh-client-ui-primitives/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
// Type-only: the forwarded `plugin-manager/changed` declaration.
import type {} from '@deepseek-ai/dsh-plugin-manager/types'
import type {} from '@deepseek-ai/dsh-prompt-templates/remote'
import type {
  PromptEnhanceRequest, PromptEnhanceResult, PromptTemplateCatalog,
} from '@deepseek-ai/dsh-prompt-templates/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RemoteResult, TypertRemoteContribution } from '@deepseek-ai/dsh-typert-protocol'
import { createCatalogCache } from './catalog.ts'
import { EnhanceCard, EnhanceRestoreDock, type EnhanceCardInjected, type EnhanceRestoreInjected } from './EnhanceCard.tsx'
import { en, ja, es, fr, de, ru, pt, NS, zh } from './locales.ts'
import { PlaceholderNavigator, type PlaceholderNavigatorInjected } from './PlaceholderNavigator.tsx'
import {
  createPromptTemplatesStore, type EnhanceCapture, type EnhanceMode, type PromptTemplatesStore,
} from './store.ts'
import { TemplateCard, type TemplateCardInjected } from './TemplateCard.tsx'

declare module '@deepseek-ai/dsh-api-session-controller/client' {
  interface SessionReferenceSourceMap {
    /** A prompt-template catalog fetch waiting for initial history and its RPC result. */
    promptTemplateCatalog: unknown
  }
}

/**
 * Call face of the enhance Remote method with the cancellation signal
 * required. The runtime guard at the call site keeps a Host build
 * without the method settling as an error state instead of a thrown
 * assembly fault.
 */
type EnhanceRemoteCall = (
  request: PromptEnhanceRequest,
  signal: AbortSignal,
) => Promise<RemoteResult<PromptEnhanceResult>>

export const inject = ['remote', 'slots', 'locale']

function registerUi(ctx: Context): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'prompt-templates: dictionaries')
  const t = ctx.locale.bind(NS)
  const sessions = ctx.get('sessions') as ISessions
  const inputTriggers = ctx.inputTriggers

  const fetchCatalog = async (sessionId: SessionId, signal: AbortSignal): Promise<PromptTemplateCatalog> => {
    if (sessions.binding(sessionId) === undefined) {
      throw new Error(`prompt template catalog requires a retained session "${sessionId}"`)
    }
    return sessions.using(sessionId, { source: 'promptTemplateCatalog', signal }, async (reference) => {
      signal.throwIfAborted()
      const state = reference.binding.session.getSnapshot()
      if (state.openState !== 'open') {
        throw state.openError ?? new Error(`session "${sessionId}" is not open`)
      }
      const result = await ctx.remote.promptTemplates.list({ sessionId }, signal)
      signal.throwIfAborted()
      if (!result.ok) throw new Error(`promptTemplates/list failed: ${result.error.code}: ${result.error.message}`)
      return result.value
    })
  }
  const cache = createCatalogCache({ fetchCatalog })
  ctx.effect(() => () => { cache.dispose() }, 'prompt-templates: catalog cache')
  // A manager operation may change what a composition serves, and a new
  // connection generation may reach a different Host catalog; both drop
  // every cached listing.
  ctx.remote.$on('plugin-manager/changed', () => { cache.clearAll() })
  ctx.on('connection/reset', () => { cache.clearAll() })

  const store = createPromptTemplatesStore()
  // The command action runs outside slot injection, so the per-Session
  // bound actions are captured as each entry binds; the scope effect
  // retires the capture with its Session.
  const storeActions = new Map<SessionId, BoundActions<PromptTemplatesStore>>()
  // Enhance run bookkeeping lives beside the store because the command
  // action runs outside slot injection and cannot read store state: the
  // in-flight controller, the captured draft a retry re-runs against,
  // and the mode/context selection the card's injected setters keep in
  // step with the store.
  const enhanceControllers = new Map<SessionId, AbortController>()
  const enhanceCaptures = new Map<SessionId, EnhanceCapture>()
  const enhancePrefs = new Map<SessionId, { mode: EnhanceMode; includeContext: boolean }>()
  const captureActions = (sessionId: SessionId, actions: BoundActions<PromptTemplatesStore>): void => {
    if (storeActions.get(sessionId) === actions) return
    storeActions.set(sessionId, actions)
    sessions.scope(sessionId)?.effect(() => () => {
      if (storeActions.get(sessionId) === actions) storeActions.delete(sessionId)
      enhanceControllers.get(sessionId)?.abort()
      enhanceControllers.delete(sessionId)
      enhanceCaptures.delete(sessionId)
      enhancePrefs.delete(sessionId)
    }, 'prompt-templates: store actions')
  }
  const conversationInput = (sessionId: SessionId) => {
    const actx = sessions.scope(sessionId)
    return actx === undefined ? undefined : actx.get('conversation')?.input.for(actx)
  }
  const focusComposer = (sessionId: SessionId): void => { conversationInput(sessionId)?.focus() }
  const notify = (sessionId: SessionId, text: string): void => { conversationInput(sessionId)?.notify('error', text) }

  const prefsFor = (sessionId: SessionId): { mode: EnhanceMode; includeContext: boolean } =>
    enhancePrefs.get(sessionId) ?? { mode: 'rapikan', includeContext: false }
  const enhanceCall = (): EnhanceRemoteCall | undefined => {
    const namespace = ctx.remote.promptTemplates
    return typeof namespace.enhance === 'function' ? namespace.enhance.bind(namespace) : undefined
  }
  // One in-flight enhance per Session: a new run aborts the previous
  // controller, and only the run still holding the Session's controller
  // may settle the store, so a late result from a superseded or
  // cancelled run never lands.
  const runEnhance = (sessionId: SessionId, capture: EnhanceCapture): void => {
    const actions = storeActions.get(sessionId)
    if (actions === undefined) return
    enhanceControllers.get(sessionId)?.abort()
    const abort = new AbortController()
    enhanceControllers.set(sessionId, abort)
    enhanceCaptures.set(sessionId, capture)
    actions.startEnhance(capture)
    const settle = (apply: () => void): void => {
      if (enhanceControllers.get(sessionId) !== abort) return
      enhanceControllers.delete(sessionId)
      apply()
    }
    const call = enhanceCall()
    if (call === undefined) {
      settle(() => { actions.setEnhanceError(t('enhance.unavailable')) })
      return
    }
    void call(
      { sessionId, draft: capture.original, mode: capture.mode, includeContext: capture.includeContext },
      abort.signal,
    ).then(
      (result) => {
        settle(() => {
          if (result.ok) {
            actions.setEnhanceResult({
              enhanced: result.value.enhanced,
              changes: result.value.changes,
              addedPlaceholders: result.value.addedPlaceholders,
            })
          } else {
            actions.setEnhanceError(result.error.message)
          }
        })
      },
      (error: unknown) => {
        settle(() => {
          if (!abort.signal.aborted) {
            actions.setEnhanceError(error instanceof Error ? error.message : String(error))
          }
        })
      },
    )
  }
  const enhanceAgain = (sessionId: SessionId): void => {
    const capture = enhanceCaptures.get(sessionId)
    if (capture === undefined) return
    const prefs = prefsFor(sessionId)
    runEnhance(sessionId, { ...capture, mode: prefs.mode, includeContext: prefs.includeContext })
  }
  const cancelEnhance = (sessionId: SessionId): void => {
    enhanceControllers.get(sessionId)?.abort()
    enhanceControllers.delete(sessionId)
    storeActions.get(sessionId)?.discardEnhance()
  }

  // Both rows belong to the composer "+" card only: the launcher snapshot
  // names the programmatic source that opened the menu, so a typed `/`
  // menu (launcher null) and every other launcher keep the rows out, and a
  // typed `/template` stays unclaimed. The launcher flag is one-shot: the
  // first draft track after the menu opens clears it, while candidate
  // building awaits the Host catalog before availability is consulted, so
  // a cold catalog loses the flag before the gate reads it. A per-session
  // latch subscribed before any menu opens remembers which launcher opened
  // the current menu and clears when the menu closes.
  const launcherLatches = new Map<SessionId, { openedBy: string | null }>()
  const controllerOf = (sessionId: SessionId) => {
    const actx = sessions.scope(sessionId)
    if (actx === undefined) return undefined
    try {
      return inputTriggers.sessionOf(actx)
    } catch {
      // sessionOf throws for a scope no retained Session generation owns;
      // an unresolvable Session offers no row.
      return undefined
    }
  }
  const watchLauncher = (sessionId: SessionId): void => {
    if (launcherLatches.has(sessionId)) return
    const controller = controllerOf(sessionId)
    if (controller === undefined) return
    const latch = { openedBy: controller.launcher.getSnapshot() }
    const offLauncher = controller.launcher.subscribe(() => {
      const value = controller.launcher.getSnapshot()
      if (value !== null) latch.openedBy = value
    })
    // Clear only on the open-to-closed edge: opening seeds the menu groups
    // through a still-closed snapshot before the hit opens it, and that
    // intermediate state must not retire the latch the launcher just set.
    let wasOpen = controller.menu.getSnapshot().open
    const offMenu = controller.menu.subscribe(() => {
      const open = controller.menu.getSnapshot().open
      if (wasOpen && !open) latch.openedBy = null
      wasOpen = open
    })
    launcherLatches.set(sessionId, latch)
    sessions.scope(sessionId)?.effect(() => () => {
      offLauncher()
      offMenu()
      launcherLatches.delete(sessionId)
    }, 'prompt-templates: launcher latch')
  }
  const launcherAvailable = (session: { sessionId: SessionId }): boolean => {
    const controller = controllerOf(session.sessionId)
    if (controller === undefined) return false
    if (controller.launcher.getSnapshot() === 'command') return true
    return launcherLatches.get(session.sessionId)?.openedBy === 'command'
      && controller.menu.getSnapshot().open
  }
  // The enhance row shares the launcher gate and additionally needs a
  // draft worth rewriting; a whitespace-only draft counts as empty.
  const enhanceAvailable = (session: { sessionId: SessionId }): boolean => {
    if (!launcherAvailable(session)) return false
    const draft = conversationInput(session.sessionId)?.state.getSnapshot().draft ?? ''
    return draft.trim() !== ''
  }
  ctx.effect(() => ctx.commandUi.register({
    name: 'template',
    label: () => t('command.label'),
    description: () => t('command.description'),
    icon: IconListPenOutlineRegular,
    available: launcherAvailable,
    ui: {
      kind: 'action',
      run: (session) => {
        cache.warm(session.sessionId)
        storeActions.get(session.sessionId)?.openCard()
      },
    },
  }), 'prompt-templates: Use template action')
  ctx.effect(() => ctx.commandUi.register({
    name: 'enhance',
    label: () => t('enhance.command.label'),
    description: () => t('enhance.command.description'),
    icon: IconSparkleRegular,
    available: enhanceAvailable,
    ui: {
      kind: 'action',
      run: (session) => {
        const snapshot = conversationInput(session.sessionId)?.state.getSnapshot()
        if (snapshot === undefined || snapshot.draft.trim() === '') return
        const prefs = prefsFor(session.sessionId)
        runEnhance(session.sessionId, {
          original: snapshot.draft,
          draftRev: snapshot.draftRev,
          hasReferences: snapshot.occurrences.length > 0,
          mode: prefs.mode,
          includeContext: prefs.includeContext,
        })
      },
    },
  }), 'prompt-templates: Enhance prompt action')

  ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
    name: 'conversation.input.overlay', id: 'prompt-templates-card', order: 4, locale: NS, store,
    inject: (sessionId: SessionId, actions: BoundActions<PromptTemplatesStore>): TemplateCardInjected => {
      captureActions(sessionId, actions)
      watchLauncher(sessionId)
      cache.warm(sessionId)
      return {
        hooks: { catalog: cache.stateFor(sessionId) },
        refresh: () => { cache.refresh(sessionId) },
        focusComposer: () => { focusComposer(sessionId) },
        notify: (text) => { notify(sessionId, text) },
      }
    },
  }, TemplateCard))
  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
    name: 'conversation.input.dock', id: 'prompt-templates-placeholders', order: 30, locale: NS, store,
    inject: (sessionId: SessionId, actions: BoundActions<PromptTemplatesStore>): PlaceholderNavigatorInjected => {
      captureActions(sessionId, actions)
      watchLauncher(sessionId)
      return {
        getInputState: () => conversationInput(sessionId)?.state.getSnapshot(),
        notify: (text) => { notify(sessionId, text) },
      }
    },
  }, PlaceholderNavigator))
  ctx.slots.inject('conversation.input.overlay', () => ctx.slots.register({
    name: 'conversation.input.overlay', id: 'prompt-templates-enhance', order: 5, locale: NS, store,
    inject: (sessionId: SessionId, actions: BoundActions<PromptTemplatesStore>): EnhanceCardInjected => {
      captureActions(sessionId, actions)
      watchLauncher(sessionId)
      return {
        setMode: (mode) => {
          enhancePrefs.set(sessionId, { ...prefsFor(sessionId), mode })
          actions.setEnhanceMode(mode)
        },
        setIncludeContext: (includeContext) => {
          enhancePrefs.set(sessionId, { ...prefsFor(sessionId), includeContext })
          actions.setIncludeContext(includeContext)
        },
        enhanceAgain: () => { enhanceAgain(sessionId) },
        cancelEnhance: () => { cancelEnhance(sessionId) },
        discardEnhance: () => { cancelEnhance(sessionId) },
        getInputState: () => conversationInput(sessionId)?.state.getSnapshot(),
        focusComposer: () => { focusComposer(sessionId) },
        notify: (text) => { notify(sessionId, text) },
      }
    },
  }, EnhanceCard))
  ctx.slots.inject('conversation.input.dock', () => ctx.slots.register({
    name: 'conversation.input.dock', id: 'prompt-templates-enhance-restore', order: 31, locale: NS, store,
    inject: (sessionId: SessionId, actions: BoundActions<PromptTemplatesStore>): EnhanceRestoreInjected => {
      captureActions(sessionId, actions)
      watchLauncher(sessionId)
      return {
        getInputState: () => conversationInput(sessionId)?.state.getSnapshot(),
        focusComposer: () => { focusComposer(sessionId) },
        notify: (text) => { notify(sessionId, text) },
      }
    },
  }, EnhanceRestoreDock))
}

/**
 * Mount this experimental namespace without adding it to stable API Remotes.
 * @param ctx - Client runtime owning the Remote, dictionaries and slots.
 * @param contribution - generated prompt-templates Remote definitions.
 * @returns disposer joining UI and Remote withdrawal.
 */
export async function mountPromptTemplates(ctx: Context, contribution: TypertRemoteContribution): Promise<() => Promise<void>> {
  const disposeRemote = await ctx.remote.$mount(contribution)
  const ui = ctx.inject(
    ['remote.promptTemplates', 'slots', 'locale', 'sessions', 'inputTriggers', 'commandUi', 'conversation'],
    registerUi,
  )
  try { await ui } catch (error) { await ui.dispose(); await disposeRemote(); throw error }
  return async () => { await ui.dispose(); await disposeRemote() }
}
