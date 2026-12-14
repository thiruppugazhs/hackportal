'use client';
import Link from 'next/link';
import {useState} from 'react';
import {usePathname,useRouter} from 'next/navigation';
import {Zap,ChevronRight,Menu,X,LogOut,Layers} from 'lucide-react';
import {navigation} from '@/lib/navigation';
import {logout,type PendingRoundFeedback} from '@/app/actions';
import HackathonCountdown from './hackathon-countdown';
import LiveRefresh from './live-refresh';
import MandatoryFeedbackGate from './mandatory-feedback-gate';
import NotificationCenter from './notification-center';
import ProfileMenu from './profile-menu';
import ThemeToggle from './theme-toggle';
import WelcomePopup from './welcome-popup';
import GroupInviteGate from './group-invite-gate';
import type {RegistrationGroupInvite} from '@/lib/group-invite';
const descriptions:Record<string,string>={dashboard:'A clear view of your hackathon activity and next steps.',users:'View email-verified participant accounts and manage access.',registrations:'Track participant registrations and payment status.',reports:'Explore visual analytics, charts, and download PDF or CSV reports for any date range.',register:'Complete your event registration and team details.',teams:'Explore registered teams and their members.',team:'Manage your team and participation details.',attendance:'Scan event ticket QR codes and manage event attendance check-ins.','problem-statements':'Explore challenges, availability and problem statement selections.',rounds:'Track event stages, deadlines and round activity.',judges:'Manage judges and their access to evaluations.',submissions:'Review project details and attached submissions.',evaluations:'Manage evaluations and submitted marks.',history:'Review your previous evaluations.',leaderboard:'Explore rankings and published results.',feedbacks:'Analyze participant round feedbacks, difficulty balance, and overall event ratings.',support:'Contact the admin team and track your support requests.',announcements:'Stay up to date with important event announcements.',logs:'Review activity by user role.','system-health':'Check the services Hackportal depends on.',settings:'Configure your hackathon experience and create events.','event-library':'Manage created event folders, view stored event records, and switch events between Live and Completed.',profile:'Manage your account information.'};
const roleLabels:Record<string,string>={admin:'Admin',participant:'Participant',judge:'Judge',attendance:'Attendance Marker'};
const quickModules:Record<string,string[]>={participant:['register','problem-statements','submissions','support'],judge:['rounds','submissions','evaluations'],attendance:['teams','attendance']};
export default function WorkspaceShell({role,userId,name,avatarUrl=null,accountCreatedAt=null,showWelcome=false,event,pendingFeedbacks=[],groupInvite=null,children}:{role:string;userId:string;name:string;avatarUrl?:string|null;accountCreatedAt?:string|null;showWelcome?:boolean;event:string;pendingFeedbacks?:PendingRoundFeedback[];groupInvite?:RegistrationGroupInvite|null;children:React.ReactNode}){
 const path=usePathname(),router=useRouter(),[menuOpen,setMenuOpen]=useState(false);
 const page=path.split('/')[2]||'dashboard';const current=navigation[role]?.find(x=>x[0]===page);const title=current?.[1]||'Overview';const ModuleIcon=current?.[2]||Layers;
 const initials=name.trim().split(/\s+/).slice(0,2).map(x=>x[0]?.toUpperCase()).join('')||'H';
 const label=roleLabels[role]||role;
 const links=navigation[role];
 const quickLinks=page==='dashboard'&&!groupInvite?links.filter(([segment])=>quickModules[role]?.includes(segment)):[];
 const recordsLayout=['users','registrations','teams','team','register','attendance','submissions','evaluations','judges','logs','system-health','support'].includes(page)||(role==='admin'&&['problem-statements','rounds','leaderboard','feedbacks','reports','event-library'].includes(page));
 const pageDescription=page==='support'&&role==='admin'?'Review participant support requests and reply directly.':(descriptions[page]||'Manage your hackathon workspace.');
 return <div className={recordsLayout?'shell records-workspace':'shell'}>
 {menuOpen&&<button type="button" aria-label="Close navigation" className="mobile-overlay" onClick={()=>setMenuOpen(false)}/>}
 <aside className={'sidebar '+(menuOpen?'is-open':'')} id="workspace-sidebar"><button className="mobile-close" aria-label="Close menu" onClick={()=>setMenuOpen(false)}><X size={16}/></button>
 <Link href="/" className="brand"><span className="logo"><Zap size={22}/></span><span className="brand-name">{event}<small className="brand-caption">Hackathon management</small></span></Link>
 
 <nav className="nav" aria-label="Workspace navigation">{links.filter(([segment])=>segment!=='profile').map(([segment,text,Icon])=>{const href='/'+role+'/'+segment;return <div key={segment}><Link prefetch={false} className={segment===page?'active':''} aria-current={segment===page?'page':undefined} href={href} onMouseEnter={()=>router.prefetch(href)} onFocus={()=>router.prefetch(href)} onClick={()=>setMenuOpen(false)}><Icon size={18} strokeWidth={1.9}/><span>{text}</span></Link></div>})}</nav>
 <form action={logout} className="sidebar-sign-out">
  <button className="btn secondary"><LogOut size={17} aria-hidden="true"/> Sign out</button>
 </form></aside>
 <div className="main"><header className="topbar row"><div className="topbar-left"><button className="mobile-menu" aria-label="Open navigation" aria-expanded={menuOpen} aria-controls="workspace-sidebar" onClick={()=>setMenuOpen(true)}><Menu size={20}/></button><div className="breadcrumb"><span>{label}</span><ChevronRight size={15}/><strong>{title}</strong></div></div><HackathonCountdown/><div className="account"><NotificationCenter role={role} userId={userId} accountCreatedAt={accountCreatedAt}/><ThemeToggle/><ProfileMenu role={role} name={name} label={label} initials={initials} avatarUrl={avatarUrl}/></div></header>
 <main className="content stack"><div className="page-heading"><span className="page-heading-icon"><ModuleIcon size={25} strokeWidth={1.8}/></span><div><h1>{title}</h1><p>{pageDescription}</p></div></div>{quickLinks.length>0&&<section className="quick-access" aria-label="Quick access">{quickLinks.map(([segment,text,Icon])=><Link key={segment} className="quick-link" prefetch={false} href={'/'+role+'/'+segment} onMouseEnter={()=>router.prefetch('/'+role+'/'+segment)}><span className="metric-icon"><Icon size={20}/></span><span><strong>{text}</strong></span><ChevronRight size={17} className="quick-chevron"/></Link>)}</section>}{groupInvite?<GroupInviteGate key={groupInvite.revision} invite={groupInvite}/>:children}</main></div><LiveRefresh role={role} section={page}/>{!groupInvite&&<MandatoryFeedbackGate role={role} initialPending={pendingFeedbacks}/>}<WelcomePopup userId={userId} name={name} role={role} event={event} showWelcome={showWelcome} blocked={Boolean(groupInvite)||pendingFeedbacks.length>0}/></div>;
}
