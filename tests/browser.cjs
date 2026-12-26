// Optional fixture integration test. No Chrome registry access. No real network or model calls.
const { chromium }=require(process.env.FF_HARNESS||'playwright');
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {WebSocketServer}=require(require.resolve('ws',{paths:[process.env.FF_HARNESS||__dirname]}));
const {once}=require('node:events');
const {spawn}=require('node:child_process');
const {randomUUID}=require('node:crypto');
const assert=require('node:assert/strict');
const real=path.resolve(process.argv[2]),ext=path.resolve(process.argv[3]||path.join(real,'extension'));
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'ff-plus-fixture-'));
const capture=process.env.FF_DEMO_FRAMES;
const demo=fs.readFileSync(process.env.FF_DEMO_VIDEO);
const id='koolekhieikakeldlnlpmienbfeejhad', origin='chrome-extension://'+id;
const videoUrl='https://www.youtube.com/watch?v=demoClips01';
const key='/'+randomUUID(),requested=[],errors=[];
let frames=0;
let allowMockNotes=false,metered=0;
const server=new WebSocketServer({host:'127.0.0.1',port:0,path:key,verifyClient:i=>i.origin===origin});
const tick=ms=>new Promise(resolve=>setTimeout(resolve,ms));
server.on('connection',ws=>{
 const child=spawn(path.join(real,'node.exe'),['--import',require('node:url').pathToFileURL(path.join(__dirname,'mock-notes.mjs')).href,path.join(real,'host-runtime','index.js')],{
  stdio:['pipe','pipe','pipe'],windowsHide:true,cwd:temp,
  env:{...process.env,FFPLUS_DATA_DIR:path.join(temp,'data'),FFPLUS_CODEX_PATH:path.join(temp,'not-installed.exe'),FFPLUS_YTDLP_PATH:path.join(temp,'not-installed.exe')}
 });
 child.stdin.on('error',()=>ws.close());child.stderr.resume();
 ws.on('message',raw=>{
  const msg=JSON.parse(raw.toString());requested.push(msg.type||msg.op);
  if((msg.ffModel && (!allowMockNotes || msg.ffModel!=='gpt-6.2-sol'))||msg.preset && msg.preset!=='local'||msg.type==='ffNotesQueue'){errors.push('Blocked a model request');ws.close();return}
  if(msg.ffModel)metered++;
  const len=Buffer.alloc(4);len.writeUInt32LE(raw.length);child.stdin.write(Buffer.concat([len,raw]));
 });
 let buf=Buffer.alloc(0);
 child.stdout.on('data',chunk=>{
  buf=Buffer.concat([buf,chunk]);
  while(buf.length>3&&buf.readUInt32LE()+4<=buf.length){
   const end=4+buf.readUInt32LE();if(ws.readyState===1)ws.send(buf.subarray(4,end).toString());buf=buf.subarray(end);
  }
 });
 ws.on('close',()=>{child.stdin.end();setTimeout(()=>{if(child.exitCode===null)child.kill()},1500).unref()});
 child.on('exit',()=>ws.close());
});
async function run(){
 if(!server.address())await once(server,'listening');
 const context=await chromium.launchPersistentContext(path.join(temp,'profile'),{
   channel:'chromium',headless:true,locale:'zh-CN',viewport:{width:1120,height:680},
   args:['--disable-extensions-except='+ext,'--load-extension='+ext,'--disable-background-networking','--no-first-run','--disable-sync','--mute-audio','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1']
 });
 const page=await context.newPage();
 try{
  page.setDefaultTimeout(9000);
  page.on('pageerror',e=>errors.push(e.message));
  await context.route('**/*',async route=>{
   const url=route.request().url();
   if(url===videoUrl)return route.fulfill({contentType:'text/html; charset=utf-8',body:fs.readFileSync(path.join(__dirname,'fixture.html'))});
   if(url==='https://www.youtube.com/lab.webm'){
     const pos=Number(/^bytes=(\d+)-/.exec(route.request().headers().range||'')?.[1]||0);
     return route.fulfill({status:206,body:demo.subarray(pos),headers:{'Content-Type':'video/webm','Content-Range':'bytes '+pos+'-'+(demo.length-1)+'/'+demo.length,'Accept-Ranges':'bytes'}});
   }
   if(url.startsWith(origin+'/'))return route.continue();
   await route.abort();
  });
  const sw=context.serviceWorkers()[0]||await context.waitForEvent('serviceworker',{timeout:15000});
  assert.equal(new URL(sw.url()).hostname,id);
  await sw.evaluate(({url})=>{
    const connect=name=>{
      if(name!=='org.fluentframeplus.helper')throw Error('Wrong native host');
      const sock=new WebSocket(url),q=[];
      const event=()=>{const set=new Set();return {addListener:f=>set.add(f),removeListener:f=>set.delete(f),emit:v=>set.forEach(f=>f(v))}};
      const onMessage=event(),onDisconnect=event();
      sock.onopen=()=>q.splice(0).forEach(x=>sock.send(x));sock.onmessage=e=>onMessage.emit(JSON.parse(e.data));sock.onclose=()=>onDisconnect.emit();
      return {onMessage,onDisconnect,disconnect:()=>sock.close(),postMessage:m=>sock.readyState===1?sock.send(JSON.stringify(m)):q.push(JSON.stringify(m))};
    };
    chrome.runtime.connectNative=connect;
    chrome.runtime.sendNativeMessage=(name,msg,cb)=>{
      const p=connect(name);
      const result=new Promise(resolve=>{p.onMessage.addListener(m=>{resolve(m);p.disconnect()});p.onDisconnect.addListener(()=>resolve(undefined))});
      p.postMessage(msg);if(cb)result.then(cb);else return result;
    };
  },{url:'ws://127.0.0.1:'+server.address().port+key});
  console.log('Chrome for Testing',context.browser()?.version(),id);
  await page.goto(videoUrl);
  const el=s=>page.locator('#ff-'+s);
  const shot=async()=>{
    if(!capture)return;
    await page.mouse.move(25,560);await tick(300);
    fs.mkdirSync(capture,{recursive:true});
    await page.screenshot({path:path.join(capture,'frame-'+String(frames++).padStart(2,'0')+'.png')});
  };
  await page.waitForFunction(()=>document.querySelector('video')?.duration===12);
  await el('video-badge').waitFor({state:'visible'});
  if(!await el('panel').isVisible())await el('video-badge').click();
  await el('generate').waitFor({state:'visible'});await tick(550);
  assert.equal(await el('speech').isChecked(),false);
  assert.equal(await el('llm').isChecked(),false);
  console.log('Default speech / AI',await el('speech').isChecked(),await el('llm').isChecked());
  await shot();
  const start=Date.now();
  await el('generate').click();
  await page.waitForFunction(()=>document.querySelector('#ff-quick-zh')?.textContent.trim() && !document.querySelector('#ff-quick-lines').hidden,null,{timeout:23000});
  console.log('First bilingual line ms',Date.now()-start);
  assert.equal(await el('quick-en').innerText(),'We set off before sunrise.');
  console.log('Line 1',await el('quick-zh').innerText());
  assert.match(await el('quick-zh').innerText(),/\p{Script=Han}/u);
  assert.match(await el('quick-lines').evaluate(n=>getComputedStyle(n).backgroundColor),/rgba\(.+, 0\)$/);
  await shot();await el('hide-panel').click();
  await el('panel').waitFor({state:'hidden'});assert(await el('quick-zh').isVisible());
  await shot();
  const times=await page.evaluate(async()=>{
    const v=document.querySelector('video');v.currentTime=3.6;
    await v.play();
    const events=[],now=performance.now();let last='';
    while(v.currentTime<8.65&&performance.now()-now<8500){
      const a=document.querySelector('#ff-quick-en').innerText,b=document.querySelector('#ff-quick-zh').innerText;
      if(a&&a!==last&&b){events.push([v.currentTime,a,b]);last=a}
      await new Promise(r=>setTimeout(r,16));
    }
    v.pause();return events;
  });
  console.log('Video time at visible cue changes',times);
  for(const [t,word] of [[4,'train'],[8,'just in time']]){
    const v=times.find(e=>e[1].includes(word));
    assert(v&&Math.abs(t-v[0])<0.4&&/\p{Script=Han}/u.test(v[2]),'Timing mismatch for '+word);
  }
  assert.match(times.find(e=>e[1].includes('train'))[2],/故障|坏/);
  await shot();
  await page.evaluate(()=>document.querySelector('video').currentTime=4.4);
  await page.waitForFunction(()=>document.querySelector('#ff-quick-en')?.innerText.includes('train'));await shot();
  await el('video-badge').click();await el('panel').waitFor({state:'visible'});
  await el('display').locator('summary').first().click();
  await el('caption-look').locator('summary').first().click();
  await el('look-zh').evaluate(n=>{n.value='#ffdf94';n.dispatchEvent(new Event('input',{bubbles:true}));n.dispatchEvent(new Event('change',{bubbles:true}))});
  await el('look-text').focus();await page.keyboard.press('ArrowRight');
  await el('look-text').evaluate(n=>n.scrollIntoView({block:'center'}));await shot();
  await el('layout-hide').click();await el('panel').waitFor({state:'hidden'});
  await shot();
  console.log('Caption color',await el('quick-zh').evaluate(n=>getComputedStyle(n).color));
  assert.match(await el('quick-zh').evaluate(n=>getComputedStyle(n).color),/255, 223, 148/);
  await el('video-badge').click();await el('q-stop').click();await el('quick-lines').waitFor({state:'hidden'});
  await page.locator('.ytp-subtitles-button').click();
  assert.equal(await page.locator('.ytp-subtitles-button').getAttribute('aria-pressed'),'true');
  assert(requested.includes('ffLocalLive'));assert(!requested.includes('processVideo'));assert.deepEqual(errors,[]);
  await page.locator('.ytp-subtitles-button').click();
  if(await el('display').evaluate(n=>n.open))await el('display').locator('summary').first().click();
  await el('pref-toggle').click();
  assert(await el('start-notes').isDisabled());
  await sw.evaluate(()=>chrome.storage.local.set({ffModelOptionsV1:{ai:false,listen:false,tr:'local',notes:'quick'}}));
  await page.waitForFunction(()=>document.querySelector('#ff-q-input').value==='local');
  allowMockNotes=true;
  await el('llm').click();
  await el('start-notes').click();
  await page.waitForFunction(()=>document.querySelector('#ff-notebook-list')?.innerText.includes('出了故障'));
  await page.waitForFunction(()=>document.querySelector('#ff-start-notes')?.innerText.includes('查看'));
  const cards=el('notebook-list').locator('.ff-note-item');
  assert.equal(await cards.count(),2);
  await el('notebook-list').evaluate(n=>n.scrollIntoView({block:'center'}));
  await page.evaluate(()=>document.querySelector('#brand p').textContent='英语笔记练习  /  模拟模型返回');
  await shot();
  await cards.nth(1).locator('.ff-jump-note').click();
  await page.waitForFunction(()=>Math.abs(document.querySelector('video').currentTime-4)<0.1);
  await tick(270);
  const previous=metered;assert.equal(previous,1);
  await el('start-notes').click();await tick(350);
  assert.equal(metered,previous);
  const ledger=await sw.evaluate(()=>chrome.storage.session.get('ffSessionTokenV1'));
  assert.equal(ledger.ffSessionTokenV1.all.notes,12);
  await el('llm').click();
  assert.deepEqual(errors,[]);
  console.log('PASS notes with local stub / visible cards / seek / no second request / tokens counted once');
  console.log('PASS local timeline / seek / panel / style / CC. Captured',frames,'frames. Messages:',requested.slice(0,22));
 }catch(e){
  console.log('Debug',await page.evaluate(()=>({status:['status','q-label','q-msg','quick-lines','note-progress','panel'].map(i=>document.getElementById('ff-'+i)?.innerText?.slice(0,185)),video:document.querySelector('video')?.duration})).catch(()=>null),requested.slice(0,16),errors);
  if(capture)await page.screenshot({path:path.join(capture,'..','case-error.png')}).catch(()=>{});
  throw e;
 }finally{await context.close()}
}
run().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>{for(const ws of server.clients)ws.terminate();server.close()});
