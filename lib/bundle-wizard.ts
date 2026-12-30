import { normalizeBundleServices, type BundleService } from './service-bundles';
export type WizardBeat = { id:number; title:string; producer:string; genre:string; bpm:number; previewUrl:string; prices:{mp3:number;wav:number;stems:number}; artwork?:string|null; keySignature?:string|null };
export type WizardEngineer = { promotion?: {id:string;endsAt:string}; id:string; slug:string; name:string; title:string; price:number; beatPrice:number|null; days:number; revisions:number; genres:string[]; photo?:string|null; verified?:boolean; bio?:string; description?:string; deliverables?:string[] };
export type WizardCatalog = { beats:WizardBeat[]; engineers:WizardEngineer[]; unavailable:boolean };
export type WizardDraft = { services:BundleService[]; quantity:number; genre:string; budget:number; beats:{beatId:number;licenseType:'mp3'|'wav'|'stems'}[]; engineerId:string };
export const EMPTY_WIZARD:WizardDraft = {services:[],quantity:1,genre:'',budget:0,beats:[],engineerId:''};
export function readWizardDraft(raw:string|null):WizardDraft {
  try {
    const value=JSON.parse(raw||'null');
    if(!value||typeof value!=='object')return {...EMPTY_WIZARD};
    const seen=new Set<number>();
    return {
      services:normalizeBundleServices(Array.isArray(value.services)?value.services.filter((s:unknown)=>typeof s==='string'):[]),
      quantity:Number.isInteger(value.quantity)&&value.quantity>=1&&value.quantity<=20?value.quantity:1,
      genre:typeof value.genre==='string'?value.genre.slice(0,80):'',
      budget:Number.isSafeInteger(value.budget)&&value.budget>=0&&value.budget<=1_000_000?value.budget:0,
      beats:Array.isArray(value.beats)?value.beats.filter((b:unknown)=>{if(!b||typeof b!=='object')return false;const item=b as {beatId:number;licenseType:string};if(!Number.isSafeInteger(item.beatId)||item.beatId<=0||seen.has(item.beatId)||!['mp3','wav','stems'].includes(item.licenseType))return false;seen.add(item.beatId);return true;}).slice(0,20):[],
      engineerId:typeof value.engineerId==='string'?value.engineerId.slice(0,100):'',
    };
  }catch{return {...EMPTY_WIZARD};}
}
