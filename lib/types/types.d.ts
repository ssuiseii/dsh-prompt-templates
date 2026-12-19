/** JSON-safe inputs and results of the experimental prompt-templates Remote namespace. */
import type { SessionId } from '@deepseek-ai/dsh-session/types';
declare module '@deepseek-ai/dsh-typert-protocol' {
    interface RemoteErrorDetailsMap {
        /** No live Session has the requested identity; opening the Session resolves it. */
        'promptTemplates/session-not-found': {
            readonly reason: string;
        };
        /** The draft exceeds the configured character limit; shortening it resolves it. */
        'prompt-templates/draft-too-large': {
            readonly reason: string;
            readonly limit: number;
        };
        /** No model route is available for this Session yet; choosing a model for the Session resolves it. */
        'prompt-templates/no-route': {
            readonly reason: string;
        };
        /** The enhancement call or its output failed validation; the draft was left unchanged. */
        'prompt-templates/enhance-failed': {
            readonly reason: string;
            readonly errors?: readonly string[];
        };
    }
}
/** Root a prompt template was read from. */
export type PromptTemplateSource = 'project' | 'user';
/** One prompt template ready for a Client to insert into a composer. */
export interface PromptTemplateEntry {
    /** Template name, unique within the catalog; a project template shadows a user template of the same name. */
    readonly name: string;
    /** One-line summary from frontmatter; empty when the file declares none. */
    readonly description: string;
    /** Template text with frontmatter removed and leading and trailing blank lines trimmed. */
    readonly body: string;
    /** Unique `[name]` placeholder names in first-occurrence order. */
    readonly placeholders: readonly string[];
    /** Root the template file was read from. */
    readonly source: PromptTemplateSource;
    /** Absolute path of the template file. */
    readonly path: string;
}
/** One skipped file or root problem found while listing prompt templates. */
export interface PromptTemplateDiagnostic {
    /** Absolute path of the file, or of the root for a root-level problem. */
    readonly path: string;
    /** What was skipped and why, naming the limit or rule that applied. */
    readonly message: string;
}
/** Every prompt template visible to one Session, with the files discovery skipped. */
export interface PromptTemplateCatalog {
    /** Templates sorted by name ascending, project entries shadowing user entries of the same name. */
    readonly templates: readonly PromptTemplateEntry[];
    /** Skipped files and root problems, project root first, then user root. */
    readonly diagnostics: readonly PromptTemplateDiagnostic[];
}
/** One prompt-template listing for the Session whose working directory selects the project root. */
export interface PromptTemplatesListRequest {
    /** Session whose live working directory selects the project prompt root. */
    readonly sessionId: SessionId;
}
/** How one draft enhancement rewrites its input. */
export type EnhanceMode = 'rapikan' | 'detail' | 'singkat';
/** One draft enhancement for the Session whose model route performs the rewrite. */
export interface PromptEnhanceRequest {
    /** Session whose live model route performs the rewrite. */
    readonly sessionId: SessionId;
    /** Draft prompt text to rewrite; the host never stores it. */
    readonly draft: string;
    /** Rewrite mode: tidy, expand missing facts into placeholders, or compress. */
    readonly mode: EnhanceMode;
    /** Whether a bounded package of Session background joins the rewrite request. */
    readonly includeContext: boolean;
}
/** One validated draft enhancement ready for a Client to preview. */
export interface PromptEnhanceResult {
    /** Rewritten prompt text, ready to replace the draft after preview. */
    readonly enhanced: string;
    /** One short note per meaningful change the rewrite made. */
    readonly changes: readonly string[];
    /** Placeholder names the rewrite added, in first-occurrence order; empty outside detail mode. */
    readonly addedPlaceholders: readonly string[];
}
//# sourceMappingURL=types.d.ts.map