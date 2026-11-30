#!/usr/bin/env bash
# Fork-only. Merges upstream into the fork in a throwaway worktree beside this checkout and
# lists the conflicts by the recipe in fork/UPSTREAM-SYNC.md. Never commits, never pushes.
#
#   fork/scripts/upstream-merge-check.sh              fetch, then origin/main + upstream/main
#   fork/scripts/upstream-merge-check.sh --ours HEAD  would this branch conflict?
#   fork/scripts/upstream-merge-check.sh --footprint  upstream files the fork changes
#     --theirs <ref>  merge something other than upstream/main
#     --no-fetch      use the refs as they are
#
# Exit status: 0 clean, 1 conflicts, 2 the check itself failed.
set -euo pipefail

ours=origin/main
theirs=upstream/main
fetch=1
mode=merge
verdict=2
worktree=""
root=""

die() {
  echo "upstream-merge-check: $*" >&2
  exit 2
}

# Any exit that did not reach a verdict is a failed check, never "conflicts".
cleanup() {
  if [ -n "$worktree" ]; then
    git -C "$root" worktree remove --force "$worktree" >/dev/null 2>&1 || rm -rf "$worktree"
  fi
  exit "$verdict"
}
trap cleanup EXIT
trap 'exit 2' HUP INT TERM

while [ $# -gt 0 ]; do
  case "$1" in
    --ours | --theirs)
      [ $# -ge 2 ] || die "$1 needs a ref"
      if [ "$1" = --ours ]; then ours=$2; else theirs=$2; fi
      shift
      ;;
    --no-fetch) fetch=0 ;;
    --footprint) mode=footprint ;;
    -h | --help)
      sed -n '2,/^set /{/^#/s/^# \{0,1\}//p;}' "$0"
      verdict=0
      exit
      ;;
    *) die "unknown argument: $1" ;;
  esac
  shift
done

# The group a path belongs to. Each id has a section in fork/UPSTREAM-SYNC.md; first match wins.
group_of() {
  case "$1" in
    apps/server/src/cloud/selfUpdate.ts | apps/server/src/cloud/bootService.ts | apps/server/src/cloud/pinnedRuntime.ts | apps/server/src/cloud/servicePreflight* | apps/server/src/cli/update.ts | apps/server/src/cli/install.ts | apps/server/src/cli/pair* | apps/web/src/components/ServerUpdateAction* | apps/web/src/components/InstallT3Commands.tsx | apps/web/src/components/sidebar/useUpdateEverything.ts | apps/mobile/src/features/settings/*Server* | apps/desktop/src/backend/DesktopHomeOwner.ts | apps/desktop/src/wsl/DesktopWslBackend.ts | apps/desktop/src/ssh/DesktopSshEnvironment.ts | packages/client-runtime/src/preview/serverBrowserStream.ts) echo downloads ;;
    apps/server/src/telemetry/* | apps/server/src/triage/* | apps/server/src/environment/ServerEnvironment.ts | apps/server/src/serverRuntimeStartup.ts | apps/web/src/lib/bootError* | */useStartTriage.ts | apps/web/src/connection/platform.ts | apps/web/src/components/onboarding/WelcomePage.tsx | packages/ssh/src/tunnel.ts | .github/ISSUE_TEMPLATE/* | .github/pull_request_template.md | .github/SECURITY.md | SECURITY.md | CONTRIBUTING.md | docs/user/telemetry.md | docs/internals/08_product-analytics.md) echo privacy ;;
    */i18n/translations/*.json | apps/marketing/src/i18n/*) echo i18n ;;
    pnpm-lock.yaml | */routeTree.gen.ts | *.graphql.ts) echo generated ;;
    *.png | *.ico | *.icns | assets/*.svg | assets/*/app-icon.icon/* | apps/mobile/assets/* | apps/desktop/resources/* | *Wordmark.tsx | scripts/export-*icons.ts) echo art ;;
    apps/web/src/branding.ts | apps/web/index.html | apps/web/public/manifest.webmanifest | apps/desktop/package.json | apps/desktop/src/app/Desktop* | scripts/build-desktop-artifact* | apps/mobile/app.config.ts | apps/mobile/src/components/*Brand* | apps/web/src/components/sidebar/SidebarChrome.tsx | apps/web/src/components/ui/standalone-page.tsx) echo branding ;;
    apps/web/src/routes/* | apps/web/src/components/AppSidebarLayout.tsx | apps/web/src/components/sidebar/mainAppLocation.ts | apps/web/src/localApi.ts | scripts/smoke-desktop-app.ts | scripts/scenarios/t3.ts) echo toggle ;;
    packages/contracts/* | apps/web/src/components/settings/* | apps/web/src/components/CommandPalette.tsx | oxlint-plugin-t3code/*) echo additive ;;
    .github/*) echo ci ;;
    *.md) echo docs ;;
    *) echo other ;;
  esac
}

GROUPS_IN_ORDER="toggle additive privacy downloads branding art i18n generated docs ci other"

title_of() {
  case "$1" in
    toggle) echo "Board toggle branches" ;;
    additive) echo "Additive entries (settings, palette, contracts)" ;;
    privacy) echo "Privacy and reporting" ;;
    downloads) echo "CLI releases and downloads" ;;
    branding) echo "Branding and desktop identity" ;;
    art) echo "Icons and brand art" ;;
    i18n) echo "Translation catalogs" ;;
    generated) echo "Generated files" ;;
    docs) echo "Docs" ;;
    ci) echo "CI" ;;
    other) echo "No recipe (the fork was not expected to change these)" ;;
  esac
}

# Upstream code the board relies on without editing it. A change here merges cleanly and can
# still break the board, or leave it a status or behaviour behind.
WATCH="
apps/web/src/components/Sidebar.logic.ts
apps/web/src/components/Sidebar.snooze.ts
apps/web/src/components/threadActionMenu.logic.ts
apps/web/src/hooks/useHandleNewThread.ts
apps/web/src/components/chat/DraftHeroHeadline.tsx
apps/web/src/components/Sidebar.tsx
apps/web/src/components/sidebar/SidebarDraftBlock.tsx
apps/web/src/sidebarProjectGrouping.ts
apps/web/src/lib/moveDraftToProject.ts
apps/web/src/lib/discardComposerDraft.ts
apps/web/src/components/workflows/WorkflowDefinitionEditor.tsx
apps/web/src/components/issue/IssueDetailPanel.tsx
packages/shared/src/keybindings.ts
apps/web/src/shortcuts/chatRouteCommands.ts
apps/web/src/components/AppSidebarLayout.tsx
packages/contracts/src/keybindings.ts
apps/web/src/hooks/useThreadActions.ts
apps/web/src/hooks/useThreadActionMenu.ts
apps/web/src/contextMenuSource.ts
apps/web/src/state/olderSettledShelf.ts
apps/web/src/components/chat/ThreadVisitWatermark.tsx
apps/web/src/hooks/useShownThreadRouteTarget.ts
apps/web/src/rightPanelStore.ts
apps/web/src/shortcuts/dispatcher.ts
apps/web/src/lib/previewFocus.ts
apps/web/src/components/chat/composerFocusRedirect.ts
apps/web/src/components/RightPanelTabs.tsx
apps/web/src/components/chat/useRightPanelActions.ts
apps/web/src/components/chat/PanelLayoutControls.tsx
apps/web/src/rightPanelLayout.ts
apps/web/src/index.css
apps/web/src/workspaceTitlebar.ts
packages/client-runtime/src/state/threadSettled.ts
packages/client-runtime/src/state/threadVisits.ts
packages/client-runtime/src/state/olderSettledThreads.ts
packages/client-runtime/src/state/models.ts
"

# `git status --porcelain` lines in, "group<TAB>kind<TAB>path" out. A function because
# macOS's bash 3.2 cannot parse `case` inside $( ).
describe_conflicts() {
  while IFS= read -r line; do
    path=${line:3}
    case "${line:0:2}" in
      UU) kind="both changed" ;;
      AA) kind="both added" ;;
      DU) kind="fork deleted" ;;
      UD) kind="upstream deleted" ;;
      DD) kind="both deleted" ;;
      *) kind="rename" ;;
    esac
    printf '%s\t%s\t%s\n' "$(group_of "$path")" "$kind" "$path"
  done
}

root=$(git rev-parse --show-toplevel) || die "not in a git checkout"
cd "$root"

if [ "$fetch" = 1 ]; then
  git remote get-url upstream >/dev/null 2>&1 || die "no 'upstream' remote. Add it:
  git remote add upstream https://github.com/pingdotgg/t3code.git
  git remote set-url --push upstream DISABLED"
  git fetch --quiet --no-tags origin main || die "could not fetch origin"
  git fetch --quiet --no-tags upstream main || die "could not fetch upstream"
fi

ours_sha=$(git rev-parse --verify --quiet "$ours^{commit}") || die "unknown ref: $ours"
theirs_sha=$(git rev-parse --verify --quiet "$theirs^{commit}") || die "unknown ref: $theirs"
base=$(git merge-base "$ours_sha" "$theirs_sha") || die "no merge base (shallow clone?)"

if [ "$mode" = footprint ]; then
  echo "Upstream files changed by $ours ($(git rev-parse --short "$ours_sha")) since $(git rev-parse --short "$base")."
  echo "churn = upstream commits touching the file in the last 30 days; '-' = binary."
  churn=$(git log --since=30.days --no-renames --name-only --format= "$theirs_sha")
  rows=$(
    # Added files are fork-only: they have nothing upstream to conflict with.
    git diff --numstat --no-renames --diff-filter=MDT "$base" "$ours_sha" |
      while IFS=$'\t' read -r added deleted path; do
        printf '%s\t%s\t%s\t%s\n' "$(group_of "$path")" "$added" "$deleted" "$path"
      done |
      awk -F'\t' 'NR == FNR { if ($0 != "") churn[$0]++; next }
        { printf "%s\t%d\t%s\t%s\t%s\n", $1, churn[$4], $2, $3, $4 }' <(printf '%s\n' "$churn") -
  )
  for group in $GROUPS_IN_ORDER; do
    members=$(printf '%s\n' "$rows" | awk -F'\t' -v g="$group" '$1 == g' | sort -t$'\t' -k2,2nr -k5,5)
    [ -n "$members" ] || continue
    printf '\n[%s] %s\n  churn    +    -  file\n' "$group" "$(title_of "$group")"
    printf '%s\n' "$members" | awk -F'\t' '{ printf "  %5s %4s %4s  %s\n", $2, $3, $4, $5 }'
  done
  verdict=0
  exit
fi

behind=$(git rev-list --count "$ours_sha..$theirs_sha")
echo "Upstream merge check"
echo "  ours      $ours $(git rev-parse --short "$ours_sha")"
echo "  upstream  $theirs $(git rev-parse --short "$theirs_sha")"
echo "  behind    $behind commits"

worktree=$(mktemp -d "$(dirname "$root")/.upstream-merge-check.XXXXXX") ||
  die "cannot create a worktree beside $root"
git -c core.hooksPath=/dev/null worktree add --quiet --detach "$worktree" "$ours_sha" >&2 ||
  die "could not create the trial worktree"

merge_status=0
merge_output=$(git -C "$worktree" -c core.hooksPath=/dev/null -c rerere.enabled=false \
  -c user.name=upstream-merge-check -c user.email=upstream-merge-check@localhost \
  merge --no-commit --no-ff "$theirs_sha" 2>&1) || merge_status=$?

status=$(git -C "$worktree" -c core.quotePath=false status --porcelain --untracked-files=no) ||
  die "could not read the trial merge"
conflicts=$(printf '%s\n' "$status" | grep -E '^(DD|AU|UD|UA|DU|AA|UU) ' || true)
if [ -z "$conflicts" ] && [ "$merge_status" != 0 ]; then
  die "git merge failed:
$merge_output"
fi

if [ -z "$conflicts" ]; then
  printf '\nResult: clean\n'
else
  rows=$(printf '%s\n' "$conflicts" | describe_conflicts)
  printf '\nResult: %s conflicted files\n' "$(printf '%s\n' "$conflicts" | wc -l | tr -d ' ')"
  for group in $GROUPS_IN_ORDER; do
    members=$(printf '%s\n' "$rows" | awk -F'\t' -v g="$group" '$1 == g')
    [ -n "$members" ] || continue
    printf '\n[%s] %s\n' "$group" "$(title_of "$group")"
    printf '%s\n' "$members" | awk -F'\t' '{ printf "  %-17s %s\n", $2, $3 }'
  done
fi

# Files both sides changed that git combined without help.
fork_changed=$(git diff --name-only --no-renames "$base" "$ours_sha" | sort)
upstream_changed=$(git diff --name-only --no-renames "$base" "$theirs_sha" | sort)
conflicted_paths=$(printf '%s\n' "$conflicts" | cut -c4- | sort)
merged=$(comm -23 <(comm -12 <(printf '%s\n' "$fork_changed") <(printf '%s\n' "$upstream_changed")) \
  <(printf '%s\n' "$conflicted_paths") | sed '/^$/d')
if [ -n "$merged" ]; then
  printf '\nChanged on both sides, merged without conflict (read these):\n'
  printf '%s\n' "$merged" | sed 's/^/  /'
fi

watched=""
for path in $WATCH; do
  count=$(git rev-list --count "$base..$theirs_sha" -- "$path")
  if ! git cat-file -e "$theirs_sha:$path" 2>/dev/null; then
    watched="$watched  $path (gone upstream: update the watch list)"$'\n'
  elif [ "$count" != 0 ]; then
    watched="$watched  $path (upstream commits: $count)"$'\n'
  fi
done
if [ -n "$watched" ]; then
  printf '\nUpstream changed code the board builds on (check the board):\n%s' "$watched"
fi

if [ -z "$conflicts" ]; then verdict=0; else verdict=1; fi
