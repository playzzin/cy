import { MathUtils, Vector2, Vector3, type Camera } from 'three';
import type { Member } from './materialRig';
import type { Dimension, PartSpec } from './partSpecs';
import { ledgers, millimeters, widths } from './catalog';

// A detail view can vary the platform's proportions independently. Never resize
// the structural frame or suggest that the selected spec has been fitted to it.
export function detailScale(spec:PartSpec|undefined, solo:boolean, result:Vector3, member?:Member) {
    if (solo && spec && member) {
        const ratio=(column:number)=>millimeters(spec.row[column])/millimeters(spec.options[0].row[column]);
        if (member.part===2) {
            const width=ratio(spec.block.headers.findIndex(h=>h.startsWith('폭 ')));
            // Shoring braces list a height. Scaffold braces only share the listed width.
            return result.set(width,spec.name==='대각재' ? ratio(2) : 1,1);
        }
    }
    if (solo && spec?.platform) {
        return result.set(millimeters(spec.row[0])/millimeters(ledgers[0][3]),1,spec.choice.width/Math.max(...widths));
    }
    if (solo && spec?.name==='시스템 계단') return result.set(1,1,Number(spec.row[1].split(' × ')[0])/500);
    if (solo && spec?.name==='멍에재') return result.set(1,1,millimeters(spec.row[1])/2000);
    return result.set(1,1,1);
}

function endpoints(member:Member,axis:Dimension['axis']):[Vector3,Vector3] {
    const {start,end,bounds,part}=member;
    const a=start.clone(), b=end.clone();
    if (axis==='width') {
        if (part===2) { b.y=a.y; } // Horizontal span of the diagonal.
        else if ((part===3 && start.x!==end.x) || part>=6) {
            a.copy(end);
            a.z=bounds.min.z;
            b.z=bounds.max.z;
        } else {
            a.y=b.y=part===5 ? bounds.min.y : bounds.max.y;
            a.x=bounds.min.x;
            b.x=bounds.max.x;
        }
    } else if (axis==='length' && (part===1 || part===4) && start.y===end.y) {
        // The span starts at the post centre, the isolated ledger ends at its actual ends.
        a.clamp(bounds.min,bounds.max);
        b.clamp(bounds.min,bounds.max);
    } else if (axis==='diameter') {
        a.lerp(b,part===5 || part===3 ? .27 : .45);
        b.copy(a);
    }
    return [a,b];
}

const point=(v:Vector2)=>v.x.toFixed(1)+' '+v.y.toFixed(1);
const clamp=(v:number,limit:number,pad:number)=>MathUtils.clamp(v,Math.min(pad,limit/2),Math.max(limit-pad,limit/2));

export function measurementLayout(member:Member, values:Dimension[], camera:Camera, scale:Vector3, shift:Vector3, width:number, height:number) {
    const project=(v:Vector3)=>{
        v.multiply(scale).add(shift).project(camera);
        return new Vector2(clamp((1+v.x)*width/2,width,5),clamp((1-v.y)*height/2,height,5));
    };
    const placed:{x:number;y:number;box:number}[]=[];
    return values.map(({axis,text})=>{
        const [a,b]=endpoints(member,axis).map(project);
        const distance=a.distanceTo(b);
        const direction=b.clone().sub(a).normalize();
        const normal=new Vector2(-direction.y,direction.x);
        const primary=axis==='length'||axis==='span';
        if (primary ? (Math.abs(direction.x)>.65 ? normal.y>0 : normal.x>0) : normal.x<0) normal.negate();
        const callout=distance<12;
        if (callout) normal.set(primary?-1:1,0);
        const gap=callout?12:Math.min(36,width*.075);
        const u=a.clone().addScaledVector(normal,gap), v=b.clone().addScaledVector(normal,gap);
        for (const p of [u,v]) p.set(clamp(p.x,width,6),clamp(p.y,height,6));
        const mid=u.clone().lerp(v,.5);
        const box=16+Array.from(text).reduce((sum,c)=>sum+(c.charCodeAt(0)>255?12:c===' '?4:8),0);
        const x=clamp(mid.x+normal.x*(box/2+10),width,box/2+3);
        const ideal=clamp(mid.y+normal.y*16,height,14);
        let y=ideal;
        for (const dy of [0,-28,28,-56,56,84,-84]) {
            const candidate=clamp(ideal+dy,height,14);
            if (!placed.some(p=>Math.abs(p.x-x)<(p.box+box)/2+4 && Math.abs(p.y-candidate)<26)) {
                y=candidate;
                break;
            }
        }
        placed.push({x,y,box});
        const cap=(origin:Vector2,to:Vector2,sign:number)=>{
            const left=to.clone().addScaledVector(direction,sign*4).addScaledVector(normal,2.5);
            const right=left.clone().addScaledVector(normal,-5);
            return 'M'+point(origin)+'L'+point(to)+'M'+point(left)+'L'+point(to)+'L'+point(right);
        };
        const ruler=callout ? 'M'+point(a)+'L'+point(mid) :
            cap(a,u,1)+cap(b,v,-1)+'M'+point(u)+'L'+point(v);
        return {text,box,x,y,path:ruler+'M'+point(mid)+'L'+x+' '+y};
    });
}

// Update only the three SVG primitives per measurement; no React render per frame.
export function paintMeasurements(svg:SVGSVGElement, layout:ReturnType<typeof measurementLayout>) {
    layout.forEach(({x,y,path,box},i)=>{
        const group=svg.children[i];
        if (!group) return;
        const [line,background,label]=Array.from(group.children);
        line.setAttribute('d',path);
        background.setAttribute('x',String(x-box/2));
        background.setAttribute('width',String(box));
        background.setAttribute('y',String(y-11));
        label.setAttribute('x',String(x));
        label.setAttribute('y',String(y+4));
    });
}
