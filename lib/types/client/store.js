/** Declared store shared by the template picker, the placeholder navigator, and the enhance preview. */
import { defineStore } from '@deepseek-ai/dsh-client-store';
/** Retire the current run's preview fields; mode, context choice, and restore state survive. */
function clearEnhanceRun(d) {
    d.enhanceStatus = 'idle';
    d.enhanceOriginal = '';
    d.enhanceEnhanced = '';
    d.enhanceChanges = [];
    d.enhanceAddedPlaceholders = [];
    d.enhanceDraftRev = 0;
    d.enhanceHasReferences = false;
    d.enhanceErrorMessage = null;
}
/**
 * Declare the per-Session picker, active-template, and enhance state.
 * @returns the store handle shared by every prompt-template registration.
 */
export function createPromptTemplatesStore() {
    return defineStore({
        init: () => ({
            cardOpen: false,
            active: null,
            enhanceStatus: 'idle',
            enhanceMode: 'rapikan',
            enhanceIncludeContext: false,
            enhanceOriginal: '',
            enhanceEnhanced: '',
            enhanceChanges: [],
            enhanceAddedPlaceholders: [],
            enhanceDraftRev: 0,
            enhanceHasReferences: false,
            enhanceErrorMessage: null,
            appliedOriginal: null,
        }),
        actions: {
            openCard: (d) => { d.cardOpen = true; },
            closeCard: (d) => { d.cardOpen = false; },
            setActive: (d, active) => { d.active = active; },
            clearActive: (d) => { d.active = null; },
            startEnhance: (d, capture) => {
                // One dialog at a time: an enhance run retires the template picker.
                d.cardOpen = false;
                d.enhanceStatus = 'running';
                d.enhanceMode = capture.mode;
                d.enhanceIncludeContext = capture.includeContext;
                d.enhanceOriginal = capture.original;
                d.enhanceEnhanced = '';
                d.enhanceChanges = [];
                d.enhanceAddedPlaceholders = [];
                d.enhanceDraftRev = capture.draftRev;
                d.enhanceHasReferences = capture.hasReferences;
                d.enhanceErrorMessage = null;
            },
            setEnhanceResult: (d, result) => {
                d.enhanceStatus = 'preview';
                d.enhanceEnhanced = result.enhanced;
                d.enhanceChanges = [...result.changes];
                d.enhanceAddedPlaceholders = [...result.addedPlaceholders];
                d.enhanceErrorMessage = null;
            },
            setEnhanceError: (d, message) => {
                d.enhanceStatus = 'error';
                d.enhanceErrorMessage = message;
            },
            setEnhanceMode: (d, mode) => { d.enhanceMode = mode; },
            setIncludeContext: (d, includeContext) => { d.enhanceIncludeContext = includeContext; },
            discardEnhance: (d) => { clearEnhanceRun(d); },
            markApplied: (d, original) => {
                d.appliedOriginal = original;
                clearEnhanceRun(d);
            },
            clearApplied: (d) => { d.appliedOriginal = null; },
        },
    });
}
//# sourceMappingURL=store.js.map