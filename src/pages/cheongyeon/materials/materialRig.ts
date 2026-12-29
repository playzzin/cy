import {
    Box3, BoxGeometry, Color, CylinderGeometry, InstancedMesh, Matrix4, MeshPhongMaterial, Object3D, Quaternion, Vector3,
} from 'three';
import type { Access } from './catalog';

type Point = [number, number, number];
export type SystemPage = 5 | 9;
export interface Member {
    part: number;
    start: Vector3;
    end: Vector3;
    offset: Vector3;
    joint: Vector3;
    bounds: Box3;
    variant?:Access;
}
const finishes = {
    steel: 0xb0c3cf, cast: 0x839ba8, bright: 0xdde6ea, recess: 0x253e52,
    deck: 0x9bb4c1, blue: 0x157eb8, gold: 0xce9544,
};
type Finish = keyof typeof finishes;
const up = new Vector3(0,1,0);
const still: Point = [0,0,0];
const hingeOrigin=new Vector3(.117,1.947,.245);
const hingeAxis=new Vector3(0,0,1);
const swingOffset=new Vector3();

// The fixed frame and ladder have independent draw batches. The lid rotates
// vertically about the short edge, on top of the current assembly translation.
export function poseLid(mesh:Object3D,progress:number,translation:Vector3) {
    mesh.quaternion.setFromAxisAngle(hingeAxis,Math.PI/2*progress);
    swingOffset.copy(hingeOrigin).applyQuaternion(mesh.quaternion);
    mesh.position.copy(translation).add(hingeOrigin).sub(swingOffset);
}

// Illustration coordinates only. Parts follow the six labels on each catalog assembly.
export function makeMaterialRig(page: SystemPage) {
    const scaffold = page === 9;
    const forms = {
        tube: new CylinderGeometry(1,1,1,20),
        box: new BoxGeometry(1,1,1),
    };
    const finishesByPart = new Map<string,MeshPhongMaterial>();
    const members: Member[] = [];
    const primary: Member[] = [];
    const batches = new Map<string, {part:number; kind:keyof typeof forms; tint:Finish; offset:Point; matrices:Matrix4[]; owners:Member[]; assemblyOnly:boolean;lid:boolean}>();
    // Each drawn instance belongs to a physical member, including pins, holes and plates.
    // Keep the original draw batches even when an individual member can be picked.
    const extent = new Box3();
    Object.values(forms).forEach(shape=>shape.computeBoundingBox());
    function begin(part:number, start:Point, end:Point, joint:Point, offset:Point, preferred:boolean,variant?:Access) {
        const member = {
            part, start:new Vector3(...start), end:new Vector3(...end),
            joint:new Vector3(...joint), offset:new Vector3(...offset), bounds:new Box3(),variant,
        };
        members.push(member);
        if (preferred) primary[part]=member;
    }
    function add(part:number, kind:keyof typeof forms, tint:Finish, offset:Point, origin:Point, size:Point, rotation = new Quaternion(), assemblyOnly=false,lid=false) {
        const owner = members[members.length-1];
        const key = [part,kind,tint,assemblyOnly,lid,owner.variant,...offset].join('/');
        let batch = batches.get(key);
        if (!batch) {
            batch = {part,kind,tint,offset,matrices:[],owners:[],assemblyOnly,lid};
            batches.set(key,batch);
        }
        const matrix = new Matrix4().compose(new Vector3(...origin),rotation,new Vector3(...size));
        if (!assemblyOnly) owner.bounds.union(extent.copy(forms[kind].boundingBox!).applyMatrix4(matrix));
        batch.matrices.push(matrix);
        batch.owners.push(owner);
    }
    function rod(part:number, a:Point,b:Point,r:number,offset:Point,tint:Finish='steel') {
        const direction = new Vector3(...b).sub(new Vector3(...a));
        const length = direction.length();
        add(part,'tube',tint,offset,[(a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2],
            [r,length,r],new Quaternion().setFromUnitVectors(up,direction.normalize()));
    }
    function disc(part:number,x:number,y:number,z:number,r:number,h:number,offset:Point,tint:Finish='cast') {
        add(part,'tube',tint,offset,[x,y,z],[r,h,r]);
    }
    function screw(part:number,x:number,y:number,z:number,offset:Point) {
        disc(part,x,y,z,.024,.32,offset);
        for (let n=-9;n<=9;n++) disc(part,x,y+n*.014,z,.027,.005,offset,'bright');
        disc(part,x,y,z,.055,.035,offset,'gold');
        rod(part,[x-.109,y,z],[x+.109,y,z],.012,offset,'cast');
    }

    const dx=.91, dz=.56;
    const levels=scaffold ? [.32,1.08,1.84] : [.32,1.18,2.04];
    const top=scaffold ? 2.89 : 2.43;
    for (const sx of [-1,1]) for (const sz of [-1,1]) {
        const x=dx*sx, z=dz*sz;
        const front=sx===1 && sz===1;
        const base:Point=[sx*.12,-.49,sz*.12];
        begin(5,[x,0,z],[x,.32,z],[x,.24,z],base,front);
        add(5,'box','cast',base,[x,.015,z],[.21,.03,.21]);
        screw(5,x,.16,z,base);
        begin(0,[x,.235,z],[x,top,z],[x,levels[2],z],still,front);
        rod(0,[x,.235,z],[x,top,z],.035,still);
        disc(0,x,top,z,.027,.002,still,'recess');
        for (const y of (scaffold ? [...levels,2.32,2.81] : levels)) {
            disc(0,x,y,z,.093,.017,still,'bright');
            for(let i=0;i<8;i++) {
                const angle=i*Math.PI/4;
                disc(0,x+Math.cos(angle)*.065,y+.009,z+Math.sin(angle)*.065,.013,.002,still,'recess');
            }
            disc(0,x,y-.018,z,.042,.024,still);
        }
        if (!scaffold) {
            const head:Point=[sx*.1,.55,sz*.1];
            const sleeve:Point=[0,.24,0];
            begin(4,[x,2.316,z],[x,2.494,z],[x,2.405,z],sleeve,front);
            disc(4,x,2.405,z,.048,.178,sleeve,'cast');
            for (const y of [2.336,2.48]) disc(4,x,y,z,.053,.017,sleeve,'bright');
            begin(3,[x,2.445,z],[x,2.765,z],[x,2.49,z],head,front);
            screw(3,x,2.605,z,head);
            add(3,'box','steel',head,[x,2.76,z],[.23,.025,.19]);
            for(const side of [-1,1]) add(3,'box','bright',head,[x+side*.108,2.827,z],[.014,.145,.19]);
        }
    }
    function perimeter(y:number,part:number) {
        for(const sign of [-1,1]) {
            const out:Point=[0,part===4 ? .42 : 0,sign*.54];
            const side:Point=[sign*.5,part===4 ? .42 : 0,0];
            for (const horizontal of [true,false]) {
                const point=(distance:number):Point=>horizontal ? [distance,y,sign*dz] : [sign*dx,y,distance];
                const half=horizontal ? dx : dz;
                const shift=horizontal ? out : side;
                begin(part,point(-half),point(half),point(half),shift,
                    horizontal && sign===1 && y===(part===4 ? 2.81 : levels[2]));
                rod(part,point(.05-half),point(half-.05),.027,shift);
                for (const end of [-1,1]) {
                    const v:Point=horizontal ? [(dx-.067)*end,y,dz*sign] : [dx*sign,y,(dz-.067)*end];
                    add(part,'box','cast',shift,v,horizontal ? [.071,.067,.045] : [.045,.067,.071]);
                    add(part,'box','bright',shift,[v[0],y+.012,v[2]],[.018,.105,.018]);
                }
            }
        }
    }
    levels.forEach(y=>perimeter(y,1));
    for (const s of [-1,1]) {
        const offset:Point=[0,0,s*.94];
        const a:Point=[-dx+.035,levels[0],s*(dz+.066)];
        const b:Point=[dx-.035,levels[2],s*(dz+.066)];
        begin(2,a,b,b,offset,s===1);
        rod(2,a,b,.022,offset,'bright');
        for(const v of [a,b]) {
            add(2,'box','cast',offset,v,[.067,.093,.05]);
            rod(2,[v[0],v[1],s*dz],[v[0],v[1],s*(dz+.106)],.016,offset,'gold');
        }
    }
    if (scaffold) {
        perimeter(2.32,4);
        perimeter(2.81,4);
        for(const s of [-1,1]) {
            const z=s*.245;
            const shift:Point=[0,.63,s*.27];
            begin(3,[-dx,1.947,z],[dx,1.947,z],[dx,1.884,z+.16],shift,s===1,s===1 ? 'deck' : undefined);
            add(3,'box','deck',shift,[0,1.91,z],[1.8,.073,.48]);
            for(let l=-11;l<=11;l++) for(let w=-2;w<=2;w++) {
                add(3,'box','recess',shift,[l*.073,1.947,z+w*.083],[.042,.003,.022]);
            }
            // The toe board and its lip remain in the frame, not on an isolated platform.
            add(3,'box','blue',shift,[0,2,s*.493],[1.77,.156,.026],undefined,true);
            add(3,'box','bright',shift,[0,2.081,s*.493],[1.77,.009,.027],undefined,true);
            for(const x of [-.91,.91]) for(const d of [-.16,.16]) {
                add(3,'box','cast',shift,[x,1.884,z+d],[.1,.058,.04]);
            }
        }
        // The front bay shows one access solution at a time. Keep the rear walkway.
        const z=.245;
        const hatch:Point=[0,.58,.29];
        begin(6,[-dx,1.946,z],[dx,1.946,z],hingeOrigin.toArray() as Point,hatch,true,'hatch');
        for (const s of [-1,1]) {
            add(6,'box','cast',hatch,[0,1.91,z+s*.228],[1.8,.072,.024]);
            for (const x of [-dx,dx]) add(6,'box','cast',hatch,[x,1.884,z+s*.16],[.10,.058,.04]);
            const edge=z+s*.178;
            rod(6,[hingeOrigin.x,hingeOrigin.y,edge-.03],[hingeOrigin.x,hingeOrigin.y,edge+.03],.021,hatch,'gold');
        }
        add(6,'box','deck',hatch,[-.395,1.91,z],[1.01,.072,.43]);
        add(6,'box','deck',hatch,[.82,1.91,z],[.16,.072,.43]);
        const lid=(origin:Point,size:Point,tint:Finish)=>add(6,'box',tint,hatch,origin,size,undefined,false,true);
        lid([.425,1.927,z],[.616,.038,.414],'steel');
        for (const s of [-1,1]) lid([.425,1.927,z+s*.199],[.616,.04,.016],'gold');
        lid([.692,1.948,z],[.026,.01,.105],'gold');
        for(const x of [.28,.53]) lid([x,1.903,z],[.025,.018,.395],'cast');
        for(let j=-2;j<=2;j++) {
            for(let i=0;i<8;i++) lid([.159+i*.076,1.947,z+j*.075],[.042,.003,.018],'recess');
            for(let i=0;i<13;i++) add(6,'box','recess',hatch,[-.85+i*.076,1.947,z+j*.075],[.042,.003,.018]);
            add(6,'box','recess',hatch,[.82,1.947,z+j*.075],[.042,.003,.018]);
        }
        add(6,'box','blue',hatch,[0,2,.493],[1.77,.156,.026],undefined,true);
        const ladder:Point=[.37,-.26,.17];
        begin(7,[.68,.185,z],[.68,1.885,z],[.68,1.885,z+.18],ladder,true,'hatch');
        for(const s of [-1,1]) {
            add(7,'box','cast',ladder,[.68,1.035,z+s*.18],[.045,1.70,.033]);
            add(7,'box','gold',ladder,[.72,1.865,z+s*.18],[.125,.036,.036]);
        }
        for(let i=0;i<6;i++) rod(7,[.68,.30+i*.27,z-.18],[.68,.30+i*.27,z+.18],.022,ladder,'bright');

        walkingTower();
    } else {
        // Each bearer bridges the open sides of two aligned U-heads.
        for (const s of [-1,1]) {
            const x=s*dx, y=2.8525;
            const offset:Point=[s*.1,.99,0];
            begin(6,[x,y,-.87],[x,y,.87],[x,2.7725,dz],offset,s===1);
            for(const sign of [-1,1]) {
                add(6,'box','gold',offset,[x,y+sign*.074,0],[.148,.012,1.74]);
                add(6,'box','gold',offset,[x+sign*.068,y,0],[.012,.136,1.74]);
                add(6,'box','recess',offset,[x,y,sign*.838],[.124,.136,.004]);
            }
        }
    }
    // A dedicated stair tower, not a flight cutting through an ordinary work bay.
    // Guardrails are horizontal ledgers connected to posts. A flight does not
    // own them, even when it is selected, separated or shown on its own.
    function walkingTower() {
        const end=1.48, run=1.74, rise=1.74, first=.28;
        const posts=[-end,-run/2,run/2,end];
        const ledger=(a:Point,b:Point,part:1|4,offset:Point)=>{
            const alongX=a[0]!==b[0];
            const tip=(p:Point,d:number):Point=>[p[0]+(alongX?d:0),p[1],p[2]+(alongX?0:d)];
            begin(part,a,b,b,offset,false,'stairs');
            rod(part,tip(a,.045),tip(b,-.045),.025,offset);
            for (const point of [tip(a,.058),tip(b,-.058)]) {
                add(part,'box','cast',offset,point,[.054,.066,.054]);
                add(part,'box','bright',offset,point,[.018,.095,.018]);
            }
        };
        for (const sign of [-1,1]) {
            const z=sign*dz;
            for (const x of posts) {
                const base:Point=[Math.sign(x)*.13,-.42,sign*.13];
                begin(5,[x,0,z],[x,.32,z],[x,.24,z],base,false,'stairs');
                add(5,'box','cast',base,[x,.015,z],[.21,.03,.21]);
                screw(5,x,.16,z,base);
                begin(0,[x,.23,z],[x,4.7,z],[x,first+rise,z],still,false,'stairs');
                rod(0,[x,.23,z],[x,4.7,z],.034,still);
                for(let j=0;j<=10;j++) disc(0,x,first+j*rise/4,z,.068,.018,still,'bright');
            }
            for(let level=0;level<=2;level++) {
                for (const row of [0,1,2]) {
                    const y=first+(level+row/4)*rise;
                    const part=row===0 ? 1 : 4;
                    const lift=row===0 ? 0 : .18;
                    const offset:Point=[0,lift,sign*(row===0 ? .39 : .63)];
                    for(let i=0;i<posts.length-1;i++) ledger([posts[i],y,z],[posts[i+1],y,z],part,offset);
                    if (level===0 && sign===-1 && row!==0) continue;
                    ledger([sign*end,y,-dz],[sign*end,y,dz],part,[sign*(row===0 ? .39 : .63),lift,0]);
                }
            }
            const brace:Point=[0,0,-.59];
            const start:Point=[sign*end,first,-dz-.04],finish:Point=[-sign*end,first+2*rise,-dz-.04];
            begin(2,start,finish,finish,brace,false,'stairs');
            rod(2,start,finish,.022,brace,'cast');
        }
        for(let level=0;level<2;level++) {
            const dir=level===0?1:-1,z=dir*.27,y=first+level*rise;
            const shift:Point=[0,level*.31,dir*.86];
            const lower:Point=[-dir*run/2,y,z], upper:Point=[dir*run/2,y+rise,z];
            const slope=new Quaternion().setFromUnitVectors(new Vector3(1,0,0),new Vector3(...upper).sub(new Vector3(...lower)).normalize());
            begin(8,lower,upper,upper,shift,level===0,'stairs');
            for(const s of [-1,1]) {
                const edge=z+s*.231;
                add(8,'box','cast',shift,[0,y+rise/2,edge],[Math.hypot(run,rise),.092,.028],slope);
                for (const [x,h] of [[lower[0],y],[upper[0],y+rise]]) {
                    add(8,'box','bright',shift,[x,h,edge],[.1,.055,.039]);
                }
            }
            for(let i=0;i<9;i++) {
                const x=lower[0]+dir*(i+.5)*run/9, h=y+(i+.5)*rise/9;
                add(8,'box','steel',shift,[x,h,z],[.194,.035,.446]);
                add(8,'box','gold',shift,[x-dir*.09,h+.017,z],[.014,.008,.446]);
                for(let j=-2;j<=2;j++) add(8,'box','recess',shift,[x,h+.018,z+j*.073],[.09,.002,.023]);
            }
            for (const landing of level===0 ? [0,1] : [2]) {
                const x=landing===1?1.175:-1.175, h=first+landing*rise;
                add(8,'box','blue',shift,[x,h-.015,0],[.61,.082,1.08],undefined,true);
                add(8,'box','deck',shift,[x,h+.029,0],[.61,.014,1.08],undefined,true);
            }
        }
    }
    const pieces = Array.from(batches.values()).map(({part,kind,tint,offset,matrices,owners,assemblyOnly,lid})=>{
        const id = part + ':' + tint;
        let material=finishesByPart.get(id);
        if (!material) {
            material = new MeshPhongMaterial({color:finishes[tint],specular:0x8195a2,shininess:41});
            finishesByPart.set(id,material);
        }
        const mesh=new InstancedMesh(forms[kind],material,matrices.length);
        matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
        mesh.userData.part=part;
        mesh.userData.lid=lid;
        return {mesh,offset:new Vector3(...offset),part,tint,owners,matrices,assemblyOnly,lid};
    });
    let isolated: Member | undefined, variant:Access|undefined;
    const white=new Color(1,1,1), accent=new Color(.05,1.45,1.25);
    let lastActive=-1,lastMember:Member|undefined;
    const rig={
        pieces, members, primary,
        representative(part:number,access:Access) {
            if (access==='stairs' && (part===4 || part===1)) return members.find(m=>m.variant==='stairs' && m.part===part &&
                m.start.z>0 && m.end.x-m.start.x>1 && m.start.y>2);
            if (access==='stairs' && part!==8) return members.find(m=>m.variant==='stairs' && m.part===part);
            const first=primary[part];
            return first?.variant && first.variant!==access ? members.find(m=>m.part===part && !m.variant) : first;
        },
        memberAt(mesh:Object3D, index:number) {
            return isolated ?? pieces.find(piece=>piece.mesh===mesh)?.owners[index];
        },
        isolate(only?:Member,access:Access='deck') {
            if (isolated===only && variant===access) return;
            isolated=only;
            variant=access;
            for (const {mesh,owners,matrices,assemblyOnly} of pieces) {
                let count=0;
                matrices.forEach((matrix,i)=>{
                    const show=only ? !assemblyOnly && owners[i]===only :
                        owners[i].variant ? owners[i].variant===access : access!=='stairs';
                    if (!only || show) mesh.setMatrixAt(only ? count : i,matrix);
                    if (show) count++;
                });
                mesh.count=count;
                mesh.visible=count>0;
                mesh.instanceMatrix.needsUpdate=true;
                mesh.boundingSphere=null;
            }
        },
        highlight(active:number,member?:Member) {
            if (lastActive===active && lastMember===member) return;
            lastActive=active;
            lastMember=member;
            for (const {mesh,part,tint,owners} of pieces) {
                const group=active===part;
                mesh.material.emissive.setHex(group ? member ? 0x00201c : 0x00a286 : 0);
                mesh.material.color.setHex(finishes[tint]);
                if (group && !member) mesh.material.color.multiplyScalar(.25);
                if ((group && member) || mesh.instanceColor) {
                    owners.forEach((owner,i)=>mesh.setColorAt(i,group && owner===member ? accent : white));
                    if (mesh.instanceColor) mesh.instanceColor.needsUpdate=true;
                }
            }
        },
        dispose() {
            pieces.forEach(({mesh})=>mesh.dispose());
            finishesByPart.forEach(material=>material.dispose());
            Object.values(forms).forEach(geometry=>geometry.dispose());
        },
    };
    rig.isolate();
    return rig;
}
