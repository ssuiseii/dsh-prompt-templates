/** Declared store shared by the template card and the placeholder navigator. */
import { defineStore, type EngineStoreHandle } from '@deepseek-ai/dsh-client-store'

/** One inserted template whose placeholders the navigator tracks. */
export interface ActiveTemplateInstance {
  /** Name of the inserted template. */
  readonly templateName: string
  /** Unique placeholder names of the inserted template, in first-occurrence order. */
  readonly placeholders: readonly string[]
}

/** Viewing state shared across the two prompt-template entries of one Session. */
export interface PromptTemplatesState {
  /** Whether the template card is open. */
  cardOpen: boolean
  /** The last inserted template, or null before any pick or after dismissal. */
  active: ActiveTemplateInstance | null
}

/** Declared write set for the prompt-template entries. */
type PromptTemplatesActions = {
  openCard: (draft: PromptTemplatesState) => void
  closeCard: (draft: PromptTemplatesState) => void
  setActive: (draft: PromptTemplatesState, active: ActiveTemplateInstance) => void
  clearActive: (draft: PromptTemplatesState) => void
}

/**
 * Declare the per-Session card and active-template state.
 * @returns the store handle shared by the card and navigator registrations.
 */
export function createPromptTemplatesStore(): EngineStoreHandle<PromptTemplatesState, PromptTemplatesActions> {
  return defineStore({
    init: (): PromptTemplatesState => ({ cardOpen: false, active: null }),
    actions: {
      openCard: (d) => { d.cardOpen = true },
      closeCard: (d) => { d.cardOpen = false },
      setActive: (d, active: ActiveTemplateInstance) => { d.active = active },
      clearActive: (d) => { d.active = null },
    },
  })
}

/** Shared prompt-template store handle type. */
export type PromptTemplatesStore = ReturnType<typeof createPromptTemplatesStore>
