import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, readdirSync, writeFileSync, chmodSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const ignoreScript = path.join(repoRoot, "apps/web/scripts/vercel-ignore-build.sh");
const cronScript = path.join(repoRoot, "scripts/hetzner/web-cron/roebel-web-cron.sh");

const gitEnv = {
  ...process.env,
  GIT_AUTHOR_NAME: "test",
  GIT_AUTHOR_EMAIL: "test@example.com",
  GIT_COMMITTER_NAME: "test",
  GIT_COMMITTER_EMAIL: "test@example.com",
  GIT_TERMINAL_PROMPT: "0",
};
delete gitEnv.GIT_DIR;
delete gitEnv.GIT_WORK_TREE;

function git(cwd: string, args: string[]) {
  const result = spawnSync("git", args, { cwd, env: gitEnv, encoding: "utf8" });
  assert.equal(result.status, 0, `git ${args.join(" ")} failed: ${result.stderr}`);
  return result.stdout.trim();
}

function runIgnore(cwd: string, env: Record<string, string | undefined>) {
  return spawnSync("bash", [ignoreScript], {
    cwd,
    env: { ...gitEnv, ...env },
    encoding: "utf8",
  });
}

function commitFile(cwd: string, rel: string, body: string, message: string) {
  const abs = path.join(cwd, rel);
  mkdirSync(path.dirname(abs), { recursive: true });
  writeFileSync(abs, body);
  git(cwd, ["add", rel]);
  git(cwd, ["commit", "-m", message]);
  return git(cwd, ["rev-parse", "HEAD"]);
}

function findPackageDir(name: string): string {
  const packagesDir = path.join(repoRoot, "packages");
  for (const entry of readdirSync(packagesDir)) {
    const manifest = path.join(packagesDir, entry, "package.json");
    try {
      const pkg = JSON.parse(readFileSync(manifest, "utf8")) as { name?: string };
      if (pkg.name === name) return path.posix.join("packages", entry);
    } catch {
      // not a package
    }
  }
  throw new Error(`workspace package ${name} not found`);
}

/** Runtime workspace deps, walked from a package.json path relative to the repo. */
function runtimeWorkspaceDirs(manifestRel: string, seen = new Set<string>()): string[] {
  const pkg = JSON.parse(readFileSync(path.join(repoRoot, manifestRel), "utf8")) as {
    dependencies?: Record<string, string>;
  };
  const dirs: string[] = [];
  for (const [name, spec] of Object.entries(pkg.dependencies ?? {})) {
    if (!spec.startsWith("workspace:")) continue;
    const dir = findPackageDir(name);
    if (seen.has(dir)) continue;
    seen.add(dir);
    dirs.push(dir, ...runtimeWorkspaceDirs(path.posix.join(dir, "package.json"), seen));
  }
  return dirs;
}

function fieldIsSingleNumber(field: string) {
  return /^[0-9]+$/.test(field);
}

/** Hobby rejects an expression that can fire more than once in a day. */
function runsMoreThanOncePerDay(expr: string) {
  const parts = expr.trim().split(/\s+/);
  if (parts.length < 5) return true;
  const [minute, hour] = parts;
  return !fieldIsSingleNumber(minute) || !fieldIsSingleNumber(hour);
}

test("ignore script lists exactly the workspace packages apps/web depends on", () => {
  const listed = execFileSync("bash", [ignoreScript, "--list-relevant"], { encoding: "utf8" })
    .trim()
    .split("\n");
  const fromManifest = runtimeWorkspaceDirs("apps/web/package.json").sort();
  const listedPackages = listed.filter((entry) => entry.startsWith("packages/")).sort();
  assert.deepEqual(listedPackages, fromManifest);
  for (const rootFile of ["pnpm-lock.yaml", "pnpm-workspace.yaml", "package.json", "turbo.json", ".npmrc", "apps/web"]) {
    assert.ok(listed.includes(rootFile), `missing ${rootFile}`);
  }
  assert.equal(listed.includes("packages/blockchain"), false);
  assert.equal(listed.includes("packages/publisher"), false);
  assert.equal(listed.includes("apps/expo"), false);
});

test("ignore script skips expo-only diffs and builds web, packages, and root inputs", () => {
  const cwd = mkdtempSync(path.join(tmpdir(), "vercel-ignore-"));
  git(cwd, ["init", "-b", "main"]);
  const base = commitFile(cwd, "README.md", "base\n", "base");

  const cases: Array<{ file: string; expectBuild: boolean }> = [
    { file: "apps/expo/app/index.tsx", expectBuild: false },
    { file: "apps/studio/src/main.ts", expectBuild: false },
    { file: "contracts/governor-contract/contracts/X.sol", expectBuild: false },
    { file: "docs/notes.md", expectBuild: false },
    { file: "packages/blockchain/src/index.ts", expectBuild: false },
    { file: "packages/publisher/src/index.ts", expectBuild: false },
    { file: "patches/expo.patch", expectBuild: false },
    { file: "apps/web/src/app/page.tsx", expectBuild: true },
    { file: "packages/protocol/src/index.ts", expectBuild: true },
    { file: "packages/card-design/fonts/a.ttf", expectBuild: true },
    { file: "pnpm-lock.yaml", expectBuild: true },
    { file: "pnpm-workspace.yaml", expectBuild: true },
    { file: "package.json", expectBuild: true },
    { file: "turbo.json", expectBuild: true },
    { file: ".npmrc", expectBuild: true },
  ];

  let previous = base;
  for (const item of cases) {
    const current = commitFile(cwd, item.file, `${item.file}\n`, item.file);
    const result = runIgnore(cwd, { VERCEL_GIT_PREVIOUS_SHA: previous, VERCEL_GIT_COMMIT_SHA: current });
    assert.equal(
      result.status,
      item.expectBuild ? 1 : 0,
      `${item.file}: status ${result.status} stdout ${result.stdout} stderr ${result.stderr}`,
    );
    previous = current;
  }

  const mixed = commitFile(cwd, "apps/expo/only.txt", "x\n", "expo");
  commitFile(cwd, "apps/web/also.txt", "y\n", "web too");
  const head = git(cwd, ["rev-parse", "HEAD"]);
  const mixedResult = runIgnore(cwd, { VERCEL_GIT_PREVIOUS_SHA: mixed, VERCEL_GIT_COMMIT_SHA: head });
  // mixed is the parent of "web too"; the diff from mixed's parent would be expo-only.
  // Compare the expo-only commit against its parent (previous) via the SHA we just... 
  // head includes both the expo file (already in mixed) and the web file. Build.
  assert.equal(mixedResult.status, 1, mixedResult.stdout);
});

test("ignore script builds when there is no previous SHA", () => {
  const cwd = mkdtempSync(path.join(tmpdir(), "vercel-ignore-first-"));
  git(cwd, ["init", "-b", "main"]);
  const only = commitFile(cwd, "apps/expo/a.txt", "a\n", "first");
  const result = runIgnore(cwd, { VERCEL_GIT_COMMIT_SHA: only, VERCEL_GIT_PREVIOUS_SHA: "" });
  assert.equal(result.status, 1, result.stdout);
  assert.match(result.stdout, /no VERCEL_GIT_PREVIOUS_SHA/);
});

test("ignore script builds when a shallow clone cannot fetch the previous SHA", () => {
  const full = mkdtempSync(path.join(tmpdir(), "vercel-ignore-full-"));
  git(full, ["init", "-b", "main"]);
  const parent = commitFile(full, "apps/expo/a.txt", "a\n", "a");
  commitFile(full, "apps/expo/b.txt", "b\n", "b");

  const shallow = mkdtempSync(path.join(tmpdir(), "vercel-ignore-shallow-"));
  git(shallow, ["-c", "protocol.file.allow=always", "clone", "--depth", "1", full, "."]);
  git(shallow, ["config", "protocol.file.allow", "always"]);
  const head = git(shallow, ["rev-parse", "HEAD"]);
  assert.notEqual(head, parent);

  const fetched = runIgnore(shallow, { VERCEL_GIT_PREVIOUS_SHA: parent, VERCEL_GIT_COMMIT_SHA: head });
  assert.equal(fetched.status, 0, `expected skip after fetch, got ${fetched.status}: ${fetched.stdout}${fetched.stderr}`);

  git(shallow, ["remote", "remove", "origin"]);
  const orphan = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
  const missing = runIgnore(shallow, { VERCEL_GIT_PREVIOUS_SHA: orphan, VERCEL_GIT_COMMIT_SHA: head });
  assert.equal(missing.status, 1, missing.stdout);
  assert.match(missing.stdout, /not available/);
});

test("vercel.json keeps only daily-or-less crons and disables preview branches", () => {
  const config = JSON.parse(readFileSync(path.join(repoRoot, "apps/web/vercel.json"), "utf8")) as {
    ignoreCommand: string;
    git: { deploymentEnabled: Record<string, boolean> };
    crons: { path: string; schedule: string }[];
  };
  assert.match(config.ignoreCommand, /vercel-ignore-build\.sh/);
  const enabled = config.git.deploymentEnabled;
  assert.equal(enabled.main, true);
  for (const key of ["feat/*", "feat/**", "cursor/*", "cursor/**", "dependabot/*", "dependabot/**"]) {
    assert.equal(enabled[key], false, key);
  }
  const removed = [
    "/api/coordinator/chain-listener",
    "/api/dev-tickets/triage",
    "/api/chat/cron/routines",
    "/api/chat/cron/tasks",
    "/api/chat/cron/persona",
    "/api/cron/event-requests",
    "/api/cron/vorhaben",
    "/api/passkey/recovery-alerts",
    "/api/cron/credentials-sync",
    "/api/cron/credentials-badges",
    "/api/cron/attester-tasks",
  ];
  const paths = config.crons.map((cron) => cron.path);
  for (const gone of removed) assert.equal(paths.includes(gone), false, gone);
  assert.equal(removed.length, 11);
  assert.equal(config.crons.length, 10);
  for (const cron of config.crons) {
    assert.equal(runsMoreThanOncePerDay(cron.schedule), false, cron.schedule);
  }
  const kept = new Map(config.crons.map((cron) => [cron.path, cron.schedule]));
  assert.equal(kept.get("/api/cron/app-update-draft"), "0 5 * * 4");
  assert.equal(kept.get("/api/cron/newsletter-draft"), "0 6 * * 5");
  assert.equal(kept.get("/api/cron/event-sources"), "30 4 * * *");
});

test("generate route maxDuration is the Hobby maximum", () => {
  const source = readFileSync(path.join(repoRoot, "apps/web/src/app/api/mini-apps/generate/route.ts"), "utf8");
  assert.match(source, /export const maxDuration = 300;/);
  assert.doesNotMatch(source, /maxDuration = 800/);
});

test("web cron runner calls the route with bearer auth from a curl config", () => {
  const bin = mkdtempSync(path.join(tmpdir(), "cron-bin-"));
  const lockDir = mkdtempSync(path.join(tmpdir(), "cron-lock-"));
  const log = path.join(bin, "curl.log");
  const fake = path.join(bin, "curl");
  writeFileSync(
    fake,
    `#!/usr/bin/env bash
set -euo pipefail
config=""
url=""
out=""
prev=""
for arg in "$@"; do
  if [[ "$prev" == "--config" ]]; then config="$arg"; fi
  if [[ "$prev" == "--output" ]]; then out="$arg"; fi
  if [[ "$prev" == "--request" ]]; then echo "method=$arg" >> "${log}"; fi
  prev="$arg"
  case "$arg" in
    https://*) url="$arg" ;;
  esac
done
echo "url=$url" >> "${log}"
grep -q 'Authorization: Bearer test-secret' "$config"
grep -q 'Authorization' <<<"$*" && exit 3
printf '%s' '{"ok":true}' > "$out"
printf '200'
`,
  );
  chmodSync(fake, 0o755);

  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    CRON_SECRET: "test-secret",
    CRON_BASE_URL: "https://www.roebel.app",
    ROEBEL_CRON_LOCK_DIR: lockDir,
  };
  const ok = spawnSync("bash", [cronScript, "chat-tasks"], { env, encoding: "utf8" });
  assert.equal(ok.status, 0, `${ok.stdout}\n${ok.stderr}`);
  const trace = readFileSync(log, "utf8");
  assert.match(trace, /method=GET/);
  assert.match(trace, /url=https:\/\/www\.roebel\.app\/api\/chat\/cron\/tasks/);

  const denied = spawnSync("bash", [cronScript, "chat-tasks"], {
    env: { ...env, CRON_SECRET: "" },
    encoding: "utf8",
  });
  assert.equal(denied.status, 1);

  const quoted = spawnSync("bash", [cronScript, "chat-tasks"], {
    env: { ...env, CRON_SECRET: 'has"quote' },
    encoding: "utf8",
  });
  assert.equal(quoted.status, 1);

  writeFileSync(fake, "#!/usr/bin/env bash\nprintf '401'\n");
  chmodSync(fake, 0o755);
  const unauthorized = spawnSync("bash", [cronScript, "chain-listener"], { env, encoding: "utf8" });
  assert.equal(unauthorized.status, 1, unauthorized.stdout);
  assert.match(unauthorized.stdout, /http=401/);
});

test("web cron runner skips when the same job is already running", async () => {
  const bin = mkdtempSync(path.join(tmpdir(), "cron-overlap-"));
  const lockDir = mkdtempSync(path.join(tmpdir(), "cron-overlap-lock-"));
  const fake = path.join(bin, "curl");
  writeFileSync(
    fake,
    `#!/usr/bin/env bash
out=""
prev=""
for arg in "$@"; do
  if [[ "$prev" == "--output" ]]; then out="$arg"; fi
  prev="$arg"
done
sleep 1
printf ok > "$out"
printf 200
`,
  );
  chmodSync(fake, 0o755);
  const env = {
    ...process.env,
    PATH: `${bin}:${process.env.PATH}`,
    CRON_SECRET: "test-secret",
    ROEBEL_CRON_LOCK_DIR: lockDir,
  };
  const { spawn } = await import("node:child_process");
  const start = () =>
    new Promise<{ status: number | null; stdout: string }>((resolve) => {
      const child = spawn("bash", [cronScript, "chat-persona"], { env });
      let stdout = "";
      child.stdout.on("data", (chunk) => {
        stdout += String(chunk);
      });
      child.on("close", (status) => resolve({ status, stdout }));
    });
  const [first, second] = await Promise.all([start(), start()]);
  const outputs = [first, second];
  assert.ok(outputs.every((item) => item.status === 0), JSON.stringify(outputs));
  const skipped = outputs.filter((item) => item.stdout.includes("already running"));
  const ran = outputs.filter((item) => item.stdout.includes("http=200"));
  assert.equal(skipped.length, 1, JSON.stringify(outputs));
  assert.equal(ran.length, 1, JSON.stringify(outputs));
});
