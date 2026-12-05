// generateObject rejects the WHOLE answer when one entry breaks the schema (e.g. an unknown
// category or a missing field on one of 30 events). For list extractions that throws away
// every good entry, so keep the valid ones and log the first problem. Pure apart from logging.
import { NoObjectGeneratedError } from "ai"
import type { z } from "zod"

export function salvageListItems<T>(error: unknown, key: string, item: z.ZodType<T>, label: string): T[] | null {
  if (!NoObjectGeneratedError.isInstance(error) || !error.text) return null
  let parsed: unknown
  try {
    parsed = JSON.parse(error.text)
  } catch {
    console.warn(`[${label}] unparseable model output`, error.cause)
    return null
  }
  const raw = (parsed as Record<string, unknown> | null)?.[key]
  if (!Array.isArray(raw)) return null
  const kept: T[] = []
  let firstIssue: unknown = null
  for (const entry of raw) {
    const r = item.safeParse(entry)
    if (r.success) kept.push(r.data)
    else firstIssue ??= r.error.issues[0]
  }
  console.warn(`[${label}] kept ${kept.length}/${raw.length} entries; first issue:`, firstIssue)
  return kept
}
