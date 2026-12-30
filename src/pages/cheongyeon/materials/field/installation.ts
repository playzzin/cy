import { clamp, ease } from './model';
import type { SystemPage } from '../materialRig';

// Visual chapters, not an engineering sequence. Numbers refer to the catalogue's part indices.
const shoring=[
    [5,'잭 베이스','받침판이 표시된 자리에 맞춰집니다.','받침판이 바닥에서 분리됩니다.'],
    [0,'수직재','수직재 아래쪽이 나사봉에 맞물립니다.','수직재가 나사봉에서 빠집니다.'],
    [1,'수평재','수평재가 맞물리고 쐐기가 내려옵니다.','쐐기가 빠지고 수평재가 분리됩니다.'],
    [2,'대각재','대각재 양 끝에 핀이 결합됩니다.','양 끝의 핀이 빠지고 대각재가 분리됩니다.'],
    [4,'커플링','연결관이 수직재 상단을 감쌉니다.','연결관이 수직재에서 빠집니다.'],
    [3,'U헤드','나사봉이 커플링 안으로 들어갑니다.','U헤드의 나사봉이 커플링에서 빠집니다.'],
    [6,'멍에재','멍에재가 두 U헤드에 걸쳐집니다.','멍에재가 U헤드에서 분리됩니다.'],
] as const;
const scaffold=[
    [5,'잭 베이스','받침판이 표시된 자리에 맞춰집니다.','받침판이 바닥에서 분리됩니다.'],
    [0,'수직재','수직재 아래쪽이 나사봉에 맞물립니다.','수직재가 나사봉에서 빠집니다.'],
    [1,'수평재','팔각 연결판의 홈에 쐐기가 들어갑니다.','쐐기가 빠지고 수평재가 분리됩니다.'],
    [2,'대각가새','대각가새 양 끝에 핀이 결합됩니다.','핀이 빠지고 대각가새가 분리됩니다.'],
    [3,'안전발판','발판 양 끝이 수평재에 걸립니다.','발판 양 끝이 수평재에서 분리됩니다.'],
    [4,'난간용 수평재','난간 양쪽에 쐐기가 들어갑니다.','쐐기가 빠지고 난간이 분리됩니다.'],
] as const;

export const chapters=(page:SystemPage,reverse=false)=>{
    const entries=page===5?shoring:scaffold;
    return reverse?[...entries].reverse():entries;
};
export function sceneAt(page:SystemPage,p:number,reverse=false){
    const steps=chapters(page,reverse);
    const progress=clamp(p,0,steps.length);
    const index=Math.min(Math.floor(progress),steps.length-1);
    const [part,name,fit,remove]=steps[index];
    const detail=reverse?remove:fit;
    const t=progress-index;
    const pin=part===1||part===2||(page===9&&part===4);
    const phase=t>=.9999?'완료':
        pin&&(reverse?t<.36:t>.64)?(reverse?'핀 풀림':'핀 결합'):
        reverse?'분리':t<.19?'위치 확인':'맞춤';
    return {page,part,name,detail,index,steps,phase,t,reverse,
        position:reverse?steps.length-progress:progress};
}
export type Chapter=ReturnType<typeof sceneAt>;
export function memberPose(work:Chapter,part:number,order:number){
    const index=chapters(work.page).findIndex(step=>step[0]===part);
    const relative=work.position-index;
    // Place the far members first, then the nearest connection. Reverse samples the exact same motion.
    const t=clamp((relative-.19*order)/.81);
    return {seat:ease((t-.046)/.633),lock:ease((t-.714)/.24),installed:relative>=.9999};
}
export function playhead(p:number,dt:number,count:number,single:boolean){
    const stop=single?Math.min(count,Math.floor(p)+1):count;
    const next=p+dt/(single?2.25:3.2);
    const done=next>=stop-.00001;
    return {progress:done?(stop===count?count:stop-.00001):next,done};
}
export function resume(p:number,count:number){
    if(p>=count)return 0;
    return Math.ceil(p)-p<.0001?Math.ceil(p):p;
}
