/**
 * Per-Session prompt-template catalog cache: one single-flight fetch per
 * Session over the plugin's Remote, with a published state store the card
 * renders. A failed fetch publishes an error state and drops its entry,
 * so the next warm or refresh retries instead of serving a silent empty
 * list.
 */
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { PromptTemplateCatalog } from '@deepseek-ai/dsh-prompt-templates/types'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** What the card renders for one Session's catalog. */
export type CatalogState =
  | { readonly status: 'idle' }
  | { readonly status: 'loading' }
  | { readonly status: 'ready'; readonly catalog: PromptTemplateCatalog }
  | { readonly status: 'error'; readonly message: string }

/** Host access the cache drives; the plugin wiring supplies retention and the Remote call. */
export interface CatalogCacheDeps {
  /**
   * Fetch one Session's catalog.
   * @param sessionId - Session whose catalog to list.
   * @param signal - abort fired when the fetch is invalidated or the cache disposes.
   * @returns the catalog; rejects with the failure the card reports.
   */
  fetchCatalog(sessionId: SessionId, signal: AbortSignal): Promise<PromptTemplateCatalog>
}

/** Per-Session catalog cache with published card state. */
export interface CatalogCache {
  /**
   * The published catalog state of one Session (stable identity per Session).
   * @param sessionId - Session whose state to read.
   * @returns the state store the card subscribes to.
   */
  stateFor(sessionId: SessionId): SnapshotStore<CatalogState>
  /**
   * Start a fetch when the Session has none settled or in flight.
   * @param sessionId - Session to prewarm.
   */
  warm(sessionId: SessionId): void
  /**
   * Drop the Session's fetch and list again.
   * @param sessionId - Session to refetch.
   */
  refresh(sessionId: SessionId): void
  /**
   * Drop the Session's fetch; a Session that had one lists again so an open card stays current.
   * @param sessionId - Session to invalidate.
   */
  invalidate(sessionId: SessionId): void
  /** Invalidate every Session the cache holds. */
  clearAll(): void
  /** Abort every in-flight fetch and drop the cache. */
  dispose(): void
}

interface FetchEntry {
  readonly abort: AbortController
}

/**
 * Create the catalog cache.
 * @param deps - host access supplied by the plugin wiring.
 * @returns the cache.
 */
export function createCatalogCache(deps: CatalogCacheDeps): CatalogCache {
  const states = new Map<SessionId, SnapshotStore<CatalogState>>()
  const fetches = new Map<SessionId, FetchEntry>()

  const stateFor = (sessionId: SessionId): SnapshotStore<CatalogState> => {
    let state = states.get(sessionId)
    if (state === undefined) {
      state = createSnapshotStore<CatalogState>({ status: 'idle' })
      states.set(sessionId, state)
    }
    return state
  }

  const start = (sessionId: SessionId): void => {
    if (fetches.has(sessionId)) return
    const abort = new AbortController()
    const entry: FetchEntry = { abort }
    fetches.set(sessionId, entry)
    const state = stateFor(sessionId)
    // A settled catalog stays on screen while its replacement loads; the
    // failure arm below still replaces it, so a failed refresh is visible.
    if (state.getSnapshot().status !== 'ready') state.set({ status: 'loading' })
    void deps.fetchCatalog(sessionId, abort.signal).then(
      (catalog) => {
        if (fetches.get(sessionId) !== entry) return
        fetches.delete(sessionId)
        state.set({ status: 'ready', catalog })
      },
      (error: unknown) => {
        if (fetches.get(sessionId) !== entry) return
        fetches.delete(sessionId)
        state.set({ status: 'error', message: error instanceof Error ? error.message : String(error) })
      },
    )
  }

  const invalidate = (sessionId: SessionId): void => {
    const entry = fetches.get(sessionId)
    const hadFetch = entry !== undefined || stateFor(sessionId).getSnapshot().status !== 'idle'
    if (entry !== undefined) {
      fetches.delete(sessionId)
      entry.abort.abort()
    }
    if (hadFetch) start(sessionId)
  }

  return {
    stateFor,
    warm: (sessionId) => {
      const status = stateFor(sessionId).getSnapshot().status
      if (status === 'idle' || status === 'error') start(sessionId)
    },
    refresh: (sessionId) => {
      const entry = fetches.get(sessionId)
      if (entry !== undefined) {
        fetches.delete(sessionId)
        entry.abort.abort()
      }
      start(sessionId)
    },
    invalidate,
    clearAll: () => {
      for (const sessionId of [...states.keys()]) invalidate(sessionId)
    },
    dispose: () => {
      for (const entry of fetches.values()) entry.abort.abort()
      fetches.clear()
    },
  }
}
