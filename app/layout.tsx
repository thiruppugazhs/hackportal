import './globals.css';
import type {Metadata} from 'next';
export const metadata:Metadata={title:'Hackportal | Hackathon Management',description:'A single-event hackathon workspace for participants, organizers and judges'};
const applyTheme="try{var theme=localStorage.getItem('hackportal-theme');if(theme==='dark'||theme==='light')document.documentElement.dataset.theme=theme;}catch{}";
export default function RootLayout({children}:{children:React.ReactNode}){
  return <html lang="en" suppressHydrationWarning>
    <head><script dangerouslySetInnerHTML={{__html:applyTheme}}/></head>
    <body>{children}</body>
  </html>;
}
