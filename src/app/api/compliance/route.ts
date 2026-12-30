import { NextRequest, NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { Prisma } from '@prisma/client'
import { z } from 'zod'
import { complianceState, currentDocuments } from '@/lib/compliance'

export const dynamic = 'force-dynamic'
export const revalidate = 0

const inputSchema = z.object({
  truckId: z.string().min(1),
  documentType: z.enum(['NTSA_INSPECTION', 'INSURANCE', 'TGL_LICENSE', 'COMMERCIAL_LICENSE', 'PSV_LICENSE', 'SPEED_GOVERNOR']),
  certificateNumber: z.string().trim().min(1).max(200),
  issueDate: z.iso.datetime({ offset: true }).transform(value => new Date(value)),
  // Coverage depends on expiry, so every document must carry one.
  expiryDate: z.iso.datetime({ offset: true, error: 'Enter the expiry date' }).transform(value => new Date(value)),
  cost: z.number().finite().nonnegative().default(0),
  issuingAuthority: z.string().trim().min(1).max(200),
  documentUrl: z.string().max(2048).nullish(),
  notes: z.string().max(5000).nullish(),
}).strict().refine(value => value.expiryDate > value.issueDate, {
  message: 'Expiry date must be after issue date',
})

const include = {
  truck: { select: { id: true, registration: true, make: true, model: true } },
  user: { select: { name: true } },
}

export async function GET(request: NextRequest) {
  try {
    if (!await getAppSession()) return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    const truckId = request.nextUrl.searchParams.get('truckId')
    const documents = await prisma.complianceDocument.findMany({
      where: { voidedAt: null, ...(truckId && truckId !== 'all' ? { truckId } : {}) },
      include, orderBy: { createdAt: 'desc' },
    })
    const now = new Date()
    // A document replaced by a newer one of the same type is history, not a live obligation.
    const current = new Set([...currentDocuments(documents).values()].map(d => d.id))
    const data = documents.map(doc => ({ ...doc, ...complianceState(doc.expiryDate, now), current: current.has(doc.id) }))
    return NextResponse.json({ success: true, data, pagination: { total: data.length, page: 1, limit: data.length, pages: 1 } })
  } catch (error) {
    console.error('Failed to fetch compliance documents', error)
    return NextResponse.json({ error: 'Compliance documents could not be loaded. Please try again.' }, { status: 500 })
  }
}

export async function POST(request: NextRequest) {
  try {
    const session = await getAppSession()
    if (!session) return NextResponse.json({ error: 'Your session has ended. Sign in again to continue.' }, { status: 401 })
    if (session.user.role === 'VIEWER') return NextResponse.json({ error: 'Your account is view-only. Ask a fleet manager to record this.' }, { status: 403 })
    const parsed = inputSchema.safeParse(await request.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0].message }, { status: 400 })
    const truck = await prisma.truck.findUnique({ where: { id: parsed.data.truckId }, select: { id: true } })
    if (!truck) return NextResponse.json({ error: 'This vehicle no longer exists. Refresh the list.' }, { status: 404 })
    const data = await prisma.complianceDocument.create({
      data: { ...parsed.data, userId: session.user.id, ...complianceState(parsed.data.expiryDate) },
      include,
    })
    return NextResponse.json({ success: true, data }, { status: 201 })
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return NextResponse.json({ error: 'A document with this certificate number is already on file.' }, { status: 409 })
    }
    console.error('Failed to create compliance document', error)
    return NextResponse.json({ error: 'The document was not saved. Please try again.' }, { status: 500 })
  }
}
