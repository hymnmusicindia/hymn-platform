'use client';
import { useEffect } from 'react';
import { claimAudio, releaseDetachedAudio } from '@/lib/audio-focus';
export function MediaFocus() {
  useEffect(() => {
    const play = (event: Event) => { if (event.target instanceof HTMLMediaElement) claimAudio(event.target); };
    document.addEventListener('play',play,true);
    const observer=new MutationObserver(releaseDetachedAudio);
    observer.observe(document.body,{childList:true,subtree:true});
    return () => { observer.disconnect(); document.removeEventListener('play',play,true); releaseDetachedAudio(); };
  }, []);
  return null;
}
