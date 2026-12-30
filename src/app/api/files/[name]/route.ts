import { NextRequest, NextResponse } from 'next/server'
import { getAppSession } from '@/lib/session'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
export async function GET(_request:NextRequest,{params}:{params:Promise<{name:string}>}){
 try{if(!await getAppSession())return NextResponse.json({error:'Your session has ended. Sign in again to continue.'},{status:401})}
 catch{return NextResponse.json({error:'This attachment could not be opened. Please try again.'},{status:503})}
 const {name}=await params
 if(!/^[a-f0-9-]{36}\.(pdf|jpg|png|doc|docx)$/.test(name))return NextResponse.json({error:'This file could not be found.'},{status:404})
 try{const bytes=await readFile(path.join(process.cwd(),'.uploads',name));return new NextResponse(new Uint8Array(bytes),{headers:{'Content-Type':'application/octet-stream','Content-Disposition':'attachment; filename="'+name+'"','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}})}
 catch{return NextResponse.json({error:'This attachment is no longer available'},{status:404})}
}

