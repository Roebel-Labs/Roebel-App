/**
 * Public origin of this web deployment.
 *
 * On Vercel the result matches the historical rule: `NEXT_PUBLIC_SITE_URL`
 * when set, otherwise `https://www.roebel.app`. `SITE_URL` and `APP_ENV`
 * are ignored while any `VERCEL*` variable is present, so a Vercel project
 * that does not set them keeps today's links.
 *
 * Off Vercel (no `VERCEL`, `VERCEL_ENV`, or `VERCEL_URL`):
 *   1. `SITE_URL`
 *   2. `NEXT_PUBLIC_SITE_URL`
 *   3. `APP_ENV=production` → `https://www.roebel.app`
 *   4. any other `APP_ENV` → `http://127.0.0.1:$PORT` (default port 3000)
 *   5. `APP_ENV` unset → `https://www.roebel.app` (same default as before)
 */

const CANONICAL_PRODUCTION_ORIGIN = "https://www.roebel.app";

export function runningOnVercel(
  env: Record<string, string | undefined> = process.env,
): boolean {
  return Boolean(env.VERCEL || env.VERCEL_ENV || env.VERCEL_URL);
}

function normalizeOrigin(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  const withScheme = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  return withScheme.replace(/\/+$/, "");
}

export function resolveSiteOrigin(
  env: Record<string, string | undefined> = process.env,
): string {
  if (runningOnVercel(env)) {
    return normalizeOrigin(env.NEXT_PUBLIC_SITE_URL || "") || CANONICAL_PRODUCTION_ORIGIN;
  }

  const explicit = normalizeOrigin(env.SITE_URL || env.NEXT_PUBLIC_SITE_URL || "");
  if (explicit) return explicit;

  const appEnv = (env.APP_ENV || "").trim().toLowerCase();
  if (appEnv === "production") return CANONICAL_PRODUCTION_ORIGIN;
  if (appEnv) {
    const port = (env.PORT || "3000").trim() || "3000";
    return `http://127.0.0.1:${port}`;
  }
  return CANONICAL_PRODUCTION_ORIGIN;
}
