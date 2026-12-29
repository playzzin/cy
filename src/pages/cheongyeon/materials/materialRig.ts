import {
    Box3, BoxGeometry, CylinderGeometry, InstancedMesh, Matrix4, MeshPhongMaterial, Object3D, Quaternion, Vector3,
} from 'three';

type Point = [number, number, number];
export type SystemPage = 5 | 9;
export interface Member {
    part: number;
    start: Vector3;
    end: Vector3;
    offset: Vector3;
    joint: Vector3;
    bounds: Box3;
}
const finishes = {
    steel: 0xb0c3cf, cast: 0x839ba8, bright: 0xdde6ea, recess: 0x253e52,
    deck: 0x9bb4c1, blue: 0x157eb8, gold: 0xce9544,
};
type Finish = keyof typeof finishes;
const up = new Vector3(0,1,0);
const still: Point = [0,0,0];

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
    const batches = new Map<string, {part:number; kind:keyof typeof forms; tint:Finish; offset:Point; matrices:Matrix4[]; owners:Member[]; assemblyOnly:boolean}>();
    // Each drawn instance belongs to a physical member, including pins, holes and plates.
    // Keep the original draw batches even when an individual member can be picked.
    const extent = new Box3();
    Object.values(forms).forEach(shape=>shape.computeBoundingBox());
    function begin(part:number, start:Point, end:Point, joint:Point, offset:Point, preferred:boolean) {
        const member = {
            part, start:new Vector3(...start), end:new Vector3(...end),
            joint:new Vector3(...joint), offset:new Vector3(...offset), bounds:new Box3(),
        };
        members.push(member);
        if (preferred) primary[part]=member;
    }
    function add(part:number, kind:keyof typeof forms, tint:Finish, offset:Point, origin:Point, size:Point, rotation = new Quaternion(), assemblyOnly=false) {
        const key = [part,kind,tint,assemblyOnly,...offset].join('/');
        let batch = batches.get(key);
        if (!batch) {
            batch = {part,kind,tint,offset,matrices:[],owners:[],assemblyOnly};
            batches.set(key,batch);
        }
        const matrix = new Matrix4().compose(new Vector3(...origin),rotation,new Vector3(...size));
        const owner = members[members.length-1];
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
            begin(3,[-dx,1.947,z],[dx,1.947,z],[dx,1.884,z+.16],shift,s===1);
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
    }
    const pieces = Array.from(batches.values()).map(({part,kind,tint,offset,matrices,owners,assemblyOnly})=>{
        const id = part + ':' + tint;
        let material=finishesByPart.get(id);
        if (!material) {
            material = new MeshPhongMaterial({color:finishes[tint],specular:0x8195a2,shininess:41});
            finishesByPart.set(id,material);
        }
        const mesh=new InstancedMesh(forms[kind],material,matrices.length);
        matrices.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
        mesh.userData.part=part;
        return {mesh,offset:new Vector3(...offset),part,tint,owners,matrices,assemblyOnly};
    });
    let isolated: Member | undefined;
    return {
        pieces, members, primary,
        memberAt(mesh:Object3D, index:number) {
            return isolated ?? pieces.find(piece=>piece.mesh===mesh)?.owners[index];
        },
        isolate(only?:Member) {
            if (isolated===only) return;
            isolated=only;
            for (const {mesh,owners,matrices,assemblyOnly} of pieces) {
                let count=0;
                matrices.forEach((matrix,i)=>{
                    if (!only || (!assemblyOnly && owners[i]===only)) mesh.setMatrixAt(count++,matrix);
                });
                mesh.count=count;
                mesh.visible=count>0;
                mesh.instanceMatrix.needsUpdate=true;
                mesh.boundingSphere=null;
            }
        },
        joint: new Vector3(dx,levels[2],dz),
        highlight(active:number) {
            for (const {mesh,part,tint} of pieces) {
                mesh.material.emissive.setHex(active===part ? 0x00a286 : 0x000000);
                mesh.material.color.setHex(finishes[tint]);
                if (active===part) mesh.material.color.multiplyScalar(.25);
            }
        },
        dispose() {
            pieces.forEach(({mesh})=>mesh.dispose());
            finishesByPart.forEach(material=>material.dispose());
            Object.values(forms).forEach(geometry=>geometry.dispose());
        },
    };
}
