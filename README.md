# DeepSeek Harness

English | [中文](README.zh.md)

> **Community fork** — not an official DeepSeek release. This repository adds a native
> **macOS desktop app** on top of upstream
> [deepseek-ai/deepseek-harness](https://github.com/deepseek-ai/deepseek-harness).

## What's new in this fork: the macOS app

This fork packages the DeepSeek Harness Web GUI as a native macOS application
([`apps/macos/`](apps/macos/README.md)): an Electron shell that spawns the `dsh web`
host on a free loopback port and loads the interface in its own window. No terminal, no
browser tab, and no system Node installation — the app ships the runtime it needs.

- [macOS shell](apps/macos/README.md) — architecture, development workflow, packaging
- [分享指南](apps/macos/SHARE-GUIDE.zh.md) — how to share the unsigned build with friends

## Upstream project

DeepSeek Harness (`dsh`) is an open-source agent harness developed by [DeepSeek AI](https://deepseek.com).

It uses an architecture where **everything is a plugin**, and is powered by [Cordis](https://github.com/cordiverse/cordis), whose design is described in [_A Programming Paradigm for Spatiotemporal Composability_](https://github.com/cordiverse/paper).

## Developer preview

DeepSeek Harness is currently in _developer preview_ and is iterating rapidly. **THERE WILL BE COMPATIBILITY-BREAKING CHANGES.**

## Run

### Run from `npm`

Install `Node.js`, then run:

```sh
npx @deepseek-ai/dsh web
```

The command starts the Web UI, served at `http://127.0.0.1:3080` by default. See [Web UI guide](docs/user/guide/index.md).

### Run from source

To run from a repository checkout:

```sh
git clone https://github.com/deepseek-ai/deepseek-harness.git
cd deepseek-harness
pnpm install
pnpm run build
pnpm dsh web
```

## Community and support

- Feel free to submit feedback or bug reports through [GitHub Discussions](https://github.com/deepseek-ai/deepseek-harness/discussions).
- Add the [`dsh-plugin`](https://github.com/topics/dsh-plugin) topic to your plugin repository for discoverability.
- Join <a href="https://discord.gg/Ycq5dCaS4">DeepSeek Harness Discord community</a>.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Development

Start with the [development guide](docs/development.md) and [architecture documentation](docs/architecture.md).

For agents, follow [AGENTS.md](AGENTS.md).

## License

[MIT](LICENSE)

Third-party dependencies and their licenses are disclosed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
