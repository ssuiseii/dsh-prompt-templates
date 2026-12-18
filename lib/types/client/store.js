/** Declared store shared by the template card and the placeholder navigator. */
import { defineStore } from '@deepseek-ai/dsh-client-store';
/**
 * Declare the per-Session card and active-template state.
 * @returns the store handle shared by the card and navigator registrations.
 */
export function createPromptTemplatesStore() {
    return defineStore({
        init: () => ({ cardOpen: false, active: null }),
        actions: {
            openCard: (d) => { d.cardOpen = true; },
            closeCard: (d) => { d.cardOpen = false; },
            setActive: (d, active) => { d.active = active; },
            clearActive: (d) => { d.active = null; },
        },
    });
}
//# sourceMappingURL=store.js.map