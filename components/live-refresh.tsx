'use client';
import {useEffect,useRef} from 'react';
import {useRouter} from 'next/navigation';
import {createBrowserClient} from '@supabase/ssr';
import {affectsWorkspace} from '@/lib/realtime-topics.mjs';
type Update={topic:string;revision:number|string;changed_at?:string};
export default function LiveRefresh({role,section}:{role:string;section:string}){
 const router=useRouter();
 const sectionRef=useRef(section),flushRef=useRef<()=>void>(()=>{});
 useEffect(()=>{sectionRef.current=section;flushRef.current();},[section]);
 useEffect(()=>{
  const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if(!url||!key)return;
  const client=createBrowserClient(url,key);
  const revisions=new Map<string,number>(),dirty=new Set<string>();
  let timer:ReturnType<typeof setTimeout>|undefined,disposed=false,polling=false,initialized=false;
  const schedule=()=>{if(disposed||document.visibilityState!=='visible')return;const topics=role==='participant'&&sectionRef.current==='leaderboard'?[...dirty].filter(t=>t!=='leaderboard_publications'):[...dirty];if(!affectsWorkspace(role,sectionRef.current,topics))return;clearTimeout(timer);timer=setTimeout(()=>{if(disposed||document.visibilityState!=='visible')return;dirty.clear();router.refresh();},80);};
  flushRef.current=schedule;
  const receive=(row:Update,baseline=false)=>{if(!row.topic)return;const revision=Number(row.revision),previous=revisions.get(row.topic);if(!Number.isFinite(revision)||(previous!==undefined&&revision<=previous))return;revisions.set(row.topic,revision);if(!baseline||previous!==undefined)dirty.add(row.topic);};
  const reconcile=async()=>{if(disposed||polling||document.visibilityState!=='visible')return;polling=true;try{const {data,error}=await client.from('workspace_updates').select('topic,revision,changed_at');if(disposed)return;if(error||!data?.length){if(initialized)router.refresh();initialized=true;return;}for(const row of data||[])receive(row,!initialized);initialized=true;schedule();}catch{if(!disposed&&initialized)router.refresh();initialized=true;}finally{polling=false;}};
  const channel=client.channel('workspace-invalidation-'+role).on('postgres_changes',{event:'*',schema:'public',table:'workspace_updates'},payload=>{receive(payload.new as Update);schedule();}).subscribe(status=>{if(status==='SUBSCRIBED')void reconcile();});
  void reconcile();
  const interval=setInterval(()=>void reconcile(),30000);
  const onVisible=()=>{if(document.visibilityState==='visible'){schedule();void reconcile();}};
  document.addEventListener('visibilitychange',onVisible);
  window.addEventListener('online',onVisible);
  return()=>{disposed=true;clearInterval(interval);clearTimeout(timer);flushRef.current=()=>{};document.removeEventListener('visibilitychange',onVisible);window.removeEventListener('online',onVisible);void client.removeChannel(channel);};
 },[role,router]);
 return null;
}
