import {readFileSync, writeFileSync, readdirSync, lstatSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {join} from 'node:path';
import assert from 'node:assert/strict';

const root=fileURLToPath(new URL('../',import.meta.url));
const file=path=>join(root,path);
function list(path){
  const stat=lstatSync(file(path));
  if(stat.isDirectory())return readdirSync(file(path)).flatMap(n=>list(path+'/'+n));
  assert(stat.isFile() && !stat.isSymbolicLink(),path);
  assert(!/(?:^|\/)\.|(?:^|\/)(?:node_modules|cache|data|python|__pycache__)(?:\/|$)/i.test(path),path);
  assert(/\.(?:m?js|json|md|py|html|css|png|svg|gz|cmd|ps1)$|(?:^|\/)LICENSE$/.test(path),path);
  return [path];
}
const names=['extension','live','host-runtime','host.cmd','LICENSE','scripts/Register-Host.ps1'];
names.push('THIRD_PARTY_NOTICES.md');
const paths=names.flatMap(list).sort();
const data=paths.map(n=>createHash('sha256').update(readFileSync(file(n))).digest('hex')+'  '+n+'\n').join('');
const manifest=file('scripts/payload.sha256');
if(process.argv.includes('--write'))writeFileSync(manifest,data);
assert.equal(readFileSync(manifest,'utf8').replaceAll('\r\n','\n'),data,'Payload changed. Review files before running node scripts/manifest.mjs --write.');
console.log('Source manifest OK: '+paths.length+' files');
