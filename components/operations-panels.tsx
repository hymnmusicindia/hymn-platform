"use client";
import {useEffect,useRef,useState,type ReactNode} from 'react';
import s from './marketplace-operations.module.css';
export function OperationsPanels({panels,initial,activeKey,onChange}:{activeKey?:string;onChange?:(key:string)=>void;panels:Array<{key:string;label:string;count?:number;content:ReactNode}>;initial?:string}){
 const [local,setLocal]=useState(initial||panels[0]?.key);const nav=useRef<HTMLElement>(null);
 const active=panels.some(panel=>panel.key===(activeKey||local))?(activeKey||local):panels[0]?.key;
 useEffect(()=>{if(activeKey!==undefined)return;const requested=new URLSearchParams(location.search).get('section');if(requested&&panels.some(panel=>panel.key===requested))setLocal(requested);},[]);
 const setActive=(key:string)=>{setLocal(key);onChange?.(key);if(activeKey===undefined){const url=new URL(location.href);url.searchParams.set('section',key);history.replaceState(history.state,'',url);}};
 return <><nav ref={nav} className={s.tabs} aria-label="Operations sections" onKeyDown={event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;const buttons=[...(nav.current?.querySelectorAll<HTMLButtonElement>('button')||[])],index=buttons.indexOf(document.activeElement as HTMLButtonElement);if(index<0)return;event.preventDefault();const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:(index+(event.key==='ArrowRight'?1:-1)+buttons.length)%buttons.length;buttons[next]?.focus();buttons[next]?.click();}}>{panels.map(panel=><button key={panel.key} type="button" aria-pressed={active===panel.key} onClick={()=>setActive(panel.key)}>{panel.label}{panel.count!==undefined&&<span>{panel.count}</span>}</button>)}</nav><div className={s.panel} key={active}>{panels.find(panel=>panel.key===active)?.content}</div></>;
}
