"use client";

import { EngineerProfileBuilder, type ProfileExtras } from "@/components/engineer-profile-builder";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, BadgeCheck, Clock3 } from "lucide-react";

type Application = { profileExtras?: unknown; id: number; professionalName: string; bio: string; specialties: string[]; genres: string[]; portfolioUrl: string; instagramUrl: string | null; experienceLevel: string; startingPrice: number; turnaroundDays: number; status: string; reviewNote: string | null; createdAt: string; updatedAt: string };
type FormState = { professionalName: string; bio: string; specialties: string[]; genres: string[]; portfolioUrl: string; instagramUrl: string; experienceLevel: "STARTING" | "WORKING" | "ESTABLISHED"; startingPrice: number; turnaroundDays: number };


export function EngineerApplicationForm({ user, application, activeProfile }: { user: { name: string; avatar: string | null }; application: Application | null; activeProfile: { id: number; professionalName: string } | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [editingExisting, setEditingExisting] = useState(false);
  const [error, setError] = useState("");
  const [form] = useState<FormState>({ professionalName: application?.professionalName || user.name, bio: application?.bio || "", specialties: application?.specialties || ["Mixing", "Mastering"], genres: application?.genres || [], portfolioUrl: application?.portfolioUrl || "", instagramUrl: application?.instagramUrl || "", experienceLevel: (application?.experienceLevel as FormState["experienceLevel"]) || "WORKING", startingPrice: application?.startingPrice || 1999, turnaroundDays: application?.turnaroundDays || 5 });

  if (activeProfile) return <section className="engineer-apply-result"><span className="engineer-result-icon"><BadgeCheck /></span><p className="hymn-kicker">Studio engineer</p><h1>You’re ready for projects.</h1><p>{activeProfile.professionalName} is active in HYMN Studio.</p><div><Link href="/studio/engineer" className="btn-primary">Open engineer workspace <ArrowRight size={16}/></Link><Link href="/studio" className="btn-outline">View public Studio</Link></div></section>;


  async function submit(draft: Record<string, unknown>) {
    if (busy) return;
    setBusy(true); setError("");
    try {
      const response = await fetch("/api/studio/engineer-application", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(draft) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || !data.success) throw new Error(data.error || "Could not open your engineer workspace.");
      router.push(data.href || "/studio/engineer"); router.refresh();
    } catch (cause) { setError(cause instanceof Error ? cause.message : "Could not open your engineer workspace."); }
    finally { setBusy(false); }
  }

  const stored = application?.profileExtras as ProfileExtras | null;
  return <EngineerProfileBuilder initial={{ ...form, profileExtras: stored || { photo: user.avatar || "", banner: "", works: [{ title: "", url: form.portfolioUrl, role: "Mixing" }] } }} onSubmit={submit} busy={busy} error={error}/>;
}
