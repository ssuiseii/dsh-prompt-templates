/**
 * Per-Session prompt-template catalog cache: one single-flight fetch per
 * Session over the plugin's Remote, with a published state store the card
 * renders. A failed fetch publishes an error state and drops its entry,
 * so the next warm or refresh retries instead of serving a silent empty
 * list.
 */
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store';
/**
 * Create the catalog cache.
 * @param deps - host access supplied by the plugin wiring.
 * @returns the cache.
 */
export function createCatalogCache(deps) {
    const states = new Map();
    const fetches = new Map();
    const stateFor = (sessionId) => {
        let state = states.get(sessionId);
        if (state === undefined) {
            state = createSnapshotStore({ status: 'idle' });
            states.set(sessionId, state);
        }
        return state;
    };
    const start = (sessionId) => {
        if (fetches.has(sessionId))
            return;
        const abort = new AbortController();
        const entry = { abort };
        fetches.set(sessionId, entry);
        const state = stateFor(sessionId);
        // A settled catalog stays on screen while its replacement loads; the
        // failure arm below still replaces it, so a failed refresh is visible.
        if (state.getSnapshot().status !== 'ready')
            state.set({ status: 'loading' });
        void deps.fetchCatalog(sessionId, abort.signal).then((catalog) => {
            if (fetches.get(sessionId) !== entry)
                return;
            fetches.delete(sessionId);
            state.set({ status: 'ready', catalog });
        }, (error) => {
            if (fetches.get(sessionId) !== entry)
                return;
            fetches.delete(sessionId);
            state.set({ status: 'error', message: error instanceof Error ? error.message : String(error) });
        });
    };
    const invalidate = (sessionId) => {
        const entry = fetches.get(sessionId);
        const hadFetch = entry !== undefined || stateFor(sessionId).getSnapshot().status !== 'idle';
        if (entry !== undefined) {
            fetches.delete(sessionId);
            entry.abort.abort();
        }
        if (hadFetch)
            start(sessionId);
    };
    return {
        stateFor,
        warm: (sessionId) => {
            const status = stateFor(sessionId).getSnapshot().status;
            if (status === 'idle' || status === 'error')
                start(sessionId);
        },
        refresh: (sessionId) => {
            const entry = fetches.get(sessionId);
            if (entry !== undefined) {
                fetches.delete(sessionId);
                entry.abort.abort();
            }
            start(sessionId);
        },
        invalidate,
        clearAll: () => {
            for (const sessionId of [...states.keys()])
                invalidate(sessionId);
        },
        dispose: () => {
            for (const entry of fetches.values())
                entry.abort.abort();
            fetches.clear();
        },
    };
}
//# sourceMappingURL=catalog.js.map