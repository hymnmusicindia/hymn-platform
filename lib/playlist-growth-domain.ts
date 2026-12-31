export type PlaylistObservation = { at: string; followers: number | null; tracks: number | null; status: string };
export function monthlyPlaylistChange(current:{month:string;value:number|null},previous?:{month:string;value:number|null}) {
  const index=(month:string)=>Number(month.slice(0,4))*12+Number(month.slice(5,7));
  if(!previous || index(current.month)-index(previous.month)!==1 || current.value===null || previous.value===null)return null;
  const delta=current.value-previous.value;
  return {delta,percent:previous.value>0?delta/previous.value*100:null};
}
/** Latest observed value per calendar month; absent measurements remain unknown. */
export function playlistGrowthMonths(observations: PlaylistObservation[]) {
  const months = new Map<string, PlaylistObservation>();
  for (const row of [...observations].sort((a,b)=>a.at.localeCompare(b.at))) {
    if (row.status === "AVAILABLE" && (row.followers !== null || row.tracks !== null)) months.set(row.at.slice(0,7), row);
  }
  return [...months].map(([month,row])=>({month,asOf:row.at,followers:row.followers,tracks:row.tracks})).slice(-12);
}
