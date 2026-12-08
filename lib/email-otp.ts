import {createHmac,randomInt} from 'node:crypto';
import {adminClient} from '@/lib/supabase';
import {emailConfigured,sendTransactionalEmail} from '@/lib/transactional-email';
export function otpDigest(email:string,purpose:string,target:string,code:string){const key=process.env.OTP_HMAC_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;if(!key)throw new Error('OTP configuration missing');return createHmac('sha256',key).update(JSON.stringify([email,purpose,target,code])).digest('hex');}
export async function sendOtp(email:string,purpose:'signup'|'selection',target:string){
 if(!emailConfigured())return {error:'Email verification is not configured. Contact the organizer.'};
 const code=String(randomInt(0,1000000)).padStart(6,'0');
 const {data,error}=await adminClient().rpc('issue_email_challenge',{e:email,p:purpose,t:target,d:otpDigest(email,purpose,target,code)});
 if(error)return {error:'Could not start verification. Contact the organizer.'};
 if(!data)return {error:'Wait at least 60 seconds before requesting another code. Maximum five per hour.'};
 const sent=await sendTransactionalEmail({
  email,
  subject:purpose==='signup'?'Verify your Hackportal account':'Verify your problem statement selection',
  textContent:`Your Hackportal verification code is ${code}. It expires in 10 minutes. Do not share it with anyone. If you did not request this code, ignore this email.`,
  tag:'verification-code',
 });
 if(!sent)return {error:'Unable to send verification email. Please try again later.'};
 return {ok:true};
}
