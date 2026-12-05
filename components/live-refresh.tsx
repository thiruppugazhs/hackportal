'use client';
import {useEffect} from 'react';
import {useRouter} from 'next/navigation';
import {createBrowserClient} from '@supabase/ssr';
export default function LiveRefresh(){const router=useRouter();useEffect(()=>{const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;if(!url||!key)return;const c=createBrowserClient(url,key);let timeout:ReturnType<typeof setTimeout>;const refresh=()=>{clearTimeout(timeout);timeout=setTimeout(()=>router.refresh(),350)};const channel=c.channel('portal-updates');for(const table of ['event_settings','problem_statements','problem_selections','rounds','announcements','leaderboard_publications','evaluations'])channel.on('postgres_changes',{event:'*',schema:'public',table},refresh);channel.subscribe();return()=>{clearTimeout(timeout);void c.removeChannel(channel)}},[router]);return null;}
