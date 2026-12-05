import { NextRequest, NextResponse } from "next/server"
import { runAllSources } from "@/lib/event-requests/crawl"
import { autoPostersForSeededEvents } from "@/lib/poster/auto"
import { enrichOrganisers, linkSeededOrganisers } from "@/lib/organisers/service"

export const runtime = "nodejs"
export const maxDuration = 300

// Daily: reads the official pages listed in event_sources and files event requests,
// then designs flyers for crawled events without any image in the time that is left.
export async function GET(req: NextRequest) {
  const started = Date.now()
  if (req.headers.get("authorization") !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  try {
    // ?only=organisers: just the profile step (link + website/logo/contact), no crawl and no posters.
    if (req.nextUrl.searchParams.get("only") === "organisers") {
      const organisers = await linkSeededOrganisers()
      const enrichment = await enrichOrganisers({ deadlineMs: started + 285_000, limit: 25 })
      return NextResponse.json({ organisers, enrichment })
    }
    const sources = await runAllSources()
    // Organiser profiles for the crawled events (auto-created, run by an AI agent until claimed),
    // then website/logo/contact for new ones. Spec: docs/superpowers/specs/2026-12-05-organiser-profiles-claim-design.md
    const organisers = await linkSeededOrganisers().catch((e) => ({ error: String(e) }))
    const enrichment = await enrichOrganisers({ deadlineMs: started + 190_000 }).catch((e) => ({ error: String(e) }))
    // Leave headroom under maxDuration (300 s); the rest is picked up by the next run.
    const posters = await autoPostersForSeededEvents({ deadlineMs: started + 285_000 })
    return NextResponse.json({ sources, organisers, enrichment, posters })
  } catch (error) {
    console.error("Event sources cron error:", error)
    return NextResponse.json({ error: "Internal server error" }, { status: 500 })
  }
}
