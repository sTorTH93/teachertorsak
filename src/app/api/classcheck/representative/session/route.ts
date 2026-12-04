import type { NextRequest } from 'next/server';
import {callSupabase,configured,json,readInput,sameOrigin} from '@/lib/secure-server';
import {representativeCookie,representativeEmail} from '@/lib/representative-server';

export async function POST(req:NextRequest){
 if(!sameOrigin(req))return json(403,{error:'คำขอไม่ได้มาจากเว็บ ClassCheck'});
 if(!configured())return json(503,{error:'ระบบเข้าสู่ระบบยังไม่พร้อม'});
 let input:{username?:unknown;password?:unknown};
 try{input=await readInput(req,4096) as typeof input;}catch{return json(400,{error:'กรุณาตรวจข้อมูลที่กรอก'});}
 const email=representativeEmail(input?.username),password=input?.password;
 const invalid=()=>json(401,{error:'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง หรือยังไม่ได้รับสิทธิ์'});
 if(!email||typeof password!=='string'||!password||password.length>256)return invalid();
 const auth=await callSupabase('/auth/v1/token?grant_type=password',{email,password});
 if(auth.status===429)return json(429,{error:'ลองหลายครั้งเกินไป กรุณารอสักครู่'});
 if(auth.status>=500)return json(503,{error:'ติดต่อระบบเข้าสู่ระบบไม่ได้'});
 const token=auth.data?.access_token;
 if(auth.status!==200||typeof token!=='string'||!auth.data?.user?.email_confirmed_at)return invalid();
 const rooms=await callSupabase('/rest/v1/rpc/rep_rooms',{},token);
 if(rooms.status>=500)return json(503,{error:'ติดต่อฐาน ClassCheck ไม่ได้'});
 if(rooms.status!==200||!Array.isArray(rooms.data)||rooms.data.length===0)return invalid();
 return representativeCookie(json(200,{signedIn:true}),token,Math.min(3600,Math.max(0,Number(auth.data?.expires_in)||0)));
}
export async function DELETE(req:NextRequest){
 if(!sameOrigin(req))return json(403,{error:'คำขอไม่ได้มาจากเว็บ ClassCheck'});
 return representativeCookie(json(200,{signedIn:false}),'',0);
}
