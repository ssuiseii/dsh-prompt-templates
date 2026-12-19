import { Context } from '@deepseek-ai/cordis';
import z from '@deepseek-ai/schemastery';
import { TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import type { PromptEnhanceRequest, PromptEnhanceResult, PromptTemplateCatalog, PromptTemplatesListRequest } from './types.ts';
export type * from './types.ts';
declare module '@deepseek-ai/dsh-llm/types' {
    interface LlmRequestPurposeMap {
        'prompt-enhance': true;
    }
}
declare module '@deepseek-ai/cordis' {
    interface Context {
        /** Experimental prompt-template Remote controller. */
        promptTemplates: PromptTemplatesController;
    }
}
/** Discovery bounds, the user prompt root location, and enhancement limits and routing. */
export interface Config {
    /** DeepSeek Harness home holding `prompts/`; defaults to `$DSH_HOME` or `~/.dsh`. */
    dshHome?: string;
    /** Maximum number of template files read from one root. */
    maxFilesPerRoot: number;
    /** Maximum size, in bytes, of one template file. */
    maxFileBytes: number;
    /** Maximum draft length, in characters, one enhancement accepts. */
    maxDraftChars: number;
    /** Maximum model output tokens one enhancement requests. */
    maxResultTokens: number;
    /** Provider route override for enhancement; set together with `enhanceModel` or not at all. */
    enhanceProvider?: string;
    /** Model override for enhancement; set together with `enhanceProvider` or not at all. */
    enhanceModel?: string;
    /** Reasoning effort passed to enhancement calls; omitted from the call when unset. */
    enhanceReasoningEffort?: string;
}
/** Listing reads template files only; enhancement rewrites one draft through the model stream. Neither activates an Agent nor appends a Session event. */
export default class PromptTemplatesController extends TypertRemoteService {
    static inject: string[];
    static Config: z<Partial<Config>, Config>;
    private readonly dshHome;
    private readonly maxFilesPerRoot;
    private readonly maxFileBytes;
    private readonly maxDraftChars;
    private readonly maxResultTokens;
    private readonly enhanceProvider;
    private readonly enhanceModel;
    private readonly enhanceReasoningEffort;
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
    enhance(request: PromptEnhanceRequest, signal: AbortSignal): Promise<PromptEnhanceResult>;
    /**
     * Resolve the route one enhancement call runs on, in order: the configured
     * override pair, the Session's latest request header, then the deployment's
     * default model selection, which also covers a Session that has not sent a
     * routed request yet. The configured reasoning effort wins on every route;
     * a route from the default selection carries that selection's effort when
     * configuration sets none.
     */
    private enhanceRoute;
    /** Gather the background pieces one Session can offer; an unavailable piece is omitted. */
    private contextPackage;
}
//# sourceMappingURL=index.d.ts.map