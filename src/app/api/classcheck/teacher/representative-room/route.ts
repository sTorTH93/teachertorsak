import type { NextRequest } from 'next/server';
import {callSupabase,configured,createRepresentativeAuth,json,readInput,rpc,sameOrigin,session} from '@/lib/secure-server';

const easyPasswords=new Set(['12345678','87654321','123456789','1234567890','01234567','password','password1','qwertyui','qwerty123','abcdefgh']);

export async function POST(req:NextRequest){
 if(!sameOrigin(req))return json(403,{error:'คำขอไม่ได้มาจากเว็บ ClassCheck'});
 const token=session(req);
 if(!token)return json(401,{error:'กรุณาเข้าสู่ระบบด้วยบัญชีครู'});
 const unavailable=()=>json(503,{error:'ระบบผูกห้องยังไม่พร้อม กรุณาลองใหม่'});
 if(!configured())return unavailable();
 let body:{username?:unknown;roomId?:unknown;password?:unknown;action?:unknown};
 try{body=await readInput(req,2048) as typeof body;}catch{return json(400,{error:'กรุณาตรวจข้อมูลที่กรอก'});}
 const username=typeof body?.username==='string'?body.username.trim().toLowerCase():'',room=body?.roomId;
 if(!/^[a-z0-9][a-z0-9_-]{2,31}$/.test(username)||typeof room!=='string'||!/^[a-zA-Z0-9-]{1,80}$/.test(room))
   return json(400,{error:'กรุณากรอกชื่อผู้ใช้สั้น ๆ เช่น m1_1'});
 const access=await rpc('has_teacher_access',{},token);
 if(access.status===401)return json(401,{error:'กรุณาเข้าสู่ระบบใหม่'});
 if(access.status>=500)return unavailable();
 if(access.status!==200||access.data!==true)return json(403,{error:'เฉพาะบัญชีครูที่ได้รับสิทธิ์'});
 const action=body.action??'bind';
 if(action!=='bind' && action!=='create')return json(400,{error:'คำขอไม่ถูกต้อง'});
 let created=false;
 if(action==='create'){
   const password=body.password;
   if(typeof password!=='string'||password!==password.trim()||password.length<8
      ||new TextEncoder().encode(password).length>72||/^(.)\1+$/u.test(password)||easyPasswords.has(password.toLowerCase()))
     return json(400,{error:'ตั้งรหัสผ่านอย่างน้อย 8 ตัวอักษร ไม่เว้นวรรคหัวท้าย และไม่ใช้รหัสที่เดาง่าย เช่น 12345678'});
   // Check ownership before using any elevated capability. Return no room data.
   const owned=await rpc('list_rooms',{},token);
   if(owned.status===401)return json(401,{error:'กรุณาเข้าสู่ระบบใหม่'});
   if(owned.status!==200||!Array.isArray(owned.data))return unavailable();
   if(!owned.data.some(x=>x?.id===room))return json(403,{error:'คุณไม่มีสิทธิ์สร้างตัวแทนให้ห้องนี้'});
   const status=await createRepresentativeAuth(username,password);
   if(status===400||status===409||status===422)return json(409,{error:'สร้างบัญชีไม่ได้ ชื่ออาจถูกใช้แล้วหรือรหัสไม่ผ่าน ถ้ามีบัญชีแล้วให้เลือกผูกบัญชีเดิม'});
   if(status===429)return json(429,{error:'ส่งคำขอถี่เกินไป กรุณาลองใหม่ภายหลัง'});
   if(status!==200 && status!==201)return json(503,{error:'ยังยืนยันการสร้างบัญชีไม่ได้ ถ้าชื่อนี้มีแล้วให้ใช้ปุ่มผูกบัญชีเดิม'});
   created=true;
 }
 const result=await callSupabase('/rest/v1/rpc/teacher_bind_representative',{p_username:username,p_room:room},token);
 if(result.status===401)return json(401,{error:'กรุณาเข้าสู่ระบบใหม่'});
 if(result.status===403)return json(403,{error:'คุณไม่มีสิทธิ์ผูกบัญชีกับห้องนี้'});
 if(result.status!==200 && created)return json(503,{error:'สร้างบัญชีแล้ว แต่ยังผูกห้องไม่สำเร็จ ใช้ปุ่มผูกบัญชีเดิมแล้วลองอีกครั้ง'});
 if(result.status!==200)return unavailable();
 switch(result.data){
   case 'bound': case 'already_bound': return json(200,{already:result.data==='already_bound',username});
   case 'not_ready': return json(409,{error:'ไม่พบบัญชีตัวแทนที่พร้อมใช้ ตรวจชื่อผู้ใช้และยืนยันบัญชีใน Supabase ก่อน'});
   case 'assigned_elsewhere': return json(409,{error:'บัญชีนี้ผูกกับห้องอื่นอยู่แล้ว ใช้บัญชีแยกสำหรับห้องนี้'});
   default: return unavailable();
 }
}
