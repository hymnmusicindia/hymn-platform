const privatePrefixes=['hymn-activity:','team-intake:','hymn:team-queue-filters:','hymn-staff-seen:','hymn-team-view:','hymn-review-snooze:','hymn-admin-manual-email-draft-','hymn-consultation-draft-'];
const legacyKeys=['hymn-team-command-history','hymn-team-view','hymn-private-workspace-account','hymn-bio-payment','hymn-referral-welcome','hymn-team-invite','hymn-conversion-session'];
export function isPrivateWorkspaceStorageKey(key:string){return legacyKeys.includes(key)||privatePrefixes.some(prefix=>key.startsWith(prefix));}

/** Explicit logout clears private work backups, while preserving theme, language and public media preferences. */
export function clearPrivateWorkspaceStorage(announce=true){
  for(const name of ['localStorage','sessionStorage'] as const){
    try{const storage=window[name],keys=Array.from({length:storage.length},(_,index)=>storage.key(index)).filter((key):key is string=>!!key);for(const key of keys)if(isPrivateWorkspaceStorageKey(key))storage.removeItem(key);}catch{/* Disabled browser storage must not prevent logout. */}
  }
  if(announce)try{localStorage.setItem('hymn-workspace-session-ended',String(Date.now()));}catch{/* Other tabs will still fail fresh server authorization. */}
}
