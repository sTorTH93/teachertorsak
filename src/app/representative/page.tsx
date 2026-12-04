'use client';
import Link from 'next/link';
import {useEffect,useRef,useState} from 'react';
import type {FormEvent} from 'react';
import type {SubmissionStatus} from '@/types';

type Card={id:string;name:string};
type Room=Card & {revision:number;assignments:{id:string;title:string;subject?:string}[];students:{id:string;number:number}[];statuses:Record<string,SubmissionStatus>};
const statuses = {PENDING:'ยังไม่ตรวจ',SUBMITTED:'ส่งแล้ว',LATE:'ส่งช้า',NOT_SUBMITTED:'ไม่ส่ง'} as const;
const actions: {value: SubmissionStatus; label:string; selected:string}[]=[
 {value:'SUBMITTED',label:'ส่ง',selected:'bg-green-100 border-green-500 text-green-950'},
 {value:'LATE',label:'ส่งช้า',selected:'bg-amber-100 border-amber-500 text-amber-950'},
 {value:'NOT_SUBMITTED',label:'ไม่ส่ง',selected:'bg-rose-100 border-rose-500 text-rose-950'},
];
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
 const [numberQuery,setNumberQuery]=useState('');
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
   if(!keep)setNumberQuery('');
  });
 }
 function save(student:{id:string;number:number},nextStatus:SubmissionStatus){
  if(!room||!assignment)return;
  const slot=assignment+'_'+student.id;
  if((room.statuses[slot]||'PENDING')===nextStatus)return;
  void act(async()=>{
    const r=await request<{revision:number}>('/rooms','PATCH',{room:room.id,assignment,student:student.id,status:nextStatus,revision:room.revision});
    setRoom({...room,revision:r.revision,statuses:{...room.statuses,[slot]:nextStatus}});
    setNotice('บันทึกเลขที่ '+student.number+' แล้ว: '+statuses[nextStatus]);
  });
 }
 const query=numberQuery.trim().replace(/[๐-๙]/g, d=>String(d.charCodeAt(0)-0xe50));
 const visibleStudents=[...(room?.students||[])].sort((a,b)=>a.number-b.number).filter(s=>!query||String(s.number).includes(query));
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
       <label className="grid max-w-lg gap-1">เลือกงาน<select className={control} value={assignment} disabled={busy} onChange={e=>{setAssignment(e.target.value);setNotice('');}}>{room.assignments.map(a=><option key={a.id} value={a.id}>{a.subject?a.subject+' · ':''}{a.title}</option>)}</select></label>
       {room.students.length===0?<p>ยังไม่มีเลขที่นักเรียนในห้องนี้</p>:<>
        <label className="flex max-w-xs flex-col gap-1">ค้นหาเลขที่
         <input className={control} type="search" inputMode="numeric" maxLength={8} value={numberQuery} onChange={e=>setNumberQuery(e.target.value)}/>
        </label>
        <p className="text-sm">กดสถานะข้างเลขที่ ระบบจะบันทึกทันที</p>
        {visibleStudents.length===0?<p>ไม่พบเลขที่ที่ค้นหา</p>:
         <table className="w-full text-left" aria-busy={busy}>
          <thead><tr><th scope="col" className="pr-1">เลขที่</th><th scope="col">สถานะล่าสุด</th><th scope="col" className="pl-2">เช็กงาน</th></tr></thead>
          <tbody>{visibleStudents.map(s=>{
           const status=room.statuses[assignment+'_'+s.id]||'PENDING';
           return <tr key={s.id} className="border-b border-zinc-300 dark:border-zinc-700">
            <th scope="row" className="py-2 pr-1">{s.number}</th>
            <td className="pr-1 text-xs sm:text-sm">{statuses[status]}</td>
            <td className="py-2 pl-2"><div className="flex flex-wrap gap-1">
             {actions.map(a=><button type="button" key={a.value} aria-label={a.label+' เลขที่ '+s.number} aria-pressed={status===a.value} disabled={busy}
              className={'min-h-9 rounded-md border px-2 text-sm font-semibold disabled:opacity-60 '+(status===a.value?a.selected:'bg-white text-zinc-950')}
              onClick={()=>save(s,a.value)}>{a.label}</button>)}
             {status!=='PENDING'&&<button type="button" aria-label={'คืนสถานะยังไม่ตรวจ เลขที่ '+s.number} disabled={busy}
              className="min-h-9 rounded-md px-2 text-sm underline disabled:opacity-60"
              onClick={()=>save(s,'PENDING')}>คืนสถานะ</button>}
            </div></td>
           </tr>;
          })}</tbody>
         </table>}
       </>}
      </>}
    </section>}
 </main>;
}
