import './globals.css';
import type {Metadata} from 'next';
export const metadata:Metadata={title:'Hackportal | Hackathon Management',description:'A single-event hackathon workspace for participants, organizers and judges'};
export default function RootLayout({children}:{children:React.ReactNode}){return <html lang="en"><body>{children}</body></html>}
