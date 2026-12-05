'use client';
import Link from 'next/link';
import {usePathname,useRouter} from 'next/navigation';
import {Zap} from 'lucide-react';
import {navigation} from '@/lib/navigation';
import {logout} from '@/app/actions';
import LiveRefresh from './live-refresh';
export default function WorkspaceShell({role,name,event,children}:{role:string;name:string;event:string;children:React.ReactNode}){
 const path=usePathname(),router=useRouter();const page=path.split('/')[2]||'dashboard';const title=navigation[role]?.find(x=>x[0]===page)?.[1]||'Overview';
 return <div className="shell"><aside className="sidebar"><Link href="/" className="brand"><span className="logo"><Zap size={19}/></span>{event}</Link><nav className="nav" aria-label="Workspace navigation">{navigation[role].map(([segment,label,Icon])=>{const href=`/${role}/${segment}`;return <Link prefetch={false} key={segment} className={segment===page?'active':''} aria-current={segment===page?'page':undefined} href={href} onMouseEnter={()=>router.prefetch(href)} onFocus={()=>router.prefetch(href)}><Icon size={18}/>{label}</Link>})}</nav></aside><div className="main"><header className="topbar row"><span className="muted" style={{textTransform:'capitalize'}}>{role} / {title}</span><div className="row"><span className="badge">{role}</span><span>{name}</span><form action={logout}><button className="btn secondary">Sign out</button></form></div></header><main className="content stack"><div><h1>{title}</h1><p>Manage your hackathon workspace.</p></div>{children}</main></div><LiveRefresh role={role} section={page}/></div>;
}
