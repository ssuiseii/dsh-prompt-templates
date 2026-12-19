/**
 * Host access to file-backed prompt templates and draft enhancement for
 * composer clients. The service lists the templates of one Session's project
 * and user prompt roots, and rewrites one composer draft through the
 * Session's model route; listing reads files only, and enhancement sends the
 * draft through the model stream without appending any Session event.
 * @module @deepseek-ai/dsh-prompt-templates
 */
import { basename, join, resolve } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import { BlockAssembler, ReasoningEffortId, type GenerateOptions, type StreamChunk } from '@deepseek-ai/dsh-llm'
import type { Session } from '@deepseek-ai/dsh-session'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { discoverPromptTemplates, findProjectRoot } from './discovery.ts'
import {
  buildContextPackage, buildEnhanceUserMessage, buildSystemPrompt, isEnhanceMode,
  parseEnhanceOutput, validateEnhancement,
} from './enhance.ts'
import type {
  PromptEnhanceRequest, PromptEnhanceResult, PromptTemplateCatalog, PromptTemplatesListRequest,
} from './types.ts'

export type * from './types.ts'

declare module '@deepseek-ai/dsh-llm/types' {
  interface LlmRequestPurposeMap {
    'prompt-enhance': true
  }
}

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Experimental prompt-template Remote controller. */
    promptTemplates: PromptTemplatesController
  }
}

/** Discovery bounds, the user prompt root location, and enhancement limits and routing. */
export interface Config {
  /** DeepSeek Harness home holding `prompts/`; defaults to `$DSH_HOME` or `~/.dsh`. */
  dshHome?: string
  /** Maximum number of template files read from one root. */
  maxFilesPerRoot: number
  /** Maximum size, in bytes, of one template file. */
  maxFileBytes: number
  /** Maximum draft length, in characters, one enhancement accepts. */
  maxDraftChars: number
  /** Maximum model output tokens one enhancement requests. */
  maxResultTokens: number
  /** Provider route override for enhancement; set together with `enhanceModel` or not at all. */
  enhanceProvider?: string
  /** Model override for enhancement; set together with `enhanceProvider` or not at all. */
  enhanceModel?: string
  /** Reasoning effort passed to enhancement calls; omitted from the call when unset. */
  enhanceReasoningEffort?: string
}

/** Listing reads template files only; enhancement rewrites one draft through the model stream. Neither activates an Agent nor appends a Session event. */
export default class PromptTemplatesController extends TypertRemoteService {
  static inject = ['typert', 'sessions', 'llm']
  static Config: z<Partial<Config>, Config> = z.object({
    dshHome: z.string(),
    maxFilesPerRoot: z.number().step(1).min(1).default(200),
    maxFileBytes: z.number().step(1).min(1).default(262_144),
    maxDraftChars: z.number().step(1).min(1).default(32_000),
    maxResultTokens: z.number().step(1).min(1).default(4096),
    enhanceProvider: z.string(),
    enhanceModel: z.string(),
    enhanceReasoningEffort: z.string(),
  })

  private readonly dshHome: string
  private readonly maxFilesPerRoot: number
  private readonly maxFileBytes: number
  private readonly maxDraftChars: number
  private readonly maxResultTokens: number
  private readonly enhanceProvider: string | undefined
  private readonly enhanceModel: string | undefined
  private readonly enhanceReasoningEffort: string | undefined

  constructor(ctx: Context, config: Config) {
    super(ctx, 'promptTemplates')
    this.dshHome = resolveDshHome(config.dshHome)
    this.maxFilesPerRoot = config.maxFilesPerRoot
    this.maxFileBytes = config.maxFileBytes
    this.maxDraftChars = config.maxDraftChars
    this.maxResultTokens = config.maxResultTokens
    this.enhanceProvider = nonBlank(config.enhanceProvider)
    this.enhanceModel = nonBlank(config.enhanceModel)
    if ((this.enhanceProvider === undefined) !== (this.enhanceModel === undefined)) {
      throw new Error('prompt-templates: enhanceProvider and enhanceModel must be configured together; set both or neither')
    }
    this.enhanceReasoningEffort = nonBlank(config.enhanceReasoningEffort)
  }

  /**
   * List the prompt templates visible to one Session, project templates
   * shadowing user templates of the same name. A Session without a working
   * directory sees user templates only.
   * @param request - Session whose working directory selects the project root.
   * @param signal - Client cancellation; it stops discovery between file reads.
   * @returns the templates sorted by name, with one diagnostic per skipped file or root problem.
   * @throws RemoteError when no live Session has the requested identity.
   */
  @Remote({ resources: { session: request => request.sessionId } })
  async list(request: PromptTemplatesListRequest, signal: AbortSignal): Promise<PromptTemplateCatalog> {
    signal.throwIfAborted()
    const session = this.ctx.sessions.get(request.sessionId)
    if (session === undefined) {
      throw new RemoteError(
        'promptTemplates/session-not-found',
        `No live Session "${request.sessionId}" is available; open the Session, then list its prompt templates again`,
        { reason: 'session-not-found' },
      )
    }
    const cwd = session.header.cwd
    const projectRoot = cwd === undefined
      ? undefined
      : join(await findProjectRoot(resolve(cwd), signal), '.dsh', 'prompts')
    return discoverPromptTemplates({
      userRoot: join(this.dshHome, 'prompts'),
      projectRoot,
      maxFilesPerRoot: this.maxFilesPerRoot,
      maxFileBytes: this.maxFileBytes,
      signal,
    })
  }

  /**
   * Rewrite one composer draft through the Session's model route in a single
   * tool-free call. The draft travels as data inside the request and no
   * Session event records it; the rewritten text returns only after the
   * model's reply parses and passes validation, so every failure leaves the
   * caller's draft untouched.
   * @param request - Session, draft text, rewrite mode, and context choice.
   * @param signal - Client cancellation; it stops the model call in flight.
   * @returns the validated rewrite with its change notes and added placeholders.
   * @throws RemoteError `promptTemplates/session-not-found` when no live Session has the requested identity.
   * @throws RemoteError `prompt-templates/draft-too-large` when the draft exceeds the configured character limit.
   * @throws RemoteError `prompt-templates/no-route` when no configuration override, Session request header, or default model selection names a model route.
   * @throws RemoteError `prompt-templates/enhance-failed` when the draft is empty, the model call fails, or its output fails parsing or validation.
   */
  @Remote({ resources: { session: request => request.sessionId } })
  async enhance(request: PromptEnhanceRequest, signal: AbortSignal): Promise<PromptEnhanceResult> {
    signal.throwIfAborted()
    if (typeof request.draft !== 'string') {
      throw enhanceFailed('invalid-draft', 'The draft must be text; send the composer draft again')
    }
    if (!isEnhanceMode(request.mode)) {
      throw enhanceFailed('invalid-mode', `The enhance mode "${String(request.mode)}" is not supported; choose rapikan, detail, or singkat`)
    }
    const draft = request.draft
    if (draft.trim() === '') {
      throw enhanceFailed('empty-draft', 'The draft is empty; write a prompt first, then enhance it')
    }
    if (draft.length > this.maxDraftChars) {
      throw new RemoteError(
        'prompt-templates/draft-too-large',
        `The draft is ${draft.length} characters, over the limit of ${this.maxDraftChars} characters; shorten it, then enhance again`,
        { reason: 'draft-too-large', limit: this.maxDraftChars },
      )
    }
    const session = this.ctx.sessions.get(request.sessionId)
    if (session === undefined) {
      throw new RemoteError(
        'promptTemplates/session-not-found',
        `No live Session "${request.sessionId}" is available; open the Session, then enhance the draft again`,
        { reason: 'session-not-found' },
      )
    }
    const route = this.enhanceRoute(session)
    if (route === undefined) {
      throw new RemoteError(
        'prompt-templates/no-route',
        'No model route is available for this Session yet; choose a model for this Session, then enhance the draft again',
        { reason: 'no-route' },
      )
    }
    const contextPackage = request.includeContext === true
      ? await this.contextPackage(session, signal)
      : undefined
    signal.throwIfAborted()
    const options: GenerateOptions = {
      provider: route.provider,
      model: route.model,
      system: buildSystemPrompt(request.mode),
      messages: [{ role: 'user', content: [{ type: 'text', text: buildEnhanceUserMessage(draft, contextPackage) }] }],
      temperature: 0.2,
      maxTokens: this.maxResultTokens,
      ...route.reasoningEffort === undefined
        ? {}
        : { reasoningEffort: ReasoningEffortId(route.reasoningEffort) },
      sessionId: request.sessionId,
      purpose: 'prompt-enhance',
      signal,
    }
    const read = await readEnhanceText(this.ctx.llm.stream(options), signal)
    if (!read.ok) throw enhanceFailed(read.reason, read.message)
    const parsed = parseEnhanceOutput(read.text)
    if (!parsed.ok) {
      throw enhanceFailed(
        'invalid-output',
        `The model output was not a valid enhancement (${parsed.errors.join(', ')}); the draft was left unchanged`,
        parsed.errors,
      )
    }
    const enhanced = parsed.enhanced.trim()
    const validation = validateEnhancement(draft, enhanced, request.mode)
    if (!validation.ok) {
      throw enhanceFailed(
        'validation-failed',
        `The enhanced draft failed validation (${validation.errors.join(', ')}); the draft was left unchanged`,
        validation.errors,
      )
    }
    return { enhanced, changes: parsed.changes, addedPlaceholders: validation.addedPlaceholders }
  }

  /**
   * Resolve the route one enhancement call runs on, in order: the configured
   * override pair, the Session's latest request header, then the deployment's
   * default model selection, which also covers a Session that has not sent a
   * routed request yet. The configured reasoning effort wins on every route;
   * a route from the default selection carries that selection's effort when
   * configuration sets none.
   */
  private enhanceRoute(session: Session): EnhanceRoute | undefined {
    if (this.enhanceProvider !== undefined && this.enhanceModel !== undefined) {
      return {
        provider: this.enhanceProvider,
        model: this.enhanceModel,
        ...this.enhanceReasoningEffort === undefined ? {} : { reasoningEffort: this.enhanceReasoningEffort },
      }
    }
    const config = session.requestHeader()?.config
    if (config !== undefined && config.provider.length > 0 && config.model.length > 0) {
      return {
        provider: config.provider,
        model: config.model,
        ...this.enhanceReasoningEffort === undefined ? {} : { reasoningEffort: this.enhanceReasoningEffort },
      }
    }
    const selection = (this.ctx.get('agentDefaultModel') as DefaultModelLookup | undefined)?.currentSelection()
    if (selection === undefined || selection.provider.length === 0 || selection.model.length === 0) return undefined
    const reasoningEffort = this.enhanceReasoningEffort ?? selection.reasoningEffort
    return {
      provider: selection.provider,
      model: selection.model,
      ...reasoningEffort === undefined ? {} : { reasoningEffort },
    }
  }

  /** Gather the background pieces one Session can offer; an unavailable piece is omitted. */
  private async contextPackage(session: Session, signal: AbortSignal): Promise<string | undefined> {
    const pieces: { title?: string; projectName?: string; userMessages?: string[] } = {}
    try {
      const titles = this.ctx.get('sessionTitle') as SessionTitleLookup | undefined
      const title = titles?.get(session)?.title
      if (title !== undefined) pieces.title = title
    } catch {
      // A title lookup failure omits the title; cancellation still propagates.
      signal.throwIfAborted()
    }
    const cwd = session.header.cwd
    if (cwd !== undefined) {
      try {
        const name = basename(await findProjectRoot(resolve(cwd), signal))
        if (name !== '' && name !== '/') pieces.projectName = name
      } catch {
        // A project lookup failure omits the project name; cancellation still propagates.
        signal.throwIfAborted()
      }
    }
    try {
      pieces.userMessages = session.deriveMessages()
        .filter(message => message.role === 'user' && message.source.kind === 'user')
        .map(message => message.content
          .flatMap(block => block.type === 'text' ? [block.text] : [])
          .join('\n')
          .trim())
        .filter(text => text !== '')
        .slice(-2)
    } catch {
      // A history read failure omits the messages; cancellation still propagates.
      signal.throwIfAborted()
    }
    return buildContextPackage(pieces)
  }
}

/** One resolved enhancement route, with the reasoning effort its source carries. */
interface EnhanceRoute {
  readonly provider: string
  readonly model: string
  readonly reasoningEffort?: string
}

/**
 * Structural face of the optional default-model service, read without
 * depending on it, so the controller still activates where no deployment
 * registers one.
 */
interface DefaultModelLookup {
  currentSelection(): { readonly provider: string; readonly model: string; readonly reasoningEffort?: string }
}

/** Structural face of the optional session-title service, read without depending on it. */
interface SessionTitleLookup {
  get(session: Session): { readonly title: string } | undefined
}

function nonBlank(value: string | undefined): string | undefined {
  const trimmed = value?.trim()
  return trimmed === undefined || trimmed === '' ? undefined : trimmed
}

function enhanceFailed(
  reason: string,
  message: string,
  errors?: readonly string[],
): RemoteError<'prompt-templates/enhance-failed'> {
  return new RemoteError(
    'prompt-templates/enhance-failed',
    message,
    { reason, ...errors === undefined ? {} : { errors } },
  )
}

type EnhanceStreamResult =
  | { readonly ok: true; readonly text: string }
  | { readonly ok: false; readonly reason: string; readonly message: string }

/**
 * Read one enhancement stream to its single text block: zero or more
 * reasoning blocks, exactly one text block, and a terminal stop. Caller
 * cancellation propagates as the signal's own abort; every other deviation
 * returns a named failure.
 */
async function readEnhanceText(stream: AsyncIterable<StreamChunk>, signal: AbortSignal): Promise<EnhanceStreamResult> {
  const assembler = new BlockAssembler()
  let finished = false
  try {
    for await (const chunk of stream) {
      signal.throwIfAborted()
      if (finished) {
        return {
          ok: false,
          reason: 'data-after-finish',
          message: 'The model sent more output after its final message; the draft was left unchanged',
        }
      }
      assembler.push(chunk)
      if (chunk.type === 'finish') {
        finished = true
        if (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted') {
          const { code, message } = chunk.reason.failure
          return {
            ok: false,
            reason: chunk.reason.kind === 'error' ? 'stream-error' : 'stream-aborted',
            message: `The model call failed with ${code}: ${message}; the draft was left unchanged`,
          }
        }
        if (chunk.reason.kind !== 'stop') {
          return {
            ok: false,
            reason: 'finish-not-stop',
            message: `The model ended with ${chunk.reason.kind} instead of a complete reply; the draft was left unchanged`,
          }
        }
      }
    }
  } catch (error) {
    signal.throwIfAborted()
    return {
      ok: false,
      reason: 'stream-error',
      message: `The model call failed: ${error instanceof Error ? error.message : String(error)}; the draft was left unchanged`,
    }
  }
  signal.throwIfAborted()
  if (!finished) {
    return {
      ok: false,
      reason: 'no-finish',
      message: 'The model reply ended without a completion marker; the draft was left unchanged',
    }
  }
  let blocks
  try {
    blocks = assembler.blocks()
  } catch (error) {
    return {
      ok: false,
      reason: 'invalid-blocks',
      message: `The model reply could not be assembled: ${error instanceof Error ? error.message : String(error)}; the draft was left unchanged`,
    }
  }
  const final = blocks.at(-1)
  if (final?.type !== 'text' || blocks.slice(0, -1).some(block => block.type !== 'reasoning')) {
    return {
      ok: false,
      reason: 'invalid-blocks',
      message: 'The model must reply with exactly one text block after any reasoning; the draft was left unchanged',
    }
  }
  return { ok: true, text: final.text }
}
