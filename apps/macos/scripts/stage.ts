/**
 * Stage the packaged dsh runtime for the macOS shell: deploy the
 * `@deepseek-ai/dsh` production dependency closure into `staging/closure`
 * with `pnpm deploy`, verify the dsh bin and the web-frontend dist are
 * present, and copy the built `apps/web/dist` as a fallback when the
 * deployed web-frontend package lacks it.
 *
 * Requires a prior full `pnpm run build`: the closure ships built `lib/`
 * and `dist/` artifacts, not sources.
 * @module dsh-macos/stage
 */

import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { cp, mkdir, rm, symlink } from 'node:fs/promises'
import { join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

/** The apps/macos directory. */
const APP_ROOT = fileURLToPath(new URL('..', import.meta.url))
/** The repository root. */
const REPO_ROOT = resolve(APP_ROOT, '..', '..')
/** Staged runtime root (the extraResources source). */
const STAGING = join(APP_ROOT, 'staging')
/** The deployed dependency closure. */
const CLOSURE = join(STAGING, 'closure')
/** The dsh CLI bin inside the closure. */
const DSH_BIN = join(CLOSURE, 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
/** The web-frontend package inside the closure. */
const WEB_FRONTEND_DIR = join(CLOSURE, 'node_modules', '@deepseek-ai', 'dsh-web-frontend')
/** The dist index the host resolves through package exports. */
const WEB_DIST_INDEX = join(WEB_FRONTEND_DIR, 'dist', 'index.html')
/** The dsh package directory inside the closure (added by this script). */
const DSH_PKG_DIR = join(CLOSURE, 'node_modules', '@deepseek-ai', 'dsh')
/** The repo's apps/cli package (source of the dsh bin). */
const DSH_SOURCE_DIR = join(REPO_ROOT, 'apps', 'cli')
/** The dsh package's shipped agent-preset root (must exist in the closure). */
const DSH_PRESETS_DIR = join(DSH_PKG_DIR, 'config', 'agent-presets')
/** The closure's @deepseek-ai scope directory. */
const CLOSURE_SCOPE = join(CLOSURE, 'node_modules', '@deepseek-ai')

/**
 * Map every workspace package name to its source directory. `pnpm deploy`
 * materializes the dependency graph but skips some workspace members (the
 * `link:` overrides and several vendored plugins), so this script re-links or
 * copies any missing member into the closure.
 * @returns package name → source directory.
 */
function workspacePackageMap(): Map<string, string> {
  const map = new Map<string, string>()
  const candidates: string[] = []
  for (const group of readdirSync(join(REPO_ROOT, 'packages'))) {
    const groupDir = join(REPO_ROOT, 'packages', group)
    if (!statSync(groupDir).isDirectory()) continue
    for (const pkg of readdirSync(groupDir)) {
      const pkgDir = join(groupDir, pkg)
      if (existsSync(join(pkgDir, 'package.json'))) candidates.push(pkgDir)
    }
  }
  for (const dir of readdirSync(join(REPO_ROOT, 'vendor'))) {
    const vendorDir = join(REPO_ROOT, 'vendor', dir)
    if (existsSync(join(vendorDir, 'package.json'))) candidates.push(vendorDir)
  }
  if (existsSync(join(DSH_SOURCE_DIR, 'package.json'))) candidates.push(DSH_SOURCE_DIR)
  for (const dir of candidates) {
    const manifest = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) as { name?: unknown }
    if (typeof manifest.name === 'string' && manifest.name.startsWith('@deepseek-ai/')) {
      map.set(manifest.name, dir)
    }
  }
  return map
}

/**
 * Find a deployed virtual-store copy of a workspace package. `pnpm deploy`
 * keeps every dependency under `.pnpm/<encoded>@.../node_modules/`; a package
 * with a virtual copy keeps all its dependency symlinks there, so linking the
 * top-level name to it preserves dependency resolution.
 * @param name - package name such as `@deepseek-ai/dsh-typert-registry`.
 * @returns the absolute virtual-store package directory, or null.
 */
function findVirtualCopy(name: string): string | null {
  // pnpm encodes scoped names as `@scope+pkg` (leading @ kept) in .pnpm.
  const encoded = name.startsWith('@') ? `@${name.slice(1).replaceAll('/', '+')}` : name.replaceAll('/', '+')
  const pnpmRoot = join(CLOSURE, 'node_modules', '.pnpm')
  for (const entry of readdirSync(pnpmRoot)) {
    if (!entry.startsWith(`${encoded}@`)) continue
    const candidate = join(pnpmRoot, entry, 'node_modules', ...name.split('/'))
    if (existsSync(candidate)) return candidate
  }
  return null
}

/** Make the top-level `@deepseek-ai/<name>` entry resolve, reusing a deployed virtual copy when possible. */
async function ensureWorkspacePackage(name: string): Promise<void> {
  const shortName = name.slice('@deepseek-ai/'.length)
  const topLevel = join(CLOSURE_SCOPE, shortName)
  if (existsSync(topLevel)) return
  const virtual = findVirtualCopy(name)
  if (virtual !== null) {
    await symlink(relative(CLOSURE_SCOPE, virtual), topLevel)
    return
  }
  const sourceDir = workspacePackageMap().get(name)
  if (sourceDir === undefined) throw new Error(`dsh-macos: no workspace source for ${name}`)
  await cp(sourceDir, topLevel, {
    recursive: true,
    filter: (source) => {
      const relative = source.slice(sourceDir.length)
      return relative === '' || relative === '/package.json' || relative.startsWith('/lib')
    },
  })
}

/** Re-link or copy every workspace package missing from the closure. */
async function ensureWorkspacePackages(): Promise<void> {
  for (const name of workspacePackageMap().keys()) {
    if (name === '@deepseek-ai/dsh') continue // handled by ensureDshBin
    await ensureWorkspacePackage(name)
  }
}

/** Deploy the @deepseek-ai/dsh production closure with pnpm deploy. */
function deployClosure(): void {
  const result = spawnSync('corepack', ['pnpm', '--filter', '@deepseek-ai/dsh', 'deploy', '--prod', '--legacy', CLOSURE], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  })
  if (result.status !== 0) {
    throw new Error(`dsh-macos: pnpm deploy failed (status=${result.status ?? 'null'})`)
  }
}

/**
 * `pnpm deploy` materializes the deployed package's dependencies but not the
 * deployed package itself, so copy the dsh app (bin, config, manifest) into
 * the closure under its package name. The shipped agent presets live under
 * `config/`, so both the bin and the preset root are verified here — the
 * generic workspace filler must not pre-empt this copy with its narrower
 * `lib`-only filter.
 */
async function ensureDshBin(): Promise<void> {
  const needsBin = !existsSync(DSH_BIN)
  const needsPresets = !existsSync(DSH_PRESETS_DIR)
  if (needsBin || needsPresets) {
    await cp(DSH_SOURCE_DIR, DSH_PKG_DIR, {
      recursive: true,
      filter: (source) => {
        const relative = source.slice(DSH_SOURCE_DIR.length)
        return relative === '' || relative.startsWith('/lib') || relative.startsWith('/config') || relative === '/package.json'
      },
    })
  }
  if (!existsSync(DSH_BIN)) {
    throw new Error(`dsh-macos: dsh bin missing after deploy: ${DSH_BIN}`)
  }
  if (!existsSync(join(DSH_PRESETS_DIR, 'standard', 'preset.yml'))) {
    throw new Error(`dsh-macos: shipped agent preset missing after deploy: ${DSH_PRESETS_DIR}`)
  }
}

/** Ensure the web-frontend dist sits inside the closure. */
async function ensureWebDist(): Promise<void> {
  if (existsSync(WEB_DIST_INDEX)) return
  const webDist = join(REPO_ROOT, 'apps', 'web', 'dist')
  if (!existsSync(join(webDist, 'index.html'))) {
    throw new Error('dsh-macos: apps/web/dist is missing; run `pnpm run build:web` first')
  }
  await cp(webDist, join(WEB_FRONTEND_DIR, 'dist'), { recursive: true })
  console.log('dsh-macos: copied apps/web/dist into the deployed web-frontend package')
}

async function main(): Promise<void> {
  await rm(STAGING, { recursive: true, force: true })
  await mkdir(STAGING, { recursive: true })
  deployClosure()
  await ensureWorkspacePackages()
  await ensureDshBin()
  await ensureWebDist()
  console.log(`dsh-macos: staged dsh runtime at ${STAGING}`)
}

await main()
