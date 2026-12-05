import { Suspense } from 'react'
import { AuthScreen } from '@/components/auth/AuthScreen'
export default function Page() { return <Suspense fallback={<div className="page-loading" role="status">Loading password recovery…</div>}><AuthScreen mode="forgot"/></Suspense> }