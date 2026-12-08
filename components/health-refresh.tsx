'use client';

import {useTransition} from 'react';
import {useRouter} from 'next/navigation';
import {RefreshCw} from 'lucide-react';

export default function HealthRefresh(){
  const router=useRouter();
  const [pending,startTransition]=useTransition();
  return <button type="button" className="btn secondary" disabled={pending} aria-busy={pending}
    onClick={()=>startTransition(()=>router.refresh())}>
    <RefreshCw size={16} aria-hidden="true"/>{pending?'Checking…':'Run checks again'}
  </button>;
}
