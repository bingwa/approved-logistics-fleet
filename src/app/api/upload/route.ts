import { NextRequest, NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import { writeFile, mkdir } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import path from 'node:path'
const extensions:Record<string,string>={'application/pdf':'.pdf','image/jpeg':'.jpg','image/png':'.png','application/msword':'.doc','application/vnd.openxmlformats-officedocument.wordprocessingml.document':'.docx'}
export async function POST(request:NextRequest){
 try{
 const session=await getAppSession()
 if(!session)return NextResponse.json({error:'Please sign in again'},{status:401})
 if(session.user.role==='VIEWER')return NextResponse.json({error:'Your account is view-only. Ask a fleet manager to record this.'},{status:403})
 const data=await request.formData(),file=data.get('file')
 if(!(file instanceof File)||!extensions[file.type])return NextResponse.json({error:'Choose a PDF, JPG, PNG or Word document.'},{status:400})
 if(!file.size||file.size>10*1024*1024)return NextResponse.json({error:'Choose a non-empty file smaller than 10 MB.'},{status:400})
 const name=randomUUID()+extensions[file.type],dir=path.join(process.cwd(),'.uploads')
 await mkdir(dir,{recursive:true})
 await writeFile(path.join(dir,name),Buffer.from(await file.arrayBuffer()),{flag:'wx'})
 return NextResponse.json({success:true,url:'/api/files/'+name,filename:name,originalName:file.name})
 }catch{return NextResponse.json({error:'The attachment could not be uploaded. Please try again.'},{status:503})}
}

