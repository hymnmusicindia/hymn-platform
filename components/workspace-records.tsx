"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search } from "lucide-react";
import "./workspace-records.css";
import { workspaceMatch } from '@/lib/workspace-search';
import { csvCell, workspaceKey } from '@/lib/workspace-record-policy';
import type {WorkspaceView} from '@/lib/workspace-preferences-policy';
import {RecordDrawer} from './record-drawer';
import { WorkspaceSavedViews } from './workspace-saved-views';

export type RecordColumn<T> = { key: string; label: string; render: (row: T) => ReactNode; value?: (row: T) => string | number; exportValue?: (row:T)=>string|number; primary?: boolean };

/** A single record-browser interaction across operational and creator modules. */
export function WorkspaceRecords<T>({ rows, columns, rowKey, searchText, noun = "records", searchPlaceholder = "Search records", actions, empty, initialSort, externalSearch = "", searchable = true, exportable = false, viewKey, bulkActions, detail }: {
  rows: T[]; columns: RecordColumn<T>[]; rowKey: (row:T)=>string|number;
  searchText: (row:T)=>string; noun?:string; searchPlaceholder?:string;
  actions?:ReactNode; empty?:ReactNode; initialSort?:string; externalSearch?:string; searchable?:boolean; exportable?:boolean; viewKey?:string; bulkActions?:(selected:T[],clear:()=>void)=>ReactNode; detail?:(row:T)=>{title:string;description?:string;href?:string;content:ReactNode};
}) {
  const [inspected,setInspected]=useState<string|number|null>(null);
  const record=rows.find(row=>rowKey(row)===inspected),inspection=record&&detail?detail(record):null;
  const [hidden,setHidden]=useState<string[]>([]),[widths,setWidths]=useState<Record<string,number>>({}),[selected,setSelected]=useState<Array<string|number>>([]),[namespace,setNamespace]=useState('');
  const signature=columns.map(column=>column.key).join('|');
  useEffect(()=>{setNamespace(viewKey||workspaceKey(location.pathname,noun,signature.split('|')));},[viewKey,noun,signature]);
  useEffect(()=>{setSelected(ids=>ids.filter(id=>rows.some(row=>rowKey(row)===id)));},[rows,rowKey]);
  const shown=columns.filter(column=>column.primary||!hidden.includes(column.key));
  const displayed=shown.length?shown:columns.slice(0,1);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState(initialSort || "");
  const [descending, setDescending] = useState(Boolean(initialSort));
  const [page, setPage] = useState(0);
  const [size, setSize] = useState(10);
  const filtered = useMemo(() => {
    const result = rows.filter(row => workspaceMatch(`${externalSearch} ${query}`,searchText(row))>0);
    const column = columns.find(item => item.key === sort);
    if (column?.value) result.sort((a,b) => {
      const left=column.value!(a), right=column.value!(b);
      const comparison=typeof left === "number" && typeof right === "number" ? left-right : String(left).localeCompare(String(right),undefined,{numeric:true});
      return descending ? -comparison : comparison;
    });
    return result;
  }, [rows, columns, sort, descending, externalSearch, query, searchText]);
  const lastPage=Math.max(0,Math.ceil(filtered.length/size)-1);
  const current=Math.min(page,lastPage);
  const visible=filtered.slice(current*size,current*size+size);
  const selectable=exportable||Boolean(bulkActions),chosen=rows.filter(row=>selected.includes(rowKey(row)));
  function applyView(view:WorkspaceView){setQuery(view.query);setSort(columns.some(column=>column.key===view.sort)?view.sort:'');setDescending(view.descending);setSize(view.size);setHidden(view.hidden.filter(key=>columns.some(column=>column.key===key&&!column.primary)));setWidths(view.widths);setPage(0);setSelected([]);}
  function download(){const source=chosen.length?chosen:filtered,fields=displayed.filter(column=>column.exportValue||column.value);const csv=[fields.map(column=>csvCell(column.label)).join(','),...source.map(row=>fields.map(column=>csvCell((column.exportValue||column.value)!(row))).join(','))].join('\r\n');const url=URL.createObjectURL(new Blob(['\uFEFF'+csv],{type:'text/csv;charset=utf-8'}));const anchor=document.createElement('a');anchor.href=url;anchor.download='hymn-records.csv';anchor.click();setTimeout(()=>URL.revokeObjectURL(url),1000);}
  return <div className="workspace-records">
    <div className="records-toolbar">{searchable ? <label className="records-search"><Search size={16}/><input aria-label={searchPlaceholder} placeholder={searchPlaceholder} value={query} onChange={event=>{setQuery(event.target.value);setPage(0);}}/></label> : null}{actions}<details className="records-columns"><summary>Display</summary><div>{columns.map(column=><label key={column.key}><span><input type="checkbox" checked={column.primary||!hidden.includes(column.key)} disabled={column.primary} onChange={()=>setHidden(keys=>keys.includes(column.key)?keys.filter(key=>key!==column.key):[...keys,column.key])}/>{column.label}</span><input aria-label={`${column.label} column width`} type="range" min={100} max={480} step={20} value={widths[column.key]||180} onChange={event=>setWidths(values=>({...values,[column.key]:Number(event.target.value)}))}/></label>)}</div></details>{exportable&&<button type="button" onClick={download}>Export {chosen.length?'selected':'filtered'} CSV</button>}<span className="records-count" role="status">{filtered.length} {noun}</span></div>
    {namespace&&<WorkspaceSavedViews namespace={namespace} value={{query,sort,descending,size:size as 10|25|50,hidden,widths}} onApply={applyView}/>}
    {chosen.length>0&&<div className="records-bulk" role="region" aria-label="Selected records"><strong>{chosen.length} selected</strong>{bulkActions?.(chosen,()=>setSelected([]))}<button type="button" onClick={()=>setSelected([])}>Clear selection</button></div>}
    {visible.length ? <div className="records-scroll"><table><thead><tr>{selectable&&<th scope="col"><input type="checkbox" aria-label="Select all records on this page" checked={visible.length>0&&visible.every(row=>selected.includes(rowKey(row)))} onChange={event=>setSelected(ids=>event.target.checked?[...new Set([...ids,...visible.map(rowKey)])]:ids.filter(id=>!visible.some(row=>rowKey(row)===id)))}/></th>}{displayed.map(column=><th style={widths[column.key]?{minWidth:widths[column.key]}:undefined} key={column.key} scope="col" aria-sort={sort===column.key?(descending?"descending":"ascending"):undefined}>{column.value?<button onClick={()=>{setDescending(sort===column.key?!descending:false);setSort(column.key);setPage(0);}}>{column.label}{sort===column.key?(descending?<ArrowDown size={12}/>:<ArrowUp size={12}/>):null}</button>:column.label}</th>)}{detail&&<th scope="col">Inspect</th>}</tr></thead><tbody>{visible.map(row=><tr key={rowKey(row)}>{selectable&&<td data-label="Select"><input type="checkbox" aria-label={`Select record ${rowKey(row)}`} checked={selected.includes(rowKey(row))} onChange={()=>setSelected(ids=>ids.includes(rowKey(row))?ids.filter(id=>id!==rowKey(row)):[...ids,rowKey(row)])}/></td>}{displayed.map(column=><td key={column.key} data-label={column.label} data-primary={column.primary||undefined}>{column.render(row)}</td>)}{detail&&<td data-label="Details"><button type="button" className="btn-outline" onClick={()=>setInspected(rowKey(row))}>Inspect record</button></td>}</tr>)}</tbody></table></div>:<div className="records-empty">{query||externalSearch?<><strong>No matching {noun}</strong><p>Try another search or clear your filters.</p>{query ? <button className="btn-outline" onClick={()=>{setQuery("");setPage(0);}}>Clear search</button> : null}</>:empty||<><strong>No {noun} yet</strong><p>Records will appear here when they become available.</p></>}</div>}
    {inspection&&<RecordDrawer title={inspection.title} description={inspection.description} href={inspection.href} onClose={()=>setInspected(null)}>{inspection.content}</RecordDrawer>}
    <footer className="records-pagination"><span>{filtered.length?`${current*size+1}-${Math.min((current+1)*size,filtered.length)} of ${filtered.length}`:`0 ${noun}`}</span><label>Rows <select aria-label="Rows per page" value={size} onChange={event=>{setSize(Number(event.target.value));setPage(0);}}>{[10,25,50].map(value=><option key={value}>{value}</option>)}</select></label><button aria-label="Previous page" disabled={current===0} onClick={()=>setPage(current-1)}><ChevronLeft size={16}/></button><button aria-label="Next page" disabled={current>=lastPage} onClick={()=>setPage(current+1)}><ChevronRight size={16}/></button></footer>
  </div>;
}
