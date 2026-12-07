'use client';
import {useRef,useState} from 'react';
import {X} from 'lucide-react';
export default function TeamProfileDialog({name,children}:{name:string;children:React.ReactNode}){const dialog=useRef<HTMLDialogElement>(null);const [open,setOpen]=useState(false);return <><button type="button" className="btn secondary" onClick={()=>{setOpen(true);dialog.current?.showModal();}}>View details</button><dialog ref={dialog} className="profile-dialog" aria-label={name+' team profile'} onClose={()=>setOpen(false)} onClick={e=>{if(e.target===e.currentTarget)dialog.current?.close();}}><div className="profile-dialog-body"><button className="dialog-close" type="button" aria-label="Close team profile" onClick={()=>dialog.current?.close()}><X size={20}/></button>{open&&children}</div></dialog></>}
