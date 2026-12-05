"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  listPosterSubmissionsAction,
  reviewPosterSubmissionAction,
  type PosterSubmission,
} from "@/app/actions/poster-proposals";

/** Flyers people submitted on the event page; nothing is shown in the app before approval. */
export function PosterSubmissions() {
  const [items, setItems] = useState<PosterSubmission[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const res = await listPosterSubmissionsAction();
    if (res.success) setItems(res.submissions);
    else toast.error(res.error);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const review = async (id: string, approve: boolean) => {
    setBusy(id);
    const res = await reviewPosterSubmissionAction(id, approve);
    setBusy(null);
    if (!res.success) {
      toast.error(res.error ?? "Fehler");
      return;
    }
    toast.success(approve ? "Plakat übernommen" : "Einreichung abgelehnt");
    setItems((prev) => prev?.filter((s) => s.id !== id) ?? null);
  };

  if (!items || items.length === 0) return null;

  return (
    <section className="mb-8 rounded-lg border p-4">
      <h2 className="text-lg font-semibold">Eingereichte Plakate ({items.length})</h2>
      <p className="mb-4 text-sm text-muted-foreground">
        Aus der App über „Eigenes Plakat einreichen“. Übernehmen ersetzt das aktuelle Bild (z. B. den KI-Flyer).
      </p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {items.map((s) => (
          <div key={s.id} className="flex flex-col gap-2 rounded-md border p-3">
            <div className="flex gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={s.image_url} alt="Eingereicht" className="h-48 w-1/2 rounded object-contain bg-muted" />
              {s.event?.image_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={s.event.image_url} alt="Aktuell" className="h-48 w-1/2 rounded object-contain bg-muted opacity-60" />
              ) : (
                <div className="flex h-48 w-1/2 items-center justify-center rounded bg-muted text-xs text-muted-foreground">
                  kein Bild
                </div>
              )}
            </div>
            <div className="text-sm font-medium">{s.event?.title ?? "Veranstaltung"}</div>
            <div className="text-xs text-muted-foreground">
              {s.event?.date} · eingereicht {new Date(s.created_at).toLocaleString("de-DE")}
            </div>
            <div className="flex gap-2">
              <Button size="sm" disabled={busy === s.id} onClick={() => review(s.id, true)}>
                Übernehmen
              </Button>
              <Button size="sm" variant="outline" disabled={busy === s.id} onClick={() => review(s.id, false)}>
                Ablehnen
              </Button>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
