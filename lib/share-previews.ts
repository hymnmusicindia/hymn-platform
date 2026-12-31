import registry from './share-previews.json';

export type SharePreview = typeof registry.pages[number];
export const sharePreviewPages: SharePreview[] = registry.pages;
export const sharePreviewVersion = registry.version;

/** Select a fixed, public image. Never fetch an arbitrary URL or expose return-path IDs. */
export function sharePreviewForPath(input:string):SharePreview {
  let url:URL;
  try{url=new URL(input,'https://hymn.invalid');if(url.origin!=='https://hymn.invalid')return registry.pages[0];}catch{return registry.pages[0];}
  const path=url.pathname.replace(/\/+$/,'')||'/';
  const tab=url.searchParams.get('tab');
  const queryPath=tab?`${path}?tab=${encodeURIComponent(tab)}`:null;
  const queryPage=queryPath?registry.pages.find(page=>page.path===queryPath||('aliases' in page&&page.aliases?.includes(queryPath))):undefined;
  if(queryPage)return queryPage;
  const exact=registry.pages.find(page=>page.path===path || ('aliases' in page&&page.aliases?.includes(path)));
  if(exact)return exact;
  return [...registry.pages].filter(page=>page.path!=='/'&&!page.path.includes('?')&&path.startsWith(`${page.path}/`)).sort((a,b)=>b.path.length-a.path.length)[0]??registry.pages[0];
}

export function sharePreviewImage(path:string){return `/assets/share-previews/${sharePreviewForPath(path).id}-${registry.version}.jpg`;}
