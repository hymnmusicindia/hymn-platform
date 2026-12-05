export type ArtworkTextWord = { text: string; confidence: number };
export type ArtworkTextPass = { words: ArtworkTextWord[]; confidence: number; rotated?:boolean };
export const artworkOcrLanguages = {
  eng: 'English / Latin', hin: 'Hindi / Devanagari', ben: 'Bengali', pan: 'Punjabi',
  guj: 'Gujarati', tam: 'Tamil', tel: 'Telugu', kan: 'Kannada', mal: 'Malayalam',
  ori: 'Odia', urd: 'Urdu', ara: 'Arabic', chi_sim: 'Chinese (simplified)',
  chi_tra: 'Chinese (traditional)', jpn: 'Japanese', kor: 'Korean', rus: 'Russian',
  spa: 'Spanish', fra: 'French', deu: 'German', por: 'Portuguese', ita:'Italian',
  pol:'Polish',nld:'Dutch',swe:'Swedish',dan:'Danish',nor:'Norwegian',heb:'Hebrew',tur:'Turkish',ell:'Greek',ron:'Romanian',
} as const;
export type ArtworkOcrLanguage = keyof typeof artworkOcrLanguages;
export function artworkLanguage(language: string): ArtworkOcrLanguage {
  const key = language.toLowerCase().trim().replace(/\s*\([^)]*\)\s*/g,'');
  const aliases: Record<string, ArtworkOcrLanguage> = { hindi:'hin', marathi:'hin', sanskrit:'hin', nepali:'hin', bengali:'ben', assamese:'ben', punjabi:'pan', gujarati:'guj', tamil:'tam', telugu:'tel', kannada:'kan', malayalam:'mal', odia:'ori', oriya:'ori', urdu:'urd', arabic:'ara', chinese:'chi_sim', mandarin:'chi_sim', japanese:'jpn', korean:'kor', russian:'rus', spanish:'spa', french:'fra', german:'deu', portuguese:'por' };
  const additional:Record<string,ArtworkOcrLanguage>={bhojpuri:'hin',rajasthani:'hin',haryanvi:'hin',konkani:'hin',italian:'ita',polish:'pol',dutch:'nld',swedish:'swe',danish:'dan',norwegian:'nor',hebrew:'heb',turkish:'tur',greek:'ell',romanian:'ron'};
  return aliases[key] || additional[key] || (key in artworkOcrLanguages ? key as ArtworkOcrLanguage : 'eng');
}
const tokens = (text: string) => (text.normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g,'').toLocaleLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || []).map(word=>/^[\p{Script=Latin}\p{M}\p{N}]+$/u.test(word)?word.normalize('NFD').replace(/\p{M}/gu,''):word);
export function assessArtworkText(passes: ArtworkTextPass[], allowedNames: string[]) {
  const names = allowedNames.map(tokens).filter(n=>n.length).sort((a,b)=>b.length-a.length);
  const findings = new Map<string, { text: string; confidence: number; passes:Set<number> }>();
  let detected = 0;
  let reliable = 0;
  for (const [passIndex,pass] of passes.entries()) {
    const words = pass.words.flatMap(word=>tokens(word.text).map(text=>({text,confidence:word.confidence})));
    detected += words.filter(w=>!pass.rotated||w.confidence>=85).length;
    reliable += words.filter(w=>w.confidence>=(pass.rotated?85:55)).length;
    const matched = new Set<number>();
    for (let i=0;i<words.length;i++) {
      let length=0;
      for(const name of names){
        const expected=name.join('');let actual='';
        for(let j=i;j<words.length&&j<i+64;j++){
          actual+=words[j].text;
          if(actual===expected){length=j-i+1;break;}
          if(!expected.startsWith(actual))break;
        }
        if(length)break;
      }
      if(length) { for(let j=0;j<length;j++)matched.add(i+j); i+=length-1; }
    }
    for(let i=0;i<words.length;i++) {
      if(matched.has(i)||words[i].confidence<25)continue;
      const group=[words[i]];
      while(i+1<words.length&&!matched.has(i+1)&&words[i+1].confidence>=25&&group.length<16)group.push(words[++i]);
      const text=group.map(w=>w.text).join(' ');
      const confidence=group.reduce((sum,w)=>sum+w.confidence,0)/group.length;
      // Wrong-orientation glyphs can look like fairly confident digits in Indic scripts.
      // Rotation-only evidence needs a stronger reading than upright text.
      if(pass.rotated&&confidence<85)continue;
      // Rotated decorative strokes often produce low-confidence single letters.
      if(text.length===1&&confidence<85)continue;
      const previous=findings.get(text);
      findings.set(text,{text,confidence:Math.max(previous?.confidence||0,confidence),passes:new Set([...(previous?.passes||[]),passIndex])});
    }
  }
  const candidates=[...findings.values()];
  const extra=candidates.filter(item=>item.confidence>=55||item.confidence>=35&&item.passes.size>=2).sort((a,b)=>b.confidence-a.confidence).slice(0,12).map(({text,confidence})=>({text,confidence}));
  return { extra, detected, needsReview: detected===0 || reliable===0 || candidates.some(item=>item.confidence<55), metadataMissing:names.length===0 };
}
