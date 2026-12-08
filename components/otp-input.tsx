'use client';

import {useState} from 'react';

const length=6;
const digits=(value:string)=>value.replace(/\D/g,'').slice(0,length);

export default function OtpInput(){
  const [code,setCode]=useState('');
  return <label className="otp-label">
    Enter OTP
    <span className="otp-entry" dir="ltr">
      <input name="otp" type="text" inputMode="numeric" autoComplete="one-time-code"
        pattern="[0-9]{6}" required value={code} aria-label="Enter six-digit OTP"
        onChange={event=>setCode(digits(event.target.value))}
        onPaste={event=>{
          event.preventDefault();
          const incoming=digits(event.clipboardData.getData('text'));
          if(incoming) setCode(incoming);
        }}/>
      <span className="otp-boxes" aria-hidden="true">
        {Array.from({length},(_,index)=><span key={index} data-current={index===Math.min(code.length,length-1)}>
          {code[index]||''}
        </span>)}
      </span>
    </span>
  </label>;
}
