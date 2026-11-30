import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { prisma } from '../../lib/prisma';
import { acceptCurrentPolicies,CURRENT_POLICY_REVISION } from '../../lib/policy-agreement';
async function main(){assert.equal(process.env.DATABASE_URL,'postgresql://fixture:fixture@127.0.0.1:55481/customer_fixture');
 const curator=await prisma.user.upsert({where:{email:'review-curator@audit.fixture.invalid'},create:{googleId:'review-curator',email:'review-curator@audit.fixture.invalid',name:'Review Fixture Curator',onboardingDone:true},update:{}});
 await prisma.user.update({where:{id:curator.id},data:{mobile:'+919876543210',onboardingDone:true,onboardingCompletedAt:new Date(),referralPromptCompletedAt:new Date()}});await acceptCurrentPolicies(curator.id,CURRENT_POLICY_REVISION);
 const customer=await prisma.user.findUniqueOrThrow({where:{email:'customer@audit.fixture.invalid'}});
 const listing=await prisma.playlistReviewListing.upsert({where:{slug:'review-workspace-fixture'},create:{slug:'review-workspace-fixture',name:'Independent review fixture',ownerId:curator.id,playlistUrl:'https://open.spotify.com/playlist/1234567890123456789012',description:'Isolated fixture for curator review verification.',genres:'Indie',feeMinor:5000,capacity:20,status:'APPROVED'},update:{}});
 const review=await prisma.playlistReviewRequest.upsert({where:{requestKey:'review-workspace-fixture'},create:{requestKey:'review-workspace-fixture',listingId:listing.id,customerId:customer.id,trackTitle:'Fixture recording for listening',artistName:'Independent Fixture Artist',trackUrl:'https://open.spotify.com/track/1234567890123456789012',pitch:'A fixture recording for isolated workspace checks.',amountMinor:5000,termsVersion:'fixture',status:'IN_REVIEW',dueAt:new Date(Date.now()+86400000)},update:{}});
 writeFileSync('.cache/customer-experience/review-workspace.json',JSON.stringify({curator:{id:curator.id,name:curator.name,email:curator.email,role:'customer'},reviewId:review.id}));console.log('Seeded isolated curator review fixture. No live payments or records used.');}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>prisma.$disconnect());
