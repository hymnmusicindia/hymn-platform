'use client';
import {useEffect,useState} from 'react';
export function useWorkspaceShortcuts(scope:string,active:string,allowed:string[]){
 const [pinned,setPinned]=useState<string[]>([]),[recent,setRecent]=useState<string[]>([]),[ready,setReady]=useState(false);
 const key=`hymn:workspace-shortcuts:v1:${scope}`;
 useEffect(()=>{try{const saved=JSON.parse(localStorage.getItem(key)||'{}');setPinned(Array.isArray(saved.pinned)?saved.pinned.filter((v:unknown)=>typeof v==='string').slice(0,8):[]);setRecent(Array.isArray(saved.recent)?saved.recent.filter((v:unknown)=>typeof v==='string').slice(0,5):[]);}catch{}setReady(true);},[key]);
 useEffect(()=>{if(ready&&active)setRecent(values=>values[0]===active?values:[active,...values.filter(v=>v!==active)].slice(0,5));},[active,ready]);
 useEffect(()=>{if(ready)try{localStorage.setItem(key,JSON.stringify({pinned,recent}));}catch{}},[key,pinned,recent,ready]);
 return {pinned:pinned.filter(v=>allowed.includes(v)),recent:recent.filter(v=>allowed.includes(v)),toggle:(id:string)=>setPinned(values=>values.includes(id)?values.filter(v=>v!==id):[...values,id].slice(-8))};
}
