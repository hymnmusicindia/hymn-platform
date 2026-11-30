// Automated source inventory; this does not claim browser or permission coverage.
const fs=require('node:fs'),path=require('node:path');
function files(dir){return fs.readdirSync(dir,{withFileTypes:true}).flatMap(entry=>entry.isDirectory()?files(path.join(dir,entry.name)):[path.join(dir,entry.name)]);}
function referencedSources(file,depth=0,seen=new Set()){
 if(depth>2||seen.has(file))return '';seen.add(file);const source=fs.readFileSync(file,'utf8');let combined=source;
 for(const match of source.matchAll(/(?:from|import)\s*["']([^"']+)["']/g)){
  const spec=match[1];if(!spec.startsWith('@/')&&!spec.startsWith('.'))continue;
  const base=spec.startsWith('@/')?path.resolve(spec.slice(2)):path.resolve(path.dirname(file),spec);
  const dependency=[base+'.ts',base+'.tsx',path.join(base,'index.ts'),path.join(base,'index.tsx')].find(candidate=>fs.existsSync(candidate));
  if(dependency)combined+='\n'+referencedSources(dependency,depth+1,seen);
 }return combined;
}
const routes=files('app').filter(file=>/[/\\](page\.tsx|route\.ts)$/.test(file)).sort().map(file=>{
 const source=fs.readFileSync(file,'utf8'),associated=referencedSources(file),parts=file.split(path.sep),route='/'+parts.slice(1,-1).filter(part=>!part.startsWith('(')).join('/');
 return {route,file:parts.join('/'),kind:file.endsWith('page.tsx')?'page':'api',roleHint:parts.includes('(admin)')||route.startsWith('/api/admin')?'Administrator: actual permission guard remains authoritative':parts.includes('(authenticated)')?'Authenticated / record-scoped; inspect actual guard':'Public or handler-specific access',functionality:[...source.matchAll(/export (?:default )?(?:async )?function\s+(\w+)/g)].map(row=>row[1]),guards:[...source.matchAll(/(?:require\w+|getCurrentUserForPage|getSession|getAdminAccessForPage)\([^)]*\)/g)].map(row=>row[0]),apis:[...new Set([...associated.matchAll(/["'`](\/api\/[^"'` ?]+)/g)].map(row=>row[1]))],databaseEntityCandidates:[...new Set([...associated.matchAll(/prisma\.(\w+)\./g)].map(row=>row[1]))],dependencies:[...source.matchAll(/(?:from|import)\s*["']([^"']+)["']/g)].map(row=>row[1]),dependencyScan:'Direct source and local imports up to two levels; candidate relationships, not execution tracing.',uxProblems:'Per-interface findings and browser coverage are recorded in the delivery report; no inferred defect.',proposedImprovement:'Preserve business contracts; check navigation, responsive controls, recovery and record authorization.',regressionRisks:'Record scoping, integration contracts, deep links and existing state transitions.',implementationStatus:'Existing implementation; changed modules are identified in the report.'};
});
fs.mkdirSync('docs',{recursive:true});fs.writeFileSync('docs/product-route-inventory.jsonl',routes.map(row=>JSON.stringify(row)).join('\n')+'\n');console.log(JSON.stringify({routes:routes.length,pages:routes.filter(row=>row.kind==='page').length,apis:routes.filter(row=>row.kind==='api').length}));

const registry=fs.readFileSync('lib/navigation-sections.ts','utf8'),modules=[];
for(const kind of ['admin','team']){
 const match=registry.match(new RegExp('const '+kind+'Sections[^=]*=\\s*(\\{[\\s\\S]*?\\n\\});'));
 if(!match)continue;
 for(const group of match[1].matchAll(/^\s*(?:"([^"]+)"|(\w+)):\s*\[([^\]]*)\]/gm))for(const item of group[3].matchAll(/"([^"]+)"/g))modules.push({workspace:kind,section:group[1]||group[2],module:item[1],entry:kind==='team'?'/team?module='+item[1]:'/admin?tab='+item[1],authority:'Existing navigation registry and server guards remain authoritative; entry may be an alias to a dedicated route.'});
}
fs.writeFileSync('docs/product-workspace-modules.json',JSON.stringify(modules,null,2)+'\n');console.log('Workspace registry entries: '+modules.length);
