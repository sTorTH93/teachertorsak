'use client';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import type { FormEvent } from 'react';
import { BookOpen, LogOut, Plus } from 'lucide-react';
import AssignmentCheckerView from '@/components/AssignmentCheckerView';
import AssignmentsManagerView from '@/components/AssignmentsManagerView';
import GradebookReportView from '@/components/GradebookReportView';
import StudentsManagerView from '@/components/StudentsManagerView';
import { classroomForSubject, mergeSubjectClassroom } from '@/lib/classrooms';
import type { Classroom } from '@/types';

type RoomCard={id:string;name:string;subject:string};
type Room={data:Classroom;revision:number};
type Tab='check'|'gradebook'|'assignments'|'students';
const button='rounded-xl border border-zinc-300 px-4 py-2 font-semibold dark:border-zinc-600 disabled:opacity-50';
const primary='rounded-xl bg-blue-700 px-4 py-2 font-semibold text-white hover:bg-blue-800 disabled:opacity-50';
const field='w-full rounded-xl border border-zinc-300 bg-white p-3 dark:border-zinc-600 dark:bg-zinc-900';
const settings={cache:'no-store',credentials:'same-origin'} as const;

export default function Home() {
 const router=useRouter();
 const [rooms,setRooms]=useState<RoomCard[]|null>(null);
 const [room,setRoom]=useState<Room|null>(null);
 const [signedIn,setSignedIn]=useState(false);
 const [ready,setReady]=useState(false);
 const [busy,setBusy]=useState(false);
 const [error,setError]=useState('');
 const [saved,setSaved]=useState('');
 const [bindingRoom,setBindingRoom]=useState<string|null>(null);
 const [bindMode,setBindMode]=useState<'bind'|'create'>('bind');
 const [editing,setEditing]=useState<'new'|'edit'|null>(null);
 const [tab,setTab]=useState<Tab>('check');
 const [subject,setSubject]=useState('');
 const [email,setEmail]=useState('');
 const [password,setPassword]=useState('');
 const busyRef=useRef(false);
 const reset=()=>{setRooms(null);setRoom(null);setEditing(null);setBindingRoom(null);setSignedIn(false);setSaved('');};
 function start(){if(busyRef.current)return false;busyRef.current=true;setBusy(true);setError('');setSaved('');return true;}
 function end(){busyRef.current=false;setBusy(false);}
 async function response(r:Response){
   const data=await r.json();
   if(!r.ok) {
     if(r.status===401 || r.status===403) reset();
     throw new Error(typeof data?.error==='string'?data.error:'ดำเนินการไม่สำเร็จ');
   }
   return data;
 }
 function showError(e:unknown){setError(e instanceof Error?e.message:'ดำเนินการไม่สำเร็จ');}
 useEffect(()=>{
   const ctrl=new AbortController();
   fetch('/api/classcheck/rooms',{...settings,signal:ctrl.signal}).then(async r=>{
     if(r.ok){setRooms(await r.json());setSignedIn(true);}
     else if(r.status!==401) {const x=await r.json();setError(x.error);}
   }).catch(()=>{if(!ctrl.signal.aborted)setError('ติดต่อระบบไม่ได้');})
   .finally(()=>{if(!ctrl.signal.aborted)setReady(true);});
   return ()=>ctrl.abort();
 },[]);
 async function loadRooms(){
   setRooms(await response(await fetch('/api/classcheck/rooms',settings)));
   setRoom(null);setEditing(null);setBindingRoom(null);
 }
 async function login(e:FormEvent){
   e.preventDefault();if(!start())return;
   try{
     const identifier=email.trim(), teacher=identifier.includes('@');
     await response(await fetch(teacher?'/api/classcheck/session':'/api/classcheck/representative/session',{...settings,method:'POST',
       headers:{'Content-Type':'application/json'},body:JSON.stringify(teacher?{email:identifier,password}:{username:identifier,password})}));
     if(teacher){await loadRooms();setSignedIn(true);}
     else router.push('/representative');
   }catch(e){showError(e);}
   finally{setPassword('');end();}
 }
 async function logout(){
   if(!start())return;
   try{await response(await fetch('/api/classcheck/session',{...settings,method:'DELETE'}));reset();}
   catch(e){showError(e);}
   finally{end();}
 }
 async function openRoom(id:string){
   if(!start())return;
   try{setRoom(await response(await fetch('/api/classcheck/rooms?room='+encodeURIComponent(id),settings)));setSubject('');setTab('check');setEditing(null);setBindingRoom(null);}
   catch(e){showError(e);}
   finally{end();}
 }
 async function saveRoom(data:Classroom,revision:number){
   if(!start())return;
   try{
     const result=await response(await fetch('/api/classcheck/rooms',{...settings,method:'PUT',
       headers:{'Content-Type':'application/json'},body:JSON.stringify({revision,data})}));
     setRoom({data,revision:result.revision});setEditing(null);setSaved('บันทึกแล้ว');
     if(revision===-1){setTab('check');setSubject(data.subject);}
   }catch(e){showError(e);}
   finally{end();}
 }
 async function bindRepresentative(e:FormEvent<HTMLFormElement>,roomId:string,roomName:string){
   e.preventDefault();if(!start())return;
   const element=e.currentTarget, form=new FormData(element);
   const password=form.get('password');
   if(bindMode==='create' && password!==form.get('confirmPassword')){setError('รหัสผ่านที่กรอกสองครั้งไม่ตรงกัน');end();return;}
   try{
     const result=await response(await fetch('/api/classcheck/teacher/representative-room',{...settings,method:'POST',
       headers:{'Content-Type':'application/json'},body:JSON.stringify({roomId,username:form.get('username'),action:bindMode,...(bindMode==='create'?{password}:{})})}));
     setBindingRoom(null);
     setSaved(result.already?`${result.username} ผูกกับห้อง ${roomName} อยู่แล้ว`:`ผูก ${result.username} กับห้อง ${roomName} แล้ว`);
   }catch(e){showError(e);}
   finally{for(const name of ['password','confirmPassword']){const input=element.elements.namedItem(name);if(input instanceof HTMLInputElement)input.value='';}end();}
 }
 function editRoom(e:FormEvent<HTMLFormElement>){
   e.preventDefault();
   const f=new FormData(e.currentTarget), name=String(f.get('room')||'').trim(), newSubject=String(f.get('subject')||'').trim(), teacherName=String(f.get('teacher')||'').trim();
   if(!name || !newSubject || !teacherName){setError('กรุณากรอกข้อมูลห้องให้ครบ');return;}
   if(editing==='edit' && room){
     const data=room.data, old=data.subject;
     void saveRoom({...data,name,subject:newSubject,teacherName,subjects:[...new Set(data.subjects.map(s=>s===old?newSubject:s))],
       assignments:data.assignments.map(a=>a.subject===old?{...a,subject:newSubject}:a)},room.revision);
     return;
   }
   void saveRoom({id:crypto.randomUUID(),name,subject:newSubject,teacherName,subjects:[newSubject],createdAt:new Date().toISOString(),students:[],assignments:[],submissions:{}},-1);
 }

 const data=room?.data, currentSubject=data?.subjects.includes(subject)?subject:data?.subject||'';
 const visible=data?classroomForSubject(data,currentSubject):null;
 const update=(next:Classroom)=>{if(data && room) void saveRoom(mergeSubjectClassroom(data,next,currentSubject), room.revision);};
 return <div className="min-h-screen bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-100">
  <header className="border-b border-zinc-200 bg-white px-5 py-4 dark:border-zinc-800 dark:bg-zinc-900">
    <div className="mx-auto flex max-w-6xl items-center justify-between gap-4">
      <div className="flex items-center gap-3 font-bold"><BookOpen aria-hidden="true" className="text-blue-600"/> ClassCheck · ระบบเช็กงาน</div>
      {signedIn && <button className={button} disabled={busy} onClick={logout}><LogOut aria-hidden="true" className="mr-2 inline size-4"/>ออกจากระบบ</button>}
    </div>
  </header>
  <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 md:py-10">
    {error && <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-red-900">{error}</p>}
    {saved && <p role="status" className="rounded-xl bg-green-50 p-3 text-green-900">{saved}</p>}
    {!ready ? <p role="status">กำลังโหลด…</p> : !signedIn ? (
    <form className="mx-auto max-w-md space-y-4 rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-700 dark:bg-zinc-900" onSubmit={login}>
      <h1 className="text-2xl font-bold">เข้าสู่ระบบ ClassCheck</h1><p>ครูใช้อีเมลโรงเรียน ตัวแทนห้องใช้ชื่อผู้ใช้ที่ครูให้</p>
      <label className="block font-medium">อีเมลครูหรือชื่อผู้ใช้<input type="text" autoCapitalize="none" spellCheck={false} autoComplete="username" maxLength={254} required className={field} value={email} onChange={e=>setEmail(e.target.value)}/></label>
      <label className="block font-medium">รหัสผ่าน<input type="password" autoComplete="current-password" maxLength={256} required className={field} value={password} onChange={e=>setPassword(e.target.value)}/></label>
      <button className={primary+' w-full'} disabled={busy}>{busy?'กำลังเข้าสู่ระบบ…':'เข้าสู่ระบบ'}</button>
      <Link className="block text-center font-medium text-blue-700 underline dark:text-blue-300" href="/representative">ไปหน้าตัวแทนห้อง</Link>
    </form>) : editing ? (
    <form key={editing} onSubmit={editRoom} className="max-w-lg space-y-4 rounded-xl border p-5">
      <h1 className="text-xl font-bold">{editing==='new'?'สร้างห้องเรียน':'แก้ไขข้อมูลห้องเรียน'}</h1>
      <label className="block">ชื่อห้อง<input className={field} name="room" required maxLength={100} defaultValue={editing==='edit'?data?.name:''}/></label>
      <label className="block">รายวิชาหลัก<input className={field} name="subject" required maxLength={100} defaultValue={editing==='edit'?data?.subject:''}/></label>
      <label className="block">ชื่อครูผู้สอน<input className={field} name="teacher" required maxLength={100} defaultValue={editing==='edit'?data?.teacherName:''}/></label>
      <div className="flex gap-2"><button className={primary} disabled={busy}>บันทึก</button><button type="button" className={button} disabled={busy} onClick={()=>setEditing(null)}>ยกเลิก</button></div>
    </form>) : room && visible && data ? (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <button className={button} disabled={busy} onClick={async()=>{if(!start())return;try{await loadRooms();}catch(e){showError(e);}finally{end();}}}>กลับไปเลือกห้อง</button>
        <button className={button} disabled={busy} onClick={()=>setEditing('edit')}>แก้ไขห้อง</button>
        <button className={button} disabled={busy} onClick={()=>openRoom(data.id)}>โหลดข้อมูลล่าสุด</button>
        <button type="button" className={button} disabled={busy} aria-expanded={bindingRoom===data.id && bindMode==='bind'} aria-controls="bind-representative" onClick={()=>{setBindMode('bind');setBindingRoom(bindingRoom===data.id && bindMode==='bind'?null:data.id);}}>ผูกบัญชีตัวแทน</button>
        <button type="button" className={button} disabled={busy} aria-expanded={bindingRoom===data.id && bindMode==='create'} aria-controls="bind-representative" onClick={()=>{setBindMode('create');setBindingRoom(bindingRoom===data.id && bindMode==='create'?null:data.id);}}>สร้างชื่อผู้ใช้ตัวแทน</button>
      </div>
      <h1 className="text-2xl font-bold">ห้อง {data.name}</h1>
      {bindingRoom===data.id && <form key={data.id+bindMode} id="bind-representative" className="max-w-lg space-y-3 rounded-xl border bg-white p-4 dark:bg-zinc-900" onSubmit={e=>void bindRepresentative(e,data.id,data.name)}>
        <h2 className="font-bold">{bindMode==='create'?'สร้างตัวแทนสำหรับห้อง':'ผูกตัวแทนกับห้อง'} {data.name}</h2>
        <p className="text-sm">{bindMode==='create'?'สร้างชื่อผู้ใช้สั้น ๆ พร้อมรหัสผ่านเฉพาะบัญชี ระบบจะผูกกับห้องนี้ให้เลย':'ใช้ชื่อผู้ใช้ที่สร้างไว้แล้ว ไม่ต้องกรอกอีเมลหรือรหัสผ่าน'}</p>
        <label className="block font-medium">ชื่อผู้ใช้ตัวแทน<input className={field} name="username" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="เช่น m1_1" pattern="[A-Za-z0-9][A-Za-z0-9_\\-]{2,31}" maxLength={32} required disabled={busy}/></label>
        {bindMode==='create' && <>
          <label className="block font-medium">รหัสผ่านใหม่ (อย่างน้อย 8 ตัว)<input className={field} name="password" type="password" autoComplete="new-password" minLength={8} maxLength={72} required disabled={busy}/></label>
          <label className="block font-medium">ยืนยันรหัสผ่าน<input className={field} name="confirmPassword" type="password" autoComplete="new-password" minLength={8} maxLength={72} required disabled={busy}/></label>
        </>}
        <div className="flex flex-wrap gap-2"><button className={primary} disabled={busy}>{busy?'กำลังบันทึก…':bindMode==='create'?'สร้างและผูกห้อง':'ยืนยันผูกห้อง'}</button><button type="button" className={button} disabled={busy} onClick={()=>setBindingRoom(null)}>ยกเลิก</button></div>
      </form>}
      {data.id.startsWith('recovered-') && <p className="rounded-xl bg-amber-50 p-3 text-amber-950">ห้องนี้นำเข้าจาก CSV คะแนนที่มีถูกเก็บไว้ แต่ไฟล์ไม่ได้ระบุสถานะส่งงานรายชิ้นหรือกำหนดส่ง จึงไม่เติมแทนช่องที่ไม่มีข้อมูล</p>}
      {data.subjects.length>1 && <label className="block">วิชา <select className={field} value={currentSubject} onChange={e=>setSubject(e.target.value)}>{data.subjects.map(s=><option key={s}>{s}</option>)}</select></label>}
      <div className="flex flex-wrap gap-2" aria-label="เมนูห้องเรียน">
       {([['check','เช็กงาน'],['gradebook','สมุดคะแนน'],['assignments','จัดการงาน'],['students','รายชื่อนักเรียน']] as [Tab,string][]).map(([key,label])=><button key={key} aria-pressed={tab===key} className={tab===key?primary:button} onClick={()=>setTab(key)}>{label}</button>)}
      </div>
      <fieldset disabled={busy} aria-busy={busy} className="min-w-0">
       {tab==='check' && <AssignmentCheckerView key={data.id+currentSubject} classroom={visible} onUpdateClassroom={update} userRole="TEACHER"/>}
       {tab==='gradebook' && <GradebookReportView classroom={visible}/>}
       {tab==='assignments' && <AssignmentsManagerView key={data.id+currentSubject} classroom={visible} onUpdateClassroom={update} userRole="TEACHER"/>}
       {tab==='students' && <StudentsManagerView classroom={data} onUpdateClassroom={next=>void saveRoom(next,room.revision)} userRole="TEACHER"/>}
      </fieldset>
    </>) : (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3"><h1 className="text-2xl font-bold">ห้องเรียนของคุณ</h1><button className={primary} disabled={busy} onClick={()=>setEditing('new')}><Plus aria-hidden="true" className="mr-1 inline size-4"/>สร้างห้องเรียน</button></div>
      {rooms?.length ? <ul className="grid gap-3 sm:grid-cols-2 md:grid-cols-3">{rooms.map(r=><li key={r.id}><button className="w-full rounded-xl border bg-white px-5 py-4 text-left hover:border-blue-600 dark:bg-zinc-900 disabled:opacity-50" disabled={busy} onClick={()=>openRoom(r.id)}><strong className="block text-lg">ห้อง {r.name}</strong>{r.subject}</button></li>)}</ul> : <p>ยังไม่มีห้องเรียน</p>}
    </>)}
  </main>
 </div>;
}
