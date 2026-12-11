#!/usr/bin/env node
/// <reference types="node" />
// oxlint-disable effecttsgo/node-builtin-import, effecttsgo/global-console -- A one-shot merge helper.
// Fork-only. Keeps translation catalogs close to upstream's. It writes files and stages nothing.
//
//   merge-i18n-catalogs.ts                     during `git merge upstream/main`: resolve the
//       conflicted catalogs key by key, upstream's order first; where both changed a key,
//       upstream wins.
//   merge-i18n-catalogs.ts --keep-order <ref>  after `vp run i18n:generate`: put keys back in
//       <ref>'s order with new ones at the end. `gt generate` moves hundreds of upstream lines.
import * as NodeChildProcess from "node:child_process";
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

const git = (...args: ReadonlyArray<string>) =>
  NodeChildProcess.execFileSync("git", args, { encoding: "utf8", maxBuffer: 256 * 1024 * 1024 });

const root = git("rev-parse", "--show-toplevel").trim();
const lines = (output: string) => output.split("\n").filter(Boolean);
const CATALOGS = "*/i18n/translations/*.json";
type Catalog = Record<string, unknown>;
const write = (file: string, catalog: Catalog) =>
  NodeFS.writeFileSync(NodePath.join(root, file), `${JSON.stringify(catalog, null, 2)}\n`);

const [flag, ref] = process.argv.slice(2);
if (flag !== undefined && (flag !== "--keep-order" || ref === undefined)) {
  console.error("Usage: merge-i18n-catalogs.ts [--keep-order <ref>]");
  process.exit(2);
}

if (ref !== undefined) {
  const changed = lines(
    git("-C", root, "diff", "--name-only", "--diff-filter=M", ref, "--", CATALOGS),
  );
  for (const file of changed) {
    const before: Catalog = JSON.parse(git("-C", root, "show", `${ref}:${file}`));
    const now: Catalog = JSON.parse(NodeFS.readFileSync(NodePath.join(root, file), "utf8"));
    const keys = new Set([...Object.keys(before), ...Object.keys(now)]);
    write(
      file,
      Object.fromEntries([...keys].flatMap((key) => (key in now ? [[key, now[key]]] : []))),
    );
    console.log(`${file}: ordered like ${ref}`);
  }
  console.log("Next: `vp fmt` the catalogs, then `vp run i18n:check`.");
  process.exit(0);
}

const conflicted = lines(git("-C", root, "diff", "--name-only", "--diff-filter=U", "--", CATALOGS));

for (const file of conflicted) {
  // Index stages of a conflicted file: 1 merge base, 2 ours (the fork), 3 theirs (upstream).
  const stages = new Set(
    lines(git("-C", root, "ls-files", "--unmerged", "--", file)).map(
      (line) => line.split(/\s+/)[2],
    ),
  );
  if (!stages.has("2") || !stages.has("3")) {
    console.log(`${file}: deleted on one side, resolve by hand`);
    process.exitCode = 1;
    continue;
  }
  const read = (stage: string): Catalog =>
    stages.has(stage) ? JSON.parse(git("-C", root, "show", `:${stage}:${file}`)) : {};
  const [base, ours, theirs] = [read("1"), read("2"), read("3")];
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

  const merged: Catalog = {};
  const overridden: Array<string> = [];
  for (const key of new Set([...Object.keys(theirs), ...Object.keys(ours)])) {
    const [was, fork, upstream] = [base[key], ours[key], theirs[key]];
    let value = upstream;
    if (same(upstream, was)) value = fork;
    else if (!same(fork, was) && !same(fork, upstream)) {
      overridden.push(key);
      // An upstream deletion does not drop a translation the fork edited.
      value = upstream ?? fork;
    }
    if (value !== undefined) merged[key] = value;
  }

  write(file, merged);
  const note = overridden.length > 0 ? `, both sides changed ${overridden.join(" ")}` : "";
  console.log(`${file}: merged ${Object.keys(merged).length} keys${note}`);
}

if (conflicted.length === 0) console.log("No conflicted translation catalogs.");
else console.log("Next: `vp fmt` the catalogs, then `vp run i18n:check`.");
