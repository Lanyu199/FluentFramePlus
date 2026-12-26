// Local audio worker. No saved audio or network listener. Only completed English is eligible for optional review.
import {spawn} from 'node:child_process';
import {createInterface} from 'node:readline';
import {fileURLToPath} from 'node:url';
import {join,dirname} from 'node:path';
import {makeRefiner} from '../refine.mjs';
const dir=dirname(fileURLToPath(import.meta.url)),root=dirname(dir);
export async function startEnglish(first,reader,readFrame,send,exe){
 if(!/^[A-Za-z0-9_-]{11}$/.test(first.id)||first.mode!=='speech')return;
 const job=spawn(join(root,'python','python.exe'),['-I','-B','-X','utf8','-u',join(dir,'online_en.py')],{
  cwd:root,stdio:['pipe','pipe','pipe'],windowsHide:true,
  env:{...process.env,HF_HUB_OFFLINE:'1'}});
 const pending=new Map(),recent=new Map();
 let closed=false,refiner=null,epoch=0;
 const preset=['astra','quick'].includes(first.preset)?first.preset:'local';
 function close(){if(closed)return;closed=true;refiner?.close();job.stdin.end();job.kill()}
 function push(msg){if(!closed)try{send(msg)}catch{close()}}
 function fail(reason){push({type:'error',reason});close()}
 job.stdin.on('error',()=>{if(!closed)fail('识别通道关闭')});
 job.once('error',()=>fail('请先安装英语流式听译组件。'));
 job.stderr.resume();
 const done=new Promise(res=>job.once('close',()=>{if(!closed)fail('流式识别退出');res()}));
 process.once('exit',close);
 const lines=createInterface({input:job.stdout});
 lines.on('line',s=>{
   let m;try{m=JSON.parse(s)}catch{return}
   if(m.type==='error'){fail(m.reason);return}
   if(m.type==='ready'){push(m);return}
   if(m.type!=='line'||!pending.has(m.key))return;
   const current=pending.get(m.key)===epoch;pending.delete(m.key);
   if(!current)return;
   if(!m.preview&&m.lang==='en'&&m.en&&!m.skip&&preset!=='local'){
     recent.set(m.key,m);if(recent.size>12)recent.delete(recent.keys().next().value);
   }
   push(m);
 });
 async function loop(){
  for(;;){
   const m=await readFrame(reader);if(!m||closed||m.type==='stop')break;
   if(m.op==='reset'){
    epoch++;recent.clear();pending.clear();refiner?.reset();job.stdin.write('{"op":"reset"}\n');continue
   }
   if(m.op==='polish'){
    const rec=recent.get(m.key);if(!rec||preset==='local')continue;
    recent.delete(m.key);
    refiner??=makeRefiner({exe,preset,send:push});refiner?.remember(rec);refiner?.accept(rec.key);continue;
   }
   if(m.type==='note'&&m.kind==='pause'){refiner?.flush();continue}
   if(!['pcm','drain'].includes(m.op))continue;
   if(!Number.isSafeInteger(m.key)||m.key<1||pending.has(m.key))continue;
   if(pending.size>=8){push({type:'line',key:m.key,skip:true,overload:true});continue}
   let data={op:m.op,key:m.key};
   if(m.op==='pcm'){
    if(typeof m.pcm!=='string'||m.pcm.length>64000||!/^[A-Za-z0-9+/]+=*$/.test(m.pcm))continue;
    data.pcm=m.pcm;data.behind=m.behind===true;
   }
   pending.set(m.key,epoch);job.stdin.write(JSON.stringify(data)+'\n');
  }
 }
 try{await Promise.race([loop().catch(()=>{}),done])}finally{close();process.stdin.destroy()}
}
