/**
 * Filesystem discovery and parsing of prompt template files. Discovery reads
 * flat Markdown files from the project and user prompt roots on every call;
 * an invalid or unreadable file becomes a diagnostic instead of failing the
 * listing, and a missing root contributes nothing.
 * @module @deepseek-ai/dsh-prompt-templates/discovery
 */
import { access, readdir, readFile, stat } from 'node:fs/promises';
import { dirname, join } from 'node:path';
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
export async function discoverPromptTemplates(options) {
    const project = options.projectRoot === undefined
        ? { entries: [], diagnostics: [] }
        : await scanRoot(options.projectRoot, 'project', options);
    const user = await scanRoot(options.userRoot, 'user', options);
    const projectNames = new Set(project.entries.map(entry => entry.name));
    const templates = [...project.entries, ...user.entries.filter(entry => !projectNames.has(entry.name))]
        .sort((left, right) => compareStrings(left.name, right.name));
    return { templates, diagnostics: [...project.diagnostics, ...user.diagnostics] };
}
/**
 * Find the project root for one working directory: the nearest ancestor
 * holding a `.git` entry, or the directory itself when no ancestor holds one.
 * @param cwd - absolute working directory to start from.
 * @param signal - cancellation, checked between ancestor probes.
 * @returns the project root directory.
 */
export async function findProjectRoot(cwd, signal) {
    let current = cwd;
    while (true) {
        signal.throwIfAborted();
        if (await pathExists(join(current, '.git')))
            return current;
        const parent = dirname(current);
        if (parent === current)
            return cwd;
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
export function parsePromptTemplate(content, filenameStem) {
    const text = content.startsWith('\uFEFF') ? content.slice(1) : content;
    const lines = text.split('\n').map(line => line.endsWith('\r') ? line.slice(0, -1) : line);
    let bodyStart = 0;
    let name;
    let description = '';
    if (lines[0] === '---') {
        const closing = lines.findIndex((line, index) => index > 0 && line === '---');
        if (closing < 0) {
            return { kind: 'diagnostic', message: 'The frontmatter block is not closed with a --- line; file skipped' };
        }
        for (const line of lines.slice(1, closing)) {
            const field = parseFrontmatterField(line);
            if (field === undefined)
                continue;
            if (field.key === 'name')
                name = field.value;
            else
                description = field.value;
        }
        bodyStart = closing + 1;
    }
    const resolvedName = (name ?? filenameStem).trim();
    if (!isValidTemplateName(resolvedName)) {
        return {
            kind: 'diagnostic',
            message: `The template name "${resolvedName}" is invalid; a name must be non-empty and hold no [ ] or newline characters; file skipped`,
        };
    }
    const body = trimBlankLines(lines.slice(bodyStart));
    if (body === '') {
        return { kind: 'diagnostic', message: 'The template body is empty; file skipped' };
    }
    return { kind: 'template', name: resolvedName, description, body, placeholders: extractPlaceholders(body) };
}
/**
 * Extract the unique `[name]` placeholder names of one template body, in
 * first-occurrence order. A bracketed span immediately followed by `(` is a
 * Markdown link, not a placeholder, and empty or whitespace-only names are
 * left out.
 * @param body - template text to scan.
 * @returns placeholder names, each trimmed, in first-occurrence order.
 */
export function extractPlaceholders(body) {
    const seen = new Set();
    const placeholders = [];
    for (const match of body.matchAll(PLACEHOLDER_PATTERN)) {
        const captured = match[1];
        /* v8 ignore next -- the capture group is required whenever the pattern matches */
        if (captured === undefined)
            continue;
        const name = captured.trim();
        if (name === '' || seen.has(name))
            continue;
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
    }
    catch (error) {
        if (isAbsentPathError(error))
            return { entries, diagnostics };
        diagnostics.push({ path: root, message: `Could not read the prompt template directory: ${String(error)}` });
        return { entries, diagnostics };
    }
    const candidates = dirents
        .filter(dirent => dirent.name.endsWith('.md') && (dirent.isFile() || dirent.isSymbolicLink()))
        .sort((left, right) => compareStrings(left.name, right.name));
    if (candidates.length > options.maxFilesPerRoot) {
        diagnostics.push({
            path: root,
            message: `The prompt template directory holds ${candidates.length} Markdown files, over the limit of ${options.maxFilesPerRoot} files per root; only the first ${options.maxFilesPerRoot} by filename were read`,
        });
    }
    const seen = new Map();
    for (const candidate of candidates.slice(0, options.maxFilesPerRoot)) {
        options.signal.throwIfAborted();
        const path = join(root, candidate.name);
        const entry = await readEntry(path, candidate.name, source, options, diagnostics);
        if (entry === undefined)
            continue;
        const firstPath = seen.get(entry.name);
        if (firstPath !== undefined) {
            diagnostics.push({
                path,
                message: `Duplicate prompt template name "${entry.name}"; ${firstPath} already provides it in this root, so this file was skipped`,
            });
            continue;
        }
        seen.set(entry.name, path);
        entries.push(entry);
    }
    return { entries, diagnostics };
}
async function readEntry(path, filename, source, options, diagnostics) {
    let info;
    try {
        info = await stat(path);
    }
    catch (error) {
        diagnostics.push({ path, message: `Could not read the prompt template file: ${String(error)}` });
        return undefined;
    }
    if (!info.isFile())
        return undefined;
    if (info.size > options.maxFileBytes) {
        diagnostics.push({
            path,
            message: `The prompt template file is ${info.size} bytes, over the limit of ${options.maxFileBytes} bytes; file skipped`,
        });
        return undefined;
    }
    let content;
    try {
        content = await readFile(path, { encoding: 'utf8', signal: options.signal });
    }
    catch (error) {
        options.signal.throwIfAborted();
        diagnostics.push({ path, message: `Could not read the prompt template file: ${String(error)}` });
        return undefined;
    }
    const byteLength = Buffer.byteLength(content, 'utf8');
    /* v8 ignore next -- the stat check above admits only files within the limit; this guards a file that grew between stat and read */
    if (byteLength > options.maxFileBytes) {
        /* v8 ignore next -- same stat/read race guard */
        diagnostics.push({
            path,
            message: `The prompt template file is ${byteLength} bytes, over the limit of ${options.maxFileBytes} bytes; file skipped`,
        });
        /* v8 ignore next -- same stat/read race guard */
        return undefined;
    }
    const parsed = parsePromptTemplate(content, filename.slice(0, -'.md'.length));
    if (parsed.kind === 'diagnostic') {
        diagnostics.push({ path, message: parsed.message });
        return undefined;
    }
    return {
        name: parsed.name,
        description: parsed.description,
        body: parsed.body,
        placeholders: parsed.placeholders,
        source,
        path,
    };
}
function parseFrontmatterField(line) {
    const match = FRONTMATTER_FIELD_PATTERN.exec(line);
    if (match === null)
        return undefined;
    const key = match[1];
    if (key !== 'name' && key !== 'description')
        return undefined;
    const raw = match[2];
    /* v8 ignore next -- the value capture is required whenever the pattern matches */
    if (raw === undefined)
        return undefined;
    return { key, value: unquote(raw.trim()).trim() };
}
function unquote(value) {
    if (value.length < 2)
        return value;
    const first = value[0];
    const last = value[value.length - 1];
    return (first === '"' && last === '"') || (first === "'" && last === "'") ? value.slice(1, -1) : value;
}
function isValidTemplateName(name) {
    return name.length > 0 && !name.includes('[') && !name.includes(']') && !/[\r\n]/.test(name);
}
function trimBlankLines(lines) {
    let start = 0;
    let end = lines.length;
    while (start < end && lines[start]?.trim() === '')
        start += 1;
    while (end > start && lines[end - 1]?.trim() === '')
        end -= 1;
    return lines.slice(start, end).join('\n');
}
function compareStrings(left, right) {
    // Both call sites sort unique keys (filenames in one directory, merged template names), so equality cannot occur.
    return left < right ? -1 : 1;
}
async function pathExists(path) {
    try {
        await access(path);
        return true;
    }
    catch {
        // A missing candidate is expected while walking toward the filesystem root.
        return false;
    }
}
function isAbsentPathError(error) {
    return hasErrorCode(error, 'ENOENT') || hasErrorCode(error, 'ENOTDIR');
}
function hasErrorCode(error, code) {
    return typeof error === 'object' && error !== null && 'code' in error && error.code === code;
}
//# sourceMappingURL=discovery.js.map