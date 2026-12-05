import { NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import prisma from '@/lib/prisma'
export async function POST(){
 try{const session=await getAppSession();if(!session)return NextResponse.json({error:'Unauthorized'},{status:401})
 await prisma.notification.updateMany({where:{userId:session.user.id,dismissedAt:null},data:{isRead:true}})
 return NextResponse.json({success:true})
 }catch{return NextResponse.json({error:'Could not mark notifications as read'},{status:503})}
}

