import Link from 'next/link';
import { ArrowLeft, ArrowUpRight, Headphones } from 'lucide-react';
import { CoverArt } from '@/components/cover-art';
import { homePlaylists } from '@/lib/home-playlists';
import { publicPageMetadata } from '@/lib/seo';

export const metadata = publicPageMetadata('Playlists by HYMN', 'Discover independent music across HYMN playlists. Find your next listen.', '/playlists');

export default function PlaylistsPage() {
  return <main className="mx-auto max-w-6xl px-6 py-10 md:py-16">
    <Link href="/" className="inline-flex min-h-11 items-center gap-2 text-sm"><ArrowLeft size={16}/> Back to HYMN</Link>
    <header className="mb-10 mt-8 max-w-2xl">
      <p className="mb-4 flex items-center gap-2 text-xs uppercase tracking-widest" style={{color:'var(--text-muted)'}}><Headphones size={15}/> Curated by HYMN</p>
      <h1 className="text-4xl font-medium tracking-tight md:text-6xl">Your next favourite.<br/>A play away.</h1>
      <p className="mt-5 text-sm leading-7" style={{color:'var(--text-muted)'}}>Independent sounds. Different moods. Explore all our featured playlists on Spotify.</p>
    </header>
    <div className="grid grid-cols-2 gap-x-5 gap-y-9 md:grid-cols-4 md:gap-7">{homePlaylists.map(item=><a key={item.title} href={item.href} target="_blank" rel="noreferrer" className="group block" aria-label={`Listen to ${item.title} on Spotify`}>
      <CoverArt src={item.cover} alt={item.title} width={400} height={400} previewWidth={480} className="aspect-square w-full rounded-2xl object-cover shadow-lg transition-transform duration-300 group-hover:-translate-y-1"/>
      <span className="mt-4 flex items-center justify-between gap-2 text-sm font-medium">{item.title}<ArrowUpRight size={16}/></span>
      <span className="mt-2 block text-xs" style={{color:'var(--text-muted)'}}>Listen on Spotify</span>
    </a>)}</div>
    <div className="mt-14 border-t pt-7" style={{borderColor:'var(--border)'}}><p className="text-lg font-medium">Ready for a fresh pair of ears?</p><Link className="mt-4 inline-flex min-h-11 items-center gap-3 text-sm underline underline-offset-4" href="/login?next=%2Fdashboard%2Fplaylists">Explore playlist reviews <ArrowUpRight size={16}/></Link><p className="mt-3 text-xs leading-6" style={{color:'var(--text-muted)'}}>Reviews provide personal feedback. Playlist placement and streams are not guaranteed.</p></div>
  </main>;
}
