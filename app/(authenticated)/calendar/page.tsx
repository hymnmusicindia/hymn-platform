import Link from 'next/link';
import { redirect } from 'next/navigation';
import { getCurrentUserForPage } from '@/lib/access';
import {loginForTask,reportReturnPath} from '@/lib/routes';
import { PersonalWorkspace } from '@/components/personal-workspace';
export const metadata = { title: 'Artist calendar | HYMN' };
export default async function ArtistCalendarPage({searchParams}:{searchParams:Promise<{date?:string;event?:string;view?:string}>}) {
  const params=await searchParams,query=new URLSearchParams();for(const key of ['date','event','view'] as const)if(typeof params[key]==='string')query.set(key,params[key]!);
  const destination='/calendar'+(query.size?'?'+query.toString():'');
  if (!await getCurrentUserForPage()) redirect(loginForTask(reportReturnPath(destination)||'/calendar'));
  return <main className="shell py-8"><Link className="text-sm" href="/studio">Back to your workspace</Link><div className="mt-6"><PersonalWorkspace calendar/></div></main>;
}
