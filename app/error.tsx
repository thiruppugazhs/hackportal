'use client';
export default function ErrorPage({reset}:{error:Error;reset:()=>void}){return <main className="auth"><div className="card stack"><h1>Something went wrong</h1><p>Check your input, connection or application configuration and try again.</p><button className="btn" onClick={reset}>Try again</button></div></main>}
