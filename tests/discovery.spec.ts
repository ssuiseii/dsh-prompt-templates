/** Discovery, parsing, placeholder, limit, shadowing, and abort behavior over temporary prompt roots. */
import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  discoverPromptTemplates, extractPlaceholders, findProjectRoot, parsePromptTemplate,
  type PromptTemplateDiscoveryOptions,
} from '../src/discovery.ts'

const tempDirs: string[] = []
afterEach(async () => {
  await Promise.all(tempDirs.splice(0).map(dir => rm(dir, { recursive: true, force: true })))
})

const never = new AbortController().signal

async function tempDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'dsh-prompt-templates-'))
  tempDirs.push(dir)
  return dir
}

async function write(root: string, name: string, content: string): Promise<string> {
  await mkdir(root, { recursive: true })
  const path = join(root, name)
  await writeFile(path, content)
  return path
}

function options(overrides: Partial<PromptTemplateDiscoveryOptions> = {}): PromptTemplateDiscoveryOptions {
  return {
    userRoot: '/missing/user/prompts',
    projectRoot: undefined,
    maxFilesPerRoot: 200,
    maxFileBytes: 262_144,
    signal: never,
    ...overrides,
  }
}

describe('parsePromptTemplate', () => {
  it('reads quoted and unquoted frontmatter scalars and the body after the block', () => {
    expect(parsePromptTemplate('---\nname: "review"\ndescription: \'Review a diff\'\n---\n\nReview [target].\n', 'ignored')).toEqual({
      kind: 'template', name: 'review', description: 'Review a diff', body: 'Review [target].', placeholders: ['target'],
    })
    expect(parsePromptTemplate('---\nname: plain\ndescription: Plain summary\n---\nBody.', 'ignored')).toMatchObject({
      kind: 'template', name: 'plain', description: 'Plain summary',
    })
  })

  it('defaults the name to the filename stem and the description to empty without frontmatter', () => {
    expect(parsePromptTemplate('Summarize [text].', 'summarize')).toEqual({
      kind: 'template', name: 'summarize', description: '', body: 'Summarize [text].', placeholders: ['text'],
    })
  })

  it('defaults the name to the stem when frontmatter declares no name, and trims both name forms', () => {
    expect(parsePromptTemplate('---\ndescription: Only a summary\n---\nBody.', ' stem ')).toMatchObject({
      kind: 'template', name: 'stem', description: 'Only a summary',
    })
    expect(parsePromptTemplate('---\nname:   spaced name  \n---\nBody.', 'ignored')).toMatchObject({
      kind: 'template', name: 'spaced name',
    })
  })

  it('ignores unknown frontmatter keys and non-field lines, and lets a repeated key win last', () => {
    const parsed = parsePromptTemplate('---\n# a comment\nowner: team\nname: first\nname: second\n- a list item\n---\nBody.', 'ignored')
    expect(parsed).toMatchObject({ kind: 'template', name: 'second', description: '' })
  })

  it('rejects an unclosed frontmatter block', () => {
    expect(parsePromptTemplate('---\nname: review\nBody without a closing line.', 'review')).toEqual({
      kind: 'diagnostic', message: 'The frontmatter block is not closed with a --- line; file skipped',
    })
  })

  it('rejects empty, bracketed, and whitespace-only names', () => {
    expect(parsePromptTemplate('---\nname: ""\n---\nBody.', 'stem')).toMatchObject({ kind: 'diagnostic' })
    expect(parsePromptTemplate('---\nname: [review]\n---\nBody.', 'stem')).toMatchObject({ kind: 'diagnostic' })
    expect(parsePromptTemplate('Body.', '[stem]')).toMatchObject({ kind: 'diagnostic' })
    expect(parsePromptTemplate('Body.', '   ')).toMatchObject({ kind: 'diagnostic' })
    const bracketed = parsePromptTemplate('Body.', 'a]b')
    expect(bracketed).toEqual({
      kind: 'diagnostic',
      message: 'The template name "a]b" is invalid; a name must be non-empty and hold no [ ] or newline characters; file skipped',
    })
  })

  it('rejects an empty body with and without frontmatter', () => {
    expect(parsePromptTemplate('---\nname: review\n---\n\n  \n', 'review')).toEqual({
      kind: 'diagnostic', message: 'The template body is empty; file skipped',
    })
    expect(parsePromptTemplate('', 'empty')).toMatchObject({ kind: 'diagnostic' })
    expect(parsePromptTemplate('---\nname: review\n---', 'review')).toMatchObject({ kind: 'diagnostic' })
  })

  it('trims leading and trailing blank lines while keeping inner lines and indentation', () => {
    expect(parsePromptTemplate('\n\n  indented first line\n\nsecond line\n\n\n', 'body')).toMatchObject({
      kind: 'template', body: '  indented first line\n\nsecond line',
    })
  })

  it('reads single-character and quote-only scalar values', () => {
    expect(parsePromptTemplate('---\nname: a\ndescription: "\n---\nBody.', 'ignored')).toMatchObject({
      kind: 'template', name: 'a', description: '"',
    })
    expect(parsePromptTemplate("---\nname: ''\n---\nBody.", 'stem')).toMatchObject({ kind: 'diagnostic' })
    expect(parsePromptTemplate('---\nname: "x\n---\nBody.', 'ignored')).toMatchObject({
      kind: 'template', name: '"x',
    })
  })

  it('accepts a byte order mark and CRLF line endings', () => {
    expect(parsePromptTemplate('\uFEFF---\r\nname: crlf\r\n---\r\nBody [x].\r\n', 'ignored')).toEqual({
      kind: 'template', name: 'crlf', description: '', body: 'Body [x].', placeholders: ['x'],
    })
  })
})

describe('extractPlaceholders', () => {
  it('keeps first-occurrence order and drops duplicates', () => {
    expect(extractPlaceholders('Use [b], then [a], then [b] again.')).toEqual(['b', 'a'])
  })

  it('excludes Markdown links and images while keeping a bracketed span before other text', () => {
    expect(extractPlaceholders('See [the docs](https://example.com) and ![alt](img.png), then fill [name].')).toEqual(['name'])
    expect(extractPlaceholders('[name] (not a link target)')).toEqual(['name'])
  })

  it('excludes empty and whitespace-only names and trims the rest', () => {
    expect(extractPlaceholders('[] [ ] [  padded  ]')).toEqual(['padded'])
  })

  it('reads the innermost bracketed span and leaves multiline spans out', () => {
    expect(extractPlaceholders('[[inner]] and [two\nlines] and [ok]')).toEqual(['inner', 'ok'])
  })
})

describe('discoverPromptTemplates', () => {
  it('returns an empty catalog without diagnostics when both roots are missing', async () => {
    await expect(discoverPromptTemplates(options({ projectRoot: '/missing/project/prompts' }))).resolves.toEqual({
      templates: [], diagnostics: [],
    })
  })

  it('treats a root that is a file as missing', async () => {
    const dir = await tempDir()
    const file = await write(dir, 'prompts', 'not a directory')
    await expect(discoverPromptTemplates(options({ userRoot: file }))).resolves.toEqual({ templates: [], diagnostics: [] })
  })

  it('reads flat Markdown files only, sorted by name, with source and path recorded', async () => {
    const root = join(await tempDir(), 'prompts')
    const zeta = await write(root, 'zeta.md', 'Zeta body.')
    await write(root, 'alpha.md', '---\nname: beta\ndescription: Beta summary\n---\nBeta [thing].')
    await write(root, 'notes.txt', 'Not a template.')
    await write(root, 'upper.MD', 'Not a template either.')
    await write(join(root, 'nested'), 'inner.md', 'Nested templates are not read.')
    await mkdir(join(root, 'folder.md'))
    const catalog = await discoverPromptTemplates(options({ userRoot: root }))
    expect(catalog.diagnostics).toEqual([])
    expect(catalog.templates).toEqual([
      {
        name: 'beta', description: 'Beta summary', body: 'Beta [thing].', placeholders: ['thing'],
        source: 'user', path: join(root, 'alpha.md'),
      },
      {
        name: 'zeta', description: '', body: 'Zeta body.', placeholders: [], source: 'user', path: zeta,
      },
    ])
  })

  it('follows a symlinked template file and skips a symlink to a directory', async () => {
    const dir = await tempDir()
    const root = join(dir, 'prompts')
    await mkdir(root, { recursive: true })
    const target = await write(dir, 'target.md', 'Linked body.')
    await symlink(target, join(root, 'linked.md'))
    await symlink(dir, join(root, 'folder-link.md'))
    const catalog = await discoverPromptTemplates(options({ userRoot: root }))
    expect(catalog.diagnostics).toEqual([])
    expect(catalog.templates.map(template => template.name)).toEqual(['linked'])
  })

  it('reports a broken symlink as a skipped file', async () => {
    const dir = await tempDir()
    const root = join(dir, 'prompts')
    await mkdir(root, { recursive: true })
    await symlink(join(dir, 'gone.md'), join(root, 'broken.md'))
    const catalog = await discoverPromptTemplates(options({ userRoot: root }))
    expect(catalog.templates).toEqual([])
    expect(catalog.diagnostics).toHaveLength(1)
    expect(catalog.diagnostics[0]?.path).toBe(join(root, 'broken.md'))
    expect(catalog.diagnostics[0]?.message).toContain('Could not read the prompt template file')
  })

  it('keeps the first file by filename for a duplicate name in one root and reports the rest', async () => {
    const root = join(await tempDir(), 'prompts')
    await write(root, 'b-second.md', '---\nname: dup\n---\nSecond body.')
    const first = await write(root, 'a-first.md', '---\nname: dup\n---\nFirst body.')
    const catalog = await discoverPromptTemplates(options({ userRoot: root }))
    expect(catalog.templates).toEqual([expect.objectContaining({ name: 'dup', body: 'First body.', path: first })])
    expect(catalog.diagnostics).toEqual([{
      path: join(root, 'b-second.md'),
      message: `Duplicate prompt template name "dup"; ${first} already provides it in this root, so this file was skipped`,
    }])
  })

  it('lets a project template shadow a user template of the same name without a diagnostic', async () => {
    const dir = await tempDir()
    const userRoot = join(dir, 'user')
    const projectRoot = join(dir, 'project')
    await write(userRoot, 'review.md', 'User review.')
    await write(userRoot, 'shared-user.md', 'Only user.')
    await write(projectRoot, 'review.md', 'Project review.')
    const catalog = await discoverPromptTemplates(options({ userRoot, projectRoot }))
    expect(catalog.diagnostics).toEqual([])
    expect(catalog.templates.map(template => [template.name, template.source, template.body])).toEqual([
      ['review', 'project', 'Project review.'],
      ['shared-user', 'user', 'Only user.'],
    ])
  })

  it('sorts the merged catalog by name when project entries sort after user entries', async () => {
    const dir = await tempDir()
    const userRoot = join(dir, 'user')
    const projectRoot = join(dir, 'project')
    await write(userRoot, 'alpha.md', 'Alpha body.')
    await write(projectRoot, 'zeta.md', 'Zeta body.')
    const catalog = await discoverPromptTemplates(options({ userRoot, projectRoot }))
    expect(catalog.templates.map(template => template.name)).toEqual(['alpha', 'zeta'])
  })

  it('reports parse failures per file and keeps the readable templates', async () => {
    const root = join(await tempDir(), 'prompts')
    await write(root, 'bad.md', '---\nname: bad\nno closing line')
    await write(root, 'good.md', 'Good body.')
    const catalog = await discoverPromptTemplates(options({ userRoot: root }))
    expect(catalog.templates.map(template => template.name)).toEqual(['good'])
    expect(catalog.diagnostics).toEqual([{
      path: join(root, 'bad.md'), message: 'The frontmatter block is not closed with a --- line; file skipped',
    }])
  })

  it('reads only the first files by filename beyond the per-root cap and reports the cap once', async () => {
    const root = join(await tempDir(), 'prompts')
    await write(root, 'c.md', 'C body.')
    await write(root, 'a.md', 'A body.')
    await write(root, 'b.md', 'B body.')
    const catalog = await discoverPromptTemplates(options({ userRoot: root, maxFilesPerRoot: 2 }))
    expect(catalog.templates.map(template => template.name)).toEqual(['a', 'b'])
    expect(catalog.diagnostics).toEqual([{
      path: root,
      message: 'The prompt template directory holds 3 Markdown files, over the limit of 2 files per root; only the first 2 by filename were read',
    }])
  })

  it('skips a file over the byte cap, counting bytes rather than characters', async () => {
    const root = join(await tempDir(), 'prompts')
    await write(root, 'exact.md', 'x'.repeat(20))
    await write(root, 'multibyte.md', 'é'.repeat(11))
    await write(root, 'over.md', 'x'.repeat(21))
    const catalog = await discoverPromptTemplates(options({ userRoot: root, maxFileBytes: 20 }))
    expect(catalog.templates.map(template => template.name)).toEqual(['exact'])
    expect(catalog.diagnostics).toEqual([
      {
        path: join(root, 'multibyte.md'),
        message: 'The prompt template file is 22 bytes, over the limit of 20 bytes; file skipped',
      },
      {
        path: join(root, 'over.md'),
        message: 'The prompt template file is 21 bytes, over the limit of 20 bytes; file skipped',
      },
    ])
  })

  it('reports a root it cannot read for a non-absence reason and still serves the other root', async () => {
    const dir = await tempDir()
    const userRoot = join(dir, 'user')
    await write(userRoot, 'user.md', 'User body.')
    const unreadable = join(dir, 'x'.repeat(300))
    const catalog = await discoverPromptTemplates(options({ userRoot, projectRoot: unreadable }))
    expect(catalog.templates.map(template => template.name)).toEqual(['user'])
    expect(catalog.diagnostics).toHaveLength(1)
    expect(catalog.diagnostics[0]?.path).toBe(unreadable)
    expect(catalog.diagnostics[0]?.message).toContain('Could not read the prompt template directory')
  })

  it('reports a file whose read fails after its size check and keeps the others', async () => {
    const root = join(await tempDir(), 'prompts')
    await mkdir(root, { recursive: true })
    await write(root, 'open.md', 'Open body.')
    // /proc/self/mem stats as an empty file but fails every read with EIO.
    await symlink('/proc/self/mem', join(root, 'mem.md'))
    const catalog = await discoverPromptTemplates(options({ userRoot: root }))
    if (process.platform === 'linux') {
      expect(catalog.templates.map(template => template.name)).toEqual(['open'])
      expect(catalog.diagnostics).toHaveLength(1)
      expect(catalog.diagnostics[0]?.path).toBe(join(root, 'mem.md'))
      expect(catalog.diagnostics[0]?.message).toContain('Could not read the prompt template file')
    } else {
      expect(catalog.templates.map(template => template.name)).toEqual(['open'])
    }
  })

  it('reports an unreadable root and still serves the other root', async () => {
    const dir = await tempDir()
    const userRoot = join(dir, 'user')
    const projectRoot = join(dir, 'project')
    await write(userRoot, 'user.md', 'User body.')
    await write(projectRoot, 'project.md', 'Project body.')
    await chmod(projectRoot, 0o000)
    try {
      const catalog = await discoverPromptTemplates(options({ userRoot, projectRoot }))
      if (process.getuid?.() === 0) {
        // Root reads through the mode bits, so the project root stays readable.
        expect(catalog.templates.map(template => template.name)).toEqual(['project', 'user'])
      } else {
        expect(catalog.templates.map(template => template.name)).toEqual(['user'])
        expect(catalog.diagnostics).toHaveLength(1)
        expect(catalog.diagnostics[0]?.path).toBe(projectRoot)
        expect(catalog.diagnostics[0]?.message).toContain('Could not read the prompt template directory')
      }
    } finally {
      await chmod(projectRoot, 0o755)
    }
  })

  it('orders diagnostics project root first, then user root', async () => {
    const dir = await tempDir()
    const userRoot = join(dir, 'user')
    const projectRoot = join(dir, 'project')
    await write(userRoot, 'bad-user.md', '')
    await write(projectRoot, 'bad-project.md', '')
    const catalog = await discoverPromptTemplates(options({ userRoot, projectRoot }))
    expect(catalog.diagnostics.map(diagnostic => diagnostic.path)).toEqual([
      join(projectRoot, 'bad-project.md'), join(userRoot, 'bad-user.md'),
    ])
  })

  it('reports a file that cannot be read after its size check and keeps the others', async () => {
    const root = join(await tempDir(), 'prompts')
    const locked = await write(root, 'locked.md', 'Locked body.')
    await write(root, 'open.md', 'Open body.')
    await chmod(locked, 0o000)
    try {
      const catalog = await discoverPromptTemplates(options({ userRoot: root }))
      if (process.getuid?.() === 0) {
        // Root reads through the mode bits, so the file stays readable.
        expect(catalog.templates.map(template => template.name)).toEqual(['locked', 'open'])
      } else {
        expect(catalog.templates.map(template => template.name)).toEqual(['open'])
        expect(catalog.diagnostics).toHaveLength(1)
        expect(catalog.diagnostics[0]?.path).toBe(locked)
        expect(catalog.diagnostics[0]?.message).toContain('Could not read the prompt template file')
      }
    } finally {
      await chmod(locked, 0o644)
    }
  })

  it('rejects with the abort reason when the signal is already aborted', async () => {
    const root = join(await tempDir(), 'prompts')
    await write(root, 'a.md', 'A body.')
    const controller = new AbortController()
    controller.abort(new Error('client left'))
    await expect(discoverPromptTemplates(options({ userRoot: root, signal: controller.signal })))
      .rejects.toThrow('client left')
  })

  it('stops between file reads when the signal aborts mid-scan', async () => {
    const root = join(await tempDir(), 'prompts')
    for (let index = 0; index < 50; index += 1) {
      await write(root, `t${String(index).padStart(2, '0')}.md`, `Body ${index}.`)
    }
    const controller = new AbortController()
    const listing = discoverPromptTemplates(options({ userRoot: root, signal: controller.signal }))
    controller.abort(new Error('client left'))
    await expect(listing).rejects.toThrow('client left')
  })
})

describe('findProjectRoot', () => {
  it('walks up to the nearest ancestor holding a .git directory', async () => {
    const dir = await tempDir()
    await mkdir(join(dir, '.git'))
    const nested = join(dir, 'a', 'b')
    await mkdir(nested, { recursive: true })
    await expect(findProjectRoot(nested, never)).resolves.toBe(dir)
    await expect(findProjectRoot(dir, never)).resolves.toBe(dir)
  })

  it('accepts a .git file, as a linked worktree holds', async () => {
    const dir = await tempDir()
    await writeFile(join(dir, '.git'), 'gitdir: elsewhere')
    await expect(findProjectRoot(join(dir, 'sub'), never)).resolves.toBe(dir)
  })

  it('returns the starting directory when no ancestor holds .git', async () => {
    await expect(findProjectRoot('/', never)).resolves.toBe('/')
  })

  it('rejects with the abort reason when the signal is already aborted', async () => {
    const controller = new AbortController()
    controller.abort(new Error('client left'))
    await expect(findProjectRoot('/', controller.signal)).rejects.toThrow('client left')
  })
})
