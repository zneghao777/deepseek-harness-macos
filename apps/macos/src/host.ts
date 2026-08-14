/**
 * dsh web host lifecycle for the macOS shell: pick a free loopback port,
 * spawn the host as a child process, wait until it serves HTTP, and stop it
 * gracefully on quit.
 * @module dsh-macos/host
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { once } from 'node:events'
import { appendFile, mkdir } from 'node:fs/promises'
import { createServer } from 'node:net'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { app } from 'electron'

/** Bounded wait for the host HTTP server to answer. */
const HOST_READY_TIMEOUT_MS = 30_000
/** Poll interval while waiting for the host. */
const HOST_READY_POLL_MS = 200
/** Grace period after SIGTERM before the host is force-killed. */
const HOST_TERM_GRACE_MS = 3_000

/** A running dsh host and the loopback port it serves. */
export interface HostHandle {
  /** Loopback port the host serves on. */
  readonly port: number
  /** The spawned host process. */
  readonly child: ChildProcess
}

/** Absolute path of the host log inside the app's user-data directory. */
function logPath(): string {
  return join(app.getPath('userData'), 'logs', 'host.log')
}

/** Forward one host output stream to the console and the log file. */
function pipeStream(stream: NodeJS.ReadableStream, label: string): void {
  stream.on('data', (chunk: Buffer) => {
    const line = `[${label}] ${chunk.toString()}`
    process.stdout.write(line)
    void mkdir(join(app.getPath('userData'), 'logs'), { recursive: true })
      .then(() => appendFile(logPath(), line, 'utf8'))
      .catch((error: unknown) => console.error('dsh-macos: log write failed', error))
  })
}

/** How to launch the host binary. */
interface LaunchSpec {
  readonly exec: string
  readonly args: readonly string[]
  readonly env: NodeJS.ProcessEnv
}

/**
 * Resolve the host launch command.
 *
 * Packaged: the staged closure under `Contents/Resources/dsh/closure` runs
 * with Electron's own Node (`ELECTRON_RUN_AS_NODE`), so the .app needs no
 * separate Node installation. Development: the repository build runs the
 * same way through the Electron binary. Both modes behave identically.
 *
 * `--expose-internals` is required by the client-plugin HMR service, whose
 * Node-internals access falls back to a native addon that is not available
 * under Electron's Node.
 */
function launchSpec(): LaunchSpec {
  if (app.isPackaged) {
    const bin = join(process.resourcesPath, 'dsh', 'closure', 'node_modules', '@deepseek-ai', 'dsh', 'lib', 'bin.js')
    return {
      exec: process.execPath,
      args: ['--expose-internals', bin],
      env: { ELECTRON_RUN_AS_NODE: '1' },
    }
  }
  const bin = fileURLToPath(new URL('../../cli/lib/bin.js', import.meta.url))
  return {
    exec: process.execPath,
    args: ['--expose-internals', bin],
    env: { ELECTRON_RUN_AS_NODE: '1' },
  }
}

/** Repository root, for the development-mode working directory. */
function repoRoot(): string {
  return fileURLToPath(new URL('../../..', import.meta.url))
}

/** Ask the OS for a free loopback port and release it. */
function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const server = createServer()
    server.unref()
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => {
      const address = server.address()
      if (address === null || typeof address === 'string') {
        server.close(() => reject(new Error('dsh-macos: OS did not assign a port')))
        return
      }
      const { port } = address
      server.close(() => resolve(port))
    })
  })
}

/** Poll the host root path until it answers HTTP, or fail after the timeout. */
async function waitForHost(port: number, child: ChildProcess): Promise<void> {
  const deadline = Date.now() + HOST_READY_TIMEOUT_MS
  while (Date.now() < deadline) {
    if (child.exitCode !== null || child.signalCode !== null) {
      throw new Error(`dsh-macos: host exited before becoming ready (code=${child.exitCode ?? 'null'} signal=${child.signalCode ?? 'null'})`)
    }
    try {
      const response = await fetch(`http://127.0.0.1:${String(port)}/`)
      if (response.ok) return
    } catch {
      // Not serving yet; keep polling.
    }
    await new Promise(resolve => setTimeout(resolve, HOST_READY_POLL_MS))
  }
  throw new Error(`dsh-macos: host not ready on port ${String(port)} within ${String(HOST_READY_TIMEOUT_MS)}ms`)
}

/**
 * Spawn the dsh web host on a free loopback port and wait until it serves.
 * @returns a handle with the chosen port and the child process.
 */
export async function startHost(): Promise<HostHandle> {
  const port = await getFreePort()
  const spec = launchSpec()
  const child = spawn(spec.exec, [...spec.args, '--profile', 'web', '--host', '127.0.0.1', '--port', String(port)], {
    cwd: app.isPackaged ? undefined : repoRoot(),
    env: { ...process.env, ...spec.env },
    stdio: ['ignore', 'pipe', 'pipe'],
  })
  pipeStream(child.stdout, 'host')
  pipeStream(child.stderr, 'host')
  child.on('exit', (code, signal) => {
    console.error(`dsh-macos: host exited code=${code ?? 'null'} signal=${signal ?? 'null'}`)
  })
  await waitForHost(port, child)
  return { port, child }
}

/**
 * Terminate the host gracefully, escalating to SIGKILL after the grace
 * period so durable session state can flush.
 */
export async function stopHost(handle: HostHandle): Promise<void> {
  const { child } = handle
  if (child.exitCode !== null || child.signalCode !== null) return
  const exited = once(child, 'exit')
  child.kill('SIGTERM')
  const grace = new Promise(resolve => setTimeout(resolve, HOST_TERM_GRACE_MS))
  await Promise.race([exited, grace])
  if (child.exitCode === null && child.signalCode === null) {
    child.kill('SIGKILL')
    await once(child, 'exit')
  }
}
