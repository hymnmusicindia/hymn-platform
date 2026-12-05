"use client";

import { ReleaseActionsMenu } from "@/components/release-actions-menu";
import { artworkPreviewUrl } from "@/lib/artwork-preview";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Disc3, Gift, Pencil, Settings, X } from "lucide-react";
import { amendmentStatusLabel } from '@/lib/release-amendment-presentation';
import type { Release } from "@/lib/types";
import { showFirstReleaseBadge } from "@/lib/first-release-flow";
import styles from './release-summary-card.module.css';
import { useSubscriptionLabel } from "@/components/subscription-label-context";
import {
  getReleasePortalBadgeStyle,
  getReleasePortalStage,
  getReleasePortalStageLabel,
  getReleasePortalTrackCount
} from "@/lib/release-portal";

export function ReleaseSummaryCard({
  release,
  href,
  actionLabel = "Manage",
  selected = false,
  compact = false
}: {
  release: Release;
  href: string;
  actionLabel?: string;
  selected?: boolean;
  compact?: boolean;
}) {
  const title = release.releaseTitle?.trim() || release.trackName || "Untitled release";
  const stage = getReleasePortalStage(release);
  const trackCount = getReleasePortalTrackCount(release);
  const needsCorrection = stage === "changes_requested";
  const primaryActionLabel = release.status === "draft" ? "Edit" : needsCorrection ? "Fix release" : actionLabel;
  const router = useRouter();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState<"duplicate" | "delete" | null>(null);
  const [notice, setNotice] = useState<{ text: string; error?: boolean } | null>(null);
  const canDelete = release.status === "draft";
  const releaseMetadata = release.metadata && typeof release.metadata === "object" ? release.metadata as Record<string, unknown> : {};
  const subscriptionLabel = useSubscriptionLabel();
  const freeReleaseCandidate = subscriptionLabel === "Subscriptions" && showFirstReleaseBadge(release.status, releaseMetadata);
  const unpaidDraft = ["draft", "awaiting_payment"].includes(release.status.toLowerCase()) && release.paymentStatus !== "paid";
  const [offerAvailable, setOfferAvailable] = useState(false);
  useEffect(() => {
    setOfferAvailable(false);
    if (!freeReleaseCandidate || !unpaidDraft) return;
    let controller: AbortController | undefined;
    const refresh = () => {
      controller?.abort();
      controller = new AbortController();
      const current = controller;
      setOfferAvailable(false);
      fetch(`/api/promotions/first-release?releaseId=${release.id}`, { cache: 'no-store', signal: current.signal })
        .then(async response => { if (!response.ok) return; const data = await response.json(); if (!current.signal.aborted) setOfferAvailable(data.eligible === true); })
        .catch(() => undefined);
    };
    const visible = () => { if (document.visibilityState === 'visible') refresh(); };
    refresh();
    window.addEventListener('focus', refresh);
    window.addEventListener('pageshow', refresh);
    document.addEventListener('visibilitychange', visible);
    return () => {
      controller?.abort();
      window.removeEventListener('focus', refresh);
      window.removeEventListener('pageshow', refresh);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [freeReleaseCandidate, unpaidDraft, release.id]);
  const showFreeReleaseTag = freeReleaseCandidate && (!unpaidDraft || offerAvailable);

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(null), 3500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  async function duplicateRelease() {
    setBusy("duplicate");
    try {
      const response = await fetch(`/api/releases/${release.id}/duplicate`, { method: "POST" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setNotice({ text: data.error || "Something went wrong. Please try again.", error: true }); setBusy(null); return; }
      setNotice({ text: "Release duplicated successfully." });
      router.push(`/distribution/start?edit=${data.releaseId}`);
      router.refresh();
    } catch {
      setNotice({ text: "Could not reach the server. Please try again.", error: true });
      setBusy(null);
    }
  }

  async function deleteRelease() {
    setBusy("delete");
    try {
      const response = await fetch(`/api/releases/${release.id}`, { method: "DELETE" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) { setNotice({ text: data.error || "Something went wrong. Please try again.", error: true }); return; }
      setNotice({ text: "Draft deleted successfully." });
      router.refresh();
    } catch {
      setNotice({ text: "Could not reach the server. Please try again.", error: true });
    } finally {
      setBusy(null);
      setDeleteOpen(false);
    }
  }

  return (
    <article
      className={`release-summary-tile group flex h-full w-full max-w-[282px] flex-col rounded-[9px] border p-4 shadow-sm transition duration-200 hover:-translate-y-0.5 hover:shadow-lg ${compact ? styles.compact : ''}`}
      style={{
        borderColor: selected ? "var(--accent)" : "var(--border)",
        background: "var(--card)",
        boxShadow: selected ? "0 0 0 1px color-mix(in srgb, var(--accent) 55%, transparent)" : undefined
      }}
    >
      <div className="release-summary-artwork relative aspect-square w-full rounded-[6px] bg-[var(--bg-soft)]">
        <div className="relative h-full w-full overflow-hidden rounded-[6px]">
        {release.artworkUrl ? (
          <Image
            src={artworkPreviewUrl(release.artworkUrl, 320)}
            alt={`${title} artwork`}
            fill
            sizes={compact ? '(max-width: 480px) 80vw, 200px' : '(max-width: 640px) 46vw, (max-width: 1280px) 25vw, 240px'}
            className="object-cover transition duration-300 group-hover:scale-[1.015]"
            unoptimized
          />
        ) : (
          <div className="flex h-full w-full items-center justify-center" style={{ color: "var(--text-soft)" }}>
            <Disc3 className="h-10 w-10" aria-hidden="true" />
          </div>
        )}
        </div>
        <ReleaseActionsMenu title={title} canDelete={canDelete} busy={busy !== null} onDuplicate={() => void duplicateRelease()} onDelete={() => setDeleteOpen(true)} onBlockedDelete={() => setNotice({ text: "This release cannot be deleted after submission.", error: true })} />
      </div>

      {showFreeReleaseTag ? <div className="mt-3 inline-flex w-fit items-center gap-1.5 rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.09em] text-emerald-600 dark:text-emerald-400"><Gift className="h-3 w-3" />Free release</div> : null}

      <div className="release-summary-meta-row mt-3 flex min-w-0 items-center justify-between gap-3">
        <span
          className="release-summary-badge inline-flex max-w-full rounded-md px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.08em]"
          title={getReleasePortalStageLabel(stage, release)}
          style={getReleasePortalBadgeStyle(stage)}
        >
          {getReleasePortalStageLabel(stage, release)}
        </span>
      </div>

      <h3 className="release-summary-title mt-3 text-[17px] font-semibold leading-tight" title={title} style={{ color: "var(--text)" }}>
        {title}
      </h3>
      <p className="release-summary-subtitle mt-1 text-sm" style={{ color: "var(--text-muted)" }}>
        <span className="block"><span className="capitalize">{release.releaseType}</span> · {trackCount} Track{trackCount === 1 ? "" : "s"}</span><span className="block truncate" title={release.artistName || "Unknown artist"}>{release.artistName || "Unknown artist"}</span>
      </p>

      {release.amendment ? <Link href={`/dashboard/releases/${release.id}?tab=requests&request=${release.amendment.id}`} className="mt-3 block text-xs font-semibold" style={{ color: "var(--text)" }}>{amendmentStatusLabel(release.amendment.status)} ? #{release.amendment.id}</Link> : null}
      <div className="release-summary-actions mt-4">
        <Link
          href={href}
          className="release-summary-action-button pressable inline-flex min-h-9 items-center justify-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-semibold"
          style={{ borderColor: "var(--border)", background: "var(--text)", color: "var(--bg)" }}
          aria-label={`${primaryActionLabel} ${title}`}
        >
          {release.status === "draft" || needsCorrection ? <Pencil className="h-4 w-4" aria-hidden="true" /> : <Settings className="h-4 w-4" aria-hidden="true" />}
          {primaryActionLabel}
        </Link>
      </div>
      {deleteOpen && typeof document !== "undefined" ? createPortal(<div role="dialog" aria-modal="true" aria-labelledby={`delete-title-${release.id}`} className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--overlay)] p-4 backdrop-blur-sm" onKeyDown={(event) => { if (event.key === "Escape" && !busy) setDeleteOpen(false); }}>
        <div className="w-full max-w-md rounded-2xl border p-5 shadow-2xl sm:p-6" style={{ borderColor: "var(--border)", background: "var(--card)" }}>
          <div className="flex items-start justify-between gap-4"><div><h2 id={`delete-title-${release.id}`} className="text-xl font-semibold">Delete this draft?</h2><p className="mt-2 text-sm leading-6" style={{ color: "var(--text-muted)" }}>This draft will be removed from your releases and can no longer be edited.</p></div><button type="button" onClick={() => setDeleteOpen(false)} disabled={busy !== null} aria-label="Close dialog" className="rounded-full p-1.5 hover:bg-[var(--hover)]"><X className="h-5 w-5" /></button></div>
          <div className="mt-6 flex justify-end gap-3"><button type="button" onClick={() => setDeleteOpen(false)} disabled={busy !== null} className="btn-outline pressable">Cancel</button><button type="button" onClick={deleteRelease} disabled={busy !== null} className="pressable rounded-full bg-red-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-60">{busy === "delete" ? "Deleting…" : "Delete"}</button></div>
        </div>
      </div>, document.body) : null}
      {notice && typeof document !== "undefined" ? createPortal(<div role="status" className={`fixed bottom-5 right-5 z-[110] max-w-sm rounded-xl border px-4 py-3 text-sm font-medium text-white shadow-xl ${notice.error ? "border-red-400/30 bg-red-950/95" : "border-emerald-400/30 bg-emerald-950/95"}`}>{notice.text}</div>, document.body) : null}
    </article>
  );
}
// vercel trigger 5
// vercel trigger 7

// vercel trigger 12
