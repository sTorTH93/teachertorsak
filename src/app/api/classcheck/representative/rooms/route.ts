import type { NextRequest } from 'next/server';
import {callSupabase,configured,json,readInput,sameOrigin} from '@/lib/secure-server';
import {representativeSession} from '@/lib/representative-server';
const idOk=(v:unknown):v is string=>typeof v==='string'&&/^[a-zA-Z0-9-]{1,80}$/.test(v);
const signedOut=()=>json(401,{error:'กรุณาเข้าสู่ระบบใหม่'});
const unavailable=()=>json(503,{error:'ติดต่อฐาน ClassCheck ไม่ได้'});
const notAllowed=()=>json(403,{error:'บัญชีนี้ไม่ได้รับสิทธิ์ในห้องนี้'});
export async function GET(req:NextRequest){
 const token=representativeSession(req);
 if(!token)return signedOut(); if(!configured())return unavailable();
 const id=req.nextUrl.searchParams.get('room');
 if(id!==null&&!idOk(id))return json(400,{error:'รหัสห้องไม่ถูกต้อง'});
 const result=await callSupabase('/rest/v1/rpc/'+(id?'rep_room':'rep_rooms'),id?{p_room:id}:{},token);
 if(result.status===401)return signedOut();
 if(result.status===403)return notAllowed();
 if(result.status!==200)return unavailable();
 if(id && !result.data)return notAllowed();
 if(!id && (!Array.isArray(result.data)||!result.data.length))return notAllowed();
 return json(200,result.data);
}
export async function PATCH(req:NextRequest){
 if(!sameOrigin(req))return notAllowed();
 const token=representativeSession(req);
 if(!token)return signedOut(); if(!configured())return unavailable();
 let input:{room?:unknown;assignment?:unknown;student?:unknown;status?:unknown;revision?:unknown};
 try{input=await readInput(req,4096) as typeof input;}catch{return json(400,{error:'ข้อมูลไม่ถูกต้อง'});}
 const {room,assignment,student,status,revision}=input||{};
 if(Object.keys(input||{}).some(k=>!['room','assignment','student','status','revision'].includes(k))
 ||!idOk(room)||!idOk(assignment)||!idOk(student)||typeof status!=='string'||!['PENDING','SUBMITTED','LATE','NOT_SUBMITTED'].includes(status)
 ||typeof revision!=='number'||!Number.isInteger(revision)||revision<0||revision>2147483646)return json(400,{error:'ข้อมูลไม่ถูกต้อง'});
 const result=await callSupabase('/rest/v1/rpc/rep_set_status',{p_room:room,p_assignment:assignment,p_student:student,p_status:status,p_revision:revision},token);
 if(result.status===401)return signedOut();
 if(result.status===403)return notAllowed();
 if(result.status===400)return json(400,{error:'ไม่พบงานหรือเลขที่นี้ในห้อง'});
 if(result.status!==200)return unavailable();
 if(!Number.isInteger(result.data))return json(409,{error:'ห้องมีการเปลี่ยนแปลง กรุณาโหลดห้องใหม่ก่อนบันทึก'});
 return json(200,{revision:result.data});
}
