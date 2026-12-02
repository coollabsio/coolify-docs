// Generates the guides (content/docs/terraform/guides/) and the reference
// (content/docs/terraform/reference/: the provider configuration and every resource, data source and
// action) of the Terraform section from the docs/ folder of the Coolify Terraform provider. The
// provider makes docs/ with tfplugindocs from its schema, so these pages follow the provider and are
// never edited here. The Overview and Get started pages and content/docs/terraform/meta.json are
// written by hand: a new guide of the provider needs a line there. Run with
// `bun run generate:terraform-reference`.
import { execFileSync } from 'node:child_process'
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const output = path.join(root, 'content/docs/terraform')
// The provider repository. It moves to the coollabsio organization later.
const repository = process.env.COOLIFY_TERRAFORM_REPOSITORY ?? 'https://github.com/ShadowArcanist/coolify-tf.git'

// The reference kinds: the folder in the provider's docs/ and the folder and title here.
const kinds = [
  { source: 'resources', folder: 'resources', title: 'Resources', label: 'Resource' },
  { source: 'data-sources', folder: 'data-sources', title: 'Data Sources', label: 'Data Source' },
  { source: 'actions', folder: 'actions', title: 'Actions', label: 'Action' },
]
// The guides in the order of the sidebar; other guides follow in name order.
const guideOrder = ['getting-started', 'troubleshooting', 'migrate-from-community-providers']
// The sidebar groups of the resources and data sources, in sidebar order, like the command groups of
// the CLI reference. A page goes into the first group whose pattern matches its name (without
// coolify_). In the sidebar the name loses the prefix `strip`; the page heading keeps the full name.
const groups = [
  { folder: 'projects', title: 'Projects', match: /^(project|tag|resources)(_|$)/, strip: 'project_' },
  { folder: 'applications', title: 'Applications', match: /^application(_|$)/, strip: 'application_' },
  {
    folder: 'databases',
    title: 'Databases',
    match: /^(database|clickhouse|dragonfly|keydb|mariadb|mongodb|mysql|postgresql|redis|sqlite)(_|$)/,
    strip: 'database_',
  },
  { folder: 'services', title: 'Services', match: /^service(_|$)/, strip: 'service_' },
  { folder: 'servers', title: 'Servers', match: /^(server|private_key|destinations)(_|$)/, strip: 'server_' },
  { folder: 'cloud', title: 'Cloud servers', match: /^(cloud|hetzner|digitalocean|vultr|hostinger)_/ },
  { folder: 'notifications', title: 'Notifications', match: /^notification_/, strip: 'notification_' },
  { folder: 'integrations', title: 'Integrations', match: /^(github_app|gitlab_app|gitea_app|integration_token|s3_storage|dns_zone)/ },
  { folder: 'team', title: 'Team and instance', match: /^(team|setting)(_|$)/ },
  { folder: 'other', title: 'Other', match: /^/ },
]
// The URL path of each reference page, by kind and name, for the links between the pages.
const pagePaths = {}

/** The front matter (page_title, description) and the body of a tfplugindocs page. */
function parsePage(source) {
  const match = source.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/)
  if (!match) return { meta: {}, body: source }
  const meta = {}
  const lines = match[1].split('\n')
  for (let index = 0; index < lines.length; index += 1) {
    const field = lines[index].match(/^(\w+):\s*(.*)$/)
    if (!field) continue
    let value = field[2]
    if (value === '|-' || value === '|') {
      const block = []
      while (index + 1 < lines.length && /^\s+/.test(lines[index + 1])) block.push(lines[(index += 1)].trim())
      value = block.join(' ')
    }
    meta[field[1]] = value.replace(/^"(.*)"$/, '$1')
  }
  return { meta, body: match[2] }
}

/** Text outside code for MDX: braces and angle brackets are escaped, except the anchors that
 *  tfplugindocs writes (`<a id="..."></a>`). Inline code stays as it is. */
function escapeText(text) {
  return text
    .split(/(`[^`\n]*`)/)
    .map((part) => {
      if (part.startsWith('`')) return part
      return part
        .replace(/<a id="([\w-]+)"><\/a>/g, '\u0000$1\u0000')
        .replaceAll('{', '\\{')
        .replaceAll('}', '\\}')
        .replaceAll('<', '&lt;')
        .replace(/\u0000([\w-]+)\u0000/g, '<a id="$1"></a>')
    })
    .join('')
}

/** A link to another page of the provider's docs (`../resources/x.md`, `x.md#y`) becomes the path
 *  of that page in this section. */
function rewriteLinks(text, currentKind) {
  return text.replace(/\]\((?!https?:|#|\/)([^)\s]+?)\.md(#[^)]*)?\)/g, (all, target, hash = '') => {
    const parts = target.split('/').filter((part) => part !== '.' && part !== '..')
    const name = parts.at(-1)
    const kind = parts.length > 1 ? parts.at(-2) : currentKind
    if (name === 'index') return `](/terraform/reference/provider${hash})`
    if (kind === 'guides') return `](/terraform/guides/${name}${hash})`
    const page = pagePaths[kind]?.[name]
    return page ? `](${page}${hash})` : all
  })
}

/** The MDX of one page: front matter, then the body without its first heading (the page title
 *  shows it, or `heading` replaces it) and with code blocks kept as they are. */
function renderPage({ title, description, body, kind, heading }) {
  const lines = body.replace(/^\s*# [^\n]*\n/, heading ? `# ${heading}\n` : '').split('\n')
  const out = []
  // The attribute lists of a schema (### Required, ### Optional, ### Read-Only, or "Required:" in a
  // nested schema) become one table with a Usage column, like the options of the CLI reference.
  // Read-only has a non-breaking hyphen, so that the narrow column does not wrap it.
  const usage = { Required: 'Required', Optional: 'Optional', 'Read-Only': 'Read\u2011only' }
  let table = []
  let notes = []
  let section = null
  const flushTable = () => {
    if (!table.length && !notes.length) return
    if (out.at(-1) !== '') out.push('')
    // A note inside a section (the write-only note of tfplugindocs) goes above the table.
    if (notes.length) out.push(...notes, '')
    notes = []
    if (!table.length) return
    out.push('| Attribute | Type | Usage | Description |', '| :--- | :--- | :--- | :--- |')
    for (const [name, type, use, text] of table) out.push(`| \`${name}\` | ${type} | ${use} | ${text.trim()} |`)
    out.push('')
    table = []
  }
  let fence = null
  for (const line of lines) {
    const opening = line.match(/^(\s*)(```+|~~~+)(.*)$/)
    if (fence) {
      out.push(line)
      if (opening && opening[2].startsWith(fence)) fence = null
      continue
    }
    // tfplugindocs marks the generated parts with HTML comments, which MDX would show as text.
    if (/^\s*<!--.*-->\s*$/.test(line)) continue
    const sectionHeading = line.match(/^(?:### (Required|Optional|Read-Only)|(Required|Optional|Read-Only):)$/)
    if (sectionHeading) {
      section = sectionHeading[1] ?? sectionHeading[2]
      continue
    }
    const attribute = line.match(schemaItem)
    if (attribute && section) {
      const [name, type, text] = attribute.slice(1).map((cell) => escapeText(rewriteLinks(cell, kind)).replaceAll('|', '\\|'))
      table.push([name, type, usage[section], text])
      continue
    }
    // Blank lines between the sections stay inside the table.
    if (line.trim() === '' && section) continue
    if (line.startsWith('>') && section) {
      notes.push(escapeText(rewriteLinks(line, kind)))
      continue
    }
    section = null
    flushTable()
    if (opening) {
      fence = opening[2]
      // Shiki highlights HCL; tfplugindocs names Terraform code "terraform".
      out.push(`${opening[1]}${opening[2]}${opening[3] === 'terraform' ? 'hcl' : opening[3]}`)
      continue
    }
    out.push(escapeText(rewriteLinks(line, kind)))
  }
  flushTable()
  return [
    '---',
    `title: ${JSON.stringify(title)}`,
    `description: ${JSON.stringify(description)}`,
    '---',
    '',
    '{/* Generated from the docs/ folder of the Terraform provider by scripts/generate-terraform-reference.mjs. Do not edit. */}',
    '',
    out.join('\n').trim(),
    '',
  ].join('\n')
}

// An attribute of a tfplugindocs schema list: "- `name` (Type) Description". The type can hold a
// link: "(String, Sensitive, [Write-only](https://...))".
const schemaItem = /^- `([^`]+)` \(((?:[^()]|\([^()]*\))*)\)\s*(.*)$/

const firstSentence = (text) => (text ?? '').split(/(?<=\.)\s/)[0] ?? ''

async function markdownFiles(folder) {
  try {
    return (await readdir(folder)).filter((name) => name.endsWith('.md')).sort()
  } catch {
    return []
  }
}

async function generate(docs) {
  // Only the generated folders: the hand-written pages next to them stay.
  await rm(path.join(output, 'guides'), { recursive: true, force: true })
  await rm(path.join(output, 'reference'), { recursive: true, force: true })
  await mkdir(path.join(output, 'guides'), { recursive: true })
  await mkdir(path.join(output, 'reference'), { recursive: true })

  const index = parsePage(await readFile(path.join(docs, 'index.md'), 'utf8'))
  await writeFile(
    path.join(output, 'reference', 'provider.mdx'),
    renderPage({
      title: 'Provider configuration',
      description: 'The settings of the provider block: the endpoint, the token and allow_insecure.',
      body: index.body,
      kind: '',
    }),
  )

  const guides = (await markdownFiles(path.join(docs, 'guides'))).map((file) => file.slice(0, -3))
  guides.sort((a, b) => {
    const rank = (name) => (guideOrder.includes(name) ? guideOrder.indexOf(name) : guideOrder.length)
    return rank(a) - rank(b) || a.localeCompare(b)
  })
  for (const name of guides) {
    const page = parsePage(await readFile(path.join(docs, 'guides', `${name}.md`), 'utf8'))
    await writeFile(
      path.join(output, 'guides', `${name}.mdx`),
      renderPage({ title: page.meta.page_title ?? name, description: page.meta.description ?? '', body: page.body, kind: 'guides' }),
    )
  }
  await writeFile(path.join(output, 'guides', 'meta.json'), `${JSON.stringify({ title: 'Guides', pages: guides }, null, 2)}\n`)

  // Each page's place: the actions in one list, the resources and data sources in groups.
  const pages = {}
  for (const kind of kinds) {
    const names = (await markdownFiles(path.join(docs, kind.source))).map((file) => file.slice(0, -3))
    pagePaths[kind.source] = {}
    pages[kind.source] = names.map((name) => {
      const group = kind.source === 'actions' ? null : groups.find((g) => g.match.test(name))
      if (group?.folder === 'other') console.warn(`  coolify_${name} (${kind.label}) has no sidebar group: add one`)
      const label = group?.strip && name.startsWith(group.strip) ? name.slice(group.strip.length) : name
      const dir = group ? `${kind.folder}/${group.folder}` : kind.folder
      pagePaths[kind.source][name] = `/terraform/reference/${dir}/${name}`
      return { name, label, group, dir }
    })
  }

  const referencePages = []
  for (const kind of kinds) {
    const entries = pages[kind.source]
    if (!entries.length) continue
    for (const entry of entries) {
      const page = parsePage(await readFile(path.join(docs, kind.source, `${entry.name}.md`), 'utf8'))
      await mkdir(path.join(output, 'reference', entry.dir), { recursive: true })
      await writeFile(
        path.join(output, 'reference', entry.dir, `${entry.name}.mdx`),
        renderPage({
          title: entry.label,
          description: firstSentence(page.meta.description) || `The coolify_${entry.name} ${kind.label.toLowerCase()}.`,
          body: page.body,
          kind: kind.source,
          heading: `coolify_${entry.name}`,
        }),
      )
    }
    // In a group the names without a stripped prefix (the main object, the database types) come
    // first, then the parts of it.
    const order = (list) =>
      [...list].sort((a, b) => Number(a.label !== a.name) - Number(b.label !== b.name) || a.label.localeCompare(b.label))
    const meta = (folder, title, list) =>
      writeFile(path.join(output, 'reference', folder, 'meta.json'), `${JSON.stringify({ title, pages: list }, null, 2)}\n`)
    const used = groups.filter((group) => entries.some((entry) => entry.group === group))
    if (used.length) {
      for (const group of used) {
        const list = order(entries.filter((entry) => entry.group === group)).map((entry) => entry.name)
        await meta(`${kind.folder}/${group.folder}`, group.title, list)
      }
      await meta(kind.folder, kind.title, used.map((group) => group.folder))
    } else {
      await meta(kind.folder, kind.title, order(entries).map((entry) => entry.name))
    }
    referencePages.push(kind.folder)
    console.log(`  ${kind.title}: ${entries.length}`)
  }
  await writeFile(
    path.join(output, 'reference', 'meta.json'),
    `${JSON.stringify({ title: 'Reference', pages: ['provider', ...referencePages.map((folder) => `...${folder}`)] }, null, 2)}\n`,
  )
  console.log(`  Guides: ${guides.length}`)
}

async function main() {
  // A local checkout of the provider instead of the clone, e.g. to see a change before it is pushed:
  // COOLIFY_TERRAFORM_DOCS=../coolify-terraform/docs bun run generate:terraform-reference
  if (process.env.COOLIFY_TERRAFORM_DOCS) {
    console.log(`Reading the provider docs from ${process.env.COOLIFY_TERRAFORM_DOCS}...`)
    await generate(path.resolve(process.env.COOLIFY_TERRAFORM_DOCS))
    return
  }
  const temporaryDirectory = await mkdtemp(path.join(tmpdir(), 'coolify-terraform-'))
  const cloneDirectory = path.join(temporaryDirectory, 'repository')
  try {
    console.log('Downloading the docs of the Coolify Terraform provider...')
    execFileSync('git', ['clone', '--depth', '1', '--single-branch', '--quiet', repository, cloneDirectory], {
      stdio: 'inherit',
    })
    await generate(path.join(cloneDirectory, 'docs'))
  } finally {
    await rm(temporaryDirectory, { recursive: true, force: true })
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
