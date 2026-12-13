import { z } from 'zod';
export const SIGNATURE_CONSENT_VERSION='2026-12-07-v1';
export const SIGNATURE_CONSENT='I have reviewed this exact document version, intend this mark to be my electronic signature, and confirm I am the named party or its authorized signatory. I consent to storing and including my signature, signatory name and recorded signing time with this document. I understand this is a recorded electronic signature, not a certified DSC, Aadhaar eSign, identity verification or notarization, and any required stamping or execution formalities remain my responsibility.';
export const signaturePointSchema=z.object({x:z.number().min(0).max(1),y:z.number().min(0).max(1)}).strict();
export const signatureSubmissionSchema=z.object({
  name:z.string().trim().min(2).max(160),mode:z.enum(['DRAWN','TYPED','UPLOADED']),
  strokes:z.array(z.array(signaturePointSchema).min(2).max(1000)).max(30).optional(),
  image:z.string().max(400000).regex(/^data:image\/png;base64,[A-Za-z0-9+/=]+$/).optional(),
  fieldValues:z.record(z.string().regex(/^[a-zA-Z0-9_-]{1,64}$/),z.string().trim().max(120)).refine(values=>Object.keys(values).length<=60).optional(),
  documentHash:z.string().regex(/^[a-f0-9]{64}$/),consent:z.literal(true),
}).strict().superRefine((value,ctx)=>{
  if(value.mode==='DRAWN'&&(!value.strokes?.length||value.strokes.flat().length>3000||!value.strokes.some(stroke=>stroke.some(point=>Math.hypot(point.x-stroke[0].x,point.y-stroke[0].y)>.02))))ctx.addIssue({code:'custom',path:['strokes'],message:'Draw a signature before continuing.'});
  if(value.mode==='UPLOADED'&&!value.image)ctx.addIssue({code:'custom',path:['image'],message:'Choose a signature image.'});
});
export type SignaturePoint=z.infer<typeof signaturePointSchema>;
export const FIELD_RESPONSES_MARKER='\nField responses (JSON): ';
export function recordedFieldResponses(consentText:string|null):Record<string,string>|undefined {
 if(!consentText?.includes(FIELD_RESPONSES_MARKER))return undefined;
 try{return z.record(z.string(),z.string()).parse(JSON.parse(consentText.split(FIELD_RESPONSES_MARKER).at(-1)!));}catch{return undefined;}
}
export type AgreementSignatureRecord={fieldValues?:Record<string,string>;id:string;party:'A'|'B';partyName:string;partyEmail:string;documentNumber:number;documentHash:string;name:string|null;mode:'DRAWN'|'TYPED'|'UPLOADED'|null;strokes:SignaturePoint[][]|null;image:string|null;signedAt:string|null;mailState:string;expiresAt:string;consentVersion:string};
export const signatureTime=(iso:string)=>new Intl.DateTimeFormat('en-IN',{timeZone:'Asia/Kolkata',year:'numeric',month:'short',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false,timeZoneName:'short'}).format(new Date(iso));
