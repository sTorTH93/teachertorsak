import { NextRequest, NextResponse } from 'next/server';

const COOKIE = '__Host-classcheck_session';
const noCache = { 'Cache-Control':'private, no-store, max-age=0', 'X-Content-Type-Options':'nosniff', Vary:'Cookie' };
export function json(status: number, payload: unknown) { return NextResponse.json(payload, {status, headers:noCache}); }
export function sameOrigin(req: NextRequest) {
  const origin=req.headers.get('origin');
  return Boolean(origin && origin === req.nextUrl.origin && req.headers.get('sec-fetch-site') !== 'cross-site');
}
export function session(req: NextRequest) {
  return req.cookies.get(COOKIE)?.value || '';
}
export function cookie(res: NextResponse, token: string, seconds: number) {
  res.cookies.set(COOKIE, token, { secure:true, httpOnly:true, sameSite:'strict', path:'/', maxAge: seconds });
  return res;
}
function authOrigin() {
  const s = process.env.CLASSCHECK_SUPABASE_URL || "";
  return /^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(s) ? s : "";
}
export function configured() { return Boolean(authOrigin() && process.env.CLASSCHECK_SUPABASE_KEY?.startsWith("sb_publishable_") && process.env.CLASSCHECK_TEACHER_EMAIL?.includes("@")); }
export function allowedEmail(candidate:string) {
  return Boolean(configured() && candidate.trim().toLowerCase() === process.env.CLASSCHECK_TEACHER_EMAIL!.trim().toLowerCase());
}
export async function callSupabase(path:string, payload: unknown, token='') {
  const apiKey=process.env.CLASSCHECK_SUPABASE_KEY;
  if (!configured() || !apiKey) throw new Error('Not configured');
  try {
    const response=await fetch(`${authOrigin()}${path}`, {
      method:'POST', cache:'no-store', redirect:'error', signal:AbortSignal.timeout(10000),
      headers:{ 'Content-Type':'application/json', apikey:apiKey,
        ...(path.startsWith('/rest/') ? {'Content-Profile':'classcheck_api'} : {}),
        ...(token ? { Authorization:`Bearer ${token}` } : {}) },
      body:JSON.stringify(payload)
    });
    return { status:response.status, data:await response.json().catch(()=>null) };
  } catch { return {status:503,data:null}; }
}
export function rpc(name:'has_teacher_access'|'list_rooms'|'get_room'|'save_room',payload:object,token:string) {
  return callSupabase('/rest/v1/rpc/'+name,payload,token);
}
export async function readInput(req:NextRequest,limit:number):Promise<unknown> {
  if(!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')) throw new Error('Bad content type');
  if(!req.body || Number(req.headers.get('content-length')||0)>limit) throw new Error('Bad body');
  const read=req.body.getReader(); const decoder=new TextDecoder(); let size=0, value='';
  try {
    while(true) { const {done,value:part}=await read.read(); if(done) break;
      size+=part.byteLength; if(size>limit) { await read.cancel(); throw new Error('Body too large'); }
      value+=decoder.decode(part,{stream:true});
    }
    return JSON.parse(value+decoder.decode());
  } finally { read.releaseLock(); }
}
