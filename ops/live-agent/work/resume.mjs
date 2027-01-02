import {examples} from './engine.mjs';

// Checkpoints are tab-local and contain no credentials, prompts, paths, input,
// documents or ledger output. A restored match is never a grant to read.
export async function resumeKey(access){
  if(!access.uid||!access.scope||!globalThis.crypto?.subtle)return '';
  const bytes=new TextEncoder().encode(JSON.stringify([access.uid,access.scope]));
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return 'cy.check.v1.'+Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
export function checkpoint({month,monthly,ids,matches,done=0,at=Date.now()}){
  const unique=new Set(ids);
  if(!/^(?:19|20)\d{2}-(?:0[1-9]|1[0-2])$/.test(month)||typeof monthly!=='boolean'||
     !Array.isArray(ids)||!ids.length||ids.length!==unique.size||ids.some(id=>!examples.has(id))||
     !Array.isArray(matches)||matches.some(id=>!unique.has(id))||matches.length!==new Set(matches).size||
     !Number.isInteger(done)||done<0||done>ids.length||!Number.isSafeInteger(at))throw Error('checkpoint');
  return {month,monthly,ids,matches,done,at};
}
export function readCheckpoint(key,now=Date.now()){
  if(!key)return null;
  try{
    const item=sessionStorage.getItem(key);
    if(!item)return null;
    const saved=checkpoint(JSON.parse(item));
    if(saved.at<=now&&now-saved.at<3600000)return saved;
    sessionStorage.removeItem(key);
  }catch{/* Storage disabled or malformed. Start fresh. */}
  return null;
}
export function persistCheckpoint(key,value){
  if(!key)return false;
  try{
    if(value)sessionStorage.setItem(key,JSON.stringify(checkpoint(value)));
    else sessionStorage.removeItem(key);
    return true;
  }catch{return false;}
}
