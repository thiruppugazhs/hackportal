import './globals.css';
import type {Metadata} from 'next';
export const metadata:Metadata={title:'Hackportal | Hackathon Management',description:'A single-event hackathon workspace for participants, organizers and judges'};
const applyTheme="try{var theme=localStorage.getItem('hackportal-theme');if(theme==='dark'||theme==='light')document.documentElement.dataset.theme=theme;}catch{}";
const googleFontsHref='https://fonts.googleapis.com/css2?family=Google+Sans+Flex:wght@400..800&family=Google+Sans+Code:wght@400..700&display=swap';
export default function RootLayout({children}:{children:React.ReactNode}){
  return <html lang="en" suppressHydrationWarning>
    <head>
      <link rel="preconnect" href="https://fonts.googleapis.com"/>
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous"/>
      <link rel="stylesheet" href={googleFontsHref}/>
      <script dangerouslySetInnerHTML={{__html:applyTheme}}/>
    </head>
    <body>{children}</body>
  </html>;
}
