import Link from 'next/link'
export default function NotFound(){return <main className="page-loading"><span className="eyebrow">M-FLEET · 404</span><h1 style={{fontSize:32,fontWeight:500}}>This road ends here.</h1><p>The page may have moved, or the link may be incomplete.</p><Link className="primary-action" href="/dashboard">Return to your workspace</Link></main>}
