import { createServerClient, type CookieOptions } from '@supabase/ssr';
import { createClient } from '@supabase/supabase-js';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import {cache} from 'react';
export const db=cache(async function db(){const jar=await cookies();const url=process.env.NEXT_PUBLIC_SUPABASE_URL;const key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;if(!url||!key)throw new Error('Configure Supabase in .env.local');return createServerClient(url,key,{cookies:{getAll:()=>jar.getAll(),setAll(items: {name:string;value:string;options:CookieOptions}[]){try{items.forEach(({name,value,options})=>jar.set(name,value,options));}catch{}}}});});
export function adminClient(){return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!,process.env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false,autoRefreshToken:false}})}
export const roleHome=(role:string)=>role==='attendance'?'/attendance/attendance':'/'+role+'/dashboard';
export const authorize=cache(async function authorize(role?:string){const client=await db();const {data,error}=await client.auth.getClaims();const id=data?.claims?.sub;if(error||!id)redirect('/login');const user={id};const {data:profile}=await client.from('profiles').select('*').eq('id',id).single();if(!profile?.active)redirect('/login?error=Account+unavailable');if(profile.role==='participant'&&!profile.email_verified)redirect('/login?error=Email+verification+required');if(role&&profile.role!==role)redirect(roleHome(profile.role));return {client,user,profile};});
