import type { NextRequest } from 'next/server';
import { allowedEmail, callSupabase, configured, cookie, json, readInput, rpc, sameOrigin } from '@/lib/secure-server';

export async function POST(req:NextRequest) {
  if (!sameOrigin(req)) return json(403,{error:'คำขอไม่ได้มาจากเว็บ ClassCheck'});
  if (!configured()) return json(503,{error:'ระบบเข้าสู่ระบบยังไม่เปิดใช้งาน'});
  let input: {email?:unknown,password?:unknown};
  try { input=(await readInput(req,4096)) as typeof input; } catch { return json(400,{error:'กรุณาตรวจข้อมูลที่กรอก'}); }
  const email=input?.email, password=input?.password;
  const invalid=()=>json(401,{error:'อีเมลหรือรหัสผ่านไม่ถูกต้อง หรือบัญชียังไม่ได้รับสิทธิ์'});
  if(typeof email!=='string' || typeof password!=='string' || !password || password.length>256 || !allowedEmail(email)) return invalid();
  const result=await callSupabase('/auth/v1/token?grant_type=password',{email:email.trim().toLowerCase(),password});
  if(result.status===429) return json(429,{error:'ลองหลายครั้งเกินไป กรุณารอสักครู่'});
  if(result.status>=500) return json(503,{error:'ติดต่อระบบเข้าสู่ระบบไม่ได้ กรุณาลองใหม่'});
  const token=result.data?.access_token;
  if(result.status!==200 || typeof token!=='string' || !result.data?.user?.email_confirmed_at) return invalid();
  const access=await rpc('has_teacher_access',{},token);
  if(access.status>=500) return json(503,{error:'ติดต่อฐาน ClassCheck ไม่ได้ กรุณาลองใหม่'});
  if(access.status!==200 || access.data!==true) return invalid();
  return cookie(json(200,{signedIn:true}),token, Math.min(3600,Math.max(0,Number(result.data?.expires_in)||0)));
}
export async function DELETE(req:NextRequest) {
  if (!sameOrigin(req)) return json(403,{error:'คำขอไม่ได้มาจากเว็บ ClassCheck'});
  return cookie(json(200,{signedIn:false}),'',0);
}
