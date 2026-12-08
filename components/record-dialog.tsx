'use client';
import {useEffect,useRef,useState} from 'react';
import {ArrowUpRight,Plus,X} from 'lucide-react';

export default function RecordDialog({title,action='View details',primary=false,initialOpen=false,children}:{
  title:string;
  action?:string;
  primary?:boolean;
  initialOpen?:boolean;
  children:React.ReactNode;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const [open,setOpen]=useState(initialOpen);
  useEffect(()=>{
    if(initialOpen&&!dialog.current?.open) dialog.current?.showModal();
  },[initialOpen]);
  return <>
    <button type="button" className={primary?'btn':'records-action'} aria-haspopup="dialog"
      aria-label={primary?action:action+': '+title} onClick={()=>{dialog.current?.showModal();setOpen(true);}}>
      {primary&&<Plus size={17} aria-hidden="true"/>}{action}{!primary&&<ArrowUpRight size={15} aria-hidden="true"/>}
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
