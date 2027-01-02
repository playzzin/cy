import {createHash} from 'node:crypto';
import {check} from '../menuReports/table';
import type {Data} from './model';

// Closed set of generated practice sheets. Only a known identifier crosses from
// the browser to the server. No user file, OCR text or external image URL is accepted.
type Scan={id:string;label:string;png:string;read:Data};
type Line=[string,string,string,string];
const ink='#18334d',w=940,h=66,y0=150,x0=534;
const memory=new Map<string,Promise<Scan[]>>();
export function practiceScans(job:string):Promise<Scan[]>{
  if(job!=='S022'&&job!=='S026')return Promise.resolve([]);
  const cached=memory.get(job);
  if(cached)return cached;
  const generated=generate(job).catch(e=>{memory.delete(job);throw e;});
  memory.set(job,generated);
  return generated;
}
async function generate(job:string){
  const {createCanvas,loadImage,GlobalFonts}=await import('@napi-rs/canvas');
  if(!GlobalFonts.has('CY Practice'))GlobalFonts.registerFromPath(require.resolve('@fontsource/noto-sans-kr/files/noto-sans-kr-korean-500-normal.woff'),'CY Practice');
  const vendor=job==='S026';
  const font='26px "CY Practice", "Malgun Gothic", sans-serif';
  const dictionary=vendor?['가상건설','가상대표','가상로 10','가상로 12','가상 내선 30','미기재']:['가상하나','가상두리','가상세라'];
  // Match actual decoded pixels against a fixed vocabulary. Unexpected or
  // illegible values never fall back to the original synthetic field value.
  function key(bytes:Uint8ClampedArray){
    return createHash('sha256').update(bytes).digest('hex');
  }
  const lookup=new Map<string,string>();
  for(const term of dictionary){
    const ctx=createCanvas(380,h).getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,380,h);ctx.font=font;ctx.fillStyle=ink;
    ctx.fillText(term,8,43);
    lookup.set(key(ctx.getImageData(0,0,380,h).data),term);
  }
  check(lookup.size===dictionary.length);
  const result:Scan[]=[];
  for(const alt of [false,true]){
    const label=(vendor?'거래처':'작업자')+' 연습 자료 '+(alt?'B':'A');
    const lines:Line[]=vendor?[
      ['C1','명함','상호','가상건설'],['C1','명함','대표','가상대표'],['C1','명함','주소','가상로 10'],['C1','명함','연락처','가상 내선 30'],
      ['C1','사업자 자료','상호','가상건설'],['C1','사업자 자료','대표','가상대표'],['C1','사업자 자료','주소',alt?'가상로 10':'가상로 12'],
      ['C1','사업자 자료','연락처','미기재']
    ]:[
      ['B1','신분증','이름','가상하나'],['B1','통장','예금주','가상하나'],
      ['B2','신분증','이름','가상두리'],['B2','통장','예금주',alt?'가상두리':'가상세라'],
      ['B3','신분증','이름','가상□□']
    ];
    const height=y0+lines.length*h+63;
    const canvas=createCanvas(w,height),ctx=canvas.getContext('2d');
    ctx.fillStyle='#fff';ctx.fillRect(0,0,w,height);
    ctx.fillStyle=vendor?'#255370':'#175d53';ctx.fillRect(0,0,w,92);
    ctx.font=font;ctx.fillStyle='#fff';ctx.fillText('청연 ERP     '+label+'     /     가상 서류',30,56);
    ctx.fillStyle='#e9f0f6';ctx.fillRect(0,92,w,y0-92);ctx.fillStyle=ink;
    const x=[30,134,367,x0+8];
    ['묶음','자료','항목','원본 값'].forEach((s,i)=>ctx.fillText(s,x[i],131));
    lines.forEach((line,i)=>{
      const y=y0+i*h;
      ctx.fillStyle=i%2?'#f2f6fa':'#fff';ctx.fillRect(0,y,x0-10,h);
      ctx.fillStyle=ink;line.forEach((s,j)=>ctx.fillText(s,x[j],y+43));
    });
    ctx.fillStyle='#536779';ctx.fillText('문자 대조 연습 전용  ·  실제 증빙으로 사용할 수 없습니다.',30,height-19);
    const bytes=canvas.toBuffer('image/png');
    const decoded=createCanvas(w,height).getContext('2d');
    decoded.drawImage(await loadImage(bytes),0,0);
    const values=lines.map((_,i)=>lookup.get(key(decoded.getImageData(x0,y0+i*h,380,h).data)));
    const fields=(i:number)=>({name:values[i]||'',representative:values[i+1]||'',address:values[i+2]||'',
      phone:values[i+3]==='미기재'?'':values[i+3]||''});
    const read:Data={};
    if(vendor){
      check(values.every(Boolean));
      read.cards=[{id:'card1',pair:'registration1',...fields(0)}];
      read.registrations=[{id:'registration1',...fields(4)}];
    }else{
      read.evidence=lines.map(([bundle,type],i)=>({id:'scan'+(i+1),bundle,type,name:values[i]||'',verified:values[i]?1:0}));
    }
    result.push({id:createHash('sha256').update(bytes).digest('hex'),label,png:bytes.toString('base64'),read});
  }
  return result;
}
