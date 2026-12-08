import {createHmac,randomInt} from 'node:crypto';
import {adminClient} from '@/lib/supabase';
import {emailConfigured,sendTransactionalEmail} from '@/lib/transactional-email';
import {renderEmail} from '@/lib/email-template';
export function otpDigest(email:string,purpose:string,target:string,code:string){const key=process.env.OTP_HMAC_KEY||process.env.SUPABASE_SERVICE_ROLE_KEY;if(!key)throw new Error('OTP configuration missing');return createHmac('sha256',key).update(JSON.stringify([email,purpose,target,code])).digest('hex');}
export async function sendOtp(email:string,purpose:'signup'|'selection',target:string){
 if(!emailConfigured())return {error:'Could not send a code. Contact the organizer.'};
 const code=String(randomInt(0,1000000)).padStart(6,'0');
 const {data,error}=await adminClient().rpc('issue_email_challenge',{e:email,p:purpose,t:target,d:otpDigest(email,purpose,target,code)});
 if(error)return {error:'Could not create a code. Contact the organizer.'};
 if(!data)return {error:'Wait at least 60 seconds before requesting another code. Maximum five per hour.'};
 const sent=await sendTransactionalEmail({
  email,
  subject:purpose==='signup'?'Verify your Hackportal account':'Verify your problem statement selection',
  textContent:`Your Hackportal verification code is ${code}. It expires in 10 minutes. Do not share it with anyone. If you did not request this code, ignore this email.`,
  htmlContent:renderEmail({
   title:purpose==='signup'?'Your sign-up code':'Confirm your problem selection',
   intro:purpose==='signup'?'Enter this code in Hackportal to finish creating your account.':'Enter this code in Hackportal to confirm your problem selection.',
   label:'One-time code',
   value:code,
   footer:'This code expires in 10 minutes. Please keep it private. If you did not request it, you can ignore this email.',
  }),
  tag:'verification-code',
 });
 if(!sent)return {error:'Could not send a code. Try again later.'};
 return {ok:true};
}
