/**
 * Host access to file-backed prompt templates for composer clients. The
 * service lists the templates of one Session's project and user prompt roots;
 * it sends no template to a model and appends no Session event.
 * @module @deepseek-ai/dsh-prompt-templates
 */
import { join, resolve } from 'node:path'
import { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths'
import type {} from '@deepseek-ai/dsh-session'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { discoverPromptTemplates, findProjectRoot } from './discovery.ts'
import type { PromptTemplateCatalog, PromptTemplatesListRequest } from './types.ts'

export type * from './types.ts'

declare module '@deepseek-ai/cordis' {
  interface Context {
    /** Experimental prompt-template Remote controller. */
    promptTemplates: PromptTemplatesController
  }
}

/** Discovery bounds and the user prompt root location. */
export interface Config {
  /** DeepSeek Harness home holding `prompts/`; defaults to `$DSH_HOME` or `~/.dsh`. */
  dshHome?: string
  /** Maximum number of template files read from one root. */
  maxFilesPerRoot: number
  /** Maximum size, in bytes, of one template file. */
  maxFileBytes: number
}

/** Prompt-template calls read template files only; they activate no Agent and append no Session event. */
export default class PromptTemplatesController extends TypertRemoteService {
  static inject = ['typert', 'sessions']
  static Config: z<Partial<Config>, Config> = z.object({
    dshHome: z.string(),
    maxFilesPerRoot: z.number().step(1).min(1).default(200),
    maxFileBytes: z.number().step(1).min(1).default(262_144),
  })

  private readonly dshHome: string
  private readonly maxFilesPerRoot: number
  private readonly maxFileBytes: number

  constructor(ctx: Context, config: Config) {
    super(ctx, 'promptTemplates')
    this.dshHome = resolveDshHome(config.dshHome)
    this.maxFilesPerRoot = config.maxFilesPerRoot
    this.maxFileBytes = config.maxFileBytes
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
}
