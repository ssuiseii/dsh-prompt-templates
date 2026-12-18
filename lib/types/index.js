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
 * Host access to file-backed prompt templates for composer clients. The
 * service lists the templates of one Session's project and user prompt roots;
 * it sends no template to a model and appends no Session event.
 * @module @deepseek-ai/dsh-prompt-templates
 */
import { join, resolve } from 'node:path';
import z from '@deepseek-ai/schemastery';
import { resolveDshHome } from '@deepseek-ai/dsh-home-paths';
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol';
import { discoverPromptTemplates, findProjectRoot } from "./discovery.js";
let PromptTemplatesController = (() => {
    let _classSuper = TypertRemoteService;
    let _instanceExtraInitializers = [];
    let _list_decorators;
    return class PromptTemplatesController extends _classSuper {
        static {
            const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
            _list_decorators = [Remote({ resources: { session: request => request.sessionId } })];
            __esDecorate(this, null, _list_decorators, { kind: "method", name: "list", static: false, private: false, access: { has: obj => "list" in obj, get: obj => obj.list }, metadata: _metadata }, null, _instanceExtraInitializers);
            if (_metadata) Object.defineProperty(this, Symbol.metadata, { enumerable: true, configurable: true, writable: true, value: _metadata });
        }
        static inject = ['typert', 'sessions'];
        static Config = z.object({
            dshHome: z.string(),
            maxFilesPerRoot: z.number().step(1).min(1).default(200),
            maxFileBytes: z.number().step(1).min(1).default(262_144),
        });
        dshHome = __runInitializers(this, _instanceExtraInitializers);
        maxFilesPerRoot;
        maxFileBytes;
        constructor(ctx, config) {
            super(ctx, 'promptTemplates');
            this.dshHome = resolveDshHome(config.dshHome);
            this.maxFilesPerRoot = config.maxFilesPerRoot;
            this.maxFileBytes = config.maxFileBytes;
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
    };
})();
/** Prompt-template calls read template files only; they activate no Agent and append no Session event. */
export default PromptTemplatesController;
//# sourceMappingURL=index.js.map