import * as T from 'three';
import { Member, SystemPage } from '../materialRig';
import { Chapter } from './installation';
import { clamp } from './model';

export type FitKind='member'|'wedge'|'pin';
export type FitAction={owner:Member;number:number;end:number;kind:FitKind};
export type FitHint={kind:FitKind;number:number;end:number;total:number;count:number;cursor:number};
export type FitView={center:T.Vector3;offset:T.Vector3;angle:number;pitch:number;height:number;width:number;key:string};

// Every action references an actual catalogue member. Each of the two fasteners is independent.
export function fittingOrder(members:Member[],page:SystemPage,part:number){
    const rows=members.filter(m=>m.part===part).sort((a,b)=>
        b.joint.z-a.joint.z||a.joint.y-b.joint.y||b.joint.x-a.joint.x);
    const kind=part===2?'pin':part===1||(part===4&&page===9)?'wedge':null;
    const actions:FitAction[]=[];
    rows.forEach((owner,i)=>{
        const number=i+1;
        actions.push({owner,number,end:-1,kind:'member'});
        if(kind)for(const end of [0,1])actions.push({owner,number,end,kind});
    });
    return {actions,total:rows.length};
}

export function fittingStep(members:Member[],work:Chapter,cursor:number){
    const {actions,total}=fittingOrder(members,work.page,work.part);
    const count=actions.length;
    const index=work.reverse?count-1-cursor:cursor;
    const action=actions[index];
    const completed=actions.slice(0,index);
    const {kind,number,end}=action;
    const hint:FitHint={kind,number,end,total,count,cursor};
    return {action,completed,hint};
}

// Pin caps and shafts share an endpoint, even when Three.js draws them in separate batches.
export function endOf(member:Member,matrix:T.Matrix4){
    const p=new T.Vector3().setFromMatrixPosition(matrix);
    return p.distanceToSquared(member.start)<p.distanceToSquared(member.end)?0:1;
}

export function fitPath(action:FitAction,work:Chapter,anchor:T.Vector3){
    const {kind,owner}=action;
    const upright=owner.part===0;
    const pin=kind!=='member';
    const side=Math.sign(anchor.z)||1;
    const alongZ=owner.start.x===owner.end.x&&!upright;
    const lateral=owner.part===1||(work.page===9&&owner.part===4);
    const out=new T.Vector3();
    let angle=side>0?.48:Math.PI-.48;
    if(kind==='wedge'){
        out.y=.24;
        // Look at the slot from the attached bar rather than through the upright.
        angle=alongZ?(anchor.x>0?Math.PI/2:-Math.PI/2)+side*.42:
            (side>0?0:Math.PI)-side*Math.sign(anchor.x)*.42;
    }else if(kind==='pin'){
        out.z=.26*side;angle=side>0?1.21:Math.PI-1.21;
        angle*=Math.sign(anchor.x);
    }else if(lateral||owner.part===2){
        if(alongZ){out.x=Math.sign(anchor.x)*.83;angle=Math.sign(anchor.x)*.83;}
        else{out.z=.94*side;angle=side>0?.86:Math.PI-.86;}
        out.y=.19;
    }else{
        const wide=owner.part===6||(work.page===9&&owner.part===3);
        out.y=upright ? .89 : wide ? .72 : .49;
        if(alongZ&&owner.part===6)angle=Math.sign(anchor.x)*1.16;
    }
    const center=anchor.clone().addScaledVector(out,.5);
    const size=owner.bounds.getSize(new T.Vector3());
    const view:FitView={center,offset:out,angle,pitch:pin?.32:.29,
        height:pin?.86:Math.max(1.8,size.y+out.y+.58),
        width:pin?.85:Math.max(1.55,Math.hypot(size.x,size.z)+.71),
        key:[work.page,work.part,work.reverse,action.number,action.end].join('/')};
    return {anchor,out,view};
}

// Distances here are screen pixels only. A tap, an off-axis release or an interrupted pinch
// must never complete a step. The model snaps only to the precise original transform.
export function fitDrag(from:T.Vector2,to:T.Vector2,delta:T.Vector2,constrained:boolean,touch:boolean){
    const axis=to.clone().sub(from);
    const length=axis.length();
    const fraction=clamp(delta.dot(axis)/Math.max(1,length*length));
    const projected=axis.clone().multiplyScalar(fraction);
    const lateral=delta.distanceTo(projected);
    const limit=clamp(length*.27,9,touch?26:17);
    const close=length>=13&&fraction>=.68&&delta.length()>=9&&
        (constrained?lateral<(touch?45:30)&&projected.distanceTo(axis)<=limit:
            delta.distanceTo(axis)<=limit);
    return {fraction,close,offset:constrained?projected:delta};
}
