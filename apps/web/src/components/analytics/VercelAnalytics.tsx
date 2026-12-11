import { Analytics } from "@vercel/analytics/react";

/**
 * Vercel Web Analytics. Rendered only when the platform sets `VERCEL`
 * (the value is `"1"` on Vercel builds and runtimes). This app does not
 * depend on `@vercel/speed-insights`; there is no Speed Insights script
 * to gate. A Hetzner image is built and run without `VERCEL`, so the
 * script is omitted and the page does not call Vercel's collector.
 */
export function VercelAnalytics() {
  if (!process.env.VERCEL) return null;
  return <Analytics />;
}
