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
const audits=[];
for(const dir of ['.cache/customer-experience','.cache/sitewide-ux'])if(fs.existsSync(dir))for(const name of fs.readdirSync(dir).filter(name=>/^all-phases-final.*(?<!summary)\.json$/.test(name))){try{const rows=JSON.parse(fs.readFileSync(path.join(dir,name),'utf8'));if(Array.isArray(rows))for(const row of rows)audits.push({...row,evidence:path.join(dir,name).replaceAll('\\','/')});}catch{}}
const changed=new Set(require('node:child_process').execFileSync('git',['diff','--name-only'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}).trim().split('\n'));
for(const name of require('node:child_process').execFileSync('git',['ls-files','--others','--exclude-standard','--','app','components','lib'],{encoding:'utf8'}).trim().split('\n'))if(name)changed.add(name);
function routeEvidence(route){const pattern=new RegExp('^'+route.split('/').map(part=>part.startsWith('[')?'[^/]+':part.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')).join('/')+'$');return audits.filter(row=>pattern.test(row.route.split('?')[0])).map(row=>({role:row.role||'customer',route:row.route,status:row.status,errors:row.errors||[],apiErrors:row.apiErrors||[],views:row.views?.map(view=>({width:view.width,overflow:view.overflow||[],unnamed:view.unnamed||[],images:view.images||[]}))||[{width:row.width,overflow:row.overflow||[],unnamed:row.unnamed||[],images:row.brokenImages||[]}],evidence:row.evidence}));}
function routeDirection(route,api){
 if(api)return 'Preserve the documented handler contract, server authorization, record ownership, bounded input, retry behavior and existing transaction boundaries; see regression evidence for changed handlers.';
 if(route.startsWith('/admin'))return 'Keep responsibility-based navigation, scoped record search, customer context and bounded administrative tables; preserve consequential-action previews and audit evidence.';
 if(route.startsWith('/team'))return 'Keep calls separate from general work; preserve owner workload simulation, eligible reassignment, attribution and permission-aware module navigation.';
 if(route.startsWith('/distribution')||route.includes('/releases')||route.includes('/qc-report'))return 'Make draft continuation, validation requirements, per-track inspection, actual delivery status and contextual support directly discoverable without changing provider or payment rules.';
 if(route.startsWith('/studio')||route.includes('managed-services'))return 'Connect project requirements, files, authorized versioned audio, delivery/revisions and real next actions; retain approval and service limits.';
 if(route.includes('playlist'))return 'Keep discovery requirements/prices clear and connect submission history or queue listening/composer context; preserve private drafts, deadlines and explicit human decisions.';
 if(route.includes('beat')||route.includes('producer')||route.startsWith('/licenses'))return 'Prioritize playable discovery, actual licence terms, catalogue completeness and verified sales/earnings; keep ownership and pricing authoritative.';
 if(route.includes('payout')||route.includes('analytics')||route.includes('checkout'))return 'Explain actual amounts, currency, evidence, pending states and permissible next actions; never invent analytics, financial availability or conversion.';
 if(route.includes('calendar')||route.includes('dashboard')||route.includes('journey'))return 'Connect actual account work through contextual next steps, safe personal views, notifications, dates and resume links; explicitly identify unavailable sources.';
 return 'Keep public content readable, consistent, responsive and accessible; preserve working navigation and explain eligibility or contractual conditions before commitment.';
}
const routes=files('app').filter(file=>/[/\\](page\.tsx|route\.ts)$/.test(file)).sort().map(file=>{
 const source=fs.readFileSync(file,'utf8'),associated=referencedSources(file),parts=file.split(path.sep),route='/'+parts.slice(1,-1).filter(part=>!part.startsWith('(')).join('/');
 const evidence=routeEvidence(route);return {browserEvidence:evidence,route,file:parts.join('/'),kind:file.endsWith('page.tsx')?'page':'api',roleHint:parts.includes('(admin)')||route.startsWith('/api/admin')?'Administrator: actual permission guard remains authoritative':parts.includes('(authenticated)')?'Authenticated / record-scoped; inspect actual guard':'Public or handler-specific access',functionality:[...source.matchAll(/export (?:default )?(?:async )?function\s+(\w+)/g)].map(row=>row[1]),guards:[...source.matchAll(/(?:require\w+|getCurrentUserForPage|getSession|getAdminAccessForPage)\([^)]*\)/g)].map(row=>row[0]),apis:[...new Set([...associated.matchAll(/["'`](\/api\/[^"'` ?]+)/g)].map(row=>row[1]))],databaseEntityCandidates:[...new Set([...associated.matchAll(/prisma\.(\w+)\./g)].map(row=>row[1]))],dependencies:[...source.matchAll(/(?:from|import)\s*["']([^"']+)["']/g)].map(row=>row[1]),dependencyScan:'Direct source and local imports up to two levels; candidate relationships, not execution tracing.',uxProblems:evidence.length?'See browserEvidence for observed runtime findings; external image availability is environment-dependent.':'No runtime finding inferred from source scanning; see workflow integration coverage in report.',proposedImprovement:routeDirection(route,file.endsWith('route.ts')),regressionRisks:'Record scoping, integration contracts, deep links and existing state transitions.',implementationStatus:changed.has(parts.join('/'))?'Updated in this delivery; see report for retained contracts.':'Retained implementation; new routes and shared component changes are identified in the report.'};
});
fs.mkdirSync('docs',{recursive:true});fs.writeFileSync('docs/product-route-inventory.jsonl',routes.map(row=>JSON.stringify(row)).join('\n')+'\n');console.log(JSON.stringify({routes:routes.length,pages:routes.filter(row=>row.kind==='page').length,apis:routes.filter(row=>row.kind==='api').length}));

const registry=fs.readFileSync('lib/navigation-sections.ts','utf8'),modules=[];
for(const kind of ['admin','team']){
 const match=registry.match(new RegExp('const '+kind+'Sections[^=]*=\\s*(\\{[\\s\\S]*?\\n\\});'));
 if(!match)continue;
 for(const group of match[1].matchAll(/^\s*(?:"([^"]+)"|(\w+)):\s*\[([^\]]*)\]/gm))for(const item of group[3].matchAll(/"([^"]+)"/g))modules.push({workspace:kind,section:group[1]||group[2],module:item[1],entry:kind==='team'?'/team?module='+item[1]:'/admin?tab='+item[1],authority:'Existing navigation registry and server guards remain authoritative; entry may be an alias to a dedicated route.'});
}
fs.writeFileSync('docs/product-workspace-modules.json',JSON.stringify(modules,null,2)+'\n');console.log('Workspace registry entries: '+modules.length);
