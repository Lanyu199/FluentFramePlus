// Audio stays local. Optional text refinement via the installed ChatGPT-signed-in Codex.
import {makeRefiner} from "./refine.mjs";
import {spawn} from "node:child_process";
import {createInterface} from "node:readline";
import {fileURLToPath} from "node:url";
import {join,dirname} from "node:path";
const root=dirname(fileURLToPath(import.meta.url));
export async function startLocal(first,reader,readFrame,send,exe){
 const {id,mode}=first;
 if(mode==='speech'&&first.engine==='en160'){
   const {startEnglish}=await import('./english-160/host.mjs');
   return startEnglish(first,reader,readFrame,send,exe);
 }
 if(!/^[a-zA-Z0-9_-]{11}$/.test(id)||mode!=='text'){
   send({type:'error',reason:'请使用英文字幕或选择英语流式听译。'});
   process.stdin.destroy();return;
 }
 const file=join(root,'python','python.exe');
 const job=spawn(file,['-I','-B','-X','utf8','-u',join(root,'offline_worker.py')],{
 cwd:root,stdio:['pipe','pipe','pipe'],windowsHide:true,
 env:{...process.env,PYTHONNOUSERSITE:'1',PYTHONDONTWRITEBYTECODE:'1',HF_HUB_OFFLINE:'1',TRANSFORMERS_OFFLINE:'1'}});
 let ended=false,stopped=false;
 function push(value){if(!ended)try{send(value)}catch{ended=true}}
 let refine=null;
 const recent=new Map();
 const remember=res=>{
   if(!['quick','astra'].includes(first.preset)||res.skip||res.lang!=='en')return;
   recent.set(res.key,res);
   if(recent.size>18)recent.delete(recent.keys().next().value);
 };
 function close(){if(stopped)return;stopped=true;refine?.close();job.stdin.end();job.kill()}
 function fail(reason){push({type:'error',reason});close()}
 job.stdin.on('error',()=>{if(!stopped)fail("worker channel closed")});
 job.stderr.resume();
 job.once('error',()=>fail("请先安装本机翻译组件。"));
 const outstanding=new Set();
 process.once('exit',close);
 const done=new Promise(resolve=>job.once('close',()=>{if(!ended&&!stopped)push({type:'error',reason:"本机翻译进程已退出，请检查模型和 Python 依赖。"});resolve()}));
 const lines=createInterface({input:job.stdout});
 lines.on('line',line=>{
   let res;try{res=JSON.parse(line)}catch{return}
   if(res.type==='ready'){push(res)}
   if(res.type==='line'&&outstanding.delete(res.key)){remember(res);push(res)}
   if(res.type==='error')fail(res.reason);
 });
 const loop=async()=>{
   for(;;){
     const m=await readFrame(reader);
     if(!m||m.type==='stop'||stopped)break;
     if(m.op==='polish'){
       const row=recent.get(m.key);if(!row)continue;recent.delete(m.key);
       refine??=makeRefiner({exe,preset:first.preset,send:push,source:mode});
       refine?.remember(row);refine?.accept(m.key);continue
     }
     if(m.op==='reset'){recent.clear();refine?.reset();continue}
     if(m.type==='note'&&m.kind==='pause')refine?.flush();
     if(m.type==='stats'||m.type==='note')continue;
     const key=m.key;
     if(!Number.isSafeInteger(key)||key<0||outstanding.has(key))continue;
     if(outstanding.size>=6){push({type:'line',key,skip:true,overload:true});continue}
     let data;
     if(m.op==='text'&&typeof m.text==='string'&&m.text.length<=520)data={key,op:'text',text:m.text};
     if(!data)continue;
     outstanding.add(key);
     job.stdin.write(JSON.stringify(data)+'\n');
   }
 };
 try{await Promise.race([loop().catch(()=>{}),done])}finally{ended=true;close();process.stdin.destroy()}
}
