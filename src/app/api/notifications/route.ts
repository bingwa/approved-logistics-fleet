import { NextRequest, NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { syncNotifications } from '@/lib/notifications'
import { z } from 'zod'
export async function GET(){
 try{const session=await getAppSession();if(!session)return NextResponse.json({error:'Your session has ended. Sign in again to continue.'},{status:401})
 await syncNotifications(session.user.id)
 const prefs=await prisma.notificationPreference.findUnique({where:{userId:session.user.id}})
 const notifications=await prisma.notification.findMany({where:{userId:session.user.id,dismissedAt:null,type:{in:[...((prefs?.compliance??true)?['COMPLIANCE' as const]:[]),...((prefs?.maintenance??true)?['MAINTENANCE' as const]:[]),...((prefs?.fuel??false)?['FUEL' as const]:[]),'SYSTEM']}},orderBy:[{isRead:'asc'},{createdAt:'desc'}],take:100})
 return NextResponse.json({notifications:prefs?.push===false?[]:notifications,paused:prefs?.push===false})
 }catch{return NextResponse.json({error:'Could not load notifications. Please try again.'},{status:503})}
}
export async function PATCH(request:NextRequest){
 try{const session=await getAppSession();if(!session)return NextResponse.json({error:'Your session has ended. Sign in again to continue.'},{status:401})
 const parsed=z.object({action:z.enum(['read','unread','clear','restore']),ids:z.array(z.string().min(1)).min(1).max(100)}).strict().safeParse(await request.json().catch(()=>null))
 if(!parsed.success)return NextResponse.json({error:'This notification could not be updated. Refresh and try again.'},{status:400})
 const {action,ids}=parsed.data
 const result=await prisma.notification.updateMany({where:{userId:session.user.id,id:{in:ids}},data:action==='clear'?{dismissedAt:new Date()}:action==='restore'?{dismissedAt:null}:{isRead:action==='read'}})
 return NextResponse.json({success:true,count:result.count})
 }catch{return NextResponse.json({error:'Could not update notifications. Please try again.'},{status:503})}
}

