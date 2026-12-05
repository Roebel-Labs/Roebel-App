// Server: automatic flyers for crawled (status 'seeded') events that have no image at all.
// Many official calendars (e.g. buechen.de) list events as plain text, so the Ortis rails
// would show only placeholders. One designed DIN-A flyer per event, cheap "fast" profile
// (gpt-image-2.5-flare, medium, 1024x1440 ≈ $0.02), applied directly — there is nobody to
// review it yet. A real flyer submitted later replaces it (event_poster_submissions).
import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { PosterServiceError, proposePosters, selectProposal } from "./service";

export interface AutoPosterRun {
  processed: number;
  applied: number;
  skipped: number;
  failed: number;
  costUsd: number;
  stoppedBy: "done" | "time" | "caps" | "billing" | null;
}

/**
 * Designs and applies one flyer per seeded upcoming event without an image, oldest date
 * first, until `deadlineMs` (epoch ms) or the daily poster budget is reached.
 * Each event is attempted once (poster_checked_at is set by proposePosters).
 */
export async function autoPostersForSeededEvents(opts: { deadlineMs: number; limit?: number }): Promise<AutoPosterRun> {
  const admin = createAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  const { data, error } = await admin
    .from("events")
    .select("id")
    .eq("status", "seeded")
    .is("image_url", null)
    .is("poster_checked_at", null)
    .gte("date", today)
    .order("date", { ascending: true })
    .limit(opts.limit ?? 40);
  const run: AutoPosterRun = { processed: 0, applied: 0, skipped: 0, failed: 0, costUsd: 0, stoppedBy: null };
  if (error) {
    console.error("auto posters: query failed", error);
    return run;
  }
  for (const { id } of (data ?? []) as Array<{ id: string }>) {
    // A fast render takes ~15 s; do not start one that cannot finish in time.
    if (Date.now() > opts.deadlineMs - 25_000) {
      run.stoppedBy = "time";
      return run;
    }
    run.processed++;
    try {
      const res = await proposePosters(
        { kind: "event", eventId: id },
        { requestedBy: "admin", profile: "fast", variants: 1 },
      );
      if ("skipped" in res) {
        run.skipped++;
        continue;
      }
      run.costUsd += res.costUsd;
      const first = res.proposals[0];
      const applied = first ? await selectProposal(first.id, true) : null;
      if (applied?.ok) run.applied++;
      else run.failed++;
    } catch (err) {
      if (err instanceof PosterServiceError && (err.code === "caps" || err.code === "billing")) {
        run.stoppedBy = err.code;
        return run;
      }
      console.warn(`auto poster for ${id} failed`, err);
      run.failed++;
    }
  }
  run.stoppedBy = "done";
  return run;
}
