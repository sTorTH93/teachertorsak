const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const next=require('next/server');
function harness() {
 const env={CLASSCHECK_TEACHER_EMAIL:'teacher@example.invalid',CLASSCHECK_SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',CLASSCHECK_SUPABASE_KEY:'sb_publishable_synthetic'};
 let calls=[], valid=true, active=true, repActive=true, rev=3;
 let createCalls=0;
 async function mock(url,req) {
   const parsed=new URL(url);calls.push(parsed.pathname);
   const jwt=req.headers.Authorization;
   if(parsed.pathname==='/auth/v1/admin/users'){
     createCalls++;
     assert.equal(req.headers.apikey,'sb_secret_synthetic_admin');
     assert.equal(jwt,undefined);
     const input=JSON.parse(req.body);
     assert.equal(input.email,'rep_1@rep.teachertorsak.vercel.app');
     assert.equal(input.email_confirm,true);
     return Response.json({created:true},{status:201});
   }
   if(parsed.pathname==='/auth/v1/token') return Response.json({access_token:JSON.parse(req.body).email==='rep_1@rep.teachertorsak.vercel.app'?'rep-token':'synthetic',expires_in:3600,user:{email_confirmed_at:'2026-01-01'}});
   const f=parsed.pathname.split('/').at(-1);
   if(f.startsWith('rep_')){
     if(jwt!=='Bearer rep-token'||!valid)return Response.json({}, {status:401});
     if(f==='rep_rooms')return Response.json(repActive?[{id:'room',name:'Test room'}]:[]);
     if(f==='rep_room')return Response.json(repActive&&JSON.parse(req.body).p_room==='room'?{id:'room',name:'Test room',revision:rev,students:[{id:'s-1',number:1}],assignments:[{id:'a-1',title:'test'}],statuses:{}}:null);
     if(f==='rep_set_status')return repActive&&JSON.parse(req.body).p_room==='room'?Response.json(JSON.parse(req.body).p_revision===rev?++rev:null):Response.json({}, {status:403});
   }
   if(f==='has_teacher_access'&&jwt==='Bearer rep-token')return Response.json(false);
   if(jwt!=='Bearer synthetic'||!valid)return Response.json({}, {status:401});
   if(f==='has_teacher_access')return Response.json(active);
   if(f==='teacher_bind_representative'){
     const {p_username,p_room}=JSON.parse(req.body);
     return p_room!=='room'?Response.json({}, {status:403}):Response.json(p_username==='rep_1'?'bound':p_username==='rep_used'?'assigned_elsewhere':'not_ready');
   }
   if(f==='list_rooms')return Response.json([{id:'room',name:'test',subject:'test'}]);
   if(f==='save_room')return Response.json(JSON.parse(req.body).p_expected===rev?++rev:null);
   return Response.json([]);
 }
 const modules={ 'next/server': next };
 function load(file) {
   const js=ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
   const exports={};vm.runInNewContext(js,{exports,require:id=>{if(!(id in modules))throw Error(id);return modules[id]},URL,AbortSignal,Response,TextDecoder,TextEncoder,fetch:mock,process:{env}});return exports;
 }
 modules['@/lib/secure-server']=load('src/lib/secure-server.ts');
 modules['@/lib/representative-server']=load('src/lib/representative-server.ts');
 return {env,calls,get createCalls(){return createCalls},bind:load('src/app/api/classcheck/teacher/representative-room/route.ts'),repSession:load('src/app/api/classcheck/representative/session/route.ts'),repRooms:load('src/app/api/classcheck/representative/rooms/route.ts'),revokeRep(){repActive=false},invalid(){valid=false},revoke(){active=false},session:load('src/app/api/classcheck/session/route.ts'),rooms:load('src/app/api/classcheck/rooms/route.ts')};
}
const origin='https://classcheck.example.invalid';
function request(path,{method='GET',body,cookie=false,from=origin}={}) {
 const headers={origin:from};
 if(body!==undefined)headers['Content-Type']='application/json';
 if(cookie)headers.Cookie=typeof cookie==='string'?cookie:'__Host-classcheck_session=synthetic';
 return new next.NextRequest(origin+path,{method,headers,...(body!==undefined?{body:JSON.stringify(body)}:{})});
}
test('anonymous, cross-origin, unrelated and revoked accounts never receive room data',async()=>{
 const s=harness();
 assert.equal((await s.rooms.GET(request('/api/classcheck/rooms'))).status,401);
 assert.equal(s.calls.length,0);
 assert.equal((await s.session.POST(request('/api/classcheck/session',{method:'POST',from:'https://example.invalid',body:{email:'teacher@example.invalid',password:'fake'}}))).status,403);
 assert.equal((await s.session.POST(request('/api/classcheck/session',{method:'POST',body:{email:'other@example.invalid',password:'fake'}}))).status,401);
 assert.equal(s.calls.length,0);
 s.revoke();
 assert.equal((await s.rooms.GET(request('/api/classcheck/rooms',{cookie:true}))).status,403);
 assert.deepEqual(s.calls,['/rest/v1/rpc/has_teacher_access']);
 s.invalid(); assert.equal((await s.rooms.GET(request('/api/classcheck/rooms',{cookie:true}))).status,401);
});
test('teacher has an httpOnly session, private read, conflict-safe write and logout',async()=>{
 const s=harness();
 const login=await s.session.POST(request('/api/classcheck/session',{method:'POST',body:{email:'teacher@example.invalid',password:'test-only'}}));
 assert.equal(login.status,200);assert.deepEqual(await login.json(),{signedIn:true});
 assert.match(login.headers.get('set-cookie'),/HttpOnly/i);
 assert.match(login.headers.get('set-cookie'),/Secure/i);
 assert.match(login.headers.get('set-cookie'),/SameSite=strict/i);
 const list=await s.rooms.GET(request('/api/classcheck/rooms',{cookie:true}));
 assert.equal(list.status,200);assert.match(list.headers.get('cache-control'),/no-store/);
 assert.equal((await list.json()).length,1);
 const data={id:'room',name:'test',subject:'test',subjects:['test'],teacherName:'teacher',createdAt:'2026-01-01',assignments:[],students:[],submissions:{}};
 let save=()=>s.rooms.PUT(request('/api/classcheck/rooms',{method:'PUT',cookie:true,body:{revision:3,data}}));
 assert.equal((await save()).status,200);assert.equal((await save()).status,409);
 const logout=await s.session.DELETE(request('/api/classcheck/session',{method:'DELETE',cookie:true}));
 assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);
});
test('representatives use a different session and can only update room status',async()=>{
 const s=harness(), base='/api/classcheck/representative';
 let login=await s.repSession.POST(request(base+'/session',{method:'POST',body:{username:'teacher@example.invalid',password:'test'}}));
 assert.equal(login.status,401);assert.equal(s.calls.length,0);
 login=await s.repSession.POST(request(base+'/session',{method:'POST',body:{username:' REP_1 ',password:'test'}}));
 assert.equal(login.status,200);assert.match(login.headers.get('set-cookie'),/__Host-classcheck_representative=rep-token.*HttpOnly.*Secure|__Host-classcheck_representative=rep-token.*Secure.*HttpOnly/i);
 const cookie='__Host-classcheck_representative=rep-token';
 assert.equal((await s.rooms.GET(request('/api/classcheck/rooms',{cookie}))).status,401);
 assert.equal((await s.rooms.GET(request('/api/classcheck/rooms',{cookie:'__Host-classcheck_session=rep-token'}))).status,403);
 assert.equal((await s.repRooms.GET(request(base+'/rooms',{cookie:true}))).status,401);
 assert.equal((await s.repRooms.GET(request(base+'/rooms?room=other',{cookie}))).status,403);
 assert.deepEqual(await (await s.repRooms.GET(request(base+'/rooms?room=room',{cookie}))).json(),{id:'room',name:'Test room',revision:3,students:[{id:'s-1',number:1}],assignments:[{id:'a-1',title:'test'}],statuses:{}});
 const body={room:'room',assignment:'a-1',student:'s-1',status:'SUBMITTED',revision:3};
 let save=(changes={},from=origin)=>s.repRooms.PATCH(request(base+'/rooms',{cookie,from,method:'PATCH',body:{...body,...changes}}));
 assert.equal((await save({score:100})).status,400);
 assert.equal((await save({},'https://external.invalid')).status,403);
 assert.equal((await save({room:'other'})).status,403);
 assert.equal((await save()).status,200);
 assert.equal((await save()).status,409);
 s.revokeRep();
 assert.equal((await save({revision:4})).status,403);
 const logout=await s.repSession.DELETE(request(base+'/session',{method:'DELETE',cookie}));
 assert.match(logout.headers.get('set-cookie'),/Max-Age=0/);
});

test('only the active same-origin teacher can submit a room representative grant',async()=>{
 const s=harness(), url='/api/classcheck/teacher/representative-room';
 const call=(opts={})=>s.bind.POST(request(url,{method:'POST',cookie:true,body:{username:' REP_1 ',roomId:'room'},...opts}));
 assert.equal((await call({cookie:false})).status,401);
 assert.equal((await call({from:'https://external.invalid'})).status,403);
 assert.equal((await call({cookie:'__Host-classcheck_representative=rep-token'})).status,401);
 assert.equal((await call({cookie:'__Host-classcheck_session=rep-token'})).status,403);
 assert.equal((await call({body:{username:'rep_1@example.test',roomId:'room'}})).status,400);
 assert.equal((await call({body:{username:'rep_1',roomId:'other'}})).status,403);
 assert.equal((await call({body:{username:'rep_used',roomId:'room'}})).status,409);
 assert.deepEqual(await (await call()).json(),{already:false,username:'rep_1'});
 s.revoke();assert.equal((await call()).status,403);
});

test('creating a representative uses elevated auth only after teacher and owned-room checks',async()=>{
 const s=harness(), url='/api/classcheck/teacher/representative-room';
 const body={action:'create',username:'rep_1',roomId:'room',password:'Rep!8xP2'};
 const create=(extra={})=>s.bind.POST(request(url,{method:'POST',cookie:true,body,...extra}));
 assert.equal((await create()).status,503);
 assert.equal(s.createCalls,0);
 s.env.CLASSCHECK_REP_ADMIN_KEY='sb_secret_synthetic_admin';
 assert.equal((await create({body:{...body,roomId:'other'}})).status,403);
 assert.equal((await create({body:{...body,password:'A7!xP2k'}})).status,400);
 assert.equal((await create({body:{...body,password:'12345678'}})).status,400);
 assert.equal((await create({body:{...body,password:'11111111'}})).status,400);
 assert.equal((await create({cookie:'__Host-classcheck_session=rep-token'})).status,403);
 assert.equal(s.createCalls,0);
 assert.deepEqual(await (await create()).json(),{already:false,username:'rep_1'});
 assert.equal(s.createCalls,1);
});
