import { playlistDraftHttp } from '@/lib/playlist-review-draft-http';
type Context={params:Promise<{id:string}>};
export async function GET(request:Request,context:Context){return playlistDraftHttp(request,(await context.params).id,false);}
export async function PUT(request:Request,context:Context){return playlistDraftHttp(request,(await context.params).id,false);}
