/**
 * DeepSeek Harness macOS shell (Electron).
 *
 * The main process spawns the dsh web host on a free loopback port and loads
 * the Web GUI in a native BrowserWindow, so the desktop app behaves exactly
 * like `dsh web` in a browser. The project's projected Electron architecture
 * — loading the built dist over `file://` with fetch carried over an IPC
 * bridge — remains future work (see packages/host/webserver/README.md); this
 * shell uses the same HTTP transport as a browser today.
 * @module dsh-macos/main
 */

import { app, BrowserWindow, dialog, Menu, type MenuItemConstructorOptions } from 'electron'
import { startHost, stopHost, type HostHandle } from './host.ts'

let mainWindow: BrowserWindow | null = null
let host: HostHandle | null = null
let quitting = false

/** Install the standard macOS application menu. */
function installMenu(): void {
  const template: MenuItemConstructorOptions[] = [
    ...(process.platform === 'darwin'
      ? [{
        label: app.name,
        submenu: [
          { role: 'about' },
          { type: 'separator' },
          { role: 'services' },
          { type: 'separator' },
          { role: 'hide' },
          { role: 'hideOthers' },
          { role: 'unhide' },
          { type: 'separator' },
          { role: 'quit' },
        ],
      }] as MenuItemConstructorOptions[]
      : []),
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [
        { role: 'minimize' },
        { role: 'zoom' },
        { role: 'front' },
      ],
    },
  ]
  Menu.setApplicationMenu(Menu.buildFromTemplate(template))
}

/** Create the main window pointing at the local host. */
function createWindow(port: number): BrowserWindow {
  const window = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'DeepSeek Harness',
    backgroundColor: '#ffffff',
    webPreferences: {
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
    },
  })
  mainWindow = window
  void window.loadURL(`http://127.0.0.1:${String(port)}`)
  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
  })
  return window
}

/** Start the host, open the window, and arm the macOS re-activate handler. */
async function bootstrap(): Promise<void> {
  installMenu()
  host = await startHost()
  createWindow(host.port)
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && host !== null) {
      createWindow(host.port)
    }
  })
}

// Single-instance: a second launch focuses the existing window instead of
// starting a second host process on another port.
const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow !== null) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.focus()
    }
  })
  void app.whenReady().then(bootstrap).catch((error: unknown) => {
    dialog.showErrorBox('DeepSeek Harness failed to start', error instanceof Error ? error.message : String(error))
    app.exit(1)
  })
}

// This shell has no window-less purpose; quitting stops the host process too.
app.on('window-all-closed', () => {
  app.quit()
})

// Graceful shutdown: stop the host first so durable session state flushes.
app.on('before-quit', (event) => {
  if (quitting || host === null) return
  event.preventDefault()
  quitting = true
  void stopHost(host)
    .then(() => app.exit(0))
    .catch((error: unknown) => {
      console.error('dsh-macos: host shutdown failed', error)
      app.exit(1)
    })
})
