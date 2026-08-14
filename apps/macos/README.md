# DeepSeek Harness macOS Shell

A macOS desktop wrapper for the DeepSeek Harness Web GUI. It is an Electron
main process that spawns the `dsh web` host on a free loopback port and loads
the GUI in a native `BrowserWindow`, so the app behaves exactly like
`dsh web` in a browser — no terminal, no `127.0.0.1:3080` tab.

```text
DeepSeek Harness.app
└── Contents/
    ├── MacOS/DeepSeek Harness          (Electron binary)
    ├── Resources/
    │   ├── app.asar                    (this shell's main process)
    │   └── dsh/closure/                (staged dsh runtime + web dist)
    └── ...
```

The host runs under Electron's own Node (`ELECTRON_RUN_AS_NODE`), so the
.app needs no system Node installation. The host is launched with
`--expose-internals`: the client-plugin HMR service requires Node internals,
whose native-addon fallback is unavailable under Electron's Node.

## How it works

| Piece | Where | Role |
|---|---|---|
| Host | `src/host.ts` | Picks a free loopback port, spawns the host bin with `--expose-internals --profile web --port <n>`, polls `/` until it serves, forwards host logs to `userData/logs/host.log`, and stops it gracefully on quit (SIGTERM → SIGKILL after 3 s). |
| Window | `src/main.ts` | Single-instance lock, standard macOS menu, 1280×800 `BrowserWindow` loading `http://127.0.0.1:<port>`. |
| Staging | `scripts/stage.ts` | `pnpm --filter @deepseek-ai/dsh deploy --prod` materializes the production dependency closure into `staging/closure`, then verifies/copies the web dist inside the deployed `dsh-web-frontend` package. |
| Packaging | `electron-builder.yml` | The shell's main process goes in `app.asar`; the staged closure is `extraResources` at `Contents/Resources/dsh`, keeping native modules on the real filesystem. |

The loopback request path is trusted by the host's browser-trust fence, so no
`--trusted-host` is needed. The project's projected Electron architecture —
loading the built dist over `file://` with fetch carried over an IPC bridge —
is future work (see `packages/host/webserver/README.md`); this shell uses the
same HTTP transport as a browser today.

## Development

```sh
pnpm install
pnpm run build          # full repo build: lib/ + apps/web dist (once)
pnpm --filter @deepseek-ai/dsh-macos run build   # compile this shell
pnpm --filter @deepseek-ai/dsh-macos run start   # electron . (dev mode)
```

Dev mode launches the repository's own `apps/cli/lib/bin.js` with
`ELECTRON_RUN_AS_NODE`, identical to the packaged path. The host needs a
model credential: set `DEEPSEEK_API_KEY` (or use the Web UI's settings).

## Packaging a release

```sh
pnpm run build          # repo artifacts (done once; rebuild after changes)
pnpm --filter @deepseek-ai/dsh-macos run dist    # build + stage + electron-builder
open apps/macos/dist/DeepSeek\ Harness-0.1.0.dmg
```

This produces an unsigned `arm64` `.dmg` at `apps/macos/dist/`. For
distribution:

1. **Sharing with friends (unsigned)** — see
   [SHARE-GUIDE.zh.md](SHARE-GUIDE.zh.md): a copy-paste message that walks
   them past Gatekeeper's one-time developer check, plus API-key setup.
2. **Icon** — replace the default Electron icon: put `icon.icns` in
   `apps/macos/build/` (electron-builder picks it up automatically).
3. **Signing & notarization (public distribution)** — remove `identity: null`
   from `electron-builder.yml`, set `mac.notarize: true`, provide
   `build/entitlements.mac.plist` (Electron arm64 needs
   `com.apple.security.cs.allow-jit`), and build with
   `APPLE_ID` + `APPLE_APP_SPECIFIC_PASSWORD` + `APPLE_TEAM_ID` (or an
   App Store Connect API key). Gatekeeper will otherwise block downloaded
   builds.

## Known Limitations and Deferred Work

- **HTTP transport, not IPC bridge** — the window loads the local host URL
  like a browser; the projected `file://` + IPC-fetch architecture is not
  implemented.
- **HMR needs `--expose-internals`** — the web profile's client-plugin HMR
  row requires Node internals; the shell passes the flag at spawn. Without
  it the host exits at load.
- **Native-module ABI** — the web profile loads no PTY plugins, so the
  staged closure's `node-pty` is never required; if a future composition
  activates one, the closure must be rebuilt for the Electron ABI
  (`@electron/rebuild`).
- **Unsigned by default** — local builds are unsigned and should be
  re-signed/notarized for distribution.
- **No auto-update** — updates ship as new `.dmg`s.
