import { clamp, ease } from './model';
import type { SystemPage } from '../materialRig';
import type { Access } from '../catalog';

// Motion chapters use catalogue part indices. A motion is not a second physical part.
export type Motion = 'fit' | 'lower' | 'upper' | 'hinge' | 'landing' | 'first' | 'return';
type Step = readonly [number, string, string, string, Motion?];

const base: Step[] = [
    [5,'잭 베이스','받침판이 바닥의 표시 위치에 놓입니다.','받침판이 바닥에서 분리됩니다.'],
    [5,'하부 높이 조절','조절 너트를 돌려 수직재 받침 높이를 맞춥니다.','하부 너트를 반대로 돌려 되감습니다.','lower'],
    [0,'수직재','수직재가 하부 조절 너트 위에 놓입니다.','수직재가 나사봉에서 빠집니다.'],
    [1,'수평재','수평재 양쪽이 연결판에 맞물립니다.','양쪽 연결부가 풀리고 수평재가 분리됩니다.'],
];
const shoring: Step[] = [
    ...base,
    [2,'대각재','대각재 양 끝에 핀이 결합됩니다.','양 끝의 핀이 빠지고 대각재가 분리됩니다.'],
    [4,'커플링','연결관이 수직재 상단을 감쌉니다.','연결관이 수직재에서 빠집니다.'],
    [3,'U헤드','U헤드의 나사봉이 커플링 안으로 들어갑니다.','U헤드의 나사봉이 커플링에서 빠집니다.'],
    [3,'상부 높이 조절','너트를 돌리면 U헤드의 받침면이 올라갑니다.','너트를 되감으면 U헤드의 받침면이 내려갑니다.','upper'],
    [6,'멍에재','멍에재가 두 U헤드에 걸쳐집니다.','멍에재가 U헤드에서 분리됩니다.'],
];
const frame: Step[] = [...base,[2,'대각가새','가새가 양쪽 연결부에 맞물립니다.','가새가 연결부에서 분리됩니다.']];
const deck: Step = [3,'안전발판','발판 양 끝이 수평재에 걸립니다.','발판 양 끝이 수평재에서 분리됩니다.'];
const rail: Step = [4,'난간용 수평재','외곽 기둥 사이에 수평재가 연결됩니다.','외곽 기둥에서 난간용 수평재가 분리됩니다.'];
const scaffold: Record<Access,Step[]> = {
    deck:[...frame,deck,rail],
    hatch:[...frame,deck,
        [6,'해치발판','개폐형 발판이 일반 발판 옆에 놓입니다.','개폐형 발판이 틀과 함께 분리됩니다.'],
        rail,
        [7,'수직사다리','사다리 상단이 개구부 아래에 맞물립니다.','사다리 상단이 풀려 개구부에서 떨어집니다.'],
        [6,'해치 열기','작은 덮개만 짧은 변을 축으로 세워집니다.','사다리 위의 작은 덮개가 닫힙니다.','hinge'],
    ],
    stairs:[...frame,
        [8,'계단참','하부·중간·상부 계단참이 놓입니다.','각 높이의 계단참이 분리됩니다.','landing'],
        [8,'하부 계단','입구와 중간 계단참을 연결합니다.','아래쪽 계단이 계단참에서 빠집니다.','first'],
        [8,'상부 계단','중간 계단참에서 반대 방향으로 이어집니다.','위쪽 계단이 계단참에서 빠집니다.','return'],
        rail,
    ],
};
const backwards = new Map([shoring, ...Object.values(scaffold)].map(steps =>
    [steps, [...steps].reverse().map(([id, title, fit, remove, kind]): Step =>
        [id, kind === 'hinge' ? '해치 닫기' : title, fit, remove, kind])] as const));

export function chapters(page:SystemPage,reverse=false,access:Access='deck'):readonly Step[]{
    const steps=page===5?shoring:scaffold[access];
    return reverse ? backwards.get(steps)! : steps;
}
export const isAdjustment=(kind?: Motion)=>kind==='lower'||kind==='upper';
export const turns=4; // illustrative wheel travel only, not a product specification
export const endOfStep=(i:number,n:number)=>i+1===n?n:i+1-.00001;

export function sceneAt(page:SystemPage,p:number,reverse=false,access:Access='deck'){
    const steps=chapters(page,reverse,access);
    const progress=clamp(p,0,steps.length);
    const index=Math.min(Math.floor(progress),steps.length-1);
    const [part,name,fit,remove,kind='fit']=steps[index];
    const position=reverse?steps.length-progress:progress;
    const at=(key:Motion)=>{
        const i=chapters(page,false,access).findIndex(step=>step[4]===key);
        if(i<0)return 1;
        const fraction=clamp(position-i);
        return fraction<.0001?0:fraction>.9999?1:fraction;
    };
    const t=progress-index;
    const adjusting=isAdjustment(kind);
    const pin=part===1||part===2||(page===9&&part===4);
    const phase=t>=.9999?'완료':adjusting?'높이 맞춤':kind==='hinge'?(reverse?'닫기':'열기'):
        pin&&(reverse?t<.36:t>.64)?(reverse?'연결 풀림':'연결 고정'):
        reverse?'분리':t<.19?'위치 확인':'맞춤';
    return {page,part,name,detail:reverse?remove:fit,index,steps,phase,t,reverse,access,position,kind,adjusting,
        lower:at('lower'),upper:at('upper'),lid:access==='hatch'?ease(at('hinge')):0};
}
export type Chapter=ReturnType<typeof sceneAt>;
export function memberPose(work:Chapter,part:number,order:number,kind:Motion='fit'){
    const index=chapters(work.page,false,work.access).findIndex(step=>step[0]===part&&(step[4]??'fit')===kind);
    const relative=index<0?-1:work.position-index;
    const t=clamp((relative-.19*order)/.81);
    return {seat:ease((t-.046)/.633),lock:ease((t-.714)/.24),installed:relative>=.9999};
}
export function playhead(p:number,dt:number,count:number,single:boolean){
    const stop=single?Math.min(count,Math.floor(p)+1):count;
    const next=p+dt/(single?2.25:3.2);
    const done=next>=stop-.00001;
    return {progress:done?endOfStep(stop-1,count):next,done};
}
export function resume(p:number,count:number){
    if(p>=count)return 0;
    return Math.ceil(p)-p<.0001?Math.ceil(p):p;
}
