"use client";
import { useEffect, useId, useState } from "react";
import { monthlyPlaylistChange } from "@/lib/playlist-growth-domain";

type Month={month:string;asOf:string;followers:number|null;tracks:number|null};
type Growth={months:Month[];status:string;asOf:string|null};
const monthIndex=(month:string)=>Number(month.slice(0,4))*12+Number(month.slice(5,7));
const monthLabel=(month:string)=>new Date(`${month}-01T00:00:00Z`).toLocaleDateString("en-IN",{month:"short",year:"2-digit",timeZone:"UTC"});
const signed=(value:number)=>`${value>0?"+":""}${value.toLocaleString("en-IN",{maximumFractionDigits:1})}`;

export function PlaylistGrowth({listingId}:{listingId:number}) {
  const [data,setData]=useState<Growth|null>(null),[failed,setFailed]=useState(false);
  const [metric,setMetric]=useState<"followers"|"tracks">("followers"),[attempt,setAttempt]=useState(0);
  const id=useId();
  useEffect(()=>{
    const controller=new AbortController();setFailed(false);
    fetch(`/api/playlist-reviews/growth?listingId=${listingId}`,{signal:controller.signal})
      .then(async response=>{if(!response.ok)throw Error();const body=await response.json();if(!Array.isArray(body.months))throw Error();setData(body);})
      .catch(()=>{if(!controller.signal.aborted)setFailed(true)});
    return()=>controller.abort();
  },[listingId,attempt]);
  const months=data?.months??[];
  const maximum=Math.max(1,...months.map(row=>row[metric]??0));
  const first=monthIndex(months[0]?.month??"2000-01"),last=monthIndex(months.at(-1)?.month??"2000-01");
  const points=months.map(row=>({x:24+(monthIndex(row.month)-first)/Math.max(1,last-first)*312,y:145-(row[metric]??0)/maximum*115,known:row[metric]!==null}));
  // Missing months and unavailable counts break the line instead of inventing history.
  const line=points.map((point,index)=>point.known?`${index>0&&points[index-1].known&&monthIndex(months[index].month)-monthIndex(months[index-1].month)===1?"L":"M"}${point.x},${point.y}`:"").join(" ");
  const latest=months.at(-1),previous=months.at(-2);
  const change=latest?monthlyPlaylistChange({month:latest.month,value:latest[metric]},previous?{month:previous.month,value:previous[metric]}:undefined):null;
  const growthLabel=(row:Month,index:number)=>{
    const before=months[index-1];
    const value=monthlyPlaylistChange({month:row.month,value:row[metric]},before?{month:before.month,value:before[metric]}:undefined);
    return value?`${signed(value.delta)}${value.percent===null?"":` (${signed(value.percent)}%)`}`:index===0?"Baseline":"No prior-month data";
  };
  return <section className="playlist-growth" aria-label="Spotify playlist growth">
    <header><h3>Playlist growth</h3><select aria-label="Growth metric" value={metric} onChange={event=>setMetric(event.target.value as typeof metric)}><option value="followers">Followers</option><option value="tracks">Tracks</option></select></header>
    {failed?<p>Growth is temporarily unavailable. <button type="button" onClick={()=>setAttempt(value=>value+1)}>Try again</button></p>:!data?<p role="status">Loading Spotify observations...</p>:!months.length?<p>{data.status==="ACCESS_RESTRICTED"?"Spotify has restricted access to this playlist’s metrics.":data.status==="METRICS_UNAVAILABLE"?"Spotify does not expose these metrics for this playlist.":"Growth tracking starts with the first available Spotify observation. Monthly history will appear as observations are collected."}</p>:<>
      <div className="playlist-growth-summary" aria-live="polite"><strong>{latest?.[metric]?.toLocaleString("en-IN")??"Unavailable"}<span>{metric}</span></strong>{change?<p data-direction={change.delta<0?"down":"up"}>{signed(change.delta)} {metric}{change.percent!==null?` · ${signed(change.percent)}%`:""}<small>vs. {previous?monthLabel(previous.month):"previous month"}</small></p>:<p>{months.length===1?"First recorded month":"Prior-month comparison unavailable"}</p>}</div>
      <svg className="playlist-growth-line" viewBox="0 0 360 180" role="img" aria-labelledby={`${id}-title ${id}-description`}>
        <title id={`${id}-title`}>{metric} by month</title><desc id={`${id}-description`}>Observed monthly counts connected across consecutive months. Missing months stay disconnected. View monthly data for exact counts and growth.</desc>
        {[30,68,106,145].map(y=><line key={y} x1="16" x2="344" y1={y} y2={y} className="playlist-growth-grid"/>)}
        <path d={line} fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/>
        {points.map((point,index)=>point.known?<g key={months[index].month}><circle cx={point.x} cy={point.y} r="4" fill="currentColor"><title>{monthLabel(months[index].month)}: {months[index][metric]} {metric}. {growthLabel(months[index],index)}</title></circle>{(months.length<=6||index===0||index===months.length-1)&&<text x={point.x} y={point.y-10} textAnchor="middle" className="playlist-growth-value">{months[index][metric]?.toLocaleString("en-IN")}</text>}{(months.length<=6||index%2===0||index===months.length-1)&&<text x={point.x} y="171" textAnchor="middle" className="playlist-growth-axis">{monthLabel(months[index].month)}</text>}</g>:null)}
      </svg>
      <details><summary>View monthly data</summary><table><caption>Latest observed count and month-on-month growth</caption><thead><tr><th>Month</th><th>{metric}</th><th>Monthly change</th></tr></thead><tbody>{months.map((row,index)=><tr key={row.month}><th scope="row">{row.month}</th><td>{row[metric]?.toLocaleString()??"Unavailable"}</td><td>{growthLabel(row,index)}</td></tr>)}</tbody></table></details>
      <p>Source: Spotify API · observed counts, not streams or monthly listeners. Missing months have no recorded data.</p>{data.status!=="AVAILABLE"&&<p>The latest refresh could not obtain current metrics. Earlier observations remain available.</p>}
    </>}
    <small>{data?.asOf&&<>Last observation: {new Date(data.asOf).toLocaleDateString("en-IN",{day:"numeric",month:"short",year:"numeric"})}. </>}Historical counts before tracking began are unavailable.</small>
  </section>;
}
