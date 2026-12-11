import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { resolveSiteOrigin, runningOnVercel } from "../src/lib/site-url";
import { siteDomainActiveForPublish } from "../src/lib/miniapp/siteDomain";
import { publicBaseUrl } from "../src/lib/credentials/config";
import { coordinatorBaseUrl } from "../src/lib/coordinator-url";

const repoRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");
const dailyCron = path.join(repoRoot, "deploy/hetzner/bin/roebel-daily-cron.sh");
const coordinatorCron = path.join(repoRoot, "deploy/hetzner/bin/roebel-coordinator-cron.sh");
const CANONICAL = "https://www.roebel.app";
const FLY = "https://roebel-maci-coordinator.fly.dev";

function loadNextConfig(nextOutput: string | undefined) {
  const script = `
    const cfg = (await import("./apps/web/next.config.mjs")).default;
    process.stdout.write(JSON.stringify({
      output: cfg.output ?? null,
      outputFileTracingRoot: cfg.outputFileTracingRoot ?? null,
      eslintIgnore: cfg.eslint?.ignoreDuringBuilds === true,
      externalizesVercelFns: Array.isArray(cfg.serverExternalPackages) && cfg.serverExternalPackages.includes("@vercel/functions"),
      hasWebpack: typeof cfg.webpack === "function",
    }));
  `;
  const env = { ...process.env };
  if (nextOutput === undefined) delete env.NEXT_OUTPUT;
  else env.NEXT_OUTPUT = nextOutput;
  const result = spawnSync(process.execPath, ["--input-type=module", "-e", script], {
    cwd: repoRoot,
    env,
    encoding: "utf8",
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout) as {
    output: string | null;
    outputFileTracingRoot: string | null;
    eslintIgnore: boolean;
    externalizesVercelFns: boolean;
    hasWebpack: boolean;
  };
}

test("next config stays serverless unless NEXT_OUTPUT=standalone", () => {
  const vercel = loadNextConfig(undefined);
  assert.equal(vercel.output, null);
  assert.equal(vercel.outputFileTracingRoot, null);
  assert.equal(vercel.eslintIgnore, true);
  assert.equal(vercel.externalizesVercelFns, true);
  assert.equal(vercel.hasWebpack, true);

  const empty = loadNextConfig("");
  assert.equal(empty.output, null);
  assert.equal(empty.outputFileTracingRoot, null);

  const standalone = loadNextConfig("standalone");
  assert.equal(standalone.output, "standalone");
  assert.equal(standalone.outputFileTracingRoot, repoRoot);
  assert.equal(standalone.eslintIgnore, true);
  assert.equal(standalone.hasWebpack, true);
});

test("site origin ignores Hetzner env while Vercel variables are present", () => {
  assert.equal(runningOnVercel({}), false);
  assert.equal(runningOnVercel({ VERCEL: "1" }), true);
  assert.equal(resolveSiteOrigin({}), CANONICAL);
  assert.equal(resolveSiteOrigin({ NEXT_PUBLIC_SITE_URL: "https://stage.example/" }), "https://stage.example");
  assert.equal(
    resolveSiteOrigin({ VERCEL: "1", SITE_URL: "https://hetzner.example", APP_ENV: "staging" }),
    CANONICAL,
  );
  assert.equal(
    resolveSiteOrigin({ VERCEL_ENV: "preview", NEXT_PUBLIC_SITE_URL: "https://www.roebel.app" }),
    CANONICAL,
  );
  assert.equal(resolveSiteOrigin({ SITE_URL: "https://www.roebel.app/" }), CANONICAL);
  assert.equal(resolveSiteOrigin({ APP_ENV: "production" }), CANONICAL);
  assert.equal(resolveSiteOrigin({ APP_ENV: "staging", PORT: "3000" }), "http://127.0.0.1:3000");
  assert.equal(publicBaseUrl({ VERCEL_URL: "roebel-abc.vercel.app" }), CANONICAL);
  assert.equal(publicBaseUrl({ NEXT_PUBLIC_SITE_URL: "https://roebel.app/" }), "https://roebel.app");
});

test("mini-app subdomain publish follows VERCEL_ENV, or APP_ENV off Vercel", () => {
  assert.equal(siteDomainActiveForPublish({}), false);
  assert.equal(siteDomainActiveForPublish({ VERCEL_ENV: "production" }), true);
  assert.equal(siteDomainActiveForPublish({ VERCEL_ENV: "preview" }), false);
  assert.equal(siteDomainActiveForPublish({ VERCEL_ENV: "preview", APP_ENV: "production" }), false);
  assert.equal(siteDomainActiveForPublish({ APP_ENV: "production" }), true);
  assert.equal(siteDomainActiveForPublish({ APP_ENV: "staging" }), false);
  assert.equal(siteDomainActiveForPublish({ MINI_APPS_SITE_DOMAIN: "roebel.site" }), true);
});

test("coordinator URL stays on Fly unless an env override is set", () => {
  assert.equal(coordinatorBaseUrl({}), FLY);
  assert.equal(coordinatorBaseUrl({ COORDINATOR_BASE_URL: "http://coordinator:8080/" }), "http://coordinator:8080");
  assert.equal(
    coordinatorBaseUrl({ NEXT_PUBLIC_COORDINATOR_BASE_URL: "https://coordinator.roebel.app/" }),
    "https://coordinator.roebel.app",
  );
  assert.equal(
    coordinatorBaseUrl({
      COORDINATOR_BASE_URL: "http://coordinator:8080",
      NEXT_PUBLIC_COORDINATOR_BASE_URL: "https://coordinator.roebel.app",
    }),
    "http://coordinator:8080",
  );
});

test("daily cron does not call out unless ENABLE_DAILY_CRONS=1", () => {
  const locked = mkdtempSync(path.join(tmpdir(), "daily-cron-lock-"));
  const skipped = spawnSync("bash", [dailyCron, "mecky"], {
    env: { ...process.env, ENABLE_DAILY_CRONS: "0", PATH: "/usr/bin:/bin", ROEBEL_CRON_LOCK_DIR: locked },
    encoding: "utf8",
  });
  assert.equal(skipped.status, 0, skipped.stderr);
  assert.match(skipped.stdout, /ENABLE_DAILY_CRONS is not 1/);
  assert.doesNotMatch(skipped.stdout, /http=/);

  const unknown = spawnSync("bash", [dailyCron, "not-a-job"], { encoding: "utf8" });
  assert.equal(unknown.status, 1);

  const bin = mkdtempSync(path.join(tmpdir(), "daily-cron-bin-"));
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
    http://*|https://*) url="$arg" ;;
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
  const ok = spawnSync("bash", [dailyCron, "mecky"], {
    env: {
      ...process.env,
      PATH: `${bin}:/usr/bin:/bin`,
      ENABLE_DAILY_CRONS: "1",
      CRON_SECRET: "test-secret",
      CRON_BASE_URL: "http://127.0.0.1:3000",
      ROEBEL_CRON_LOCK_DIR: mkdtempSync(path.join(tmpdir(), "daily-cron-ok-")),
    },
    encoding: "utf8",
  });
  assert.equal(ok.status, 0, `${ok.stdout}\n${ok.stderr}`);
  assert.match(ok.stdout, /http=200/);
});

test("coordinator cron does not call out unless ENABLE_COORDINATOR_CRON=1", () => {
  const skipped = spawnSync("bash", [coordinatorCron], {
    env: { ...process.env, ENABLE_COORDINATOR_CRON: "0", PATH: "/usr/bin:/bin" },
    encoding: "utf8",
  });
  assert.equal(skipped.status, 0, skipped.stderr);
  assert.match(skipped.stdout, /ENABLE_COORDINATOR_CRON is not 1/);

  const bin = mkdtempSync(path.join(tmpdir(), "coord-cron-bin-"));
  const log = path.join(bin, "curl.log");
  writeFileSync(
    path.join(bin, "curl"),
    `#!/usr/bin/env bash
set -euo pipefail
config=""
out=""
prev=""
for arg in "$@"; do
  if [[ "$prev" == "--config" ]]; then config="$arg"; fi
  if [[ "$prev" == "--output" ]]; then out="$arg"; fi
  prev="$arg"
done
grep -q 'X-Finalize-Token: test-token' "$config"
grep -q 'test-token' <<<"$*" && exit 3
printf '%s' '{"ok":true}' > "$out"
printf '200'
`,
  );
  chmodSync(path.join(bin, "curl"), 0o755);
  const ok = spawnSync("bash", [coordinatorCron], {
    env: {
      ...process.env,
      PATH: `${bin}:/usr/bin:/bin`,
      ENABLE_COORDINATOR_CRON: "1",
      FINALIZE_TOKEN: "test-token",
      COORDINATOR_CRON_URL: "http://127.0.0.1:8080/finalize-pending",
      ROEBEL_CRON_LOCK_DIR: mkdtempSync(path.join(tmpdir(), "coord-cron-ok-")),
    },
    encoding: "utf8",
  });
  assert.equal(ok.status, 0, `${ok.stdout}\n${ok.stderr}`);
  assert.match(ok.stdout, /http=200/);
  assert.equal(log.length > 0, true);
});
