import { redirect } from "next/navigation";
import { loginForTask } from "@/lib/routes";
import Link from "next/link";
import { getCurrentUserForPage } from "@/lib/access";
import { PlaylistReviewMarketplace } from "@/components/playlist-review-marketplace";
export const metadata = { title: "Explore playlists | HYMN" };
export default async function PlaylistsPage({ searchParams }: { searchParams: Promise<{ reviewView?: string; reviewId?: string; playlistId?: string; releaseId?: string }> }) {
  const params = await searchParams;
  if (!await getCurrentUserForPage()) {
    const query=new URLSearchParams();
    if(['curator','submissions','discover'].includes(params.reviewView||''))query.set('reviewView',params.reviewView!);
    for(const key of ['reviewId','playlistId','releaseId'] as const)if(params[key]&&/^[1-9]\d*$/.test(params[key]!))query.set(key,params[key]!);
    redirect(loginForTask('/dashboard/playlists'+(query.size?'?'+query.toString():'')));
  }
  return <main className="hymn-dashboard-shell"><Link href="/dashboard?tab=promotions">← Promotions</Link><h1 className="my-6 text-3xl font-semibold">Explore playlists</h1><PlaylistReviewMarketplace page /></main>;
}
