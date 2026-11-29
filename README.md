<p align="center">
  <img src="./assets/prod/logo.svg" width="80" height="80" alt="Threadboard mark: three lane bars" />
</p>

<h1 align="center">Threadboard</h1>

<p align="center">A live board of every coding-agent thread.</p>

<p align="center">
  <a href="https://github.com/cogwal/threadboard/releases"><strong>Download</strong></a> ·
  <a href="./fork/thread-board/VISION.md">Vision</a> ·
  <a href="./fork/UPSTREAM-SYNC.md">How we follow upstream</a>
</p>

> [!IMPORTANT]
> **Threadboard is an unofficial fork based on the T3 Code source code.** It is not affiliated
> with, endorsed by or maintained by T3 Tools, Inc. Report Threadboard problems
> [here](https://github.com/cogwal/threadboard/issues), not to the T3 Code project.

<p align="center"><img src="./.github/readme/threadboard-board.png" width="100%" alt="Threadboard: every thread as a card in the Needs you, Working, Unread and Done lanes, one row per project" /></p>

Threadboard runs your coding agents and shows every thread on one board. You see what needs you, what is running and what is ready, without opening threads one by one.

## What Threadboard adds

- **The board is home.** Every thread is a card. Cards move between four lanes on their own: _Needs you_, _Working_, _Unread_ and _Done_.
- **Cards you can act on.** A card shows a short status. Approve, answer, open the pull request, settle or snooze right from the board.
- **Threads open beside the board.** A thread, a new draft or a page such as Settings opens on a stage next to the board, so the board stays in view.
- **Tools make room.** When a diff or a browser preview needs the space, the board folds into a slim strip. What needs you stays in sight.

The board is on by default. To get the classic sidebar back, turn off **Settings → Labs → Thread board**. The [vision](./fork/thread-board/VISION.md) has the plan and every decision behind it.

<p align="center"><img src="./.github/readme/threadboard-stage.png" width="100%" alt="A thread open on the stage, with the board narrowed beside it" /></p>

<p align="center"><img src="./.github/readme/threadboard-tools.png" width="100%" alt="A thread with its diff open; the board folds into a slim strip that keeps what needs you in sight" /></p>

## What it inherits from T3 Code

- **Your agents.** Claude Code, Codex, Cursor, OpenCode, Grok Build, Antigravity, Kiro, Pi, Muse Code, fx, and any [ACP](./docs/user/providers-acp.md) agent. Threadboard drives the agents you are already signed in to.
- **Git built in.** Each thread can work in its own worktree. Review the diff, then commit, push and open a pull request.
- **Remote over your own network.** Reach another machine over your local network or Tailscale. See [remote access](./docs/user/remote-access.md).

Some T3 Code features are not part of Threadboard:

- **No T3 Connect.** It is T3's hosted service. Threadboard builds leave it out.
- **No mobile app.** Threadboard ships for desktop and the locally served web app.

## Install

Download the installer for your system from the [releases page](https://github.com/cogwal/threadboard/releases): macOS (Apple Silicon or Intel), Windows, or Linux (AppImage or `.deb`). Nightly builds are marked as prereleases; until the first stable release, take the newest nightly.

The builds are not signed yet, so your system warns you the first time:

- **macOS.** Drag the app to Applications and open it once. When macOS blocks it, go to **System Settings → Privacy & Security** and click **Open Anyway**. Or run `xattr -dr com.apple.quarantine /Applications/Threadboard*.app` in Terminal.
- **Windows.** When SmartScreen says it protected your PC, click **More info**, then **Run anyway**.
- **Linux.** Make the AppImage runnable with `chmod +x Threadboard-*.AppImage`, then start it. Or install the `.deb` with `sudo apt install ./Threadboard-*.deb`.

Threadboard installs beside T3 Code under its own name and keeps its own data in `~/.threadboard`, so it never touches an existing T3 Code install. Both apps open `t3code://` links: with both installed, links open in whichever app registered last. There is no auto-update yet: download new releases yourself.

You need one agent that is installed and signed in. For example, install [Claude Code](https://claude.com/product/claude-code) and run `claude auth login`. [Provider setup](./docs/user/install.md#providers) has the steps for each agent.

## Build from source

Install [Vite+](https://viteplus.dev/guide/), then from the repository root:

```sh
vp i
vp run dev
```

Open the pairing URL the dev runner prints. The [development runbook](./docs/operations/00_development.md) covers the rest. To build an installer for your machine, run `vp run dist:desktop:dmg` (macOS), `vp run dist:desktop:win` (Windows) or `vp run dist:desktop:linux` (Linux).

Most of the code is T3 Code's, so the [docs](./docs/README.md) and the [architecture overview](./docs/internals/01_architecture.md) apply. Package names, the `t3` command and the `t3code://` link scheme keep their upstream names to keep merges cheap.

## How Threadboard follows upstream

Threadboard merges T3 Code's `main` often and keeps its own changes small, so upstream fixes reach it quickly. [fork/UPSTREAM-SYNC.md](./fork/UPSTREAM-SYNC.md) describes the procedure.

## License

The source code is licensed under the [MIT License](./LICENSE), like the T3 Code source code it is based on.

## Trademarks

T3 Code, T3 Connect and the T3 logos are trademarks of T3 Tools, Inc. The MIT license covers only the source code, not those marks. Threadboard uses its own name and mark, and mentions T3 Code only to say where its code comes from. See [TRADEMARK.md](./TRADEMARK.md) for T3 Tools' policy.
