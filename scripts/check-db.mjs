import {createClient} from '@supabase/supabase-js';
try{process.loadEnvFile('.env.local')}catch{}
const {NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY,ADMIN_EMAIL,ADMIN_PASSWORD}=process.env;
if(!NEXT_PUBLIC_SUPABASE_URL||!NEXT_PUBLIC_SUPABASE_ANON_KEY||!ADMIN_EMAIL||!ADMIN_PASSWORD)throw new Error('Database environment is not configured');
const client=createClient(NEXT_PUBLIC_SUPABASE_URL,NEXT_PUBLIC_SUPABASE_ANON_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const {data,error}=await client.auth.signInWithPassword({email:ADMIN_EMAIL,password:ADMIN_PASSWORD});
if(error){console.error('Authentication:',error.message);process.exit(1);}
const profile=await client.from('profiles').select('role,active').eq('id',data.user.id).single();
console.log('Profile:',profile.error?.message||profile.data);
const tables=['event_settings','teams','team_members','problem_statements','problem_selections','rounds','round_teams','judge_assignments','submissions','submission_files','evaluations','score_overrides','leaderboard_publications','announcements','profiles'];
let failed=false;
for(const table of tables){const r=await client.from(table).select('*').limit(1);console.log(table+': '+(r.error?r.error.code+' '+r.error.message:'OK'));if(r.error)failed=true;if(table==='event_settings'&&!r.error&&!r.data.length){console.error('Event settings row missing');failed=true;}}
const r=await client.rpc('problem_counts');console.log('problem_counts: '+(r.error?r.error.message:'OK'));if(r.error)failed=true;
await client.auth.signOut();if(failed)process.exitCode=1;
