# Releasing Threadboard

> Fork-only document (cogwal/threadboard).

[`fork-nightly.yml`](../.github/workflows/fork-nightly.yml) ("Threadboard release") builds the
installers, installs and launches each one on a runner of its own platform, and publishes them
to [GitHub Releases](https://github.com/cogwal/threadboard/releases). One launch check may be
missing: [Apple Silicon](#when-there-is-no-apple-silicon-runner). Upstream's `release.yml` and
`release-desktop.yml` stay as upstream has them and don't run here.

## Channels

| Channel | GitHub release           | Tag                                  | Starts from                                 |
| ------- | ------------------------ | ------------------------------------ | ------------------------------------------- |
| Nightly | prerelease               | `threadboard-nightly-<yyyymmdd>-<n>` | daily at 03:23 UTC from `main`, or by hand  |
| Stable  | release, marked _latest_ | `threadboard-v<x.y.z>`               | pushing that tag, or by hand with a version |

[`releases/latest`](https://github.com/cogwal/threadboard/releases/latest) always points at the
newest stable release. It has nothing to show until the first one is cut.

## Cut a nightly

Nothing to do: the daily run publishes one when `main` has a commit without a nightly tag. A
hand-run nightly of the same commit counts, even a single-platform one.

By hand, from `main` or any branch:

```bash
gh workflow run fork-nightly.yml --repo cogwal/threadboard --ref main -f channel=nightly
```

`-f platforms=mac|windows|linux` builds one system only. `-f ref=<branch, tag or commit>` builds
something other than the `--ref` the workflow file is read from.

## Cut a stable release

Pick the next version and either push a tag on the commit to release:

```bash
git fetch origin
git tag threadboard-v1.0.0 origin/main
git push origin threadboard-v1.0.0
```

or let the workflow create the tag:

```bash
gh workflow run fork-nightly.yml --repo cogwal/threadboard --ref main -f channel=stable -f version=1.0.0
```

A stable release always builds every platform, and refuses a version that is already released or
tagged on another commit. If the publish job doesn't succeed, check the releases page: normally
nothing was published, so re-run the run's failed jobs, or fix the problem and release again. A
pushed tag that never published can be deleted with
`git push origin :refs/tags/threadboard-v1.0.0`.

Follow a run with `gh run watch --repo cogwal/threadboard`.

## Versions

The app version keeps upstream T3 Code's `x.y.z` (from `apps/desktop/package.json`), because
client/server version checks and provider compatibility ranges read it. Threadboard's own part
goes in the pre-release suffix:

| Channel | App version                      | Example                    |
| ------- | -------------------------------- | -------------------------- |
| Nightly | `<upstream>-fork.<date>.<n>`     | `0.1.13-fork.20261128.6`   |
| Stable  | `<upstream>-threadboard.<x.y.z>` | `0.1.13-threadboard.1.0.0` |

- Within one upstream version, every stable release sorts above every nightly, and each channel
  sorts by date or by Threadboard version. A newer upstream version sorts above both.
- Neither form matches upstream's `-nightly.` or `-preview.` patterns, so the app keeps its
  regular name and icon. Tags never match `v*.*.*`, which upstream's release workflow watches.
- Threadboard versions must only go up. Nothing enforces it.

## Assets

| File                                    | For                                |
| --------------------------------------- | ---------------------------------- |
| `Threadboard-<version>-arm64.dmg`       | macOS on Apple Silicon             |
| `Threadboard-<version>-x64.dmg`         | macOS on Intel                     |
| `Threadboard-<version>-x64.exe`         | Windows x64 installer              |
| `Threadboard-<version>-x86_64.AppImage` | Linux x64, runs without installing |
| `Threadboard-<version>-amd64.deb`       | Debian and Ubuntu x64 package      |
| `SHA256SUMS`                            | Checksums of the five installers   |

macOS 13 or later. The Linux builds need glibc 2.34 or later, as the `.deb` declares.

## Verify a download

With the installer and `SHA256SUMS` in one folder:

```bash
shasum -a 256 -c SHA256SUMS --ignore-missing   # macOS
sha256sum -c SHA256SUMS --ignore-missing       # Linux
```

On Windows, compare the output of `Get-FileHash .\Threadboard-<version>-x64.exe` with the line
in `SHA256SUMS`. The checksums show that a download arrived intact. They don't prove who built
it, since they come from the same release.

## What the workflow checks

- No update feed: no `latest*.yml` beside the installers and no `app-update.yml` inside them.
- macOS, in the build job: the app, its resource monitor and its speech helper match the target
  architecture, every other Mach-O file in the app runs on it, and the ad hoc signature verifies.
- Every installer opens: [`smoke-desktop-app.ts`](../scripts/smoke-desktop-app.ts) launches the
  installed app on a seeded data folder, finds the seeded thread's card on the Thread Board, opens
  it and checks that its messages show on the stage. Apple Silicon is the one exception below.

## When there is no Apple Silicon runner

GitHub sometimes can't provide a macOS arm64 runner. After about 15 minutes it cancels the job
("The job was not acquired by Runner of type hosted"). Only the arm64 launch check,
_Verify macOS arm64_, needs such a runner, and it blocks a release only when it **fails**:

| _Verify macOS arm64_ ends | Release                                                    |
| ------------------------- | ---------------------------------------------------------- |
| success                   | published                                                  |
| failure                   | not published                                              |
| cancelled                 | published; the notes say arm64 was not launch-tested in CI |

- The publish job waits for the check. While GitHub keeps the job queued, so does the release.
  Cancelling the whole run publishes nothing.
- The run itself still ends as not successful, with a warning on the publish job.
- Any failure on a runner that did start blocks, setup steps included: re-run the failed jobs.
- To test such a release, download the `-arm64.dmg` and open it on an Apple Silicon Mac. If it
  works, you can remove that paragraph with `gh release edit`; if not, delete the release.
  Re-running the CI job changes nothing in the release: the publish job after it fails because
  the release already exists.

Every other check blocks whenever it doesn't succeed.

## macOS runners

Both DMGs are built on `macos-15-intel`, with arm64 cross-compiled, because GitHub had no Apple
Silicon runner for most attempts at 1.0.0 while Intel ones were available. The build needs
Xcode 26 for the Apple Speech helper; the workflow selects it.

`macos-15-intel` is GitHub's last Intel image. When it is retired, build both on Apple Silicon
(x64 then needs Rosetta for its compile cache) and launch-check x64 under Rosetta.

GitHub pauses scheduled workflows after 60 days without repository activity; re-enable it on the
Actions tab.

## Known limitations

- **Unsigned.** macOS blocks the first launch (System Settings → Privacy & Security → **Open
  Anyway**, or `xattr -dr com.apple.quarantine <app>`). Windows SmartScreen warns about an
  unknown publisher.
- **No auto-update.** Install newer releases by hand. Debian's `apt` treats a nightly installed
  over a stable release of the same upstream version as a downgrade: add `--allow-downgrades`.
- **Slower first start on Apple Silicon.** The arm64 app is built on Intel, which can't run it,
  so it ships without the prebuilt server compile cache. The app compiles that code on first
  start and caches it for later starts. The Windows installer ships without it too.
- **Shared `t3code://` scheme.** Threadboard installs beside T3 Code under its own names
  (Windows folder `threadboard`, package and executable `threadboard`, desktop entries
  `threadboard.desktop` and `dev.threadboard.Threadboard.desktop`), but both apps register
  `t3code://`: with both installed, links open in whichever registered last.
- **No T3 Connect.**
- **No embedded WSL runtime** in the Windows build (upstream embeds a Linux CLI archive that this
  pipeline doesn't build). The WSL backend falls back to the app's own server files and needs
  Node.js inside the distro; untested.
- **No standalone CLI** (`t3`) archives, ARM Linux or ARM Windows builds. Features that would
  download one, such as remote server updates, `t3 update` and setting up a host over SSH, refuse
  and point here instead of installing official T3 Code
  ([how](UPSTREAM-SYNC.md#cli-releases-and-downloads)).
