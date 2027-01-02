'use strict';
const fs=require('node:fs/promises');
const path=require('node:path');
const {randomUUID,createHash}=require('node:crypto');

function ensure(value,message='처리할 항목을 다시 확인해 주세요.'){
  if(!value)throw Object.assign(Error(message),{name:'PCReviewError'});
}
function nameOf(input){
  ensure(typeof input==='string');
  const name=input.normalize('NFKC').trim();
  ensure(/^[가-힣ㄱ-ㅎㅏ-ㅣa-z0-9][가-힣ㄱ-ㅎㅏ-ㅣa-z0-9 _()-]{0,47}$/i.test(name)&&
    !/^(?:con|aux|prn|nul|com\d|lpt\d)$/i.test(name),'이름은 한글, 영문, 숫자, 공백, 괄호, 밑줄, 하이픈으로 입력하세요.');
  return name;
}
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
async function stat(p){
  try{return await fs.lstat(p);}catch(e){if(e.code!=='ENOENT')throw e;}
}
async function directory(p,create=false){
  if(create&&!await stat(p))await fs.mkdir(p,{mode:0o700});
  const d=await stat(p);
  ensure(d?.isDirectory()&&!d.isSymbolicLink()&&path.resolve(await fs.realpath(p))===path.resolve(p),
    '실습 폴더가 이동했거나 바로가기입니다. 연결을 다시 확인하세요.');
}
async function safeBytes(file,limit=6*1024*1024){
  const before=await stat(file);
  ensure(before?.isFile()&&!before.isSymbolicLink()&&before.nlink===1&&before.size<=limit,'파일이 없거나 외부에서 변경됐습니다.');
  const handle=await fs.open(file,'r');
  try{
    const now=await handle.stat();
    ensure(now.dev===before.dev&&now.ino===before.ino&&now.size===before.size&&now.nlink===1);
    return await handle.readFile();
  }finally{await handle.close();}
}
async function writeNew(file,bytes){
  ensure(!await stat(file),'같은 이름이 있어 덮어쓰지 않았습니다. 다른 이름을 선택하세요.');
  const handle=await fs.open(file,'wx',0o600);
  try{await handle.writeFile(bytes);await handle.sync();}finally{await handle.close();}
  ensure((await safeBytes(file)).equals(bytes),'저장한 파일을 다시 읽은 결과가 다릅니다.');
}
const locate=(root,folder)=>path.join(root,nameOf(folder));
const leaf=(f)=>{
  ensure(['xlsx','pdf'].includes(f.format)&&f.name.endsWith('.'+f.format));
  return nameOf(f.name.slice(0,-f.format.length-1))+'.'+f.format;
};

async function storage(root){
  ensure(path.isAbsolute(root));await directory(path.dirname(root));await directory(root,true);
  const meta=path.join(root,'.catalog.json'),outbox=path.join(root,'.outbox');
  await directory(outbox,true);
  const db=await stat(meta)?JSON.parse((await safeBytes(meta)).toString('utf8')):
    {version:1,folders:['정산','검토','보관'],files:[],receipts:[]};
  ensure(db.version===1&&db.folders.length<=60&&db.files.length<=250);
  for(const name of db.folders)await directory(locate(root,name),true);
  async function flush(next){
    await directory(root);
    const temp=path.join(root,'.'+randomUUID()+'.json');
    await writeNew(temp,Buffer.from(JSON.stringify(next)));
    await fs.rename(temp,meta);
    Object.assign(db,next);
  }
  async function folder(label,create=false){
    const clean=nameOf(label);
    await directory(root);
    const target=locate(root,clean);
    if(db.folders.includes(clean)){
      await directory(target);
      return target;
    }
    ensure(create&&db.folders.length<60&&!await stat(target),'선택한 폴더가 없거나 이름이 중복됩니다.');
    await directory(target,true);
    await flush({...db,folders:[...db.folders,clean]});
    return target;
  }
  async function read(f){
    const file=path.join(await folder(f.folder),leaf(f));
    const bytes=await safeBytes(file);
    ensure(hash(bytes)===f.hash,'파일이 바뀌어 작업을 중단했습니다. 원본을 다시 생성하세요.');
    return {file,bytes};
  }
  async function available(label,base,formats){
    const dir=locate(root,label);
    if(db.folders.includes(label))await folder(label);
    else ensure(!await stat(dir),'기존 폴더와 이름이 겹칩니다.');
    for(let n=0;n<260;n++){
      const candidate=nameOf(base+(n?' ('+n+')':''));
      const names=formats.map(ext=>candidate+'.'+ext);
      const exists=await Promise.all(names.map(name=>stat(path.join(dir,name))));
      if(!exists.some(Boolean)&&!db.files.some(f=>f.folder===label&&names.includes(f.name)))return names;
    }
    ensure(false,'파일 이름을 선택할 수 없습니다.');
  }
  // Only documents created and verified by this connector are manageable. Files
  // a user places beside them are neither indexed nor opened. No replace/delete API.
  async function put(items,previous){
    ensure(items.length&&db.files.length+items.length<=250,'실습 파일 보관 한도를 확인하세요.');
    const created=[];
    try{
      for(const {data,bytes} of items){
        const file=path.join(await folder(data.folder,true),leaf(data));
        const f={...data,id:randomUUID(),hash:hash(bytes),size:bytes.length,created:Date.now()};
        await writeNew(file,bytes);
        created.push({f,file});
      }
      if(previous)await read(previous);
      const files=db.files.filter(f=>f.id!==previous?.id).concat(created.map(c=>c.f));
      await flush({...db,files});
    }catch(error){
      for(const {file,f} of created){
        try{if(hash(await safeBytes(file))===f.hash)await fs.unlink(file);}catch{/* Preserve files changed meanwhile. */}
      }
      throw error;
    }
    if(previous){
      try{const old=await read(previous);await fs.unlink(old.file);}
      catch{ensure(false,'새 파일은 저장했지만 원본이 바뀌거나 사용 중이어서 이동을 마치지 못했습니다. 폴더를 확인하세요.');}
    }
    return created.map(c=>c.f);
  }
  async function record(receipt,bytes){
    await directory(root);await directory(outbox);
    const file=path.join(outbox,receipt.id+(receipt.channel==='email'?'.eml':'.json'));
    await writeNew(file,bytes);
    await flush({...db,receipts:[{...receipt,hash:hash(bytes)},...db.receipts].slice(0,40)});
  }
  return {db,available,folder,read,put,record};
}
module.exports={storage,ensure,nameOf,hash,safeBytes};
