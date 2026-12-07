import type { Metadata } from 'next';
import { AgreementSigning } from '@/components/agreement-signing';
export const dynamic='force-dynamic';
export const metadata:Metadata={title:'Private agreement signing | HYMN',robots:{index:false,follow:false},referrer:'no-referrer'};
export default async function SigningPage({params}:{params:Promise<{token:string}>}){const {token}=await params;return <AgreementSigning token={/^[a-f0-9]{64}$/.test(token)?token:''}/>;}
