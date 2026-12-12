import { publicPageMetadata } from "@/lib/seo";
import type { Metadata } from "next";
import { listStudioEngineers } from "@/lib/studio-services";
import { StudioReadiness } from "@/components/studio-readiness";
export const dynamic="force-dynamic";
export const metadata:Metadata=publicPageMetadata("Free Mix-Readiness Check","Prepare your vocals, stems and references, then find an engineer for your sound and budget.","/studio/readiness");
export default async function ReadinessPage({searchParams}:{searchParams:Promise<{beatPurchaseId?:string}>}){const query=await searchParams,catalog=await listStudioEngineers().then(engineers=>({engineers,unavailable:false})).catch(()=>({engineers:[],unavailable:true}));return <main className="shell py-10"><StudioReadiness beatPurchaseId={Number(query.beatPurchaseId)||undefined} catalogUnavailable={catalog.unavailable} engineers={catalog.engineers.flatMap(e=>e.listings.slice(0,1).map(l=>({slug:e.slug,name:e.professionalName,genres:l.acceptedGenres.length?l.acceptedGenres:e.genres,photo:e.profilePhotoUrl,price:Number(l.standardPrice),days:l.turnaroundDays})))}/></main>}
