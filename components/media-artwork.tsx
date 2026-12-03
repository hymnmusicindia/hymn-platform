'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { Disc3 } from 'lucide-react';
import { artworkPreviewUrl } from '@/lib/artwork-preview';

/** Keep the record identifiable even when a remote cover is missing or fails. */
export function MediaArtwork({ src, className, fallback = <Disc3 size={24}/> }: { src?: string | null; className?: string; fallback?: ReactNode }) {
  const [failed,setFailed]=useState(false);
  useEffect(()=>setFailed(false),[src]);
  return <span className={className} aria-hidden="true">{src&&!failed ? <img src={artworkPreviewUrl(src,192)} alt="" loading="lazy" decoding="async" onError={()=>setFailed(true)}/> : fallback}</span>;
}
