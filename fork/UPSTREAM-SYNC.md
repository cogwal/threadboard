# Syncing upstream

> Fork-only (cogwal/threadboard). How to merge pingdotgg/t3code into the fork, and how to write
> fork code so that stays cheap.

Upstream lands many commits a day, so sync often: a small merge has small conflicts.

- `origin` is the fork. `upstream` is pingdotgg/t3code, fetch only (push URL `DISABLED`).
- **Merge, never rebase** the fork's `main`, and merge sync PRs with a **merge commit**. A squash
  or rebase drops upstream's commits from the ancestry, and every conflict returns next time.
- Never write `pingdotgg/t3code#123` or an upstream issue or commit URL in a fork PR, issue or
  commit message: GitHub shows a backlink upstream. A bare `#123` links to the fork's own number,
  so describe upstream changes in words.

## Check

```sh
fork/scripts/upstream-merge-check.sh              # conflicts of origin/main + upstream/main
fork/scripts/upstream-merge-check.sh --ours HEAD  # would this branch conflict?
fork/scripts/upstream-merge-check.sh --footprint  # upstream files the fork changes, with churn
```

It fetches, merges in a temporary worktree beside the checkout, and groups conflicts under the
headings below. Exit status: 0 clean, 1 conflicts, 2 the check failed.
[Fork upstream check](../.github/workflows/fork-upstream-check.yml) runs it daily and keeps one
issue labelled `upstream-sync` open while the merge conflicts.

## Procedure

Use your own worktree; other sessions share the main checkout.

```sh
git fetch origin && git fetch upstream
git worktree add ../threadboard-sync -b sync/upstream-$(date +%F) origin/main
cd ../threadboard-sync
git merge upstream/main
# take upstream's pnpm-lock.yaml if it conflicts, then:
vp i                             # the recipes below need the installed tools
# resolve each group below, then:
vp run check                     # format, lint, types; board adaptations belong in the merge commit
git diff --check HEAD -- . ':!patches'   # no conflict markers left
git commit                       # "Merge upstream/main into the fork (<date>)"
```

- Already in a fresh worktree of your own (T3 Code made one)? Skip `worktree add` and run
  `git checkout -B sync/upstream-$(date +%F) origin/main` there.
- No global `vp`? In place of `vp i`, run `npx --yes pnpm@<version> install --frozen-lockfile`
  with the version in `package.json`'s `packageManager`, then
  `export PATH="$PWD/node_modules/.bin:$PATH"` in each shell.
- `patches/` is excluded from the marker check: upstream's patch files have trailing whitespace.

Say in the commit message what conflicted, how you resolved it, and what the board needed.
Then [verify](#verify) and [open the PR](#open-the-pr).

## Conflict recipes

"Ours" is the fork, "theirs" is upstream. While merging, this shows what the fork did to a file:

```sh
git diff $(git merge-base HEAD MERGE_HEAD) HEAD -- <file>
```

Never resolve a whole merge with `-X ours` or `-X theirs`.

### Translation catalogs

`apps/*/src/i18n/translations/*.json`. Both sides only add keys (a hash of the English text),
so merge by key:

```sh
node fork/scripts/merge-i18n-catalogs.ts
vp fmt apps/web/src/i18n/translations     # and any other app it listed
git add apps/*/src/i18n/translations
vp run i18n:check
```

It keeps upstream's key order with the fork's keys at the end; upstream wins when both changed a
key. **Don't run `vp run i18n:generate` unless `i18n:check` fails:** it moves hundreds of
upstream lines. If you must, restore the order afterwards:

```sh
node fork/scripts/merge-i18n-catalogs.ts --keep-order upstream/main
vp fmt apps/web/src/i18n/translations
```

A language upstream added has the fork's strings in English until someone translates them (find
the fork's keys with `git diff upstream/main -- <app>/src/i18n/translations/de.json`).
`apps/marketing/src/i18n` is TypeScript: keep both sides' entries by hand.

### Board toggle branches

`__root.tsx`, `_chat*.tsx`, `localApi.ts`, `smoke-desktop-app.ts`, `scenarios/t3.ts`. Take
**upstream's** structure, then re-apply the fork's small branches (`// Fork:` comments,
`threadBoardEnabled`). With the toggle off, the result must behave exactly like upstream. If
upstream moved the code, move the branch with it; if upstream now does the job itself, drop ours.

The board is on by default:

- `localApi.ts` reads saved client settings through
  [`withThreadBoardDefault`](../apps/web/src/forkThreadBoardDefault.ts). The schema's default
  stays `false`, so upstream tests that set their own settings still get upstream's UI.
- `scripts/smoke-desktop-app.ts` opens the seeded thread from its board card.
- `scripts/scenarios/t3.ts` starts scenarios with the board off, because they drive the sidebar.

With the toggle on, `_chat.tsx` hands its untouched `ChatRouteLayout` to
[`ThreadBoardFrame`](../apps/web/src/components/board/ThreadBoardFrame.tsx), which puts the board
beside it. Upstream's changes to that layout need no porting; if upstream renames the route's
`component` or the layout, move the frame with it.

### Additive entries

`settings.ts` (contracts), `settingsSearch.ts`, `LabsSettingsPanel.tsx`, `CommandPalette.tsx`,
`no-untranslated-copy.ts`. Keep both sides. A client setting needs its line in both
`ClientSettingsSchema` and `ClientSettingsPatch`.

### Privacy and reporting

Nothing goes to T3: **keep the fork's value**, inside upstream's surrounding code.

- `AnalyticsService.ts` (and its test with a configured endpoint) defaults the ingest key and host to empty. Never take upstream's values.
- The server advertises `agentFeedback: false` and switches a saved opt-in off at startup.
- Triage prompts go through `forkTriagePlaybook`; the repository and the suggested command are the
  fork's. `.github/triage/PLAYBOOK.md` stays upstream's.
- SSH launches set `T3CODE_TELEMETRY_ENABLED=false`.
- Notices about usage data stay hidden behind `FORK_COLLECTS_USAGE_DATA`.
- Issue templates, the PR template, both `SECURITY.md` files and the top note of
  `CONTRIBUTING.md` keep the fork's text.

The `fork*.test.ts` files check most of this, and `check:changed` runs them. A **new** upstream
way to send data or file reports merges cleanly: read what upstream added under
`apps/server/src/{telemetry,feedback,triage}`.

### CLI releases and downloads

Threadboard publishes no `t3` CLI, so nothing downloads or offers one: upstream's releases are
official T3 Code. One switch, `FORK_PUBLISHES_CLI` in `packages/shared/src/forkCli.ts`. **Keep the
fork's branch**, inside upstream's surrounding code. A release source someone configures
(`T3CODE_RELEASE_BASE_URL`, a policy update mirror) still works.

- The server refuses remote updates and `t3 update` (`apps/server/src/cloud/forkCliSource.ts`), and
  installs a background service only from a runtime already on disk.
- SSH launches use a `t3` the host already has, and otherwise say why
  (`apps/desktop/src/ssh/forkSshCliRunner.ts`; `tunnel.ts` also groups under privacy).
- Apps replace update buttons and install commands with a link to the fork's releases
  (`apps/web/src/components/forkCliNotices.tsx`, `apps/mobile/.../ForkNoCliSection.tsx`).

A **new** upstream way to download or suggest `t3` merges cleanly. Search what upstream added for
callers of `ensurePinnedRuntimeInstalled`, `useServerUpdate`, `findEnvironmentUpdate`, and for
`npx t3` and `t3.codes/install`.

### Branding and desktop identity

Keep the **fork's value** of every name, app ID, data directory, color and wordmark path, inside
**upstream's** surrounding code. In tests, take upstream's new cases and put the fork's values in.
The fork's identity is in the [decision log](thread-board/VISION.md#decision-log). After
resolving, `git diff upstream/main -- apps/desktop/src scripts/build-desktop-artifact.ts` should
show only changes the fork meant to make: identity, `m()` branding and its catalog strings, and
the [CLI download](#cli-releases-and-downloads) branches, with their tests.

UI copy that says "T3 Code" stays as upstream wrote it, in source and in the catalogs: the web
app's `gt-react` imports resolve to `apps/web/src/i18n/forkBrand.ts` (wired in
`apps/web/vite/forkBrand.ts`) and the desktop `m()` brands its output, so new upstream strings
render "Threadboard" in every language with no edit. Both brand only the message template, never
a variable's value (`packages/shared/src/forkBrand.ts`). The web shim wraps what GT hands back
(`useGT`, `useMessages`, `getGT`, `getMessages`, `mSource`, `T`) and brands catalogs in
`initializeGT`; if a GT upgrade renames one of those, `forkBrand.browser.test.tsx` fails. A
production build compiles `` gt`…` `` into `gt({ $_hash, $_tree }, values)`, which the test also
covers. Hard-coded English outside i18n (server
pages and their `*.html` templates, labels, error strings) does not pass through it; rename those
by hand, with a `// Fork:` comment where the file allows one, when they show up in a surface users
see.

### Icons and brand art

Binary files and the mark's vector sources: **keep ours**.

```sh
git checkout --ours -- <paths> && git add <paths>
git rm <paths>                 # "fork deleted": the fork removed it, keep it removed
```

`scripts/export-android-icons.ts` is mostly the fork's: keep ours and port upstream's change by
hand. New upstream art arrives without a conflict and carries T3 branding; check
`git diff --stat --diff-filter=A HEAD...upstream/main -- assets 'apps/*/assets' apps/web/public`.

### Generated files

Take upstream's, then regenerate; never edit by hand.

- `pnpm-lock.yaml`: `git checkout --theirs pnpm-lock.yaml && vp i`
- `routeTree.gen.ts`: `git checkout --theirs <file>`, then `vp run --filter @t3tools/web build`
  adds the fork's routes back.
- `*.graphql.ts`: take upstream's.

### Docs

`AGENTS.md`: upstream's text plus the fork note at the top. `README.md` and `assets/README.md`:
keep the fork's account of the fork, take upstream changes that are still true here.

### CI

The fork only adds `fork-*.yml`, so take upstream's version of everything else (templates and
`SECURITY.md` are under [Privacy and reporting](#privacy-and-reporting)). A new upstream
workflow can start running here: unless it is guarded to `pingdotgg/t3code`, check what it does
and `gh workflow disable <name> --repo cogwal/threadboard` if it should not.

### No recipe

The fork was not expected to change this file. Find out why it did (`git log origin/main -- <file>`),
take upstream's version, re-apply the smallest change, and add the file to
[the list](#upstream-files-the-fork-changes).

## Verify

A merge without conflicts can still break the board. Read the two lists the check prints:
files **changed on both sides**, and upstream changes to **code the board builds on** (for example,
a new thread status upstream must get a lane here). The watch list is in the script; a list with
nothing in it is not printed. After the merge commit, this names the text files where the fork's
change is no longer what it was, such as one resolved by hand. Read each:

```sh
merge=HEAD                       # the merge commit
base=$(git merge-base "$merge^1" "$merge^2")
delta() { git diff "$1" "$2" -- "$3" | grep '^[+-]' | grep -vE '^(\+\+\+|---) '; }
git diff --name-only --no-renames "$base" "$merge^1" -- . ':!*/i18n/translations/*' |
  while read -r f; do
    [ "$(delta "$base" "$merge^1" "$f")" = "$(delta "$merge^2" "$merge" "$f")" ] || echo "differs: $f"
  done
```

CI does not run on the fork (upstream's workflows ask for runners only upstream has, so checks
stay queued). **These local checks are the gate:**

```sh
vp run check:changed upstream/main    # after the merge commit: lint, typecheck, tests of the fork's delta
vp run i18n:check
vp test run apps/web/src/components/board
vp run build:desktop                  # desktop smoke build
node apps/desktop/scripts/verify-preload-bundle.mjs
```

Pass `upstream/main` to `check:changed`: it then checks what the fork changes, including every
package that depends on it. If its `format` step names files the sync changed, `vp fmt` them.
Then open the app once with the Thread Board toggle on and once off; if you can't, say so in the
PR.

**A failure that `origin/main` also has is not the sync's**, including `format` and `lint` in the
fork's own files. Reproduce it on `origin/main` in a second worktree
(`git worktree add --detach ../threadboard-baseline origin/main`, `vp i` there), name it in the PR
and leave the fix to its own PR: an open PR may own the file. Expect some on macOS, where a few
upstream and fork tests assume Linux file systems or tools.

The launch test (`scripts/smoke-desktop-app.ts`) uses the real Electron profile on macOS: don't
run it on a machine where Threadboard is in use.

## Open the PR

```sh
git push -u origin HEAD
gh pr create --repo cogwal/threadboard --base main --title "chore: merge upstream/main (<date>)" \
  --body-file <file>
gh pr merge <number> --repo cogwal/threadboard --merge     # never --squash or --rebase
```

Say in the body that it must be merged with a merge commit. Always pass `--repo`, and don't use
T3's `pull_request_create` tool: it targets upstream. Remove the worktrees you added afterwards.

If `origin/main` moved meanwhile, merge it into the sync branch and run the checks again. In that
merge "theirs" is the fork's `main`, so the catalog script puts its key order first: if the script
had conflicts to resolve, follow it with
`node fork/scripts/merge-i18n-catalogs.ts --keep-order <upstream commit you merged>`.

## Rules for fork changes

1. **Fork code lives in fork-only paths:** `apps/web/src/components/board/`, `fork/`,
   `.github/workflows/fork-*.yml`, new route files. A new file never conflicts.
2. **One small branch per upstream touch**, marked `// Fork: <why>`, behind the toggle. Prefer an
   early return or a one-line slot that renders a fork component. Wrapping upstream JSX
   re-indents it, and every upstream edit inside then conflicts.
3. **Read, don't edit.** Import upstream stores, hooks and selectors from fork files instead of
   threading props through upstream components. Stay out of the busiest files (`ChatView.tsx`,
   `ChatComposer.tsx`, `Sidebar.tsx`, `orchestrationV2.ts`) if any other seam exists.
4. **Never reformat, reorder, move or rename** upstream files or symbols, and no drive-by fixes.
5. **Add, don't change.** New settings keys and list entries go beside a related stable entry, not
   at the end of a list upstream appends to. Never reword an upstream string; add a new one.
6. **i18n:** after `vp run i18n:generate`, run
   `node fork/scripts/merge-i18n-catalogs.ts --keep-order origin/main`, translate the new keys, and
   `vp fmt`.
7. Leave upstream workflows, upstream docs and dependencies alone; each is recurring conflicts.
8. **New tests use no mocks.** Upstream bans `vi.mock` and `Layer.mock`; the fork's older tests carry
   a file-level `oxlint-disable`. Don't add it to new ones.
9. Before opening a PR that touches upstream files, run the check with `--ours HEAD`, and keep the
   list below current.

## Upstream files the fork changes

Source files only, under `apps/web/src/` unless rooted; `--footprint` prints the live list with
assets and churn. Add a line when you add a touch, remove it when the touch goes.

- `routes/__root.tsx`: no thread-list sidebar while the board is on, no startup jump to a thread
- `routes/_chat.tsx`: the route's `component` wraps `ChatRouteLayout` in `ThreadBoardFrame`
- `routes/_chat.index.tsx`: `/` leaves the window to the board instead of starting a draft
- `routeTree.gen.ts`: generated `/board` route
- `components/sidebar/SidebarChrome.tsx`, `components/ui/standalone-page.tsx`: wordmark
- `components/T3Wordmark.tsx`, `branding.ts`: mark, name and download link
- `branding.logic.ts`: no "(Beta)" after the name
- `components/ui/button.tsx`: the `picker` tone keeps a dotted underline, so the draft's project
  name reads as a picker
- `components/chat/DraftHeroHeadline.tsx`: with the board on, "Add project" leads the project picker
- `components/chat/DraftHeroProjectHeading.tsx`: "What should we build in …?" stays one line
  whenever it fits, not only on `lg` windows
- `apps/web/vite.config.ts`: brand plugin and page title (the plugin and the shim it points at,
  `apps/web/vite/forkBrand.ts` and `i18n/forkBrand.ts`, are fork-only)
- `packages/client-runtime/src/githubStarPrompt.ts`, `packages/shared/src/cliRelease.ts` (the
  desktop download page), `lib/bootError.ts`, `components/desktopUpdate.logic.ts`,
  `packages/client-runtime/src/newProvider.ts`, `components/workflows/WorkflowInbox.tsx`:
  links to the fork's repository, and the name on the boot error page
- `components/chat/TimelineAssistantRows.tsx`, `components/chat/turnDetailAnnouncement.ts`,
  `components/sidebar/UpdateEverythingDialog.tsx`, `components/settings/IntegrationsSettings.tsx`,
  `components/settings/ThemePreviewCircles.tsx`, `components/mcp/mcpApps.ts`,
  `components/mcp/UseInAnotherAppDialog.tsx`, `connection/clientMetadata.ts`,
  `desktopAppActivation.ts`, and the tests that assert them: product name outside i18n
- `packages/client-runtime/src/state/peerPairingCode.ts`: link pairing-code label
- `packages/shared/src/codexAuthCallback.ts`: callback page name (`forkBrand.ts` there is fork-only;
  its export entry is in `packages/shared/package.json`)
- `components/CommandPalette.tsx`: "Open board" action
- `components/settings/LabsSettingsPanel.tsx`: Thread Board toggle; the guest links row only in
  builds with T3 Connect
- `localApi.ts`: the board is on unless turned off (`forkThreadBoardDefault.ts` is fork-only)
- `scripts/smoke-desktop-app.ts`: the launch check opens the thread from the board
- `scripts/scenarios/t3.ts`: scenarios start with the board off
- `components/settings/settingsSearch.ts`: search entry for the toggle; guest links only with T3
  Connect
- `appInit.tsx`: exports `startDocumentTitle` for the board's window title test
- `i18n/translations/*.json`: fork strings
- `packages/contracts/src/settings.ts`: `threadBoardEnabled`, `threadBoardChosen`
- `oxlint-plugin-t3code/rules/no-untranslated-copy.ts`: "Threadboard" is a proper noun
- `apps/server/src/telemetry/AnalyticsService.ts`: no default ingest key or host
- `apps/server/src/environment/ServerEnvironment.ts`, `serverRuntimeStartup.ts`: agent feedback off
- `apps/server/src/triage/triagePrompt.ts`, `TriageService.ts`: triage goes to the fork
- `hooks/useStartTriage.ts`, `lib/bootError.ts` and its test,
  `apps/mobile/src/features/triage/useStartTriage.ts`: no `npx t3`
- `components/onboarding/WelcomePage.tsx`, `components/settings/SettingsPanels.tsx`,
  `components/settings/settingsSearch.ts`: no usage-data notices
- `connection/platform.ts`: no analytics device id
- `packages/ssh/src/tunnel.ts`: remote servers run with telemetry off
- `packages/ssh/src/tunnel.ts`, `apps/desktop/src/ssh/DesktopSshEnvironment.ts`: no SSH download
- `apps/server/src/preview/ServerBrowserStream.ts` and its test: the browser setup command
  without `npx`
- `apps/server/src/cloud/selfUpdate.ts`, `bootService.ts`, `pinnedRuntime.ts`, `cli/update.ts`:
  no release download without a configured source
- `apps/server/src/cloud/servicePreflight.ts` and its test, `cli/install.ts`, `cli/pair.ts` and its
  test, `apps/desktop/src/backend/DesktopHomeOwner.ts`, `wsl/DesktopWslBackend.ts`,
  `packages/client-runtime/src/preview/serverBrowserStream.ts`: no official install or `npx t3` hints
- `components/ServerUpdateAction.tsx` and its browser test, `components/InstallT3Commands.tsx`,
  `components/sidebar/useUpdateEverything.ts`, `components/settings/SettingsPanels.tsx`: no server
  updates, install scripts, update tracks or npm release lookup
- `apps/mobile/src/features/settings/OutdatedServerUpdateSection.tsx`,
  `SettingsEnvironmentDetailRouteScreen.tsx`: no release check
- `packages/shared/package.json`: export for the fork's CLI switch
- `docs/user/updating.md`, `background-service.md`, `install.md`, `cli.md`, `remote-access.md`,
  `docs/internals/07_server-updates.md`: fork note
- `apps/desktop/src/i18n/translations/*.json`, `apps/mobile/src/i18n/translations/*.json`: fork
  strings
- `.github/ISSUE_TEMPLATE/*`, `.github/pull_request_template.md`, `.github/SECURITY.md`,
  `SECURITY.md`, `CONTRIBUTING.md`: point at the fork
- `docs/user/telemetry.md`, `docs/user/faq.md`, `docs/internals/08_product-analytics.md`: fork note
- `docs/user/thread-sidebar.md`: fork note, the board is home instead of the sidebar
- `apps/web/index.html`, `apps/web/public/*`: title, manifest, icons
- `apps/desktop/package.json`: product name, without "(Beta)"
- `apps/desktop/src/app/DesktopAppIdentity.ts`, `DesktopEnvironment.ts`, `DesktopStatePaths.ts`,
  `DesktopUserData.ts` and their tests: name, app ID, data directories
- `apps/desktop/src/app/DesktopEarlyElectronStartup.ts`, `gnome-extension/captureService.js`,
  `gnome-extension/metadata.json`, and the Linux URL handler and pre-ready tests: Linux desktop
  entry `dev.threadboard.Threadboard`, and the SnapShots extension accepting its D-Bus name
- `apps/desktop/src/i18n/messages.ts` (and its fork-only test): brands `m()` output
- `apps/desktop/src/app/DesktopStartupRecovery.ts`, `backend/DesktopLocalEnvironmentAuth.ts`,
  `permissions/MacPermissionHelper.ts`, `permissions/macPermissionHelper.html`,
  `snapShot/KdeSnapShot.ts`, `preview/BrowserSession.test.ts`:
  releases link and product name
- `scripts/prepare-server-compile-cache.cjs`: a 10-minute timeout when the x64 macOS app runs under
  Rosetta (GitHub's free runners are slower than upstream's). Only a build on Apple Silicon hits
  it; the fork's CI builds on Intel ([why](RELEASING.md#macos-runners)).
- `scripts/build-desktop-artifact.ts` and its test: app ID, product and artifact names, install
  identity (package `threadboard`, executable, desktop entry, metainfo path, Windows folder),
  macOS permission prompts, package metadata
- `apps/desktop/resources/linux/com.t3tools.t3code.metainfo.xml`, `resources/dmg/*.svg`: name,
  AppStream id and links, DMG text
- `apps/server/src/peer/PeerLinks.ts`, `PeerClientPairing.ts`, `PeerLinks.test.ts`,
  `PeerLinks.testkit.ts`: link session prefix "Threadboard · " (upstream's is still accepted)
- `apps/server/src/httpResponseErrorGuard.ts`, `startup.raw.html`,
  `provider/CodexAuthCallbackPage.ts`, `provider/codexAuthCallback.raw.html`,
  `auth/McpOAuth.ts`, `project/ManagedProjectFolders.ts`, `speech/http.ts`,
  `speech/signIn.raw.html`,
  `mcp/McpClientOAuth.ts`: product name in server and sign-in pages
- `apps/mobile/app.config.ts`, `apps/mobile/src/components/BrandMark.tsx`,
  `CompactBrandTitle.tsx`, `T3Wordmark.tsx`: brand colors, name, mark
- `assets/**`, `apps/mobile/assets/**`, DMG backgrounds, `scripts/export-android-icons.ts`: brand art
- `AGENTS.md`, `README.md`, `assets/README.md`: fork note and branding
