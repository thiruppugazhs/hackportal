import {adminClient} from '@/lib/supabase';
import {headers} from 'next/headers';
import {after} from 'next/server';
import {isIP} from 'node:net';

async function trustedRequestIp(){
  try{
    if(process.env.VERCEL!=='1') return null;
    const ip=(await headers()).get('x-vercel-forwarded-for')?.trim();
    return ip&&!ip.includes('%')&&isIP(ip)?ip:null;
  }catch{
    return null;
  }
}

async function writeActivity(
  actor:string,
  action:string,
  details:{id?:string;kind?:string;target?:string;status?:string;field?:string;enabled?:boolean},
  ip:string|null,
){
  try{
    const client=adminClient();
    const record={actor,action,details};
    const result=await client.from('audit_logs').insert({...record,...(ip?{actor_ip:ip}:{})});
    // Preserve log writes if the app is deployed before the nullable IP column.
    const {error}=ip&&['PGRST204','42703'].includes(result.error?.code??'')
      ?await client.from('audit_logs').insert(record)
      :result;
    if(error) console.error('Could not record portal activity',action,error.code);
  }catch{
    console.error('Could not record portal activity',action);
  }
}

export async function recordActivity(actor:string, action:string, details:{
  id?:string;kind?:string;target?:string;status?:string;field?:string;enabled?:boolean;
}={}) {
  const ip=await trustedRequestIp();
  try{
    after(()=>writeActivity(actor,action,details,ip));
  }catch{
    await writeActivity(actor,action,details,ip);
  }
}
