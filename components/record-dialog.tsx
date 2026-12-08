'use client';
import {useRef,useState} from 'react';
import {ArrowUpRight,X} from 'lucide-react';

export default function RecordDialog({title,action='View details',children}:{
  title:string;
  action?:string;
  children:React.ReactNode;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(false);
  return <>
    <button type="button" className="records-action" aria-haspopup="dialog"
      aria-label={action+': '+title} onClick={()=>{dialog.current?.showModal();setOpen(true);}}>
      {action}<ArrowUpRight size={15} aria-hidden="true"/>
    </button>
    <dialog ref={dialog} className="profile-dialog" aria-label={title}
      onClose={()=>setOpen(false)} onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close();}}>
      <div className="profile-dialog-body">
        <button className="dialog-close" type="button" aria-label="Close details" onClick={()=>dialog.current?.close()}><X size={20}/></button>
        {open&&children}
      </div>
    </dialog>
  </>;
}
