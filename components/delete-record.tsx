'use client';

import {useId,useRef,useState,useTransition} from 'react';
import {Trash2} from 'lucide-react';
import {deleteAdminRecord} from '@/app/actions';

const descriptions={
  team:{label:'team',impact:'This permanently removes the registration, submissions, scores, attendance and other linked event records. The participant can still sign in. Any Razorpay payment must be refunded separately.'},
  problem:{label:'problem statement',impact:'This removes the problem statement from the portal. Problems already selected by a team are protected.'},
  judge:{label:'judge',impact:'This permanently removes the judge’s login and round assignments. Judges with evaluations can be switched to Inactive.'},
  attendance_marker:{label:'attendance marker',impact:'This permanently removes the attendance marker’s login. Existing attendance check-ins are retained.'},
  round:{label:'round',impact:'This removes the round and its assignments. Rounds with submissions or scores are protected.'},
  announcement:{label:'announcement',impact:'This removes the announcement and its in-app notification.'},
};

export default function DeleteRecord({kind,id,name,actionLabel}:{
  kind:keyof typeof descriptions;
  id:string;
  name:string;
  actionLabel?:string;
}) {
  const dialog=useRef<HTMLDialogElement>(null);
  const cancel=useRef<HTMLButtonElement>(null);
  const labelId=useId();
  const [pending,startTransition]=useTransition();
  const [error,setError]=useState('');
  const {label,impact}=descriptions[kind];
  const action=actionLabel??'Delete '+label;

  function confirmDelete(){
    setError('');
    startTransition(async()=>{
      try{
        const result=await deleteAdminRecord(kind,id);
        if(result.error) setError(result.error);
        else dialog.current?.close();
      }catch{
        setError('Could not delete this record. Try again.');
      }
    });
  }

  return <>
    <button type="button" className="records-action delete-trigger" aria-haspopup="dialog"
      aria-label={action+': '+name} onClick={()=>{
        setError('');
        dialog.current?.showModal();
        cancel.current?.focus();
      }}>
      <Trash2 size={15} aria-hidden="true"/>{actionLabel??'Delete'}
    </button>
    <dialog ref={dialog} className="profile-dialog delete-dialog" role="alertdialog"
      aria-labelledby={labelId} aria-describedby={labelId+'-impact'}
      onCancel={event=>{if(pending) event.preventDefault();}}>
      <div className="stack delete-dialog-content">
        <h2 id={labelId}>{action}?</h2>
        <p id={labelId+'-impact'}><strong>{name}</strong>. {impact} This action cannot be undone.</p>
        {error&&<p className="error" role="alert">{error}</p>}
        <div className="delete-dialog-actions">
          <button ref={cancel} type="button" className="btn secondary" disabled={pending} onClick={()=>dialog.current?.close()}>Cancel</button>
          <button type="button" className="btn danger" disabled={pending} aria-busy={pending} onClick={confirmDelete}>
            {pending?'Deleting…':action}
          </button>
        </div>
      </div>
    </dialog>
  </>;
}
