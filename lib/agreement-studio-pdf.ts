import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFImage, PDFName, PDFPage, PDFRef, PDFString, rgb } from 'pdf-lib';
import { signatureTime, type AgreementSignatureRecord } from './agreement-signature';
import type { AgreementDocument } from './agreement-studio';

export async function studioAgreementPdf(input:{id:string;number:number;document:AgreementDocument;evidence:Array<{id:string;filename:string;bytes:Uint8Array}>;signatures?:AgreementSignatureRecord[]}){
  const signed=(input.signatures||[]).filter(signature=>signature.signedAt&&signature.name&&signature.mode);
  const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);
  const [normalBytes,boldBytes]=await Promise.all(['manrope-regular.ttf','manrope-bold.ttf'].map(f=>fs.readFile(path.join(process.cwd(),'public/fonts',f))));
  const font=await pdf.embedFont(normalBytes,{subset:true}),bold=await pdf.embedFont(boldBytes,{subset:true});
  const logo=await pdf.embedPng(await fs.readFile(path.join(process.cwd(),'public/assets/hymnlogowhite.png')));
  pdf.setTitle(input.document.title);pdf.setSubject(`HYMN Agreement Studio | ${input.id} | Version ${input.number} | ${signed.length?`${signed.length}/2 electronic signing records`:"Unsigned"}`);
  let page!:PDFPage;let y=0;
  function newPage(){page=pdf.addPage([595.28,841.89]);page.drawRectangle({x:0,y:772,width:596,height:70,color:rgb(.055,.065,.09)});page.drawImage(logo,{x:44,y:790,width:102,height:34.5});page.drawText('AGREEMENT STUDIO',{x:164,y:804,font:bold,size:8,color:rgb(.8,.81,.85)});page.drawText(signed.length?'ELECTRONIC SIGNING RECORD':'UNSIGNED DOCUMENT',{x:411,y:804,font,size:8,color:rgb(.76,.77,.8)});y=740;}
  function ensure(h:number){if(y-h<65)newPage();}
  function link(p:PDFPage,label:string,x:number,baseline:number,size:number,action:Record<string,string|PDFString|Array<PDFRef|string>>){const ref=pdf.context.register(pdf.context.obj({Type:'Annot',Subtype:'Link',Rect:[x,baseline-3,x+font.widthOfTextAtSize(label,size),baseline+size+3],Border:[0,0,0],A:action}));const list=p.node.Annots();if(list)list.push(ref);else p.node.set(PDFName.of('Annots'),pdf.context.obj([ref]));}
  function text(value:string,heading=false){const size=heading?11:9,used=heading?bold:font,width=507;for(const paragraph of value.split('\n')){let line='';const lines:string[]=[];for(const raw of paragraph.split(/\s+/)){let word=raw;while(used.widthOfTextAtSize(word,size)>width){let part='';for(const char of word){if(used.widthOfTextAtSize(part+char,size)>width)break;part+=char;}if(line){lines.push(line);line='';}lines.push(part);word=word.slice(part.length);}if(used.widthOfTextAtSize(line+(line?' ':'')+word,size)>width){lines.push(line);line=word;}else line+=(line?' ':'')+word;}if(line)lines.push(line);if(!lines.length)lines.push('');for(const line of lines){ensure(size+9);page.drawText(line,{x:44,y,font:used,size,color:heading?rgb(.12,.14,.2):rgb(.23,.25,.3)});if(!heading){for(const match of line.matchAll(/https:\/\/[^\s]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g)){const label=match[0].replace(/[.,;]$/,'');const x=44+font.widthOfTextAtSize(line.slice(0,match.index),size);link(page,label,x,y,size,{S:'URI',URI:PDFString.of(label.includes('://')?label:`mailto:${label}`)});}}y-=size+6;}y-=heading?7:8;}}
  newPage();text(input.document.title,true);text(`Reference ${input.id} | Version ${input.number}`);text(signed.length?'Prepared through HYMN. Recorded signing marks and timestamps appear in the signing record.':'Prepared through HYMN. Review and arrange valid execution; service payment is not a signature.');
  const script=signed.some(signature=>signature.mode==='TYPED')?await pdf.embedFont(await fs.readFile(path.join(process.cwd(),'public/fonts/allura-regular.ttf')),{subset:true}):font;
  function drawSignature(signature:AgreementSignatureRecord){
    ensure(190);text((signature.party==='A'?'First':'Second')+' party / '+signature.partyName,true);ensure(95);
    page.drawRectangle({x:44,y:y-85,width:507,height:85,borderWidth:.6,borderColor:rgb(.85,.86,.9),color:rgb(.99,.99,1)});
    if(signature.mode==='TYPED'){const size=Math.max(10,Math.min(34,455/Math.max(1,script.widthOfTextAtSize(signature.name!,34))*34));page.drawText(signature.name!,{x:59,y:y-53,font:script,size,color:rgb(.1,.12,.2)});}
    else if(signature.mode==='UPLOADED'&&signature.image){const image=signatureImages.get(signature.id)!;const scale=Math.min(455/image.width,72/image.height);page.drawImage(image,{x:59,y:y-78,width:image.width*scale,height:image.height*scale});}
    else if(signature.mode==='DRAWN'){for(const stroke of signature.strokes||[])for(let i=1;i<stroke.length;i++)page.drawLine({start:{x:59+stroke[i-1].x*235,y:y-8-stroke[i-1].y*70},end:{x:59+stroke[i].x*235,y:y-8-stroke[i].y*70},thickness:1.4,color:rgb(.1,.12,.2)});}
    y-=101;text('Signatory name: '+signature.name);text('Signed: '+signatureTime(signature.signedAt!));
  }
  const signatureImages=new Map<string,PDFImage>();for(const signature of signed)if(signature.mode==='UPLOADED'&&signature.image)signatureImages.set(signature.id,await pdf.embedPng(Buffer.from(signature.image.split(',')[1],'base64')));
  input.document.clauses.forEach((clause,index)=>{ensure(60);text(String(index+1).padStart(2,'0')+' / '+clause.title,true);if(clause.title!=='Execution'){text(clause.body);return;}for(const party of ['A','B'] as const){const signature=signed.find(item=>item.party===party);if(signature)drawSignature(signature);else{const label=party==='A'?'First party:':'Second party:';text(clause.body.split('\n').find(line=>line.startsWith(label))||label);text('Signature: ____________________    Date: ____________________');}}text(clause.body.split('\n\n').at(-1)||'');});
  if(signed.length){if(!input.document.clauses.some(clause=>clause.title==='Execution')){text('Execution',true);for(const signature of signed)drawSignature(signature);}newPage();text('Electronic signing record',true);text('Recorded against document version '+input.number+'. The signing time is set by the server. These marks are not certified DSC/Aadhaar eSign or independent identity verification.');for(const signature of signed){text((signature.party==='A'?'First':'Second')+' party / '+signature.partyName,true);text('Signatory name: '+signature.name);text('Signing time: '+signatureTime(signature.signedAt!)+' | UTC '+signature.signedAt);text('Addressed party email: '+signature.partyEmail);text('Record: '+signature.id+' | Document version '+signature.documentNumber);text('Document and evidence SHA-256: '+signature.documentHash);text('Consent record: '+signature.consentVersion+'. Signed through the private email invitation.');}}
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
