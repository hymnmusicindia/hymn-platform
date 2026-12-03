const fs = require('node:fs');
const path = require('node:path');
const sharp = require('sharp');
const input = 'artifacts/page-composition';
const output = 'docs/previews/page-composition';
async function main() {
  fs.mkdirSync(output, { recursive: true });
  const routes = ['/studio','/studio?view=projects','/studio?tab=releases','/studio?view=engineers','/library','/admin/audit-logs','/admin/leads','/admin/managed-services','/admin/payout-profiles'];
  const selected = new Set();
  for (const route of routes) for (const phase of ['before','after','refined']) for (const width of [390,1440]) selected.add(`${phase}-${route.replace(/[^a-z0-9]/gi,'_')}-${width}.png`);
  for (const file of fs.readdirSync(input)) {
    if (/^(populated|integration)-.*-1440\.png$/.test(file) || /^(populated|integration)-_studio_view_projects-390\.png$/.test(file)) selected.add(file);
  }
  const componentDir = path.join(input,'components');
  const componentResults=path.join(componentDir,'after-fixtures.json');
  if(fs.existsSync(componentResults))fs.copyFileSync(componentResults,path.join(output,'component-checks.json'));
  if (fs.existsSync(componentDir)) for (const file of fs.readdirSync(componentDir)) {
    if (/^after-.*-dark-(390|1440)\.png$/.test(file)) await sharp(path.join(componentDir,file)).webp({quality:85}).toFile(path.join(output,file.replace(/\.png$/,'.webp')));
  }
  for (const file of selected) if (fs.existsSync(path.join(input,file))) await sharp(path.join(input,file)).webp({quality:85}).toFile(path.join(output,file.replace(/\.png$/,'.webp')));
  // Overview sheets show the top of each broad-sweep desktop capture, not full-page certification.
  const overview = fs.readdirSync(input).filter(f=>/^after-.*-1440\.png$/.test(f)).sort();
  for (let offset=0;offset<overview.length;offset+=12) {
    const composites=[];
    for (const [index,file] of overview.slice(offset,offset+12).entries()) {
      const finalFile=file.replace(/^after-/,'refined-');
      const image=await sharp(path.join(input,fs.existsSync(path.join(input,finalFile))?finalFile:file)).resize({width:480}).toBuffer();
      const meta=await sharp(image).metadata();
      const crop=await sharp(image).extract({left:0,top:0,width:480,height:Math.min(320,meta.height)}).toBuffer();
      const label=file.replace(/^after-/,'').replace(/-1440\.png$/,'').replaceAll('&','&amp;').replaceAll('<','&lt;');
      const top=Math.floor(index/3)*350, left=index%3*480;
      composites.push({input:Buffer.from(`<svg width="480" height="30"><rect width="480" height="30" fill="#202020"/><text x="8" y="20" fill="white" font-size="12">${label}</text></svg>`),top,left});
      composites.push({input:crop,top:top+30,left});
    }
    await sharp({create:{width:1440,height:1400,channels:3,background:'#333333'}}).composite(composites).webp({quality:80}).toFile(path.join(output,`overview-${String(offset/12+1).padStart(2,'0')}.webp`));
  }
  console.log(`Exported ${selected.size} requested detail previews and ${Math.ceil(overview.length/12)} overview sheets.`);
}
main().catch(error=>{console.error(error);process.exitCode=1;});
