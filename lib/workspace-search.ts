/** Rank only the commands/records a caller has already authorised. No data fetching. */
export function searchText(value: string) { return value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim(); }
function closeWord(a: string, b: string) {
  if (a.length < 4 || Math.abs(a.length - b.length) > 1) return false;
  let i=0,j=0,edits=0;
  while(i<a.length && j<b.length){if(a[i]===b[j]){i++;j++;continue;}if(++edits>1)return false;if(a.length===b.length){i++;j++;}else if(a.length>b.length)i++;else j++;}
  return edits+(i<a.length?1:0)+(j<b.length?1:0)<=1;
}
export function workspaceMatch(query: string, text: string) {
  const terms=searchText(query).split(/\s+/).filter(Boolean),haystack=searchText(text),words=haystack.split(' ');
  if(!terms.length)return 1;
  let score=0;
  for(const term of terms){if(haystack.includes(term))score+=words.some(word=>word===term)?5:3;else if(words.some(word=>closeWord(term,word)))score+=1;else return 0;}
  return score+(haystack.startsWith(searchText(query))?5:0);
}
export function rankWorkspaceItems<T>(items: readonly T[], query: string, text: (item:T)=>string):T[]{return items.map((item,index)=>({item,index,score:workspaceMatch(query,text(item))})).filter(row=>row.score>0).sort((a,b)=>b.score-a.score||a.index-b.index).map(row=>row.item);}
