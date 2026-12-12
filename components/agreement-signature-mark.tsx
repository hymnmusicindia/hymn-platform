import Image from 'next/image';
import { signatureTime, type AgreementSignatureRecord } from '@/lib/agreement-signature';
import s from './agreement-signing.module.css';
export function AgreementSignatureMark({signature}:{signature:AgreementSignatureRecord}){
  return <section className={s.stamp} aria-label={`Signature for ${signature.partyName}`}><small>{signature.party==='A'?'FIRST':'SECOND'} PARTY · {signature.partyName}</small><div className={s.ink}>
    {signature.mode==='TYPED'?<span className={s.typedMark} style={{fontSize:Math.max(10,Math.min(42,420/(signature.name?.length||1))),whiteSpace:'nowrap'}}>{signature.name}</span>:signature.mode==='UPLOADED'&&signature.image?<Image src={signature.image} alt={`Signature of ${signature.name}`} width={420} height={140} unoptimized/>:signature.mode==='DRAWN'?<svg viewBox="0 0 700 220" role="img" aria-label={`Drawn signature of ${signature.name}`}>{signature.strokes?.map((stroke,index)=><polyline key={index} points={stroke.map(p=>`${p.x*700},${p.y*220}`).join(' ')} fill="none" stroke="#191e35" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>)}</svg>:<span>Awaiting signature</span>}
  </div><strong>{signature.name||signature.partyName}</strong><p>{signature.signedAt?signatureTime(signature.signedAt):'Preview only · not recorded'}</p>{signature.signedAt&&<><p>{signature.partyEmail}</p><code>Record {signature.id.slice(0,8)} · v{signature.documentNumber}</code></>}</section>;
}
