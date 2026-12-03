#!/usr/bin/env node
// PreToolUse hook: refuse writes and commits that would leak a secret.
//
// Hook mode (default) reads Kiro's PreToolUse payload on stdin: { tool_name, tool_input, cwd }.
//   - Every string in tool_input is scanned (except the old side of an edit), and any path-like field is
//     checked for .env files.
//   - A shell command that runs git add, commit or push also scans what would be committed: staged,
//     unstaged and untracked (not ignored) files, plus unpushed commits for a push.
//   Known secret formats, .env files and high-entropy values assigned to secret-like names:
//     exit 2 with the reason on stderr (Kiro blocks the tool call).
//   A bare high-entropy token: a permissionDecision of "ask", so a person confirms.
// Manual mode: `node .kiro/hooks/block-secrets.cjs --repo` scans every tracked and untracked file.
'use strict'
const { execFileSync } = require('node:child_process')
const { existsSync, readFileSync, statSync } = require('node:fs')
const path = require('node:path')

const RULES = [
  ['AWS access key id', /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/],
  ['AWS secret access key', /aws_?secret_?access_?key["']?\s*[:=]\s*["']?[A-Za-z0-9/+]{40}/i],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{36,}\b/],
  ['GitHub fine-grained token', /\bgithub_pat_[A-Za-z0-9_]{60,}\b/],
  ['OpenAI or Anthropic style API key', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}/],
  ['Stripe key', /\b[rs]k_(?:live|test)_[A-Za-z0-9]{20,}\b/],
  ['Slack token', /\bxox[abposr]-[A-Za-z0-9-]{10,}/],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{35}\b/],
  ['private key', /-----BEGIN (?:RSA |DSA |EC |OPENSSH |PGP |ENCRYPTED )?PRIVATE KEY(?: BLOCK)?-----/],
  ['JSON Web Token', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/],
]
// A secret-like name assigned a literal value: api_key = "…", "clientSecret": "…", $env:TOKEN='…'
const NAMED = /([A-Za-z0-9_.$:-]*(?:api[_-]?key|apikey|secret|token|passw(?:or)?d|private[_-]?key|access[_-]?key|auth[_-]?key))["']?\s*[:=]\s*["'`]([^"'`\s]{16,})["'`]/gi
const PLACEHOLDER = /^(?:your|<|\$\{|xxx|change[_-]?me|example|placeholder|dummy|fake|sample|redacted|todo)|process\.env|import\.meta|\$\{/i
// No '/': skips paths and URLs. Bare tokens only trigger a confirmation, not a block.
const TOKEN = /[A-Za-z0-9+_=-]{40,}/g
const SKIP_FILES = new Set(['package-lock.json', 'pnpm-lock.yaml', 'yarn.lock'])
const BINARY = /\.(?:png|jpe?g|gif|webp|ico|pdf|zip|gz|woff2?|ttf|otf|mp[34]|webm|wasm)$/i
const MAX_BYTES = 1024 * 1024

const isEnvFile = (p) => /^\.env(?:\.(?!example$|sample$|template$|dist$)[\w.-]+)?$/i.test(path.basename(p))
const mask = (s) => `${s.slice(0, 4)}… (${s.length} chars)`

function entropy(s) {
  const freq = new Map()
  for (const ch of s) freq.set(ch, (freq.get(ch) ?? 0) + 1)
  let h = 0
  for (const n of freq.values()) h -= (n / s.length) * Math.log2(n / s.length)
  return h
}
/** "abcdef…", "ABC…789": an alphabet or sequence, not a secret. */
function alphabetLike(s) {
  let steps = 0
  for (let i = 1; i < s.length; i++) if (s.charCodeAt(i) === s.charCodeAt(i - 1) + 1) steps++
  return steps >= s.length / 3
}
const looksRandom = (t, min) => entropy(t) >= min && /[a-z]/.test(t) && /[A-Z]/.test(t) && /\d/.test(t) && !alphabetLike(t)

/** Scan one text. Returns { hard: [...], soft: [...] } findings with a location label. */
function scanText(text, where, out) {
  const lines = text.split(/\r?\n/)
  lines.forEach((line, i) => {
    const at = `${where}:${i + 1}`
    for (const [label, re] of RULES) {
      const m = re.exec(line)
      if (m) out.hard.push(`${label} at ${at} (${mask(m[0])})`)
    }
    for (const m of line.matchAll(NAMED)) {
      const value = m[2]
      if (!PLACEHOLDER.test(value) && entropy(value) >= 3.5 && /[A-Za-z]/.test(value) && /\d/.test(value)) {
        out.hard.push(`secret-like value for "${m[1]}" at ${at} (${mask(value)})`)
      }
    }
    if (!line.includes('base64,')) {
      for (const m of line.matchAll(TOKEN)) {
        if (looksRandom(m[0], 4.5)) out.soft.push(`high-entropy token at ${at} (${mask(m[0])})`)
      }
    }
  })
}

function scanFile(root, rel, out) {
  if (isEnvFile(rel)) return out.hard.push(`.env file would be committed: ${rel}`)
  if (SKIP_FILES.has(path.basename(rel)) || BINARY.test(rel)) return
  const file = path.join(root, rel)
  try {
    if (!existsSync(file) || statSync(file).size > MAX_BYTES) return
    scanText(readFileSync(file, 'utf8'), rel, out)
  } catch {
    // unreadable: nothing to scan
  }
}

function git(cwd, args) {
  try {
    return execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 })
  } catch {
    return ''
  }
}

/** Everything `git add -A && git commit` could pick up, plus unpushed commits for a push. */
function scanGit(cwd, withPush, out) {
  const root = git(cwd, ['rev-parse', '--show-toplevel']).trim() || cwd
  const names = new Set(
    [
      ...git(root, ['diff', '--cached', '--name-only', '--diff-filter=ACMR']).split('\n'),
      ...git(root, ['diff', '--name-only', '--diff-filter=ACMR']).split('\n'),
      ...git(root, ['ls-files', '--others', '--exclude-standard']).split('\n'),
    ]
      .map((s) => s.trim())
      .filter(Boolean),
  )
  for (const rel of names) scanFile(root, rel, out)
  if (!withPush) return
  let file = '?'
  const added = []
  for (const line of git(root, ['diff', '-U0', '--no-color', '@{u}..HEAD']).split('\n')) {
    if (line.startsWith('+++ ')) {
      file = line.slice(4).replace(/^b\//, '')
      if (isEnvFile(file)) out.hard.push(`.env file in unpushed commits: ${file}`)
    } else if (line.startsWith('+') && !SKIP_FILES.has(path.basename(file))) {
      added.push([file, line.slice(1)])
    }
  }
  for (const [f, text] of added) scanText(text, `${f} (unpushed)`, out)
}

/** All strings in the tool input, minus the old side of an edit; path-like fields checked for .env. */
function walkInput(value, key, out, strings) {
  if (typeof value === 'string') {
    if (/^old/i.test(key)) return
    if (/path|file|target|dest/i.test(key) && isEnvFile(value)) out.hard.push(`.env file: ${value}`)
    strings.push([key, value])
  } else if (Array.isArray(value)) {
    value.forEach((v) => walkInput(v, key, out, strings))
  } else if (value && typeof value === 'object') {
    for (const [k, v] of Object.entries(value)) walkInput(v, k, out, strings)
  }
}

function readStdin(timeoutMs) {
  return new Promise((resolve) => {
    if (process.stdin.isTTY) return resolve('')
    let data = ''
    const timer = setTimeout(() => resolve(data), timeoutMs)
    process.stdin.setEncoding('utf8')
    process.stdin.on('data', (chunk) => (data += chunk))
    process.stdin.on('end', () => {
      clearTimeout(timer)
      resolve(data)
    })
    process.stdin.on('error', () => {
      clearTimeout(timer)
      resolve(data)
    })
  })
}

async function main() {
  const out = { hard: [], soft: [] }

  if (process.argv.includes('--repo')) {
    const cwd = process.cwd()
    const root = git(cwd, ['rev-parse', '--show-toplevel']).trim() || cwd
    const files = [...git(root, ['ls-files']).split('\n'), ...git(root, ['ls-files', '--others', '--exclude-standard']).split('\n')]
    for (const rel of new Set(files.map((s) => s.trim()).filter(Boolean))) scanFile(root, rel, out)
    for (const f of out.hard) console.log(`BLOCK  ${f}`)
    for (const f of out.soft) console.log(`ASK    ${f}`)
    console.log(out.hard.length + out.soft.length === 0 ? 'No secrets found.' : `${out.hard.length} blocking, ${out.soft.length} to confirm.`)
    process.exit(out.hard.length > 0 ? 1 : 0)
  }

  const raw = await readStdin(5_000)
  let payload
  try {
    payload = raw.trim() ? JSON.parse(raw) : null
  } catch {
    payload = null
  }
  if (!payload) process.exit(0) // nothing to judge: never block on a payload we cannot read

  const tool = String(payload.tool_name ?? payload.toolName ?? 'tool')
  const input = payload.tool_input ?? payload.toolArgs ?? {}
  const strings = []
  walkInput(input, '', out, strings)
  for (const [key, text] of strings) scanText(text, `${tool}.${key || 'input'}`, out)

  const command = typeof input.command === 'string' ? input.command : ''
  if (/\bgit\b[^\n]*\b(?:add|commit|push)\b/.test(command)) {
    const cwd = typeof input.cwd === 'string' && input.cwd ? input.cwd : payload.cwd || process.cwd()
    scanGit(cwd, /\bgit\b[^\n]*\bpush\b/.test(command), out)
  }

  if (out.hard.length > 0) {
    const list = [...new Set(out.hard)].slice(0, 10).map((f) => `  - ${f}`).join('\n')
    process.stderr.write(
      `block-secrets: refused ${tool}. It would write or commit a secret:\n${list}\n` +
        'Keep secrets in environment variables (.env files are git-ignored) and read them at runtime.\n',
    )
    process.exit(2)
  }
  if (out.soft.length > 0) {
    const list = [...new Set(out.soft)].slice(0, 5).join('; ')
    process.stdout.write(
      JSON.stringify({
        hookSpecificOutput: { permissionDecision: 'ask', permissionDecisionReason: `Possible secret: ${list}. Allow only if it is not a credential.` },
      }),
    )
  }
  process.exit(0)
}

main()
