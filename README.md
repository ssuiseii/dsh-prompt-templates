# @deepseek-ai/dsh-prompt-templates

Prompt templates for the DeepSeek Harness composer: reusable prompts stored as Markdown files, picked from the composer's "+" card, inserted into the draft as ordinary editable text, with `[name]` placeholders you fill in place before sending. Nothing is sent to a model until you send the edited draft yourself.

This repository is a standalone dual-half plugin package. The Host half registers `ctx.promptTemplates` and the `promptTemplates` Remote namespace (`promptTemplates/list`), which lists templates from the project and user prompt folders. The browser half mounts that Remote contribution and adds the **Use template** row to the composer's "+" card, a centered template picker dialog, and the placeholder navigator above the composer. One Cordis patch row (`cordis.patch.yml`) enables the package; the browser bundle is declared through `dsh.client` in `package.json`.

## Requirements

- DeepSeek Harness on the 0.2.3-alpha.3 line. This package is built and tested against that line; other lines are untested.
- Node.js `^24.22.3 || >=26.13.1` and pnpm 11.28.5, for building from source.
- A DeepSeek Harness source checkout for build-time resolution. The plugin's `@deepseek-ai/*` build dependencies are not fetched from a registry; they resolve against the checkout. The checkout is expected at `../deepseek-harness` relative to this repository. Three places encode that path:
  - `pnpm-workspace.yaml` overrides link every `@deepseek-ai/*` package in the dependency closure to `link:../deepseek-harness/<package directory>`.
  - `tsconfig.base.json`, `tsconfig.host.json`, and `tsconfig.client.json` map `@deepseek-ai/*` specifiers into the checkout (sources for tests, declarations for the emit build).
  - `build/tsdown.client.ts` is a copy of the checkout's client bundle preset whose module specifiers point into the checkout (the checkout's asset, chunk, manifest, platform, build-environment, package-policy, and input-isolation modules are imported unchanged), while `tsdown`, `rolldown`, and `lightningcss` resolve from this repository's own installation — the preset returns RolldownMagicString values from its render hooks, and rolldown's native binding rejects MagicString instances minted by a second rolldown copy. `tsdown.config.ts` imports the decorator plugin from the checkout, and `scripts/generate-typert.mjs` reads the checkout's path facade. The Typert script also honors a `DSH_CHECKOUT` environment variable pointing at the checkout directory.

  If the checkout lives elsewhere, edit the link targets and path prefixes in those files to match. At runtime the installed plugin needs no checkout: the Host provides every `@deepseek-ai/*` peer, and the only registry dependency is `zod`.

## Build

```sh
pnpm install
pnpm run build
```

`pnpm run build` runs three steps:

1. `pnpm run build:typert` — generates `lib/typert.host.js`, `lib/typert.host.d.ts`, and the Remote client (`lib/typert.remote-client.js`, `.d.ts`, `.d.ts.map`) exposing `promptTemplates/list`.
2. `pnpm run build:host` — compiles the Host sources to `lib/types/` and bundles `lib/index.js`.
3. `pnpm run build:client` — compiles the browser sources to `lib/types/client/` and bundles `lib/client.js` (with `lib/client.js.map`). The bundle keeps the shell's platform modules and the packages named in `dsh.client.inject` external, resolved from the Host module table at runtime; everything else, including the fuzzy search index, is inlined.

## Install

The built `lib/` output is committed to this repository, so installing needs no build step:

1. Open **Plugins → Add plugin**.
2. Enter this repository's git URL (or the absolute local path of a clone).
3. Choose **Install**, then **Enable now**.

After changing anything under `src/`, run `pnpm run build` and commit the refreshed `lib/` output together with the source change, so git installs keep receiving a working build.

HMR applies the selection live when enabled; otherwise restart the application. Switching the plugin off removes the row again. From the command line, `dsh plugin add <path to this repository>` installs the same package; enable it in **Plugins** afterwards.

Later profile patches can override the `prompt-templates` row by id, for example to set the Host configuration: `dshHome` overrides the DeepSeek Harness home that holds `prompts/` (default `$DSH_HOME`, then `~/.dsh`), `maxFilesPerRoot` (200) caps how many Markdown files one root reads, and `maxFileBytes` (262144) caps one file's size in bytes. Both caps must be positive integers.

## Templates

Templates are flat Markdown files in two folders:

- The user folder `$DSH_HOME/prompts` (default `~/.dsh/prompts`), which applies to every project.
- The project folder `<project>/.dsh/prompts`, where `<project>` is the nearest ancestor of the Session's working directory holding a `.git` entry, or the working directory itself when no ancestor holds one.

A project template shadows a user template of the same name, so a project can override a personal template without editing it. Each folder reads at most 200 Markdown files and each file at most 256 KiB (262144 bytes); a file past a cap, or one the Host cannot parse, is skipped and reported in the template picker instead of failing the listing. Every listing rescans both folders, so an edited file appears on the next listing.

A template file may open with a `---` frontmatter block holding scalar `name` and `description` lines (`key: value`, with optional matching single or double quotes). The name defaults to the filename stem and the description to empty. The body is the text after the frontmatter, with leading and trailing blank lines trimmed. Bracketed spans such as `[target]` are placeholders; a span immediately followed by `(` is a Markdown link, not a placeholder. Copy one of the [example templates](docs/examples/audit.md) — [audit](docs/examples/audit.md), [red-team](docs/examples/red-team.md), or [code-review](docs/examples/code-review.md) — into a prompt folder and adapt it.

```markdown
---
name: review
description: Review a change
---

Review [target] against [base] and list the risks.
```

## Usage

Open the composer's "+" card and choose **Use template**. A centered dialog lists every template the Host found, each with its name, description, and a Project or User marker for the folder it came from. Type to filter by name or description; the arrow keys move the highlight, Enter or a click picks, and Escape, the mask, or Close dismisses the dialog and returns focus to the composer. A refresh control re-reads the catalog, so a template file added while the dialog is open appears after a refresh. Files the Host could not read are reported in a collapsible section at the bottom of the dialog.

Picking a template inserts its body at the caret as one undo step. The text is ordinary draft text: edit it freely before sending. While `[name]` placeholders from the inserted template remain in the draft, the navigator above the composer shows one row per remaining name; type a value and press Fill (or Enter) to replace every occurrence of that placeholder. Filling with an empty value deletes the token. Editing the draft by hand updates the list immediately, and the dismiss control hides the navigator without touching the draft.

The row appears only in the "+" card. Typing `/` does not list it, and a typed `/template` is sent as ordinary text. When no templates exist, the dialog says where template files live.

The model sees a template body only inside an ordinary user message you chose to send after inserting and editing it, with each filled `[name]` placeholder replaced by the text you typed. Listing templates and inserting one into a draft cost no model tokens and change no model request.

## Enhance prompt

The "+" card also carries **Enhance prompt**, enabled while the draft is non-empty. It sends the whole draft to the Session's own model route in one auxiliary call — the configured override route when one is set, else the route of the Session's latest request, else the deployment's default model selection, so a fresh Session that has not sent a message yet still enhances — no Session event is appended and no tool can run — and shows a centered preview dialog with Enhanced, Original, and Changes tabs. Nothing replaces your draft until you press Apply; if you type while an enhance runs, the preview turns stale instead of overwriting your typing, and the enhanced text stays copyable from the dialog. After Apply, a Restore chip above the composer brings the original back until the message is sent.

Three modes: **Rapikan** (default) makes the smallest clarity and structure edits; **Detail** additionally turns facts the draft is missing into new `[name]` placeholders, which the placeholder navigator then offers to fill; **Singkat** compresses while keeping every constraint, negation, and limit. An optional context toggle adds a bounded background package (Session title, project name, and the last two user messages, about 2,000 characters) so drafts like "continue the earlier one" resolve correctly. Every result is validated before it can be applied: existing placeholders and literal anchors (addresses, hashes, URLs, code spans) must survive character for character, and malformed model output fails closed with your draft untouched. Enhancing costs one model call on your Session's route; drafts over 32,000 characters are refused with the limit named.

## Known limitations

- The **Use template** row lands at the end of the Commands section of the "+" card, because section lists are hardcoded and contributions have no ordering seat inside a section.
- There is no hard block on sending with unfilled placeholders. Pressing Enter in the composer sends the draft with any remaining `[name]` tokens as literal text; the navigator is guidance, not a gate.
- After a pick, the caret lands after the inserted text (the editor's insertion rule), not on the first placeholder. Use the navigator, or click into the draft, to reach a placeholder.
- Placeholder filling is bounded when quote chips precede a placeholder in the same draft: quote chips publish no span in the input state, so one fill edit can land in the wrong place. The fill verifies every replacement and stops at the first mismatch, so the damage is at most one wrong edit — one undo step — and you are told the fill failed.
- Templates are flat `.md` files only: nested directories are not read, and only the lowercase `.md` suffix counts. A symlinked file is read through its target; a symlink to a directory is skipped.
- Frontmatter is scalar lines only: `name` and `description` read as single-line `key: value` pairs, not full YAML. Placeholder syntax is plain brackets: escaped brackets still count, and a span holding nested brackets reads as its innermost bracketed span.
- Creating, editing, or deleting templates from the UI is not included; templates are files you manage in your editor.
- Tested against DeepSeek Harness 0.2.3-alpha.3. The Remote listing rejects a Session that is not live in the Host, and a live Session without a recorded working directory sees user templates only.

## Development

```sh
pnpm run typecheck   # Typert generation, then Host and Client type checks
pnpm test            # discovery, controller, fill, card, navigator, mount, and Loader composition suites
pnpm run check:manifest
```

Tests run on source: the Vitest configuration builds its alias table from the `paths` in `tsconfig.base.json`, resolving `@deepseek-ai/*` specifiers to checkout sources, and resolves React-adjacent packages (React, `use-sync-external-store`, `zustand`, `@tanstack/react-virtual`, Testing Library) to this repository's copies so checkout sources and the test renderer share one React instance. The emit build (`tsconfig.host.json`, `tsconfig.client.json`) resolves the same specifiers to the checkout's declaration output instead, so `lib/types/` holds only this package's own files. `scripts/generate-typert.mjs` stages a minimal workspace under `.typert-workspace/` (gitignored) because the Typert generator discovers packages below a workspace root's `packages/` directory; the checkout is only read.

## License

MIT. See [LICENSE](LICENSE).
