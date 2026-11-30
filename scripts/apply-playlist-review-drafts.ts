/** Additive, repeatable migration for the private review-draft feature only. */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { prisma } from '../lib/prisma';
async function main(){
 assert.match(process.env.DATABASE_URL||'',/^postgres(?:ql)?:\/\//,'PostgreSQL required.');
 const apply=process.argv.includes('--apply');
 const [before]=await prisma.$queryRaw<Array<{present:string|null}>>`SELECT to_regclass('public.playlist_review_drafts')::text AS present`;
 if(apply)await prisma.$transaction(async tx=>{
  await tx.$executeRaw`SELECT pg_advisory_xact_lock(81422062,1)`;
  const statements=readFileSync('prisma/migrations/20261130090000_playlist_review_drafts/migration.sql','utf8').split(';').map(s=>s.trim()).filter(Boolean);
  assert.equal(statements.length,2);assert.ok(statements.every(s=>/^CREATE (TABLE|INDEX) IF NOT EXISTS/.test(s)));
  for(const statement of statements)await tx.$executeRawUnsafe(statement);
 });
 const columns=await prisma.$queryRaw<Array<{column_name:string}>>`SELECT column_name FROM information_schema.columns WHERE table_schema='public' AND table_name='playlist_review_drafts'`;
 const expected=['id','review_id','actor_id','version','decision','remark','next_step','updated_at'];
 if(apply||before.present)assert.deepEqual(columns.map(row=>row.column_name).sort(),expected.sort());
 console.log(JSON.stringify({feature:'private-playlist-review-drafts',previouslyPresent:Boolean(before.present),apply,tableVerified:columns.length===8,customerRecordsChanged:false,financialRecordsChanged:false}));
}
main().catch(()=>{console.error('Private draft migration failed; no release, payment or customer record mutation was requested.');process.exitCode=1}).finally(()=>prisma.$disconnect());
