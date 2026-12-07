import 'server-only';
import fs from 'node:fs/promises';
import path from 'node:path';
import fontkit from '@pdf-lib/fontkit';
import { PDFDocument, PDFName, PDFPage, PDFRef, PDFString, rgb } from 'pdf-lib';
import type { AgreementDocument } from './agreement-studio';

export async function studioAgreementPdf(input:{id:string;number:number;document:AgreementDocument;evidence:Array<{id:string;filename:string;bytes:Uint8Array}>}){
  const pdf=await PDFDocument.create();pdf.registerFontkit(fontkit);
  const [normalBytes,boldBytes]=await Promise.all(['manrope-regular.ttf','manrope-bold.ttf'].map(f=>fs.readFile(path.join(process.cwd(),'public/fonts',f))));
  const font=await pdf.embedFont(normalBytes,{subset:true}),bold=await pdf.embedFont(boldBytes,{subset:true});
  const logo=await pdf.embedPng(await fs.readFile(path.join(process.cwd(),'public/assets/hymnlogowhite.png')));
  pdf.setTitle(input.document.title);pdf.setSubject(`HYMN Agreement Studio | ${input.id} | Version ${input.number} | Unsigned`);
  let page!:PDFPage;let y=0;
  function newPage(){page=pdf.addPage([595.28,841.89]);page.drawRectangle({x:0,y:772,width:596,height:70,color:rgb(.055,.065,.09)});page.drawImage(logo,{x:44,y:790,width:102,height:34.5});page.drawText('AGREEMENT STUDIO',{x:164,y:804,font:bold,size:8,color:rgb(.8,.81,.85)});page.drawText('UNSIGNED DOCUMENT',{x:411,y:804,font,size:8,color:rgb(.76,.77,.8)});y=740;}
  function ensure(h:number){if(y-h<65)newPage();}
  function link(p:PDFPage,label:string,x:number,baseline:number,size:number,action:Record<string,string|PDFString|Array<PDFRef|string>>){const ref=pdf.context.register(pdf.context.obj({Type:'Annot',Subtype:'Link',Rect:[x,baseline-3,x+font.widthOfTextAtSize(label,size),baseline+size+3],Border:[0,0,0],A:action}));const list=p.node.Annots();if(list)list.push(ref);else p.node.set(PDFName.of('Annots'),pdf.context.obj([ref]));}
  function text(value:string,heading=false){const size=heading?11:9,used=heading?bold:font,width=507;for(const paragraph of value.split('\n')){let line='';const lines:string[]=[];for(const raw of paragraph.split(/\s+/)){let word=raw;while(used.widthOfTextAtSize(word,size)>width){let part='';for(const char of word){if(used.widthOfTextAtSize(part+char,size)>width)break;part+=char;}if(line){lines.push(line);line='';}lines.push(part);word=word.slice(part.length);}if(used.widthOfTextAtSize(line+(line?' ':'')+word,size)>width){lines.push(line);line=word;}else line+=(line?' ':'')+word;}if(line)lines.push(line);if(!lines.length)lines.push('');for(const line of lines){ensure(size+9);page.drawText(line,{x:44,y,font:used,size,color:heading?rgb(.12,.14,.2):rgb(.23,.25,.3)});if(!heading){for(const match of line.matchAll(/https:\/\/[^\s]+|[\w.+-]+@[\w.-]+\.[A-Za-z]{2,}/g)){const label=match[0].replace(/[.,;]$/,'');const x=44+font.widthOfTextAtSize(line.slice(0,match.index),size);link(page,label,x,y,size,{S:'URI',URI:PDFString.of(label.includes('://')?label:`mailto:${label}`)});}}y-=size+6;}y-=heading?7:8;}}
  newPage();text(input.document.title,true);text(`Reference ${input.id} | Version ${input.number}`);text('Prepared through HYMN. Review and arrange valid execution; service payment is not a signature.');
  input.document.clauses.forEach((clause,index)=>{ensure(60);text(`${String(index+1).padStart(2,'0')} / ${clause.title}`,true);text(clause.body);});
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
