import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFImage, PDFName, PDFPage, PDFRef, PDFString, rgb } from 'pdf-lib';
import { signatureTime, type AgreementSignatureRecord } from './agreement-signature';
import { agreementDisplayContent, type AgreementDocument } from './agreement-studio';
import { documentSigningFields, agreementFieldText } from './agreement-fields';

export async function studioAgreementPdf(input:{id:string;number:number;document:AgreementDocument;evidence:Array<{id:string;filename:string;bytes:Uint8Array}>;signatures?:AgreementSignatureRecord[]}){
  const signed=(input.signatures||[]).filter(signature=>signature.signedAt&&signature.name&&signature.mode);
  const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);
  const [normalBytes,boldBytes]=await Promise.all(['manrope-regular.ttf','manrope-bold.ttf'].map(f=>fs.readFile(path.join(process.cwd(),'public/fonts',f))));
  const font=await pdf.embedFont(normalBytes,{subset:true}),bold=await pdf.embedFont(boldBytes,{subset:true});
  const logo=await pdf.embedPng(await fs.readFile(path.join(process.cwd(),'public/assets/hymn-music-logo-white.png')));
  pdf.setTitle(input.document.title);pdf.setSubject(`HYMN Agreement Studio | ${input.id} | Version ${input.number} | ${signed.length?`${signed.length}/2 electronic signing records`:"Unsigned"}`);
  let page!:PDFPage;let y=0;
  let tracked:Array<{page:PDFPage;top:number;bottom:number}>|null=null;
  function newPage(){page=pdf.addPage([595.28,841.89]);page.drawRectangle({x:0,y:772,width:596,height:70,color:rgb(.055,.065,.09)});page.drawImage(logo,{x:44,y:790,width:102,height:34.5});page.drawText('AGREEMENT STUDIO',{x:164,y:804,font:bold,size:8,color:rgb(.8,.81,.85)});page.drawText(signed.length?'ELECTRONIC SIGNING RECORD':'UNSIGNED DOCUMENT',{x:411,y:804,font,size:8,color:rgb(.76,.77,.8)});y=740;}
  function ensure(h:number){if(y-h<65)newPage();}
  function link(p:PDFPage,label:string,x:number,baseline:number,size:number,action:Record<string,string|PDFString|Array<PDFRef|string>>){const ref=pdf.context.register(pdf.context.obj({Type:'Annot',Subtype:'Link',Rect:[x,baseline-3,x+font.widthOfTextAtSize(label,size),baseline+size+3],Border:[0,0,0],A:action}));const list=p.node.Annots();if(list)list.push(ref);else p.node.set(PDFName.of('Annots'),pdf.context.obj([ref]));}
  function text(value:string,heading=false){const size=heading?11:9,used=heading?bold:font,width=507;for(const paragraph of value.split('\n')){let line='';const lines:string[]=[];for(const raw of paragraph.split(/\s+/)){let word=raw;while(used.widthOfTextAtSize(word,size)>width){let part='';for(const char of word){if(used.widthOfTextAtSize(part+char,size)>width)break;part+=char;}if(line){lines.push(line);line='';}lines.push(part);word=word.slice(part.length);}if(used.widthOfTextAtSize(line+(line?' ':'')+word,size)>width){lines.push(line);line=word;}else line+=(line?' ':'')+word;}if(line)lines.push(line);if(!lines.length)lines.push('');for(const line of lines){ensure(size+9);if(tracked){let segment=tracked.at(-1);if(!segment||segment.page!==page){segment={page,top:y+8,bottom:y-18};tracked.push(segment)}else segment.bottom=y-18;}page.drawText(line,{x:44,y,font:used,size,color:heading?rgb(.12,.14,.2):rgb(.23,.25,.3)});if(!heading){for(const match of line.matchAll(/https:\/\/[^\s]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g)){const label=match[0].replace(/[.,;]$/,'');const x=44+font.widthOfTextAtSize(line.slice(0,match.index),size);link(page,label,x,y,size,{S:'URI',URI:PDFString.of(label.includes('://')?label:`mailto:${label}`)});}}y-=size+6;}y-=heading?7:8;}}
  newPage();
  const script=signed.some(signature=>signature.mode==='TYPED')?await pdf.embedFont(await fs.readFile(path.join(process.cwd(),'public/fonts/allura-regular.ttf')),{subset:true}):font;
  const signatureImages=new Map<string,PDFImage>();for(const signature of signed)if(signature.mode==='UPLOADED'&&signature.image)signatureImages.set(signature.id,await pdf.embedPng(Buffer.from(signature.image.split(',')[1],'base64')));
  const placedFields=documentSigningFields(input.document);
  function placed(clause:string,segments?:Array<{page:PDFPage;top:number;bottom:number}>){
    const fields=placedFields.filter(field=>field.clause===clause&&Boolean(field.placement==='content')===Boolean(segments));if(!fields.length)return;
    const laneHeight=130;if(!segments)ensure(laneHeight+18);const top=y;const resumePage=page;
    for(const field of fields){
      const signature=signed.find(item=>item.party===field.party),x=44+field.x*507,w=field.width*507,h=field.height*laneHeight;
      let topY=top-field.y*laneHeight;
      if(segments?.length){let offset=field.y*segments.reduce((sum,part)=>sum+part.top-part.bottom,0),segment=segments[segments.length-1];for(const part of segments){segment=part;if(offset<part.top-part.bottom)break;offset-=part.top-part.bottom;}page=segment.page;topY=Math.min(segment.top,Math.max(segment.bottom+h,segment.top-offset));}
      const label=(field.party==='A'?'First':'Second')+' party / '+field.type;
      page.drawText(label,{x,y:topY-6,font,size:5.5,color:rgb(.5,.46,.55)});
      page.drawLine({start:{x,y:topY-h},end:{x:x+w,y:topY-h},thickness:.5,color:rgb(.72,.69,.77)});
      if(field.type==='signature'&&signature){
        if(signature.mode==='TYPED'){const size=Math.min(28,(w-8)/Math.max(1,script.widthOfTextAtSize(signature.name!,28))*28,h-12);page.drawText(signature.name!,{x:x+4,y:topY-h+8,font:script,size,color:rgb(.12,.13,.2)});}
        else if(signature.mode==='UPLOADED'){const image=signatureImages.get(signature.id)!;const scale=Math.min((w-8)/image.width,(h-12)/image.height);page.drawImage(image,{x:x+4,y:topY-h+3,width:image.width*scale,height:image.height*scale});}
        else for(const stroke of signature.strokes||[])for(let i=1;i<stroke.length;i++)page.drawLine({start:{x:x+4+stroke[i-1].x*(w-8),y:topY-10-stroke[i-1].y*(h-14)},end:{x:x+4+stroke[i].x*(w-8),y:topY-10-stroke[i].y*(h-14)},thickness:1.2,color:rgb(.12,.13,.2)});
      }else{
        const value=agreementFieldText(field,signature);const size=Math.min(9,(w-8)/Math.max(1,font.widthOfTextAtSize(value,9))*9);
        page.drawText(value,{x:x+4,y:topY-h+7,font,size,color:rgb(.24,.23,.29)});
      }
    }
    page=resumePage;if(!segments)y=top-laneHeight-18;
  }
  const content=agreementDisplayContent(input.document);
  function region(anchor:string,render:()=>void){ensure(140);tracked=[];render();const segments=tracked;tracked=null;const last=segments.at(-1);if(last){const used=last.top-last.bottom;if(used<130){const padding=130-used;ensure(padding);if(page===last.page){y-=padding;last.bottom-=padding;}}}placed(anchor,segments);}
  region('Document heading',()=>{text(input.document.title,true);text(`Reference ${input.id} | Version ${input.number}`);text(signed.length?'Prepared through HYMN. Recorded signing marks and timestamps appear in the signing record.':'Prepared through HYMN. Review and arrange valid execution; service payment is not a signature.')});
  content.clauses.forEach((clause,index)=>{region(clause.title,()=>{text(String(index+1).padStart(2,'0')+' / '+clause.title,true);text(clause.body)});placed(clause.title);});
  if(content.footer){region('Document footer',()=>{text(content.footer!.title,true);text(content.footer!.body)});placed(content.footer.title);}
  if(signed.length){newPage();text('Electronic signing record',true);text('Recorded against document version '+input.number+'. The signing time is set by the server. These marks are not certified DSC/Aadhaar eSign or independent identity verification.');for(const signature of signed){text((signature.party==='A'?'First':'Second')+' party / '+signature.partyName,true);text('Signatory name: '+signature.name);text('Signing time: '+signatureTime(signature.signedAt!)+' | UTC '+signature.signedAt);text('Addressed party email: '+signature.partyEmail);text('Record: '+signature.id+' | Document version '+signature.documentNumber);text('Document and evidence SHA-256: '+signature.documentHash);text('Consent record: '+signature.consentVersion+'. Signed through the private email invitation.');}}
  const aiReferences=[...new Set((input.document.clauses.find(clause=>clause.title==='AI content disclosure, evidence and approval limitations')?.body.match(/https:\/\/[^\s]+/g)||[]).map(value=>value.replace(/[.,;]$/,'')))];
  if(aiReferences.length){ensure(90);text('AI evidence and tool references',true);for(const [index,url] of aiReferences.entries()){ensure(30);const label=`Open AI evidence / tool reference ${index+1}`;page.drawText(label,{x:44,y,font,size:9,color:rgb(.2,.22,.55)});link(page,label,44,y,9,{S:'URI',URI:PDFString.of(url)});y-=25;}}
  const evidenceLinks:Array<{page:PDFPage;y:number;label:string;index:number}>=[];
  if(input.evidence.length){ensure(90);text('Authorization evidence',true);text('Click a document name to open its appendix in this PDF. Source restrictions remain applicable.');for(const [index,item]of input.evidence.entries()){ensure(35);const label=`Appendix ${index+1} — ${item.filename.slice(0,70)}`;evidenceLinks.push({page,y,label,index});page.drawText(label,{x:44,y,font,size:9,color:rgb(.2,.22,.55)});y-=28;}}
  const appendixPages:PDFPage[]=[];
  const evidencePages=new Set<PDFPage>();
  for(const item of input.evidence){
    const source=await PDFDocument.load(item.bytes);if(!source.getPageCount())throw Error('An authorization PDF is empty.');
    const embedded=await pdf.embedPages(source.getPages());
    for(const [index,itemPage]of embedded.entries()){
      const target=pdf.addPage([595.28,841.89]);evidencePages.add(target);if(index===0)appendixPages.push(target);
      target.drawText(`Evidence appendix / ${item.filename.slice(0,65)}`,{x:44,y:795,font:bold,size:9,color:rgb(.3,.3,.35)});
      const scale=Math.min(507/itemPage.width,680/itemPage.height);
      target.drawPage(itemPage,{x:44+(507-itemPage.width*scale)/2,y:85+(680-itemPage.height*scale)/2,width:itemPage.width*scale,height:itemPage.height*scale});
      target.drawText('Supplied by the customer. Inclusion does not certify clearance by HYMN.',{x:44,y:28,font,size:7,color:rgb(.4,.4,.45)});
      target.drawText('Back to agreement',{x:44,y:49,font,size:8,color:rgb(.2,.22,.55)});link(target,'Back to agreement',44,49,8,{S:'GoTo',D:[pdf.getPage(0).ref,'Fit']});
    }
  }
  for(const item of evidenceLinks)link(item.page,item.label,44,item.y,9,{S:'GoTo',D:[appendixPages[item.index].ref,'Fit']});
  pdf.getPages().forEach((p,index)=>{if(!evidencePages.has(p)&&p.getHeight()>800)p.drawText(`HYMN | ${input.id.slice(0,8)} | ${index+1} of ${pdf.getPageCount()}`,{x:44,y:34,font,size:7,color:rgb(.45,.46,.5)});});
  return Buffer.from(await pdf.save());
}
