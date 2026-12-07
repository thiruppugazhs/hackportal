'use client';
import Link from 'next/link';
import {useState} from 'react';
import {usePathname,useRouter} from 'next/navigation';
import {Zap,ChevronRight,Menu,X,LogOut,ShieldCheck,Layers} from 'lucide-react';
import {navigation} from '@/lib/navigation';
import {logout} from '@/app/actions';
import LiveRefresh from './live-refresh';
const descriptions:Record<string,string>={dashboard:'A clear view of your hackathon activity and next steps.',registrations:'Review and manage participant registrations.',register:'Complete your event registration and team details.',teams:'Explore registered teams and their members.',team:'Manage your team and participation details.','problem-statements':'Explore challenges, availability and problem statement selections.',rounds:'Track event stages, deadlines and round activity.',judges:'Manage judges and their access to evaluations.',submissions:'Review project details and attached submissions.',evaluations:'Manage evaluations and submitted marks.',history:'Review your previous evaluations.',leaderboard:'Explore rankings and published results.',announcements:'Stay up to date with important event announcements.',settings:'Configure your hackathon experience.',profile:'Manage your account information.'};
const roleLabels:Record<string,string>={admin:'Organizer',participant:'Participant',judge:'Judge'};
const quickModules:Record<string,string[]>={admin:['problem-statements','rounds','leaderboard'],participant:['register','problem-statements','submissions'],judge:['rounds','submissions','evaluations']};
function groupLabel(role:string,segment:string){if(segment==='dashboard')return 'Workspace';if(segment==='settings'||segment==='profile')return 'Account';if(segment==='announcements')return 'Communication';if(role==='admin'&&segment==='submissions')return 'Evaluation';if(role==='admin'&&segment==='registrations')return 'Event management';if(role==='participant'&&segment==='register')return 'My hackathon';if(role==='judge'&&segment==='rounds')return 'Review & scoring';return null;}
export default function WorkspaceShell({role,name,event,children}:{role:string;name:string;event:string;children:React.ReactNode}){
 const path=usePathname(),router=useRouter(),[menuOpen,setMenuOpen]=useState(false);
 const page=path.split('/')[2]||'dashboard';const current=navigation[role]?.find(x=>x[0]===page);const title=current?.[1]||'Overview';const ModuleIcon=current?.[2]||Layers;
 const initials=name.trim().split(/\s+/).slice(0,2).map(x=>x[0]?.toUpperCase()).join('')||'H';
 const label=roleLabels[role]||role;
 const links=navigation[role];
 return <div className="shell">
 {menuOpen&&<button type="button" aria-label="Close navigation" className="mobile-overlay" onClick={()=>setMenuOpen(false)}/>}
 <aside className={'sidebar '+(menuOpen?'is-open':'')} id="workspace-sidebar"><button className="mobile-close" aria-label="Close menu" onClick={()=>setMenuOpen(false)}><X size={16}/></button>
 <Link href="/" className="brand"><span className="logo"><Zap size={22}/></span><span className="brand-name">{event}<small className="brand-caption">Hackathon management</small></span></Link>
 <div className="workspace-pill"><span className="workspace-pill-icon"><Layers size={17}/></span><div><strong>{label} workspace</strong><small>Event management portal</small></div></div>
 <nav className="nav" aria-label="Workspace navigation">{links.map(([segment,text,Icon])=>{const href='/'+role+'/'+segment;const group=groupLabel(role,segment);return <div key={segment}>{group&&<p className="nav-label">{group}</p>}<Link prefetch={false} className={segment===page?'active':''} aria-current={segment===page?'page':undefined} href={href} onMouseEnter={()=>router.prefetch(href)} onFocus={()=>router.prefetch(href)} onClick={()=>setMenuOpen(false)}><Icon size={18} strokeWidth={1.9}/><span>{text}</span></Link></div>})}</nav>
 <div className="sidebar-foot"><ShieldCheck size={15}/> Secure event workspace</div></aside>
 <div className="main"><header className="topbar row"><div className="topbar-left"><button className="mobile-menu" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="workspace-sidebar" onClick={()=>setMenuOpen(true)}><Menu size={20}/></button><div className="breadcrumb"><span>{label}</span><ChevronRight size={15}/><strong>{title}</strong></div></div><div className="account"><span className="avatar" aria-hidden="true">{initials}</span><div><div className="account-name">{name}</div><div className="account-role">{label}</div></div><form action={logout}><button className="btn secondary"><LogOut size={15}/> Sign out</button></form></div></header>
 <main className="content stack"><div className="page-heading"><span className="page-heading-icon"><ModuleIcon size={25} strokeWidth={1.8}/></span><div><div className="eyebrow">{label} portal</div><h1>{title}</h1><p>{descriptions[page]||'Manage your hackathon workspace.'}</p></div></div>{page==='dashboard'&&<section className="quick-access" aria-label="Quick access">{links.filter(([segment])=>quickModules[role]?.includes(segment)).map(([segment,text,Icon])=><Link key={segment} className="quick-link" prefetch={false} href={'/'+role+'/'+segment} onMouseEnter={()=>router.prefetch('/'+role+'/'+segment)}><span className="metric-icon"><Icon size={20}/></span><span><strong>{text}</strong><small>Open module</small></span><ChevronRight size={17} className="quick-chevron"/></Link>)}</section>}{children}</main></div><LiveRefresh role={role} section={page}/></div>;
}
