<br />
<div align="center">
  <a href="https://github.com/franciscoBSalgueiro/en-croissant">
    <img width="115" height="115" src="https://github.com/franciscoBSalgueiro/en-croissant/blob/master/src-tauri/icons/icon.png" alt="Logo">
  </a>

<h3 align="center">En Croissant</h3>

  <p align="center">
    The Ultimate Chess Toolkit
    <br />
    <a href="https://www.encroissant.org"><strong>encroissant.org</strong></a>
    <br />
    <br />
    <a href="https://discord.gg/tdYzfDbSSW">Discord Server</a>
    ·
    <a href="https://www.encroissant.org/download">Download</a>
    .
    <a href="https://www.encroissant.org/docs">Explore the docs</a>
  </p>
</div>

En-Croissant is an open-source, cross-platform chess GUI that aims to be powerful, customizable and easy to use.

## Features

- Store and analyze your games from [lichess.org](https://lichess.org) and [chess.com](https://chess.com)
- Multi-engine analysis. Supports all UCI engines
- Prepare a repertoire and train it with spaced repetition
- Simple engine and database installation and management
- Create, manage and search databases containing millions of games with advanced filtering and fast position search

![Stockfish, Leela Chess Zero, and Komodo analyzing the same position in En Croissant](https://raw.githubusercontent.com/franciscoBSalgueiro/encroisssant-site/master/public/showcase.webp)

## Building from source

Refer to the [Tauri documentation](https://tauri.app/start/prerequisites/) for the requirements on your platform.

En-Croissant uses pnpm as the package manager for dependencies. Refer to the [pnpm install instructions](https://pnpm.io/installation) for how to install it on your platform.

```bash
git clone https://github.com/franciscoBSalgueiro/en-croissant
cd en-croissant
pnpm install
pnpm build
```

The built app can be found at `src-tauri/target/release`

## Linux window placement

On a Wayland desktop, launch with `--x11` to use XWayland and allow restoration of
the saved window position and size:

```bash
./en-croissant.AppImage --x11
```

This requires XWayland to be available. Close any running En Croissant instance
before changing the display backend. The flag can also be added to your desktop
launcher's command, and accepts a PGN file, for example
`./en-croissant.AppImage --x11 "my game.pgn"`.

Without this flag, the desktop's default display backend is used. The flag
overrides `GDK_BACKEND` for that launch. Native Wayland leaves window positioning
to the compositor, so reopening at an exact saved screen position is not guaranteed.

## Donate

If you wish to support the development of this GUI, you can do so [here](https://encroissant.org/support). All donations are greatly appreciated!

## Contributing

For contributing to this project please refer to the [Contributing guide](./CONTRIBUTING.md).

## License

This software is licensed under GPL-3.0 License.
Some bundled chess piece sets are distributed under separate licenses.
