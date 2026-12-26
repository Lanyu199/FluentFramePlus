import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync,readdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {spawnSync} from 'node:child_process';
const root=fileURLToPath(new URL('../',import.meta.url));
const read=p=>readFileSync(resolve(root,p),'utf8');
const manifest=JSON.parse(read('extension/manifest.json'));
test('Windows helper trusts the extension identity and YouTube is the only host',()=>{
  const id=createHash('sha256').update(Buffer.from(manifest.key,'base64')).digest('hex').slice(0,32).replace(/./g,c=>String.fromCharCode(97+parseInt(c,16)));
  assert.equal(manifest.manifest_version,3);
  assert.deepEqual(manifest.host_permissions,['https://www.youtube.com/*']);
  assert.deepEqual(manifest.content_scripts.flatMap(x=>x.matches),manifest.host_permissions);
  assert(!manifest.permissions.some(x=>['cookies','tabs','history','downloads','debugger','audioCapture'].includes(x)));
  for(const file of ['Install.ps1','scripts/Register-Host.ps1']){
    const body=read(file);
    assert.deepEqual(body.match(/chrome-extension:\/\/[a-p]{32}\//g),['chrome-extension://'+id+'/']);
    assert(body.includes('org.fluentframeplus.helper'));
    assert(!body.includes('HKLM:'));
  }
});
test('every source payload has an expected digest and a distributable path',()=>{
  const data=read('scripts/payload.sha256').trim().split(/\r?\n/);
  assert(data.length>40);
  for(const row of data){
    const [hash,path]=row.split('  ');
    assert(!/(^|\/)(?:\.|data\/|cache\/|node_modules\/)|\.(?:exe|whl|db|log|sqlite|wav|onnx|dll|srt|vtt|key|zip|pem|pyc)$/i.test(path));
    assert.equal(createHash('sha256').update(readFileSync(resolve(root,path))).digest('hex'),hash,path);
  }
  for(const name of ['LICENSE','extension/LICENSE','extension/dictionary/LICENSE','THIRD_PARTY_NOTICES.md']){
    assert(data.some(x=>x.endsWith('  '+name)));
  }
});
test('release docs, scripts and fixture contain no broken relative links',()=>{
  const paths=['README.md','README.en.md','THIRD_PARTY_NOTICES.md','PRIVACY.md',...readdirSync(resolve(root,'docs')).filter(x=>x.endsWith('.md')).map(x=>'docs/'+x)];
  for(const path of paths){
    for(const [,u] of read(path).matchAll(/\]\(([^)\s]+)\)/g)){
      if(u.startsWith('https://')||u.startsWith('#'))continue;
      assert(existsSync(resolve(root,dirname(path),u.split('#')[0])),path+' -> '+u);
    }
  }
  for(const n of [manifest.action.default_popup,manifest.background.service_worker,...Object.values(manifest.icons),...manifest.content_scripts.flatMap(x=>x.js.concat(x.css))]){
    assert(existsSync(resolve(root,'extension',n)),n);
  }
});
test('JavaScript payload and test drivers parse in Node',()=>{
  for(const d of ['extension','live','host-runtime','tests','scripts']){
    for(const n of readdirSync(resolve(root,d),{recursive:true})){
      if(!/\.[cm]?js$/.test(n))continue;
      const result=spawnSync(process.execPath,['--check',resolve(root,d,n)],{windowsHide:true,encoding:'utf8'});
      assert.equal(result.status,0,n+': '+result.stderr);
    }
  }
});
