import { dirname, join, resolve } from "node:path";
import z from "@deepseek-ai/schemastery";
import { resolveDshHome } from "@deepseek-ai/dsh-home-paths";
import { Remote, RemoteError, TypertRemoteService } from "@deepseek-ai/dsh-typert-protocol";
import { access, readFile, readdir, stat } from "node:fs/promises";
//#region lib/types/discovery.js
/**
* Filesystem discovery and parsing of prompt template files. Discovery reads
* flat Markdown files from the project and user prompt roots on every call;
* an invalid or unreadable file becomes a diagnostic instead of failing the
* listing, and a missing root contributes nothing.
* @module @deepseek-ai/dsh-prompt-templates/discovery
*/
/** A `[name]` placeholder token; the lookahead leaves `[text](url)` Markdown links out. */
const PLACEHOLDER_PATTERN = /\[([^\[\]\n]+)\](?!\()/g;
/** One scalar frontmatter line: a key, a colon, and the rest of the line as the value. */
const FRONTMATTER_FIELD_PATTERN = /^([A-Za-z0-9_-]+)\s*:\s*(.*)$/;
/**
* List every prompt template in the project and user roots. Project entries
* shadow user entries of the same name, and the merged catalog is sorted by
* name ascending.
* @param options - roots, per-root and per-file limits, and cancellation.
* @returns the merged catalog with one diagnostic per skipped file or root problem.
*/
async function discoverPromptTemplates(options) {
	const project = options.projectRoot === void 0 ? {
		entries: [],
		diagnostics: []
	} : await scanRoot(options.projectRoot, "project", options);
	const user = await scanRoot(options.userRoot, "user", options);
	const projectNames = new Set(project.entries.map((entry) => entry.name));
	return {
		templates: [...project.entries, ...user.entries.filter((entry) => !projectNames.has(entry.name))].sort((left, right) => compareStrings(left.name, right.name)),
		diagnostics: [...project.diagnostics, ...user.diagnostics]
	};
}
/**
* Find the project root for one working directory: the nearest ancestor
* holding a `.git` entry, or the directory itself when no ancestor holds one.
* @param cwd - absolute working directory to start from.
* @param signal - cancellation, checked between ancestor probes.
* @returns the project root directory.
*/
async function findProjectRoot(cwd, signal) {
	let current = cwd;
	while (true) {
		signal.throwIfAborted();
		if (await pathExists(join(current, ".git"))) return current;
		const parent = dirname(current);
		if (parent === current) return cwd;
		current = parent;
	}
}
/**
* Parse one prompt template file. A leading `---` block holds scalar
* `name` and `description` lines; the name defaults to the filename stem.
* @param content - complete file text.
* @param filenameStem - filename without the `.md` suffix, used when frontmatter declares no name.
* @returns the parsed template, or a diagnostic naming the rule the file broke.
*/
function parsePromptTemplate(content, filenameStem) {
	const lines = (content.startsWith("﻿") ? content.slice(1) : content).split("\n").map((line) => line.endsWith("\r") ? line.slice(0, -1) : line);
	let bodyStart = 0;
	let name;
	let description = "";
	if (lines[0] === "---") {
		const closing = lines.findIndex((line, index) => index > 0 && line === "---");
		if (closing < 0) return {
			kind: "diagnostic",
			message: "The frontmatter block is not closed with a --- line; file skipped"
		};
		for (const line of lines.slice(1, closing)) {
			const field = parseFrontmatterField(line);
			if (field === void 0) continue;
			if (field.key === "name") name = field.value;
			else description = field.value;
		}
		bodyStart = closing + 1;
	}
	const resolvedName = (name ?? filenameStem).trim();
	if (!isValidTemplateName(resolvedName)) return {
		kind: "diagnostic",
		message: `The template name "${resolvedName}" is invalid; a name must be non-empty and hold no [ ] or newline characters; file skipped`
	};
	const body = trimBlankLines(lines.slice(bodyStart));
	if (body === "") return {
		kind: "diagnostic",
		message: "The template body is empty; file skipped"
	};
	return {
		kind: "template",
		name: resolvedName,
		description,
		body,
		placeholders: extractPlaceholders(body)
	};
}
/**
* Extract the unique `[name]` placeholder names of one template body, in
* first-occurrence order. A bracketed span immediately followed by `(` is a
* Markdown link, not a placeholder, and empty or whitespace-only names are
* left out.
* @param body - template text to scan.
* @returns placeholder names, each trimmed, in first-occurrence order.
*/
function extractPlaceholders(body) {
	const seen = /* @__PURE__ */ new Set();
	const placeholders = [];
	for (const match of body.matchAll(PLACEHOLDER_PATTERN)) {
		const captured = match[1];
		/* v8 ignore next -- the capture group is required whenever the pattern matches */
		if (captured === void 0) continue;
		const name = captured.trim();
		if (name === "" || seen.has(name)) continue;
		seen.add(name);
		placeholders.push(name);
	}
	return placeholders;
}
async function scanRoot(root, source, options) {
	const diagnostics = [];
	const entries = [];
	options.signal.throwIfAborted();
	let dirents;
	try {
		dirents = await readdir(root, { withFileTypes: true });
	} catch (error) {
		if (isAbsentPathError(error)) return {
			entries,
			diagnostics
		};
		diagnostics.push({
			path: root,
			message: `Could not read the prompt template directory: ${String(error)}`
		});
		return {
			entries,
			diagnostics
		};
	}
	const candidates = dirents.filter((dirent) => dirent.name.endsWith(".md") && (dirent.isFile() || dirent.isSymbolicLink())).sort((left, right) => compareStrings(left.name, right.name));
	if (candidates.length > options.maxFilesPerRoot) diagnostics.push({
		path: root,
		message: `The prompt template directory holds ${candidates.length} Markdown files, over the limit of ${options.maxFilesPerRoot} files per root; only the first ${options.maxFilesPerRoot} by filename were read`
	});
	const seen = /* @__PURE__ */ new Map();
	for (const candidate of candidates.slice(0, options.maxFilesPerRoot)) {
		options.signal.throwIfAborted();
		const path = join(root, candidate.name);
		const entry = await readEntry(path, candidate.name, source, options, diagnostics);
		if (entry === void 0) continue;
		const firstPath = seen.get(entry.name);
		if (firstPath !== void 0) {
			diagnostics.push({
				path,
				message: `Duplicate prompt template name "${entry.name}"; ${firstPath} already provides it in this root, so this file was skipped`
			});
			continue;
		}
		seen.set(entry.name, path);
		entries.push(entry);
	}
	return {
		entries,
		diagnostics
	};
}
async function readEntry(path, filename, source, options, diagnostics) {
	let info;
	try {
		info = await stat(path);
	} catch (error) {
		diagnostics.push({
			path,
			message: `Could not read the prompt template file: ${String(error)}`
		});
		return;
	}
	if (!info.isFile()) return void 0;
	if (info.size > options.maxFileBytes) {
		diagnostics.push({
			path,
			message: `The prompt template file is ${info.size} bytes, over the limit of ${options.maxFileBytes} bytes; file skipped`
		});
		return;
	}
	let content;
	try {
		content = await readFile(path, {
			encoding: "utf8",
			signal: options.signal
		});
	} catch (error) {
		options.signal.throwIfAborted();
		diagnostics.push({
			path,
			message: `Could not read the prompt template file: ${String(error)}`
		});
		return;
	}
	const byteLength = Buffer.byteLength(content, "utf8");
	/* v8 ignore next -- the stat check above admits only files within the limit; this guards a file that grew between stat and read */
	if (byteLength > options.maxFileBytes) {
		/* v8 ignore next -- same stat/read race guard */
		diagnostics.push({
			path,
			message: `The prompt template file is ${byteLength} bytes, over the limit of ${options.maxFileBytes} bytes; file skipped`
		});
		/* v8 ignore next -- same stat/read race guard */
		return;
	}
	const parsed = parsePromptTemplate(content, filename.slice(0, -3));
	if (parsed.kind === "diagnostic") {
		diagnostics.push({
			path,
			message: parsed.message
		});
		return;
	}
	return {
		name: parsed.name,
		description: parsed.description,
		body: parsed.body,
		placeholders: parsed.placeholders,
		source,
		path
	};
}
function parseFrontmatterField(line) {
	const match = FRONTMATTER_FIELD_PATTERN.exec(line);
	if (match === null) return void 0;
	const key = match[1];
	if (key !== "name" && key !== "description") return void 0;
	const raw = match[2];
	/* v8 ignore next -- the value capture is required whenever the pattern matches */
	if (raw === void 0) return void 0;
	return {
		key,
		value: unquote(raw.trim()).trim()
	};
}
function unquote(value) {
	if (value.length < 2) return value;
	const first = value[0];
	const last = value[value.length - 1];
	return first === "\"" && last === "\"" || first === "'" && last === "'" ? value.slice(1, -1) : value;
}
function isValidTemplateName(name) {
	return name.length > 0 && !name.includes("[") && !name.includes("]") && !/[\r\n]/.test(name);
}
function trimBlankLines(lines) {
	let start = 0;
	let end = lines.length;
	while (start < end && lines[start]?.trim() === "") start += 1;
	while (end > start && lines[end - 1]?.trim() === "") end -= 1;
	return lines.slice(start, end).join("\n");
}
function compareStrings(left, right) {
	return left < right ? -1 : 1;
}
async function pathExists(path) {
	try {
		await access(path);
		return true;
	} catch {
		return false;
	}
}
function isAbsentPathError(error) {
	return hasErrorCode(error, "ENOENT") || hasErrorCode(error, "ENOTDIR");
}
function hasErrorCode(error, code) {
	return typeof error === "object" && error !== null && "code" in error && error.code === code;
}
//#endregion
//#region lib/types/index.js
/**
* Host access to file-backed prompt templates for composer clients. The
* service lists the templates of one Session's project and user prompt roots;
* it sends no template to a model and appends no Session event.
* @module @deepseek-ai/dsh-prompt-templates
*/
var __runInitializers = function(thisArg, initializers, value) {
	var useValue = arguments.length > 2;
	for (var i = 0; i < initializers.length; i++) value = useValue ? initializers[i].call(thisArg, value) : initializers[i].call(thisArg);
	return useValue ? value : void 0;
};
var __esDecorate = function(ctor, descriptorIn, decorators, contextIn, initializers, extraInitializers) {
	function accept(f) {
		if (f !== void 0 && typeof f !== "function") throw new TypeError("Function expected");
		return f;
	}
	var kind = contextIn.kind, key = kind === "getter" ? "get" : kind === "setter" ? "set" : "value";
	var target = !descriptorIn && ctor ? contextIn["static"] ? ctor : ctor.prototype : null;
	var descriptor = descriptorIn || (target ? Object.getOwnPropertyDescriptor(target, contextIn.name) : {});
	var _, done = false;
	for (var i = decorators.length - 1; i >= 0; i--) {
		var context = {};
		for (var p in contextIn) context[p] = p === "access" ? {} : contextIn[p];
		for (var p in contextIn.access) context.access[p] = contextIn.access[p];
		context.addInitializer = function(f) {
			if (done) throw new TypeError("Cannot add initializers after decoration has completed");
			extraInitializers.push(accept(f || null));
		};
		var result = (0, decorators[i])(kind === "accessor" ? {
			get: descriptor.get,
			set: descriptor.set
		} : descriptor[key], context);
		if (kind === "accessor") {
			if (result === void 0) continue;
			if (result === null || typeof result !== "object") throw new TypeError("Object expected");
			if (_ = accept(result.get)) descriptor.get = _;
			if (_ = accept(result.set)) descriptor.set = _;
			if (_ = accept(result.init)) initializers.unshift(_);
		} else if (_ = accept(result)) if (kind === "field") initializers.unshift(_);
		else descriptor[key] = _;
	}
	if (target) Object.defineProperty(target, contextIn.name, descriptor);
	done = true;
};
let PromptTemplatesController = (() => {
	let _classSuper = TypertRemoteService;
	let _instanceExtraInitializers = [];
	let _list_decorators;
	return class PromptTemplatesController extends _classSuper {
		static {
			const _metadata = typeof Symbol === "function" && Symbol.metadata ? Object.create(_classSuper[Symbol.metadata] ?? null) : void 0;
			_list_decorators = [Remote({ resources: { session: (request) => request.sessionId } })];
			__esDecorate(this, null, _list_decorators, {
				kind: "method",
				name: "list",
				static: false,
				private: false,
				access: {
					has: (obj) => "list" in obj,
					get: (obj) => obj.list
				},
				metadata: _metadata
			}, null, _instanceExtraInitializers);
			if (_metadata) Object.defineProperty(this, Symbol.metadata, {
				enumerable: true,
				configurable: true,
				writable: true,
				value: _metadata
			});
		}
		static inject = ["typert", "sessions"];
		static Config = z.object({
			dshHome: z.string(),
			maxFilesPerRoot: z.number().step(1).min(1).default(200),
			maxFileBytes: z.number().step(1).min(1).default(262144)
		});
		dshHome = __runInitializers(this, _instanceExtraInitializers);
		maxFilesPerRoot;
		maxFileBytes;
		constructor(ctx, config) {
			super(ctx, "promptTemplates");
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
			if (session === void 0) throw new RemoteError("promptTemplates/session-not-found", `No live Session "${request.sessionId}" is available; open the Session, then list its prompt templates again`, { reason: "session-not-found" });
			const cwd = session.header.cwd;
			const projectRoot = cwd === void 0 ? void 0 : join(await findProjectRoot(resolve(cwd), signal), ".dsh", "prompts");
			return discoverPromptTemplates({
				userRoot: join(this.dshHome, "prompts"),
				projectRoot,
				maxFilesPerRoot: this.maxFilesPerRoot,
				maxFileBytes: this.maxFileBytes,
				signal
			});
		}
	};
})();
//#endregion
export { PromptTemplatesController as default };
