/** Declared store shared by the template picker, the placeholder navigator, and the enhance preview. */
import { defineStore, type EngineStoreHandle } from '@deepseek-ai/dsh-client-store'

/** One inserted template whose placeholders the navigator tracks. */
export interface ActiveTemplateInstance {
  /** Name of the inserted template. */
  readonly templateName: string
  /** Unique placeholder names of the inserted template, in first-occurrence order. */
  readonly placeholders: readonly string[]
}

/** Rewrite style one enhance run asks the Host for. */
export type EnhanceMode = 'rapikan' | 'detail' | 'singkat'

/** Lifecycle of the enhance preview. */
export type EnhanceStatus = 'idle' | 'running' | 'preview' | 'error'

/** Draft snapshot one enhance run captured when it started. */
export interface EnhanceCapture {
  /** Clipboard-text draft the run rewrites; retries always re-run against this text. */
  readonly original: string
  /** Input revision at capture; applying requires the live revision to still match. */
  readonly draftRev: number
  /** Whether the captured draft held reference chips, which applying replaces with plain text. */
  readonly hasReferences: boolean
  /** Rewrite style the run used. */
  readonly mode: EnhanceMode
  /** Whether the run asked the Host to include bounded session context. */
  readonly includeContext: boolean
}

/** Host result one enhance run settles with. */
export interface EnhanceResultData {
  /** Rewritten draft text the preview offers to apply. */
  readonly enhanced: string
  /** Short human-readable notes on what the rewrite changed. */
  readonly changes: readonly string[]
  /** Placeholder names the rewrite added for facts the draft was missing. */
  readonly addedPlaceholders: readonly string[]
}

/** Viewing state shared across the prompt-template entries of one Session. */
export interface PromptTemplatesState {
  /** Whether the template picker dialog is open. */
  cardOpen: boolean
  /** The last inserted template, or null before any pick or after dismissal. */
  active: ActiveTemplateInstance | null
  /** Enhance preview lifecycle; idle renders no dialog. */
  enhanceStatus: EnhanceStatus
  /** Selected rewrite style; survives discards so the next run reuses it. */
  enhanceMode: EnhanceMode
  /** Whether runs ask for bounded session context; survives discards like the mode. */
  enhanceIncludeContext: boolean
  /** Draft text the current run captured; empty while idle. */
  enhanceOriginal: string
  /** Rewritten text of the settled run; empty until a result lands. */
  enhanceEnhanced: string
  /** Change notes of the settled run. */
  enhanceChanges: string[]
  /** Placeholder names the settled run added. */
  enhanceAddedPlaceholders: string[]
  /** Input revision the current run captured. */
  enhanceDraftRev: number
  /** Whether the captured draft held reference chips. */
  enhanceHasReferences: boolean
  /** Host failure message of the current run, or null outside the error state. */
  enhanceErrorMessage: string | null
  /** Draft text from before the last applied enhance, kept for one restore until the message sends. */
  appliedOriginal: string | null
}

/** Declared write set for the prompt-template entries. */
type PromptTemplatesActions = {
  openCard: (draft: PromptTemplatesState) => void
  closeCard: (draft: PromptTemplatesState) => void
  setActive: (draft: PromptTemplatesState, active: ActiveTemplateInstance) => void
  clearActive: (draft: PromptTemplatesState) => void
  startEnhance: (draft: PromptTemplatesState, capture: EnhanceCapture) => void
  setEnhanceResult: (draft: PromptTemplatesState, result: EnhanceResultData) => void
  setEnhanceError: (draft: PromptTemplatesState, message: string) => void
  setEnhanceMode: (draft: PromptTemplatesState, mode: EnhanceMode) => void
  setIncludeContext: (draft: PromptTemplatesState, includeContext: boolean) => void
  discardEnhance: (draft: PromptTemplatesState) => void
  markApplied: (draft: PromptTemplatesState, original: string) => void
  clearApplied: (draft: PromptTemplatesState) => void
}

/** Retire the current run's preview fields; mode, context choice, and restore state survive. */
function clearEnhanceRun(d: PromptTemplatesState): void {
  d.enhanceStatus = 'idle'
  d.enhanceOriginal = ''
  d.enhanceEnhanced = ''
  d.enhanceChanges = []
  d.enhanceAddedPlaceholders = []
  d.enhanceDraftRev = 0
  d.enhanceHasReferences = false
  d.enhanceErrorMessage = null
}

/**
 * Declare the per-Session picker, active-template, and enhance state.
 * @returns the store handle shared by every prompt-template registration.
 */
export function createPromptTemplatesStore(): EngineStoreHandle<PromptTemplatesState, PromptTemplatesActions> {
  return defineStore({
    init: (): PromptTemplatesState => ({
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
      openCard: (d) => { d.cardOpen = true },
      closeCard: (d) => { d.cardOpen = false },
      setActive: (d, active: ActiveTemplateInstance) => { d.active = active },
      clearActive: (d) => { d.active = null },
      startEnhance: (d, capture: EnhanceCapture) => {
        // One dialog at a time: an enhance run retires the template picker.
        d.cardOpen = false
        d.enhanceStatus = 'running'
        d.enhanceMode = capture.mode
        d.enhanceIncludeContext = capture.includeContext
        d.enhanceOriginal = capture.original
        d.enhanceEnhanced = ''
        d.enhanceChanges = []
        d.enhanceAddedPlaceholders = []
        d.enhanceDraftRev = capture.draftRev
        d.enhanceHasReferences = capture.hasReferences
        d.enhanceErrorMessage = null
      },
      setEnhanceResult: (d, result: EnhanceResultData) => {
        d.enhanceStatus = 'preview'
        d.enhanceEnhanced = result.enhanced
        d.enhanceChanges = [...result.changes]
        d.enhanceAddedPlaceholders = [...result.addedPlaceholders]
        d.enhanceErrorMessage = null
      },
      setEnhanceError: (d, message: string) => {
        d.enhanceStatus = 'error'
        d.enhanceErrorMessage = message
      },
      setEnhanceMode: (d, mode: EnhanceMode) => { d.enhanceMode = mode },
      setIncludeContext: (d, includeContext: boolean) => { d.enhanceIncludeContext = includeContext },
      discardEnhance: (d) => { clearEnhanceRun(d) },
      markApplied: (d, original: string) => {
        d.appliedOriginal = original
        clearEnhanceRun(d)
      },
      clearApplied: (d) => { d.appliedOriginal = null },
    },
  })
}

/** Shared prompt-template store handle type. */
export type PromptTemplatesStore = ReturnType<typeof createPromptTemplatesStore>
