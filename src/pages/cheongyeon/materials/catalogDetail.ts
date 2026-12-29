import { Box3, BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import { millimeters } from './catalog';
import { connectionPlate, sleeveGeometry } from './jointGeometry';
import type { Member } from './materialRig';
import type { PartSpec } from './partSpecs';

// Trace of the visible plate centres in the post illustrations on sheets 6 and 10.
// These are fractions of drawn height, never exported as installation dimensions.
const drawnPlates:Record<string,number[]>={
    'P-17':[.46,.96], 'P-12':[.29,.95], 'P-08':[.92], 'P-04':[.85], 'P-02':[.69],
    'PB-38':[1,3,5,7,9,11,13,15].map(i=>i/16), 'PB-19':[.125,.375,.625,.875],
    'PB-09':[.25,.75], 'PB-04':[.5],
};

// The independent catalogue detail is never substituted into an assembled bay.
// Only the specified length / diameter ratio is dimensional. Fittings are schematic.
export function catalogDetail(spec:PartSpec) {
    const post=spec.name==='수직재';
    const jack=spec.name==='잭 베이스' || spec.name==='U헤드';
    const coupling=spec.name==='커플링';
    if (!post && !spec.memberLength && !jack && !coupling) return undefined;
    const plates=drawnPlates[spec.model ?? ''];
    if (post && !plates) return undefined;
    if (!spec.diameter) return undefined;
    const listed=spec.page===8 ? spec.row[1].split(' × ')[1] : spec.page===14 ? spec.row[2] : spec.row[1];
    const length=millimeters(spec.memberLength ?? listed)/1000;
    const radius=spec.diameter/2000;
    if (!(radius>0 && length>0)) return undefined;
    const tube=new CylinderGeometry(1,1,1,28);
    const block=new BoxGeometry(1,1,1);
    const plate=post ? connectionPlate(spec.page===10) : undefined;
    const sleeve=coupling ? sleeveGeometry() : undefined;
    const steel=new MeshStandardMaterial({color:0xbdcfda,metalness:.45,roughness:.42});
    const bright=new MeshStandardMaterial({color:0xe0edf2,metalness:.4,roughness:.35});
    const pin=new MeshStandardMaterial({color:0xe5b469,metalness:.44,roughness:.42});
    const group=new Group();
    const start=new Vector3(),end=new Vector3();
    const half=length/2;
    const bounds=new Box3();
    function piece(shape:typeof block|typeof tube|NonNullable<typeof plate>,material:MeshStandardMaterial,
        x:number,y:number,w:number,h:number,d:number,side=false) {
        const obj=new Mesh(shape,material);
        obj.position.set(x,y,0);
        obj.scale.set(w,h,d);
        if(side) obj.rotation.z=Math.PI/2;
        obj.updateMatrix();
        obj.matrixAutoUpdate=false;
        group.add(obj);
    }
    if (sleeve) {
        start.y=-half;
        end.y=half;
        piece(sleeve,steel,0,0,radius,length,radius);
    } else if (jack) {
        start.y=-half;
        end.y=half;
        const head=spec.name==='U헤드';
        const y=head ? half : -half;
        // The unlisted JB plate is illustrative. Its width is never a dimension.
        const width=spec.page===8 ? Number(spec.row[2])/1000 : radius*7;
        const thickness=spec.page===8 ? Number(spec.row[3])/1000 : radius*.3;
        piece(tube,steel,0,0,radius*.88,length,radius*.88);
        for(let i=-20;i<=20;i++) piece(tube,bright,0,i*length/42,radius,.004,radius);
        piece(tube,pin,0,-y*.45,radius*1.94,radius*1.2,radius*1.94);
        piece(tube,steel,0,-y*.45,radius*.38,width*.92,radius*.38,true);
        piece(block,bright,0,y,width,thickness,width*.85);
        if(head) for(const sign of [-1,1]) {
            piece(block,bright,sign*(width-thickness)/2,y+width*.22,thickness,width*.44,width*.85);
        }
    } else if (plate) {
        start.y=-half;
        end.y=half;
        piece(tube,steel,0,0,radius,length,radius);
        piece(tube,bright,0,half+radius*1.02,radius*.8,radius*2.05,radius*.8);
        for(const fraction of plates) {
            const y=length*(fraction-.5);
            piece(plate,bright,0,y,radius*2.65,radius*.34,radius*2.65);
            piece(tube,steel,0,y-radius*.29,radius*1.13,radius*.27,radius*1.13);
        }
    } else {
        start.x=-half;
        end.x=half;
        const inset=radius*2.45;
        piece(tube,steel,0,0,radius,length-2*inset,radius,true);
        for(const sign of [-1,1]) {
            const x=(half-inset/2)*sign;
            piece(tube,steel,(half-inset)*sign,0,radius*1.18,inset*.68,radius*1.18,true);
            for(const side of [-1,1]) piece(block,bright,x,side*radius*.79,inset,radius*.86,radius*1.7);
            piece(block,pin,x,0,radius*.65,radius*4.1,radius*.78);
            piece(block,pin,x,radius*2,radius*1.35,radius*.28,radius*1.16);
        }
    }
    bounds.setFromObject(group);
    const part=post ? 0 : coupling ? 4 : jack ? spec.name==='U헤드' ? 3 : 5 : 1;
    const member:Member={part,start,end,offset:new Vector3(),joint:end,bounds};
    return {group,member,dispose:()=>{
        tube.dispose();block.dispose();plate?.dispose();sleeve?.dispose();
        steel.dispose();bright.dispose();pin.dispose();
    }};
}
