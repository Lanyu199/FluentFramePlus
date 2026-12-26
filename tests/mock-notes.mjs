// Test-only preload. These fixtures are never installed or used by production code.
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
import {dirname,join} from 'node:path';
const {Translator}=await import(pathToFileURL(join(dirname(process.argv[1]),'../live/refine.mjs')));
Translator.prototype.init=async function(){};
Translator.prototype.query=async function(prompt){
 assert(prompt.includes('We set off before sunrise.')&&prompt.includes('We made it just in time.'));
 assert.equal(this.model,'gpt-6.2-sol');
 this.onUsage({eventId:'demo-only',input:8,output:4,cached:2,total:12});
 return JSON.stringify({items:[
  {id:1,zh:'我们在日出前动身。',phrases:[['set off','出发','To start a journey.','useful']]},
  {id:2,zh:'火车在途中出了故障。',phrases:[['broke down','出了故障','Stopped working during the journey.','useful']]},
  {id:3,zh:'我们刚好赶上了。',phrases:[]}
 ]});
};
