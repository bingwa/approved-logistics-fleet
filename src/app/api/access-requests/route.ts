import { NextRequest, NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import prisma from '@/lib/prisma'
import { z } from 'zod'
export async function GET() {
 try {
 const session=await getAppSession()
 if(session?.user.role!=='ADMIN')return NextResponse.json({error:'Your account cannot make this change. Ask a fleet manager.'},{status:403})
 const requests=await prisma.user.findMany({where:{isActive:false,accessRequested:true},select:{id:true,name:true,email:true,createdAt:true},orderBy:{createdAt:'asc'}})
 return NextResponse.json({requests})
 }catch{return NextResponse.json({error:'Access requests could not be loaded. Please try again.'},{status:503})}
}
export async function POST(request:NextRequest){
 try{
 const session=await getAppSession()
 if(session?.user.role!=='ADMIN')return NextResponse.json({error:'Your account cannot make this change. Ask a fleet manager.'},{status:403})
 const parsed=z.object({id:z.string().min(1),role:z.enum(['VIEWER','DRIVER','MANAGER'])}).strict().safeParse(await request.json().catch(()=>null))
 if(!parsed.success)return NextResponse.json({error:'This request could not be read. Refresh the page and try again.'},{status:400})
 const result=await prisma.user.updateMany({where:{id:parsed.data.id,isActive:false,accessRequested:true},data:{isActive:true,accessRequested:false,role:parsed.data.role}})
 if(!result.count)return NextResponse.json({error:'This request has already been handled. Refresh the list.'},{status:409})
 return NextResponse.json({success:true})
 }catch{return NextResponse.json({error:'Could not approve this request. Please try again.'},{status:503})}
}

