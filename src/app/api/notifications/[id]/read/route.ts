import { NextRequest, NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import prisma from '@/lib/prisma'
export async function POST(_request:NextRequest,{params}:{params:Promise<{id:string}>}){
 try{const session=await getAppSession();if(!session)return NextResponse.json({error:'Your session has ended. Sign in again to continue.'},{status:401})
 const {id}=await params;const result=await prisma.notification.updateMany({where:{id,userId:session.user.id},data:{isRead:true}})
 return NextResponse.json({success:!!result.count},{status:result.count?200:404})
 }catch{return NextResponse.json({error:'This notification could not be marked as read. Please try again.'},{status:503})}
}

