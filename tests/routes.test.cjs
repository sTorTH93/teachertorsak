const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ts=require('typescript');
const next=require('next/server');
function harness() {
 const env={CLASSCHECK_TEACHER_EMAIL:'teacher@example.invalid',CLASSCHECK_SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',CLASSCHECK_SUPABASE_KEY:'sb_publishable_synthetic'};
 let calls=[], valid=true, active=true, rev=3;
 async function mock(url,req) {
   const parsed=new URL(url);calls.push(parsed.pathname);
   const jwt=req.headers.Authorization;
   if(parsed.pathname==='/auth/v1/token') return Response.json({access_token:'synthetic',expires_in:3600,user:{email_confirmed_at:'2026-01-01'}});
   const f=parsed.pathname.split('/').at(-1);
   if(jwt!=='Bearer synthetic'||!valid)return Response.json({}, {status:401});
   if(f==='has_teacher_access')return Response.json(active);
   if(f==='list_rooms')return Response.json([{id:'room',name:'test',subject:'test'}]);
   if(f==='save_room')return Response.json(JSON.parse(req.body).p_expected===rev?++rev:null);
   return Response.json([]);
 }
 const modules={ 'next/server': next };
 function load(file) {
   const js=ts.transpileModule(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
   const exports={};vm.runInNewContext(js,{exports,require:id=>{if(!(id in modules))throw Error(id);return modules[id]},URL,AbortSignal,Response,TextDecoder,fetch:mock,process:{env}});return exports;
 }
 modules['@/lib/secure-server']=load('src/lib/secure-server.ts');
 return {env,calls,invalid(){valid=false},revoke(){active=false},session:load('src/app/api/classcheck/session/route.ts'),rooms:load('src/app/api/classcheck/rooms/route.ts')};
}
const origin='https://classcheck.example.invalid';
function request(path,{method='GET',body,cookie=false,from=origin}={}) {
 const headers={origin:from};
 if(body!==undefined)headers['Content-Type']='application/json';
 if(cookie)headers.Cookie='__Host-classcheck_session=synthetic';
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
