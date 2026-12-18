import { spawn } from 'node:child_process'
import { mkdir, readFile, stat } from 'node:fs/promises'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
export const runtime='nodejs'
export const dynamic='force-dynamic'
const state=globalThis.__styleWeaverState ??= {status:'idle',logs:'',job:null,error:null}
const payload=()=>({status:state.status,logs:state.logs.slice(-6000),error:state.error,hasResults:state.status==='complete'})
export async function GET(req){
 if(new URL(req.url).searchParams.get('download')==='1'){
  if(state.status!=='complete'||!state.job)return Response.json({error:'No completed model run.'},{status:404})
  try{const data=await readFile(path.join(state.job,'Style_Weaver_Results.zip'));return new Response(data,{headers:{'content-type':'application/zip','content-disposition':'attachment; filename="Style_Weaver_Results.zip"','cache-control':'no-store'}})}
  catch{return Response.json({error:'Results archive unavailable.'},{status:404})}
 }
 return Response.json(payload(),{headers:{'cache-control':'no-store'}})
}
export async function POST(req){
 const origin=req.headers.get('origin')
 if(origin!==null && (!URL.canParse(origin) || new URL(origin).host!==req.headers.get('host')))
  return Response.json({error:'Invalid origin.'},{status:403})
 if(req.headers.get('x-style-weaver')!=='run')return Response.json({error:'Missing run intent.'},{status:403})
 if(state.status==='running')return Response.json({error:'A model run is already active.'},{status:409})
 state.status='running';state.logs='Starting unchanged Python pipeline…\n';state.error=null
 try{
  const root=process.cwd(); state.job=path.join(root,'runs',randomUUID()); await mkdir(state.job,{recursive:true})
  const child=spawn(process.env.SW_PYTHON||'python',[path.join(root,'model','run_model.py'),state.job],{cwd:root,env:{...process.env,PYTHONUNBUFFERED:'1',MPLBACKEND:'Agg'},windowsHide:true})
  const append=data=>{state.logs=(state.logs+data.toString()).slice(-16000)}
  child.stdout.on('data',append);child.stderr.on('data',append)
  child.on('error',e=>{state.error=e.code==='ENOENT'?'Python executable not found. Set SW_PYTHON to the installed Python executable.':e.message})
  child.on('close',async code=>{
   if(code===0){try{await stat(path.join(state.job,'Style_Weaver_Results.zip'));state.status='complete'}catch{state.status='failed';state.error='Model finished without creating output archive.'}}
   else{state.status='failed';state.error=state.error||('Python exited with code '+code+'. Read model log.')}
  })
  return Response.json(payload(),{status:202})
 }catch(e){state.status='failed';state.error=e.message;return Response.json(payload(),{status:500})}
}
