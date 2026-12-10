import {db,stampDailySession} from '@/lib/supabase';
import {NextResponse} from 'next/server';
export async function GET(request:Request){const url=new URL(request.url);const code=url.searchParams.get('code');if(code){await(await db()).auth.exchangeCodeForSession(code);await stampDailySession();}const next=url.searchParams.get('next')==='/reset-password'?'/reset-password':'/login';return NextResponse.redirect(new URL(next,url.origin));}
