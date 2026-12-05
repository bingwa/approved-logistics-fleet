// Start the isolated development database before Next.js, when it is configured.
// Hosted databases and other local PostgreSQL installations are left untouched.
import {existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {createConnection} from 'node:net';
import {spawn} from 'node:child_process';
if(existsSync('.env.local')) process.loadEnvFile('.env.local');
const configured=process.env.DATABASE_URL;
if(configured){
 const url=new URL(configured);
 if(process.platform==='win32' && url.hostname==='127.0.0.1' && url.port==='55432' && url.pathname==='/mfleet_dev'){
  const available=()=>new Promise(resolve=>{const socket=createConnection({host:'127.0.0.1',port:55432});const finish=value=>{socket.destroy();resolve(value)};socket.setTimeout(500);socket.once('connect',()=>finish(true));socket.once('error',()=>finish(false));socket.once('timeout',()=>finish(false))});
  if(!await available()){
   const binary='C:/Program Files/PostgreSQL/17/bin/pg_ctl.exe';
   const data=resolve('.local-db/data');
   if(!existsSync(binary)||!existsSync(resolve(data,'PG_VERSION')))throw new Error('Local database is unavailable. PostgreSQL 17 and .local-db/data are required.');
   console.log('Starting the m-fleet local database…');
   const child=spawn(binary,['-D',data,'-l',resolve('.local-db/server.log'),'-o','-h 127.0.0.1 -p 55432','-w','start'],{detached:true,stdio:'ignore',windowsHide:true});
   let startupError;child.once('error',error=>{startupError=error});child.unref();
   let ready=false;
   for(let attempt=0;attempt<60;attempt++){if(startupError)throw startupError;if(await available()){ready=true;break}await new Promise(resolve=>setTimeout(resolve,500))}
   if(!ready)throw new Error('Local database did not start. Check .local-db/server.log.');
   console.log('Local database is listening on 127.0.0.1:55432.');
  }
 }
}
