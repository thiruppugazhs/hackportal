import {unstable_cache} from 'next/cache';
import {createClient} from '@supabase/supabase-js';
// Only public event metadata may be shared across anonymous requests; never cache participant data.
export const publicSettings=unstable_cache(async()=>{const url=process.env.NEXT_PUBLIC_SUPABASE_URL,key=process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;if(!url||!key)return null;const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});const {data,error}=await client.from('event_settings').select('name,tagline,description,event_date,venue,timezone,registration_open,timeline,prizes,rules,sponsors,faq,email').single();if(error)throw new Error('Unable to load event details');return data;},['public-event-settings'],{revalidate:60,tags:['public-event-settings']});
