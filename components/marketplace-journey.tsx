import Link from 'next/link';
import { ArrowUpRight,Disc3,Headphones,Radio } from 'lucide-react';
import { prisma } from '@/lib/prisma';
import s from './marketplace-journey.module.css';
/** Account-scoped links into existing workflows; never creates or purchases a service. */
export async function MarketplaceJourney({userId,surface}:{userId?:number;surface:'beats'|'studio'}){
 const [purchase,project,release]=userId?await Promise.all([
  prisma.beatPurchase.findFirst({where:{userId,hasAccess:true},orderBy:{purchasedAt:'desc'},select:{id:true,beatId:true,beat:{select:{title:true,genre:true}}}}),
  prisma.studioServiceOrder.findFirst({where:{customerId:userId,status:{notIn:['CANCELLED','REFUNDED','EXPIRED']}},orderBy:{updatedAt:'desc'},select:{publicId:true,projectTitle:true,status:true,sourceBeatPurchaseId:true}}),
  prisma.release.findFirst({where:{userId,archivedAt:null,status:{in:['LIVE','UNDER_REVIEW','APPROVED','SENT_TO_DISTRIBUTOR']}},orderBy:{updatedAt:'desc'},select:{id:true,title:true,status:true}})
 ]):[null,null,null];
 const beatHref=purchase?`/studio?view=engineers&beatPurchaseId=${purchase.id}&genre=${encodeURIComponent(purchase.beat.genre)}`:'/beat-store';
 const items=[
  {icon:Disc3,kicker:'FIND YOUR SOUND',title:purchase?`Keep building on ${purchase.beat.title}`:'Start with a beat that feels like you.',body:purchase?'Your licence, producer credit and purchase stay connected to your next project.':'Explore beats, compare licences and choose the sound for your next recording.',href:purchase&&project?.sourceBeatPurchaseId===purchase.id?`/studio/orders/${project.publicId}`:beatHref,action:purchase?'Continue your recording':'Explore beats'},
  {icon:Headphones,kicker:'FINISH YOUR RECORDING',title:project?project.projectTitle:'Give your recording its final shape.',body:project?['COMPLETED','CUSTOMER_APPROVED'].includes(project.status)?'Your approved master can move into distribution from the project workspace.':'Continue your existing project, files and conversation with your engineer.':'Find a mixing & mastering partner who works in your genre.',href:project?`/studio/orders/${project.publicId}`:purchase?beatHref:'/studio?view=engineers',action:project?'Open your project':'Find an engineer'},
  {icon:Radio,kicker:'RELEASE. THEN REACH.',title:release?release.title:'Turn your recording into a release.',body:release?release.status==='LIVE'?'Your track is live. Explore relevant playlist reviews and your next listeners.':'While your release is in review, you can reserve a playlist pitch for release day.':'When your master is ready, carry it into distribution, then explore playlist pitching.',href:release?`/dashboard/playlists?releaseId=${release.id}`:'/distribution/start',action:release?'Open playlist options':'Prepare a release'}
 ];
 return <section className={s.journey} aria-label="Your connected music journey"><header><span>YOUR NEXT CHAPTER</span><h2>One sound. More possibilities.</h2><p>{surface==='beats'?'From the right beat to your finished recording and next release.':'Keep your beat, project, release and promotion connected.'}</p></header><div>{items.map(({icon:Icon,...item})=><Link key={item.kicker} href={item.href}><span className={s.kicker}><Icon size={16}/>{item.kicker}</span><h3>{item.title}</h3><p>{item.body}</p><strong>{item.action}<ArrowUpRight size={14}/></strong></Link>)}</div></section>;
}
