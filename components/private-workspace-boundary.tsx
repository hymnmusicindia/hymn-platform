'use client';
import { useEffect } from 'react';
import { clearPrivateWorkspaceStorage } from '@/lib/private-workspace-storage';
export function PrivateWorkspaceBoundary({accountId}:{accountId?:number}){
  useEffect(()=>{
    try{const identity=accountId?String(accountId):'guest',previous=sessionStorage.getItem('hymn-private-workspace-account');if(previous!==identity){const guestJourney=previous==='guest'&&accountId?sessionStorage.getItem('hymn-conversion-session'):null;clearPrivateWorkspaceStorage(false);if(guestJourney)sessionStorage.setItem('hymn-conversion-session',guestJourney);}sessionStorage.setItem('hymn-private-workspace-account',identity);}catch{/* All business access remains server checked. */}
    const ended=(event:StorageEvent)=>{if(event.key==='hymn-workspace-session-ended'&&accountId){clearPrivateWorkspaceStorage(false);window.location.replace('/login');}};
    window.addEventListener('storage',ended);return()=>window.removeEventListener('storage',ended);
  },[accountId]);
  return null;
}
