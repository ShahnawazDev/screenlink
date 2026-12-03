#!/usr/bin/env node
// Stop hook: apps/couch-arena and apps/stage-pulse must not import from each other, every app reaches
// shared code only through @screenlink/core, and the whole workspace must typecheck.
// All good: exit 0 with nothing on stdout. Problems: exit 1 with them on stderr, which keeps the agent working.
'use strict'
const { execFileSync } = require('node:child_process')
const { existsSync, readdirSync, readFileSync } = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', '..')
const ISOLATED = ['couch-arena', 'stage-pulse']
const SOURCE = /\.[cm]?[jt]sx?$/
const IMPORT = /\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]\s*\)|\bimport\s+['"]([^'"]+)['"]|\brequire\s*\(\s*['"]([^'"]+)['"]\s*\)/g

function* walk(dir) {
  if (!existsSync(dir)) return
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'dist') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) yield* walk(full)
    else if (SOURCE.test(entry.name)) yield full
  }
}

const problems = []
const appsDir = path.join(root, 'apps')
const apps = existsSync(appsDir) ? readdirSync(appsDir, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name) : []

for (const app of apps) {
  const appDir = path.join(appsDir, app)
  const siblings = apps.filter((a) => a !== app)
  for (const file of walk(path.join(appDir, 'src'))) {
    for (const m of readFileSync(file, 'utf8').matchAll(IMPORT)) {
      const spec = m[1] ?? m[2] ?? m[3] ?? m[4]
      const where = `${path.relative(root, file)} imports '${spec}'`
      if (spec.startsWith('.')) {
        const target = path.resolve(path.dirname(file), spec)
        if (target !== appDir && !target.startsWith(appDir + path.sep)) {
          problems.push(`${where}, which reaches outside apps/${app}. Import shared code from @screenlink/core.`)
        }
      } else if (siblings.some((s) => spec === `@screenlink/${s}` || spec.startsWith(`@screenlink/${s}/`))) {
        const strict = ISOLATED.includes(app) ? ' couch-arena and stage-pulse must never import from each other.' : ''
        problems.push(`${where}, another app.${strict}`)
      }
    }
  }
}

/**
 * Run `tsc -b` (what `npm run typecheck` runs) from the workspace's own TypeScript, with the Node that runs
 * this hook. Kiro starts hooks with the PATH Windows gives desktop apps, which may lack npm (fnm, nvm and
 * volta add it per shell), so nothing here relies on PATH. Returns a problem, or null when the check passes.
 */
function typecheck() {
  let tsc
  try {
    const pkgPath = require.resolve('typescript/package.json', { paths: [root] })
    const bin = JSON.parse(readFileSync(pkgPath, 'utf8')).bin
    tsc = path.join(path.dirname(pkgPath), typeof bin === 'string' ? bin : bin.tsc)
  } catch {
    return 'TypeScript is not installed in this workspace. Run npm install.'
  }
  try {
    execFileSync(process.execPath, [tsc, '-b'], { cwd: root, stdio: 'pipe', encoding: 'utf8', timeout: 150_000 })
    return null
  } catch (error) {
    const output = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim().split(/\r?\n/).slice(-40).join('\n')
    // A status means tsc ran and found errors; no status means it could not run at all.
    return error.status ? `typecheck (tsc -b) failed:\n${output}` : `could not run tsc -b: ${error.message}\n${output}`.trim()
  }
}

const typeProblem = typecheck()
if (typeProblem) problems.push(typeProblem)

if (problems.length > 0) {
  process.stderr.write(`verify-skeleton-isolation found ${problems.length} problem(s):\n- ${problems.join('\n- ')}\n`)
  process.exit(1)
}
process.stderr.write('verify-skeleton-isolation: no cross-app imports, typecheck clean\n')
process.exit(0)
