'use client';

import Link from 'next/link';
import {ChevronDown,ScrollText,Settings,User} from 'lucide-react';
import {useRef} from 'react';

export default function ProfileMenu({role,name,label,initials,avatarUrl}:{
  role:string;
  name:string;
  label:string;
  initials:string;
  avatarUrl?:string|null;
}){
  const menu=useRef<HTMLDetailsElement>(null);
  const profileHref='/'+role+'/profile';
  const close=()=>{if(menu.current) menu.current.open=false;};
  const avatarNode=<span className="avatar" aria-hidden="true">
    {avatarUrl
      /* eslint-disable-next-line @next/next/no-img-element */
      ?<img src={avatarUrl} alt="" className="avatar-img"/>
      :initials}
  </span>;
  if(role!=='admin'){
    return <Link className="profile-link" href={profileHref} aria-label={'Open profile for '+name}>
      {avatarNode}
      <span className="profile-menu-name">
        <span className="account-name">{name}</span><span className="account-role">{label}</span>
      </span>
    </Link>;
  }
  return <details className="profile-menu" ref={menu}
    onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget)) close();}}
    onKeyDown={event=>{
      if(event.key==='Escape'&&menu.current?.open){
        close();
        menu.current.querySelector('summary')?.focus();
      }
    }}>
    <summary aria-label={'Account menu for '+name}>
      {avatarNode}
      <span className="profile-menu-name">
        <span className="account-name">{name}</span><span className="account-role">{label}</span>
      </span>
      <ChevronDown size={15} aria-hidden="true"/>
    </summary>
    <nav className="profile-menu-items" aria-label="Account menu">
      <Link href={profileHref} onClick={close}><User size={16} aria-hidden="true"/>Profile</Link>
      {role==='admin'&&<Link href="/admin/settings" onClick={close}>
        <Settings size={16} aria-hidden="true"/>Settings
      </Link>}
      {role==='admin'&&<Link href="/admin/logs" onClick={close}><ScrollText size={16} aria-hidden="true"/>Audit logs</Link>}
    </nav>
  </details>;
}
