import {createClient} from '@supabase/supabase-js';
try{process.loadEnvFile('.env.local')}catch{}
const {NEXT_PUBLIC_SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,ADMIN_EMAIL,ADMIN_PASSWORD}=process.env;
if(!NEXT_PUBLIC_SUPABASE_URL||!SUPABASE_SERVICE_ROLE_KEY||!ADMIN_EMAIL||!ADMIN_PASSWORD||ADMIN_PASSWORD.length<8)throw new Error('Configure Supabase URL, service role, admin email and a password of at least 8 characters.');
const c=createClient(NEXT_PUBLIC_SUPABASE_URL,SUPABASE_SERVICE_ROLE_KEY,{auth:{persistSession:false,autoRefreshToken:false}});
const {data,error}=await c.auth.admin.createUser({email:ADMIN_EMAIL,password:ADMIN_PASSWORD,email_confirm:true,user_metadata:{name:'Event administrator'}});
let user=data?.user;
if(error){
  if(!['email_exists','user_already_exists'].includes(error.code))throw error;
  for(let page=1;!user;page++){
    const {data:result,error:listError}=await c.auth.admin.listUsers({page,perPage:100});
    if(listError)throw listError;
    user=result.users.find(u=>u.email?.toLowerCase()===ADMIN_EMAIL.toLowerCase());
    if(result.users.length<100)break;
  }
  if(!user)throw new Error('Existing account could not be located.');
  console.log('Administrator account already exists; preserving its password.');
}
if(!user)throw new Error('Account creation returned no user.');
const {error:profileError}=await c.from('profiles').upsert({id:user.id,name:user.user_metadata?.name||'Event administrator',email:user.email||ADMIN_EMAIL,role:'admin',active:true},{onConflict:'id'});
if(profileError)throw new Error('Could not configure administrator profile: '+profileError.message);
console.log('Administrator account is ready.');
