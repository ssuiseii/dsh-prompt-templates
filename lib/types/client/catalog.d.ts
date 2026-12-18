/**
 * Per-Session prompt-template catalog cache: one single-flight fetch per
 * Session over the plugin's Remote, with a published state store the card
 * renders. A failed fetch publishes an error state and drops its entry,
 * so the next warm or refresh retries instead of serving a silent empty
 * list.
 */
import { type SnapshotStore } from '@deepseek-ai/dsh-client-store';
import type { PromptTemplateCatalog } from '@deepseek-ai/dsh-prompt-templates/types';
import type { SessionId } from '@deepseek-ai/dsh-session/types';
/** What the card renders for one Session's catalog. */
export type CatalogState = {
    readonly status: 'idle';
} | {
    readonly status: 'loading';
} | {
    readonly status: 'ready';
    readonly catalog: PromptTemplateCatalog;
} | {
    readonly status: 'error';
    readonly message: string;
};
/** Host access the cache drives; the plugin wiring supplies retention and the Remote call. */
export interface CatalogCacheDeps {
    /**
     * Fetch one Session's catalog.
     * @param sessionId - Session whose catalog to list.
     * @param signal - abort fired when the fetch is invalidated or the cache disposes.
     * @returns the catalog; rejects with the failure the card reports.
     */
    fetchCatalog(sessionId: SessionId, signal: AbortSignal): Promise<PromptTemplateCatalog>;
}
/** Per-Session catalog cache with published card state. */
export interface CatalogCache {
    /**
     * The published catalog state of one Session (stable identity per Session).
     * @param sessionId - Session whose state to read.
     * @returns the state store the card subscribes to.
     */
    stateFor(sessionId: SessionId): SnapshotStore<CatalogState>;
    /**
     * Start a fetch when the Session has none settled or in flight.
     * @param sessionId - Session to prewarm.
     */
    warm(sessionId: SessionId): void;
    /**
     * Drop the Session's fetch and list again.
     * @param sessionId - Session to refetch.
     */
    refresh(sessionId: SessionId): void;
    /**
     * Drop the Session's fetch; a Session that had one lists again so an open card stays current.
     * @param sessionId - Session to invalidate.
     */
    invalidate(sessionId: SessionId): void;
    /** Invalidate every Session the cache holds. */
    clearAll(): void;
    /** Abort every in-flight fetch and drop the cache. */
    dispose(): void;
}
/**
 * Create the catalog cache.
 * @param deps - host access supplied by the plugin wiring.
 * @returns the cache.
 */
export declare function createCatalogCache(deps: CatalogCacheDeps): CatalogCache;
//# sourceMappingURL=catalog.d.ts.map