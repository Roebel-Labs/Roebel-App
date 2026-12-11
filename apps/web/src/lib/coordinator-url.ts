/**
 * Coordinator base URL. No wallet or chain imports: unit tests load this file
 * with tsx, and the admin MACI config re-exports it.
 *
 * Server: `COORDINATOR_BASE_URL`, then `NEXT_PUBLIC_COORDINATOR_BASE_URL`,
 * then the Fly host. On Vercel neither variable is required, so this stays
 * `https://roebel-maci-coordinator.fly.dev`.
 * On the Hetzner box set `COORDINATOR_BASE_URL=http://coordinator:8080` for
 * server-side proxies. The browser bundle only sees
 * `NEXT_PUBLIC_COORDINATOR_BASE_URL` (inlined at build); leave it unset to
 * keep attester share submissions on the Fly host until that DNS cutover.
 */

const DEFAULT_COORDINATOR_BASE_URL = "https://roebel-maci-coordinator.fly.dev";

export function coordinatorBaseUrl(
  env: Record<string, string | undefined> = process.env,
): string {
  const raw = (
    env.COORDINATOR_BASE_URL ||
    env.NEXT_PUBLIC_COORDINATOR_BASE_URL ||
    DEFAULT_COORDINATOR_BASE_URL
  ).trim();
  return raw.replace(/\/+$/, "");
}
