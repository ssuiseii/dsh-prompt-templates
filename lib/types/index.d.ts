import { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import type { PromptTemplateCatalog, PromptTemplatesListRequest } from './types.ts';
export type * from './types.ts';
declare module '@deepseek-ai/cordis' {
    interface Context {
        /** Experimental prompt-template Remote controller. */
        promptTemplates: PromptTemplatesController;
    }
}
/** Discovery bounds and the user prompt root location. */
export interface Config {
    /** DeepSeek Harness home holding `prompts/`; defaults to `$DSH_HOME` or `~/.dsh`. */
    dshHome?: string;
    /** Maximum number of template files read from one root. */
    maxFilesPerRoot: number;
    /** Maximum size, in bytes, of one template file. */
    maxFileBytes: number;
}
/** Prompt-template calls read template files only; they activate no Agent and append no Session event. */
export default class PromptTemplatesController extends TypertRemoteService {
    static inject: string[];
    static Config: z<Partial<Config>, Config>;
    private readonly dshHome;
    private readonly maxFilesPerRoot;
    private readonly maxFileBytes;
    constructor(ctx: Context, config: Config);
    /**
     * List the prompt templates visible to one Session, project templates
     * shadowing user templates of the same name. A Session without a working
     * directory sees user templates only.
     * @param request - Session whose working directory selects the project root.
     * @param signal - Client cancellation; it stops discovery between file reads.
     * @returns the templates sorted by name, with one diagnostic per skipped file or root problem.
     * @throws RemoteError when no live Session has the requested identity.
     */
    list(request: PromptTemplatesListRequest, signal: AbortSignal): Promise<PromptTemplateCatalog>;
}
//# sourceMappingURL=index.d.ts.map