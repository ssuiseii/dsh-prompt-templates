var __runInitializers = (this && this.__runInitializers) || function (thisArg, initializers, value) {
    var useValue = arguments.length > 2;
    for (var i = 0; i < initializers.length; i++) {
        value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg);
    }
    return useValue ? value : void 0;
};
var __esDecorate = (this && this.__esDecorate) || function (ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
    function accept(f) { if (f !== void 0 && typeof f !== "function") throw new TypeError("Function expected"); return f; }
    var kind = contextIn.kind, key = kind === "getter" ? "get" : kind === "setter" ? "set" : "value";
    var target = !descriptorIn && ctor ? contextIn["static"] ? ctor : ctor.prototype : null;
    var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {});
    var _, done = false;
    for (var i = decorators.length - 1; i >= 0; i--) {
        var context = {};
        for (var p in contextIn) context[p] = p === "access" ? {} : contextIn[p];
        for (var p in contextIn.access) context.access[p] = contextIn.access[p];
        context.addInitializer = function (f) { if (done) throw new TypeError("Cannot add initializers after decoration has completed"); extraInitializers.push(accept(f || null)); };
        var result = (0, decorators[i])(kind === "accessor" ? { get: descriptor.get, set: descriptor.set } : descriptor[key], context);
        if (kind === "accessor") {
            if (result === void 0) continue;
            if (result === null || typeof result !== "object") throw new TypeError("Object expected");
            if (_ = accept(result.get)) descriptor.get = _;
            if (_ = accept(result.set)) descriptor.set = _;
            if (_ = accept(result.init)) initializers.unshift(_);
        }
        else if (_ = accept(result)) {
            if (kind === "field") initializers.unshift(_);
            else descriptor[key] = _;
        }
    }
    if (target) Object.defineProperty(target, contextIn.name, descriptor);
    done = true;
};
/**
 * Host access to file-backed prompt templates and draft enhancement for
 * composer clients. The service lists the templates of one Session's project
 * and user prompt roots, and rewrites one composer draft through the
 * Session's model route; listing reads files only, and enhancement sends the
 * draft through the model stream without appending any Session event.
 * @module @deepseek-ai/dsh-prompt-templates
 */
import { basename, join, resolve } from 'node:path';
import z from '@deepseek-ai/schemastery';
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import { BlockAssembler, ReasoningEffortId } from '@deepseek-ai/dsh-llm';
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { discoverPromptTemplates, findProjectRoot } from "./discovery.js";
import { buildContextPackage, buildEnhanceUserMessage, buildSystemPrompt, isEnhanceMode, parseEnhanceOutput, validateEnhancement, } from "./enhance.js";
let PromptTemplatesController = (() => {
    let _classSuper = TypertRemoteService;
    let _instanceExtraInitializers = [];
    let _list_decorators;
    let _enhance_decorators;
    return class PromptTemplatesController extends _classSuper {
        static {
            const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
            _list_decorators = [Remote({ resources: { session: request => request.sessionId } })];
            _enhance_decorators = [Remote({ resources: { session: request => request.sessionId } })];
            __esDecorate(this, null, _list_decorators, { kind: "method", name: "list", static: false, private: false, access: { has: obj => "list" in obj, get: obj => obj.list }, metadata: _metadata }, null, _instanceExtraInitializers);
            __esDecorate(this, null, _enhance_decorators, { kind: "method", name: "enhance", static: false, private: false, access: { has: obj => "enhance" in obj, get: obj => obj.enhance }, metadata: _metadata }, null, _instanceExtraInitializers);
            if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata });
        }
        static inject = ['typert', 'sessions', 'llm'];
        static Config = z.object({
            dshHome: z.string(),
            maxFilesPerRoot: z.number().step(1).min(1).default(200),
            maxFileBytes: z.number().step(1).min(1).default(262_144),
            maxDraftChars: z.number().step(1).min(1).default(32_000),
            maxResultTokens: z.number().step(1).min(1).default(4096),
            enhanceProvider: z.string(),
            enhanceModel: z.string(),
            enhanceReasoningEffort: z.string(),
        });
        dshHome = __runInitializers(this, _instanceExtraInitializers);
        maxFilesPerRoot;
        maxFileBytes;
        maxDraftChars;
        maxResultTokens;
        enhanceProvider;
        enhanceModel;
        enhanceReasoningEffort;
        constructor(ctx, config) {
            super(ctx, 'promptTemplates');
            this.dshHome = resolveDshHome(config.dshHome);
            this.maxFilesPerRoot = config.maxFilesPerRoot;
            this.maxFileBytes = config.maxFileBytes;
            this.maxDraftChars = config.maxDraftChars;
            this.maxResultTokens = config.maxResultTokens;
            this.enhanceProvider = nonBlank(config.enhanceProvider);
            this.enhanceModel = nonBlank(config.enhanceModel);
            if ((this.enhanceProvider === undefined) !== (this.enhanceModel === undefined)) {
                throw new Error('prompt-templates: enhanceProvider and enhanceModel must be configured together; set both or neither');
            }
            this.enhanceReasoningEffort = nonBlank(config.enhanceReasoningEffort);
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
        async list(request, signal) {
            signal.throwIfAborted();
            const session = this.ctx.sessions.get(request.sessionId);
            if (session === undefined) {
                throw new RemoteError('promptTemplates/session-not-found', `No live Session "${request.sessionId}" is available; open the Session, then list its prompt templates again`, { reason: 'session-not-found' });
            }
            const cwd = session.header.cwd;
            const projectRoot = cwd === undefined
                ? undefined
                : join(await findProjectRoot(resolve(cwd), signal), '.dsh', 'prompts');
            return discoverPromptTemplates({
                userRoot: join(this.dshHome, 'prompts'),
                projectRoot,
                maxFilesPerRoot: this.maxFilesPerRoot,
                maxFileBytes: this.maxFileBytes,
                signal,
            });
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
        async enhance(request, signal) {
            signal.throwIfAborted();
            if (typeof request.draft !== 'string') {
                throw enhanceFailed('invalid-draft', 'The draft must be text; send the composer draft again');
            }
            if (!isEnhanceMode(request.mode)) {
                throw enhanceFailed('invalid-mode', `The enhance mode "${String(request.mode)}" is not supported; choose rapikan, detail, or singkat`);
            }
            const draft = request.draft;
            if (draft.trim() === '') {
                throw enhanceFailed('empty-draft', 'The draft is empty; write a prompt first, then enhance it');
            }
            if (draft.length > this.maxDraftChars) {
                throw new RemoteError('prompt-templates/draft-too-large', `The draft is ${draft.length} characters, over the limit of ${this.maxDraftChars} characters; shorten it, then enhance again`, { reason: 'draft-too-large', limit: this.maxDraftChars });
            }
            const session = this.ctx.sessions.get(request.sessionId);
            if (session === undefined) {
                throw new RemoteError('promptTemplates/session-not-found', `No live Session "${request.sessionId}" is available; open the Session, then enhance the draft again`, { reason: 'session-not-found' });
            }
            const route = this.enhanceRoute(session);
            if (route === undefined) {
                throw new RemoteError('prompt-templates/no-route', 'No model route is available for this Session yet; choose a model for this Session, then enhance the draft again', { reason: 'no-route' });
            }
            const contextPackage = request.includeContext === true
                ? await this.contextPackage(session, signal)
                : undefined;
            signal.throwIfAborted();
            const options = {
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
            };
            const read = await readEnhanceText(this.ctx.llm.stream(options), signal);
            if (!read.ok)
                throw enhanceFailed(read.reason, read.message);
            const parsed = parseEnhanceOutput(read.text);
            if (!parsed.ok) {
                throw enhanceFailed('invalid-output', `The model output was not a valid enhancement (${parsed.errors.join(', ')}); the draft was left unchanged`, parsed.errors);
            }
            const enhanced = parsed.enhanced.trim();
            const validation = validateEnhancement(draft, enhanced, request.mode);
            if (!validation.ok) {
                throw enhanceFailed('validation-failed', `The enhanced draft failed validation (${validation.errors.join(', ')}); the draft was left unchanged`, validation.errors);
            }
            return { enhanced, changes: parsed.changes, addedPlaceholders: validation.addedPlaceholders };
        }
        /**
         * Resolve the route one enhancement call runs on, in order: the configured
         * override pair, the Session's latest request header, then the deployment's
         * default model selection, which also covers a Session that has not sent a
         * routed request yet. The configured reasoning effort wins on every route;
         * a route from the default selection carries that selection's effort when
         * configuration sets none.
         */
        enhanceRoute(session) {
            if (this.enhanceProvider !== undefined && this.enhanceModel !== undefined) {
                return {
                    provider: this.enhanceProvider,
                    model: this.enhanceModel,
                    ...this.enhanceReasoningEffort === undefined ? {} : { reasoningEffort: this.enhanceReasoningEffort },
                };
            }
            const config = session.requestHeader()?.config;
            if (config !== undefined && config.provider.length > 0 && config.model.length > 0) {
                return {
                    provider: config.provider,
                    model: config.model,
                    ...this.enhanceReasoningEffort === undefined ? {} : { reasoningEffort: this.enhanceReasoningEffort },
                };
            }
            const selection = this.ctx.get('agentDefaultModel')?.currentSelection();
            if (selection === undefined || selection.provider.length === 0 || selection.model.length === 0)
                return undefined;
            const reasoningEffort = this.enhanceReasoningEffort ?? selection.reasoningEffort;
            return {
                provider: selection.provider,
                model: selection.model,
                ...reasoningEffort === undefined ? {} : { reasoningEffort },
            };
        }
        /** Gather the background pieces one Session can offer; an unavailable piece is omitted. */
        async contextPackage(session, signal) {
            const pieces = {};
            try {
                const titles = this.ctx.get('sessionTitle');
                const title = titles?.get(session)?.title;
                if (title !== undefined)
                    pieces.title = title;
            }
            catch {
                // A title lookup failure omits the title; cancellation still propagates.
                signal.throwIfAborted();
            }
            const cwd = session.header.cwd;
            if (cwd !== undefined) {
                try {
                    const name = basename(await findProjectRoot(resolve(cwd), signal));
                    if (name !== '' && name !== '/')
                        pieces.projectName = name;
                }
                catch {
                    // A project lookup failure omits the project name; cancellation still propagates.
                    signal.throwIfAborted();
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
                    .slice(-2);
            }
            catch {
                // A history read failure omits the messages; cancellation still propagates.
                signal.throwIfAborted();
            }
            return buildContextPackage(pieces);
        }
    };
})();
/** Listing reads template files only; enhancement rewrites one draft through the model stream. Neither activates an Agent nor appends a Session event. */
export default PromptTemplatesController;
function nonBlank(value) {
    const trimmed = value?.trim();
    return trimmed === undefined || trimmed === '' ? undefined : trimmed;
}
function enhanceFailed(reason, message, errors) {
    return new RemoteError('prompt-templates/enhance-failed', message, { reason, ...errors === undefined ? {} : { errors } });
}
/**
 * Read one enhancement stream to its single text block: zero or more
 * reasoning blocks, exactly one text block, and a terminal stop. Caller
 * cancellation propagates as the signal's own abort; every other deviation
 * returns a named failure.
 */
async function readEnhanceText(stream, signal) {
    const assembler = new BlockAssembler();
    let finished = false;
    try {
        for await (const chunk of stream) {
            signal.throwIfAborted();
            if (finished) {
                return {
                    ok: false,
                    reason: 'data-after-finish',
                    message: 'The model sent more output after its final message; the draft was left unchanged',
                };
            }
            assembler.push(chunk);
            if (chunk.type === 'finish') {
                finished = true;
                if (chunk.reason.kind === 'error' || chunk.reason.kind === 'aborted') {
                    const { code, message } = chunk.reason.failure;
                    return {
                        ok: false,
                        reason: chunk.reason.kind === 'error' ? 'stream-error' : 'stream-aborted',
                        message: `The model call failed with ${code}: ${message}; the draft was left unchanged`,
                    };
                }
                if (chunk.reason.kind !== 'stop') {
                    return {
                        ok: false,
                        reason: 'finish-not-stop',
                        message: `The model ended with ${chunk.reason.kind} instead of a complete reply; the draft was left unchanged`,
                    };
                }
            }
        }
    }
    catch (error) {
        signal.throwIfAborted();
        return {
            ok: false,
            reason: 'stream-error',
            message: `The model call failed: ${error instanceof Error ? error.message : String(error)}; the draft was left unchanged`,
        };
    }
    signal.throwIfAborted();
    if (!finished) {
        return {
            ok: false,
            reason: 'no-finish',
            message: 'The model reply ended without a completion marker; the draft was left unchanged',
        };
    }
    let blocks;
    try {
        blocks = assembler.blocks();
    }
    catch (error) {
        return {
            ok: false,
            reason: 'invalid-blocks',
            message: `The model reply could not be assembled: ${error instanceof Error ? error.message : String(error)}; the draft was left unchanged`,
        };
    }
    const final = blocks.at(-1);
    if (final?.type !== 'text' || blocks.slice(0, -1).some(block => block.type !== 'reasoning')) {
        return {
            ok: false,
            reason: 'invalid-blocks',
            message: 'The model must reply with exactly one text block after any reasoning; the draft was left unchanged',
        };
    }
    return { ok: true, text: final.text };
}
//# sourceMappingURL=index.js.map