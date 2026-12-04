import type { NextRequest, NextResponse } from 'next/server';
const REP_COOKIE='__Host-classcheck_representative';
export function representativeSession(req:NextRequest){return req.cookies.get(REP_COOKIE)?.value||'';}
export function representativeCookie(res:NextResponse,token:string,seconds:number){
 res.cookies.set(REP_COOKIE,token,{secure:true,httpOnly:true,sameSite:'strict',path:'/',maxAge:seconds});return res;
}
export function representativeEmail(username:unknown){
 if(typeof username!=='string')return null;
 const name=username.trim().toLowerCase();
 return /^[a-z0-9][a-z0-9_-]{2,31}$/.test(name)?name+'@rep.teachertorsak.vercel.app':null;
}
