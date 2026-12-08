'use client';

import {useId,useOptimistic,useState,useTransition} from 'react';
import {saveAdminToggle} from '@/app/actions';

export default function InstantToggle({group,id,field,label,value}:{
  group:'round'|'settings'|'judge'|'attendance_marker';
  id?:string;
  field:string;
  label:string;
  value:boolean;
}) {
  const inputId=useId();
  const [pending,startTransition]=useTransition();
  const [checked,setChecked]=useOptimistic(value);
  const [error,setError]=useState('');
  return <div className="instant-toggle">
    <label className="toggle-field" htmlFor={inputId}>
      <span>{label}</span>
      <input id={inputId} type="checkbox" role="switch" checked={checked} disabled={pending}
        aria-describedby={error?inputId+'-error':undefined}
        onChange={event=>{
          const next=event.currentTarget.checked;
          setError('');
          startTransition(async()=>{
            setChecked(next);
            try{
              const result=await saveAdminToggle(group,id,field,next);
              if(result.error) setError(result.error);
            }catch{
              setError('Could not save this switch. Try again.');
            }
          });
        }}/>
    </label>
    {error&&<p className="field-error" role="alert" id={inputId+'-error'}>{error}</p>}
  </div>;
}
