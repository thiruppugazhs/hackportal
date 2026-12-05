'use client';
import {useFormStatus} from 'react-dom';
export default function PendingButton({children,className='btn',...props}:React.ButtonHTMLAttributes<HTMLButtonElement>){const {pending}=useFormStatus();return <button {...props} className={className} disabled={pending||props.disabled} aria-busy={pending}>{pending?'Please wait…':children}</button>}
