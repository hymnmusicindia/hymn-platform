export type AttentionItem={id:string;title:string;lane:string;status:string;owner:string|null;createdAt:string;updatedAt:string;dueAt:string|null;waitingOn:'HYMN'|'Customer'|'Partner';nextAction:string;href:string;priority:number};
export function attentionOrder(items:AttentionItem[],now=Date.now()){
 return [...items].sort((a,b)=>{
  const overdue=(v:AttentionItem)=>v.dueAt&&Date.parse(v.dueAt)<now?1:0;
  return overdue(b)-overdue(a)||b.priority-a.priority||(a.dueAt?Date.parse(a.dueAt):Infinity)-(b.dueAt?Date.parse(b.dueAt):Infinity)||Date.parse(a.createdAt)-Date.parse(b.createdAt)||a.id.localeCompare(b.id);
 });
}
