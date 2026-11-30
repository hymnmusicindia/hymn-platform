"use client";

import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import Link from "next/link";
import type {WorkspacePreferences} from '@/lib/workspace-preferences-policy';
import {workspaceKey} from '@/lib/workspace-record-policy';
import { workspaceMatch, rankWorkspaceItems } from "@/lib/workspace-search";
import { Search } from "lucide-react";
import styles from "./global-search.module.css";

type Result = { id: string; kind: string; title: string; detail: string; href: string };
type Api = <T>(resource: string, body?: unknown) => Promise<T>;

const kindLabel: Record<string, string> = {
  contact: "Contact",
  task: "Work",
  consultation: "Consultation",
  lead: "Lead",
  command: "Workspace",
  member: "Team member",
};

export function TeamGlobalSearch({ api, commands = [], onCreateTask, workspaceId = "current" }: { workspaceId?:string; api: Api; commands?: Result[]; onCreateTask?: () => void }) {
  const [query, setQuery] = useState("");
  const [items, setItems] = useState<Result[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const [recent, setRecent] = useState<string[]>([]);
  const matches = (title: string) => workspaceMatch(query,title)>0;
  const commandItems = rankWorkspaceItems(commands,query,item=>item.title+' '+item.detail).sort((a,b)=>query.trim()?0:recent.indexOf(b.id)-recent.indexOf(a.id));
  const results = [...(onCreateTask && matches('Create task') ? [{ id: 'create-task', kind: 'command', title: 'Create task', detail: 'Start a new delegated task', href: '#' }] : []), ...commandItems, ...items];
  const commandHistory=useRef<WorkspacePreferences|null>(null),[historyNotice,setHistoryNotice]=useState('');
  const historyNamespace=workspaceKey(workspaceId,'team-command-history',[]);
  useEffect(()=>{try{localStorage.removeItem('hymn-team-command-history');}catch{}},[]);
  useEffect(()=>{if(!open)return;const abort=new AbortController();fetch(`/api/workspace-preferences/${historyNamespace}`,{cache:'no-store',signal:abort.signal}).then(async response=>{const body=await response.json();if(!response.ok)throw Error();return body;}).then(body=>{commandHistory.current=body;setRecent(body.commands||[]);setHistoryNotice('');}).catch(()=>{if(!abort.signal.aborted)setHistoryNotice('Recent tools are available for this session; saved history could not load.');});return()=>abort.abort();},[open,historyNamespace]);
  function rememberCommand(id:string){const next=[...recent.filter(value=>value!==id),id].slice(-6);setRecent(next);const previous=commandHistory.current;if(!previous)return;void fetch(`/api/workspace-preferences/${historyNamespace}`,{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({...previous,commands:next})}).then(async response=>{const body=await response.json();if(!response.ok)throw Error();commandHistory.current=body;setHistoryNotice('');}).catch(()=>setHistoryNotice('Recent tools could not save. Reopen search to reload your saved history.'));}
  const input = useRef<HTMLInputElement>(null);
  const links = useRef<(HTMLAnchorElement | null)[]>([]);
  const listId = "team-global-search-results";

  useEffect(() => {
    const focusSearch = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        input.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", focusSearch);
    return () => window.removeEventListener("keydown", focusSearch);
  }, []);

  useEffect(() => {
    if (query.trim().length < 2) {
      setItems([]);
      setError("");
      setLoading(false);
      return;
    }
    let activeRequest = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      api<{ items: Result[] }>(`team-search?q=${encodeURIComponent(query.trim())}`)
        .then(result => {
          if (activeRequest) {
            setItems(result.items);
            setError("");
            setActive(0);
          }
        })
        .catch(cause => {
          if (activeRequest) setError(cause instanceof Error ? cause.message : "Search is unavailable.");
        })
        .finally(() => {
          if (activeRequest) setLoading(false);
        });
    }, 180);
    return () => {
      activeRequest = false;
      window.clearTimeout(timer);
    };
  }, [api, query]);

  function onKeyDown(event: ReactKeyboardEvent<HTMLInputElement | HTMLAnchorElement>) {
    if (event.key === "Escape") {
      setOpen(false);
      input.current?.focus();
    } else if ((event.key === "ArrowDown" || event.key === "ArrowUp") && results.length) {
      event.preventDefault();
      setOpen(true);
      const currentIndex = links.current.findIndex(link => link === document.activeElement);
      const step = event.key === "ArrowDown" ? 1 : -1;
      const next = currentIndex < 0 ? 0 : (currentIndex + step + results.length) % results.length;
      setActive(next);
      links.current[next]?.focus();
    } else if (event.key === "Enter" && results.length && event.currentTarget === input.current) {
      event.preventDefault();
      links.current[active]?.click();
    }
  }

  return <div className={styles.search} onBlur={event => {
    if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false);
  }}>
    <Search size={16} aria-hidden="true"/>
    <input
      ref={input}
      type="search"
      role="combobox"
      aria-label="Search contacts, consultations and work"
      aria-autocomplete="list"
      aria-expanded={open}
      aria-controls={listId}
      placeholder="Search contacts, consultations, work…"
      value={query}
      onFocus={() => setOpen(true)}
      onChange={event => { setQuery(event.target.value); setOpen(true); }}
      onKeyDown={onKeyDown}
    />
    <kbd>Ctrl K</kbd>
    {open ? <div id={listId} className={styles.results} role="listbox" aria-label="Search results">
      {loading ? <p role="status">Searching…</p> : null}
      {error ? <p className={styles.error} role="alert">{error}</p> : null}{historyNotice&&<p role="status">{historyNotice}</p>}
      {!loading && !error && !results.length ? <p>No accessible workspaces or records matched that search.</p> : null}
      {results.map((item, index) => <Link
        key={`${item.kind}:${item.id}`}
        ref={element => { links.current[index] = element; }}
        className={styles.result}
        href={item.href}
        role="option"
        aria-selected={active === index}
        onMouseEnter={() => setActive(index)}
        onKeyDown={onKeyDown}
        onClick={event => { setOpen(false); if (item.id === 'create-task') { event.preventDefault(); onCreateTask?.(); } else if (item.kind === 'command') { rememberCommand(item.id); } }}
      >
        <span className={styles.kind}>{kindLabel[item.kind] || "Record"}</span>
        <span className={styles.copy}><strong>{item.title}</strong><small>{item.detail}</small></span>
      </Link>)}
    </div> : null}
  </div>;
}
