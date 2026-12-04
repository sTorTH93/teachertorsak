'use client';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import type {SubmissionStatus} from '@/types';

type Card={id:string;name:string};
type Room=Card & {revision:number;assignments:{id:string;title:string;subject?:string}[];students:{id:string;number:number}[];statuses:Record<string,SubmissionStatus>};
const statuses = {PENDING:'ยังไม่ตรวจ',SUBMITTED:'ส่งแล้ว',LATE:'ส่งช้า',NOT_SUBMITTED:'ยังไม่ส่ง'} as const;
const path='/api/classcheck/representative';
const primary='rounded-lg bg-blue-700 px-4 py-2 font-semibold text-white disabled:opacity-60';
const control='rounded-lg border border-zinc-300 bg-white px-3 py-2 text-zinc-950 disabled:opacity-60';
async function request<T>(name:string,method='GET',body?:object,signal?:AbortSignal):Promise<T>{
 const res=await fetch(path+name,{method,cache:'no-store',credentials:'same-origin',signal,...(body?{headers:{'Content-Type':'application/json'},body:JSON.stringify(body)}:{})});
 const data=await res.json();
 if(!res.ok)throw Object.assign(new Error(typeof data?.error==='string'?data.error:'ดำเนินการไม่สำเร็จ'),{status:res.status});
 return data;
}
export default function Representative(){
 const [rooms,setRooms]=useState<Card[]|null>(null);
 const [room,setRoom]=useState<Room|null>(null);
 const [assignment,setAssignment]=useState('');
 const [selected,setSelected]=useState('');
 const [nextStatus,setNextStatus]=useState<SubmissionStatus>('PENDING');
 const [busy,setBusy]=useState(false);
 const [ready,setReady]=useState(false);
 const [error,setError]=useState('');
 const [notice,setNotice]=useState('');
 const locked=useRef(false);
 useEffect(()=>{
  const ctrl=new AbortController();
  request<Card[]>('/rooms','GET',undefined,ctrl.signal).then(setRooms).catch(e=>{
    if(!ctrl.signal.aborted&&e.status!==401&&e.status!==403)setError(e.message);
  }).finally(()=>{if(!ctrl.signal.aborted)setReady(true);});
  return ()=>ctrl.abort();
 },[]);
 async function act(fn:()=>Promise<void>){
  if(locked.current)return;locked.current=true;setBusy(true);setError('');setNotice('');
  try{await fn();}catch(e){
   const err=e as Error & {status?:number};
   if(err.status===401||err.status===403){setRooms(null);setRoom(null);}
   setError(err.message||'ดำเนินการไม่สำเร็จ');
  }finally{locked.current=false;setBusy(false);}
 }
 function login(e:FormEvent<HTMLFormElement>){
  e.preventDefault();const form=e.currentTarget,f=new FormData(form);
  void act(async()=>{
   try{
    await request('/session','POST',{username:f.get('username'),password:f.get('password')});
    setRooms(await request<Card[]>('/rooms'));
   }finally{const pw=form.elements.namedItem('password');if(pw instanceof HTMLInputElement)pw.value='';}
  });
 }
 function loadRoom(id:string,keep=false){
  void act(async()=>{
   const r=await request<Room>('/rooms?room='+encodeURIComponent(id));setRoom(r);
   setAssignment(keep&&r.assignments.some(a=>a.id===assignment)?assignment:r.assignments[0]?.id||'');
   setSelected('');
  });
 }
 function save(e:FormEvent<HTMLFormElement>){
  e.preventDefault();
  if(!room||!assignment||!selected)return;
  void act(async()=>{
    const r=await request<{revision:number}>('/rooms','PATCH',{room:room.id,assignment,student:selected,status:nextStatus,revision:room.revision});
    setRoom({...room,revision:r.revision,statuses:{...room.statuses,[assignment+'_'+selected]:nextStatus}});
    setNotice('บันทึกสถานะแล้ว ไม่ได้เปลี่ยนคะแนน');
  });
 }
 return <main className="mx-auto max-w-3xl space-y-5 px-4 py-8 text-zinc-900 dark:text-zinc-100">
   <header className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">ClassCheck สำหรับตัวแทนห้อง</h1>
    {rooms?<button type="button" className={control} disabled={busy} onClick={()=>void act(async()=>{await request('/session','DELETE');setRooms(null);setRoom(null);})}>ออกจากระบบ</button>:
     <Link className="text-blue-700 underline dark:text-blue-300" href="/">เข้าสู่ระบบสำหรับครู</Link>}</header>
   {error&&<p role="alert" className="rounded-lg bg-red-100 p-3 text-red-950">{error}</p>}
   {notice&&<p role="status" className="rounded-lg bg-green-100 p-3 text-green-950">{notice}</p>}
   {!ready?<p role="status">กำลังโหลด…</p>:!rooms?<form onSubmit={login} className="grid max-w-sm gap-4">
     <p>ใช้ชื่อผู้ใช้และรหัสผ่านที่ได้รับจากครู</p>
     <label className="grid gap-1">ชื่อผู้ใช้<input className={control} name="username" autoComplete="username" autoCapitalize="none" maxLength={32} required/></label>
     <label className="grid gap-1">รหัสผ่าน<input className={control} name="password" type="password" autoComplete="current-password" maxLength={256} required/></label>
     <button className={primary} disabled={busy}>เข้าสู่ระบบ</button>
    </form>:!room?<section>
      <h2 className="mb-3 font-semibold">ห้องที่คุณรับผิดชอบ</h2>
      <ul className="grid grid-cols-2 gap-2">{rooms.map(r=><li key={r.id}><button className={control} onClick={()=>loadRoom(r.id)} disabled={busy}>ห้อง {r.name}</button></li>)}</ul>
    </section>:<section className="space-y-4">
      <div className="flex flex-wrap gap-2"><button className={control} disabled={busy} onClick={()=>{setRoom(null);setError('');setNotice('');}}>กลับไปเลือกห้อง</button><button className={control} disabled={busy} onClick={()=>loadRoom(room.id,true)}>โหลดข้อมูลล่าสุด</button></div>
      <h2 className="text-xl font-semibold">ห้อง {room.name}</h2>
      <p>ตัวแทนบันทึกสถานะส่งงานได้เท่านั้น คะแนนเป็นสิทธิ์ครู</p>
      {room.assignments.length===0?<p>ยังไม่มีงานในห้องนี้</p>:<>
       <label className="grid max-w-lg gap-1">เลือกงาน<select className={control} value={assignment} disabled={busy} onChange={e=>{setAssignment(e.target.value);setSelected('');setNotice('');}}>{room.assignments.map(a=><option key={a.id} value={a.id}>{a.subject?a.subject+' · ':''}{a.title}</option>)}</select></label>
       {room.students.length===0?<p>ยังไม่มีเลขที่นักเรียนในห้องนี้</p>:<>
        <form onSubmit={save} className="flex flex-wrap items-end gap-3 rounded-lg border p-3">
         <label className="grid gap-1">เลขที่นักเรียน<select required className={control} value={selected} disabled={busy} onChange={e=>{setSelected(e.target.value);setNextStatus(room.statuses[assignment+'_'+e.target.value]||'PENDING');setNotice('');}}>
          <option value="">เลือกเลขที่</option>{[...room.students].sort((a,b)=>a.number-b.number).map(s=><option key={s.id} value={s.id}>{s.number}</option>)}</select></label>
         <label className="grid gap-1">สถานะ<select className={control} disabled={busy||!selected} value={nextStatus} onChange={e=>setNextStatus(e.target.value as SubmissionStatus)}>{Object.entries(statuses).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
         <button className={primary} disabled={busy||!selected}>บันทึกสถานะ</button>
        </form>
        <table className="w-full text-left"><thead><tr><th scope="col">เลขที่</th><th scope="col">สถานะล่าสุด</th></tr></thead>
        <tbody>{[...room.students].sort((a,b)=>a.number-b.number).map(s=><tr key={s.id} className="border-b"><td className="py-2">{s.number}</td><td>{statuses[room.statuses[assignment+'_'+s.id]||'PENDING']}</td></tr>)}</tbody></table>
       </>}
      </>}
    </section>}
 </main>;
}
