'use client';
import type { ArtworkOcrLanguage, ArtworkTextPass } from './artwork-text-policy';

/** Images remain in the browser. Only OCR runtime/language files are downloaded. */
export async function scanArtworkText(source: File | string, language: ArtworkOcrLanguage, signal: AbortSignal, onProgress: (message: string)=>void): Promise<ArtworkTextPass[]> {
  const {createWorker, PSM}=await import('tesseract.js');
  let worker: Awaited<ReturnType<typeof createWorker>> | undefined;
  let bitmap: ImageBitmap | undefined;
  let stopped=false;
  let interrupt: (error: Error)=>void = ()=>{};
  const interrupted=new Promise<never>((_,reject)=>{interrupt=reject;});
  const wait=<T,>(job:Promise<T>)=>Promise.race([job,interrupted]);
  const stop=()=>{stopped=true;interrupt(Error('Cover text check timed out or was cancelled.'));void worker?.terminate().catch(()=>{});};
  const timeout=setTimeout(stop,120_000);
  signal.addEventListener('abort',stop,{once:true});
  try {
    if(signal.aborted)throw Error('Scan cancelled.');
    onProgress('Loading artwork…');
    const blob=typeof source==='string' ? await wait(fetch(source,{signal,credentials:'same-origin'}).then(r=>{if(!r.ok)throw Error('Artwork could not be loaded.');return r.blob();})) : source;
    if(blob.size>25*1024*1024)throw Error('Artwork is too large to scan. Review its text manually.');
    bitmap=await wait(createImageBitmap(blob,{resizeWidth:2000,resizeHeight:2000,resizeQuality:'high'}).then(image=>{if(stopped){image.close();throw Error('Scan cancelled.');}return image;}));
    if(!bitmap)throw Error('Artwork could not be decoded.');
    if(stopped||signal.aborted)throw Error('Scan cancelled.');
    const canvas=document.createElement('canvas');canvas.width=2000;canvas.height=2000;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});if(!ctx)throw Error('Artwork scanning is unavailable in this browser.');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,2000,2000);ctx.drawImage(bitmap,0,0,2000,2000);
    onProgress('Loading text recognition…');
    // English remains enabled for URLs, social handles and promotional wording on multilingual covers.
    worker=await wait(createWorker(language==='eng'?'eng':['eng',language],undefined,{errorHandler:()=>{ /* The rejected scan is shown as review-needed in the UI. */ }}).then(created=>{if(stopped){void created.terminate().catch(()=>{});throw Error('Scan cancelled.');}return created;}));
    const recognizer=worker;
    if(!recognizer)throw Error('Text recognition could not start.');
    if(stopped||signal.aborted)throw Error('Scan cancelled.');
    const passes: ArtworkTextPass[]=[];
    for(let index=0;index<4;index++) {
      if(stopped||signal.aborted)throw Error('Scan cancelled.');
      onProgress(`Reading cover text · pass ${index+1} of 4…`);
      if(index===1) {
        const pixels=ctx.getImageData(0,0,2000,2000);
        for(let p=0;p<pixels.data.length;p+=4){const grey=.299*pixels.data[p]+.587*pixels.data[p+1]+.114*pixels.data[p+2];const value=Math.max(0,Math.min(255,(grey-128)*1.6+128));pixels.data[p]=pixels.data[p+1]=pixels.data[p+2]=value;}
        ctx.putImageData(pixels,0,0);
      }
      const input=document.createElement('canvas');input.width=2000;input.height=2000;
      const output=input.getContext('2d')!;
      output.translate(1000,1000);output.rotate(index===2?Math.PI/2:index===3?-Math.PI/2:0);output.drawImage(canvas,-1000,-1000);
      await wait(recognizer.setParameters({tessedit_pageseg_mode:index===1?PSM.AUTO:PSM.SPARSE_TEXT,user_defined_dpi:'300'}));
      const {data}=await wait(recognizer.recognize(input,{rotateAuto:true},{blocks:true,text:true}));
      const words=data.blocks?.flatMap(b=>b.paragraphs.flatMap(p=>p.lines.flatMap(l=>l.words.map(w=>({text:w.text,confidence:w.confidence}))))) || [];
      passes.push({confidence:data.confidence,rotated:index>=2,words:words.length?words:data.text.split(/\s+/).filter(Boolean).map(text=>({text,confidence:data.confidence}))});
      input.width=0;
    }
    return passes;
  } finally {
    clearTimeout(timeout);signal.removeEventListener('abort',stop);bitmap?.close();
    if(worker&&!stopped)await worker.terminate().catch(()=>{});
    if(worker&&stopped)void worker.terminate().catch(()=>{});
  }
}
