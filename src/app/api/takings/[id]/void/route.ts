import { NextRequest } from 'next/server'
import { voidRecord } from '@/lib/void-record'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  return voidRecord(request, 'takings', (await params).id)
}
