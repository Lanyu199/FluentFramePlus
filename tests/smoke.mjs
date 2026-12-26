// Use a fresh, unregistered test install. This script exercises the Windows launcher.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {join,resolve} from 'node:path';
import {readFileSync} from 'node:fs';
import {once} from 'node:events';
import {setTimeout as sleep} from 'node:timers/promises';
import {createHash} from 'node:crypto';
import {NativeFrameReader, readFrame, encodeNativeMessage} from '../host-runtime/nativeMessaging.js';

const [root,wav]=process.argv.slice(2);
if(!root)throw Error('Usage: node tests/smoke.mjs INSTALL [mono-16k-s16.wav]');
const dir=resolve(root);
const json=name=>JSON.parse(readFileSync(join(dir,name),'utf8'));
const native=json('org.fluentframeplus.helper.json'),manifest=json('extension/manifest.json');
const id=createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex').slice(0,32).replace(/./g,n=>String.fromCharCode(97+parseInt(n,16)));
assert.equal(native.path,join(dir,'host.cmd'));
assert.equal(native.name,'org.fluentframeplus.helper');
assert.deepEqual(native.allowed_origins,['chrome-extension://'+id+'/']);
async function probe(init,fn){
 const started=performance.now();
 const proc=spawn(process.env.ComSpec||'cmd.exe',['/d','/c','host.cmd'],{cwd:dir,windowsHide:true,
  env:{...process.env,FFPLUS_CODEX_PATH:join(dir,'test-disabled.exe'),FFPLUS_YTDLP_PATH:join(dir,'test-disabled.exe')},
  stdio:['pipe','pipe','inherit']});
 const done=once(proc,'exit');
 const send=m=>proc.stdin.write(encodeNativeMessage(m)),reader=new NativeFrameReader(proc.stdout);
 const receive=async()=>{
  let timer;
  try{return await Promise.race([readFrame(reader),new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('No native frame within 40s')),40000)})])}
  finally{clearTimeout(timer)}
 };
 try{
  send(init);
  await fn(send,receive,started);
 }finally{
  if(init.type==='ffLocalLive'&&proc.stdin.writable)send({type:'stop'});
  proc.stdin.end();
  const [code]=await done;assert.equal(code,0);
 }
}
await probe({id:'health',type:'healthCheck'},async(_,receive)=>{
 const result=await receive();
 assert(result.ok && result.health.checks.localText);
 assert.equal(result.health.checks.codex,false);
 if(wav)assert(result.health.checks.localSpeech);
 console.log('Native launcher and manifest OK. Speech installed:',result.health.checks.localSpeech);
});
const first={id:'demoClips01',type:'ffLocalLive',preset:'local'};
await probe({...first,mode:'text'},async(send,receive,t)=>{
 const loaded=await receive();assert.equal(loaded.type,'ready');
 const elapsed=Math.round(performance.now()-t);
 const lines=['I want to learn English.','Our bus broke down yesterday.','We set off before sunrise.'];
 for(const [key,text] of lines.entries()){
  send({op:'text',key,text});
  const m=await receive();
  assert.equal(m.type,'line');assert.equal(m.key,key);assert.equal(m.en,text);
  assert.match(m.zh,/\p{Script=Han}/u);
  if(key===1)assert.match(m.zh,/故障|坏/);
  console.log('English -> Chinese',key,m.zh,'MT ms',m.mt,'cumulative ms',Math.round(performance.now()-t));
 }
 console.log('Text cold launch ms',elapsed);
});
if(wav){
 const file=readFileSync(wav),i=file.indexOf('data'),f=file.indexOf('fmt ');
 assert(i>0&&f>0&&file.readUInt16LE(f+8)===1&&file.readUInt16LE(f+10)===1&&file.readUInt32LE(f+12)===16000&&file.readUInt16LE(f+22)===16);
 const pcm=file.subarray(i+8,i+8+file.readUInt32LE(i+4));assert(pcm.length>0&&pcm.length<=60*32000);
 await probe({...first,mode:'speech',engine:'en160'},async(send,receive,t)=>{
  const loaded=await receive();assert.equal(loaded.type,'ready');
  const start=performance.now(),chunk=8000;
  let key=0,firstAt,firstAudio,cost=0,finals=0;
  console.log('Speech cold launch ms',Math.round(start-t));
  for(let offset=0;offset<pcm.length+chunk;offset+=chunk){
   const audio=pcm.subarray(offset,offset+chunk);
   const pos=Math.min(offset+chunk,pcm.length)/32;
   await sleep(Math.max(0,start+pos-performance.now()));
   const now=performance.now();
   send(audio.length?{op:'pcm',key:++key,pcm:audio.toString('base64')}:{op:'drain',key:++key});
   const m=await receive();cost+=performance.now()-now;
   assert.equal(m.type,'line');assert.equal(m.key,key);assert(!m.overload);
   if(m.en&&/\p{Script=Han}/u.test(m.zh)){
    if(!firstAt){firstAt=Math.round(performance.now()-start);firstAudio=pos}
    if(!m.preview)finals++;
   }
  }
  assert(firstAt&&finals);
  console.log({audioMs:pcm.length/32,firstAudioMs:firstAudio,firstDualMs:firstAt,withStartupMs:Math.round(start-t)+firstAt,computeMs:Math.round(cost),elapsedMs:Math.round(performance.now()-start),finals});
 });
}
