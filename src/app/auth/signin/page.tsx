import { Suspense } from 'react'
import { AuthScreen } from '@/components/auth/AuthScreen'
export default function Page() { return <Suspense fallback={<div className="page-loading" role="status">Preparing sign in…</div>}><AuthScreen mode="signin"/></Suspense> }