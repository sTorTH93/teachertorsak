import type { NextRequest } from 'next/server';
import { configured,json,readInput,rpc,sameOrigin,session } from '@/lib/secure-server';

const validId=(id:unknown): id is string => typeof id==='string' && /^[a-zA-Z0-9-]{1,80}$/.test(id);
const serviceError=(status:number)=>status===401 ? json(401,{error:'กรุณาเข้าสู่ระบบใหม่'}) : status===403 ? json(403,{error:'บัญชีนี้ไม่มีสิทธิ์เปิดข้อมูล'}) : json(503,{error:'ฐาน ClassCheck ยังไม่ตอบสนอง กรุณาลองใหม่'});
const textField=(x:unknown)=>typeof x==='string' && x.trim().length>0 && x.length<=400;
async function precheck(req:NextRequest) {
  const token=session(req);
  if(!token) return {error:serviceError(401)};
  if(!configured()) return {error:serviceError(503)};
  const access=await rpc('has_teacher_access',{},token);
  if(access.status!==200 || access.data!==true) return {error:serviceError(access.status===200?403:access.status)};
  return {token};
}
export async function GET(req:NextRequest) {
  const {token,error}=await precheck(req); if(error || !token) return error || serviceError(401);
  const id=req.nextUrl.searchParams.get('room');
  if (id!==null && !validId(id)) return json(400,{error:'รหัสห้องไม่ถูกต้อง'});
  const result=await rpc(id?'get_room':'list_rooms',id?{p_id:id}:{},token);
  if(result.status!==200 || !Array.isArray(result.data)) return serviceError(result.status);
  if(id) return result.data.length===1 ? json(200,result.data[0]) : json(404,{error:'ไม่พบห้องนี้ในบัญชีของคุณ'});
  return json(200,result.data);
}
export async function PUT(req:NextRequest) {
  if(!sameOrigin(req)) return json(403,{error:'คำขอไม่ได้มาจากเว็บ ClassCheck'});
  const {token,error}=await precheck(req); if(error || !token) return error || serviceError(401);
  let body:{revision?:number;data?:Record<string,unknown>};
  try { body=await readInput(req,500000) as typeof body; } catch { return json(400,{error:'ข้อมูลห้องไม่ถูกต้องหรือใหญ่เกินไป'}); }
  const data=body?.data, rev=body?.revision;
  if(!data || !validId(data.id) || !Number.isInteger(rev) || rev! < -1 || rev! > 2147483646
    || !textField(data.name) || !textField(data.subject) || !textField(data.teacherName)
    || !Array.isArray(data.subjects) || !data.subjects.every(textField) || !data.subjects.includes(data.subject)
    || typeof data.createdAt!=='string' || !Array.isArray(data.assignments) || !Array.isArray(data.students)
    || !data.submissions || typeof data.submissions!=='object' || Array.isArray(data.submissions)
    || 'teacherPin' in data || 'repPin' in data) return json(400,{error:'ข้อมูลห้องไม่ถูกต้อง'});
  const result=await rpc('save_room',{p_id:data.id,p_expected:rev,p_data:data},token);
  if(result.status!==200) return serviceError(result.status);
  if(!Number.isInteger(result.data)) return json(409,{error:'ห้องมีการแก้ไขจากที่อื่น กรุณาโหลดข้อมูลล่าสุดก่อนบันทึกใหม่'});
  return json(200,{revision:result.data});
}
