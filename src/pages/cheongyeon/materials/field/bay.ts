import * as T from 'three';
import { makeMaterialRig, Member, poseLid, SystemPage } from '../materialRig';
import { Chapter, memberPose, Motion, turns } from './installation';
import type { Access } from '../catalog';
import { group } from './yard';

const gold=0xffb82e, mint=0x35e5c0;
const vector=()=>new T.Vector3();

// Use the same source matrices as the catalogue. No dimensions are inferred from the animation.
export function offsetFor(member:Member,page:SystemPage){
    const {part,start,end}=member;
    if(part===1||(page===9&&part===4)){
        return start.z===end.z?vector().set(0,.14,Math.sign(start.z)*.36):
            vector().set(Math.sign(start.x)*.36,.14,0);
    }
    if(part===2)return vector().set(0,.16,Math.sign(start.z)*.48);
    if(page===9&&part===7)return vector().set(-.24,-.12,0);
    if(page===9&&part===8)return vector().set(0,.39,Math.sign(start.z)*.64);
    const height=part===5?.35:part===0?.48:part===4?.31:part===6?.42:.41;
    return vector().set(0,height,0);
}

// Draw the threaded nuts and the members resting on them in different frames.
// The ground plate stays fixed. The U-head travels through its stationary nut.
export const travel = .056;
export function bay(parent:T.Object3D,page:SystemPage,access:Access='deck'){
    const root=group(parent);
    const shot={angle:.55,pitch:.26,radius:5.92,detailAngle:.42,detailPitch:.38,detailRadius:1.22};
    const rig=makeMaterialRig(page,true);
    rig.isolate(undefined,access);
    const members=rig.members.filter(m=>access==='stairs'?m.variant==='stairs':!m.variant||m.variant===access);
    const representative=(part:number,kind:Motion)=>{
        if(part===8)return members.find(m=>m.part===8 && (kind==='return'?m.start.y>1:m.start.y<1));
        if(access==='stairs'&&[0,5].includes(part))return members.find(m=>m.part===part&&m.start.z>0&&m.start.x>1);
        return rig.representative(part,access);
    };
    const poses=new Map(members.map(member=>{
        const kind:Motion=member.part===8?(member.start.y>1?'return':'first'):'fit';
        const primary=member===representative(member.part,kind);
        const order=primary?1:member.start.z<0?0:.54;
        return [member,{kind,offset:offsetFor(member,page),order,shift:vector(),lock:0}];
    }));
    const surface=new T.MeshStandardMaterial({color:0xa6c2d4,metalness:.42,roughness:.39});
    const bright=new T.MeshStandardMaterial({color:mint,metalness:.27,roughness:.32,emissive:0x024638});
    const fastener=new T.MeshStandardMaterial({color:gold,metalness:.31,roughness:.35,emissive:0x834104});
    const ghost=new T.MeshBasicMaterial({color:0x95cfef,transparent:true,opacity:.048,depthWrite:false});
    const footprint=new T.MeshBasicMaterial({color:mint,transparent:true,opacity:.17,depthWrite:false});
    const batches=rig.pieces.filter(p=>p.mesh.visible).map(piece=>{
        const {mesh,owners,part,tint,matrices,lid,assemblyOnly}=piece;
        const kind:Motion=assemblyOnly?'landing':poses.get(owners[0])!.kind;
        mesh.userData={system:page,part,kind,lid};
        mesh.frustumCulled=false;
        root.add(mesh);
        const pin=tint==='pin'||(part===2&&tint==='gold');
        const outline=new T.InstancedMesh(mesh.geometry,footprint,mesh.count);
        matrices.forEach((matrix,i)=>outline.setMatrixAt(i,matrix));
        root.add(outline);
        return {mesh:mesh as T.InstancedMesh,outline,part,pin,tint,base:mesh.material,matrices,lid,kind,
            instances:owners.map((owner,i)=>({pose:poses.get(owner)!,origin:owner.start,wheel:rig.handwheels.has(matrices[i])}))};
    });
    const plate=new T.Mesh(new T.CircleGeometry(5.4,96),new T.MeshStandardMaterial({
        color:0x183a50,metalness:.13,roughness:.78,
    }));
    plate.rotation.x=-Math.PI/2;plate.position.y=-.014;plate.receiveShadow=true;root.add(plate);
    const grid=new T.GridHelper(7.4,32,0x48849a,0x366277);
    grid.material.transparent=true;grid.material.opacity=.38;grid.position.y=-.009;root.add(grid);
    const rings=members.filter(m=>m.part===5).map(m=>{
        const ring=new T.Mesh(new T.RingGeometry(.174,.186,48),new T.MeshBasicMaterial({color:mint}));
        ring.rotation.x=-Math.PI/2;ring.position.copy(m.start);root.add(ring);return ring;
    });
    const marker=new T.Mesh(new T.RingGeometry(.114,.12,56),new T.MeshBasicMaterial({
        color:gold,transparent:true,opacity:.89,depthTest:false,depthWrite:false,
    }));
    marker.renderOrder=10;root.add(marker);
    const paths=new T.BufferGeometry();
    const coords=new T.BufferAttribute(new Float32Array(members.length*6),3);
    const distances=new T.BufferAttribute(new Float32Array(coords.count),1);
    paths.setAttribute('position',coords);paths.setAttribute('lineDistance',distances);
    const arrows=new T.InstancedMesh(new T.ConeGeometry(.019,.054,8),
        new T.MeshBasicMaterial({color:0xffcc62}),members.length);
    arrows.frustumCulled=false;
    const zero=vector(),axis=new T.Vector3(0,1,0),direction=vector(),rotation=new T.Quaternion();
    root.add(arrows);
    const guide=new T.LineSegments(paths,new T.LineDashedMaterial({color:0xffdb89,dashSize:.048,gapSize:.03,transparent:true,opacity:.96}));
    guide.frustumCulled=false;root.add(guide);
    const target=new T.Mesh(new T.TorusGeometry(.158,.0025,8,64),new T.MeshBasicMaterial({color:mint}));
    target.rotation.x=Math.PI/2;
    root.add(target);
    const temp=new T.Matrix4(),spin=new T.Matrix4(),pivot=new T.Matrix4(),landingShift=vector();
    const baseY=access==='stairs'?.2125:.2175;
    const focus=vector(),grip=vector(),center=vector(),guideStart=vector();
    const dark=new T.Color(0x123047);
    let previous='',priorT=-1;
    return {
        root,focus,grip,center,dark,shot,
        update(work:Chapter){
            const {part,position,kind,adjusting}=work;
            const key=part+kind+work.reverse;
            if(previous===key&&priorT===position)return;
            previous=key;priorT=position;arrows.count=0;
            const selected=representative(part,kind);
            if(!selected)return;
            const step=memberPose(work,part,1,kind);
            const primary=poses.get(selected)!;
            const low=(work.lower-1)*travel,high=(work.upper-1)*travel;
            const rise=(id:number,wheel=false)=>{
                if(id===5)return wheel?low:0;
                if(page===5&&(id===3||id===6)&&!wheel)return low+high;
                return low;
            };
            for(const [member,pose] of poses){
                const {seat,lock}=memberPose(work,member.part,pose.order,pose.kind);
                pose.shift.copy(pose.offset).multiplyScalar(1-seat);
                pose.lock=lock;
            }
            landingShift.set(0,.39*(1-memberPose(work,8,1,'landing').seat),0);
            const landing=kind==='landing',hinge=kind==='hinge';
            const shift=landing?landingShift:primary.shift;
            const anchor=part===0?selected.start:selected.joint;
            focus.copy(anchor);
            if(part===5)focus.setY(baseY+low);
            if(page===5&&part===3)focus.setY(2.5115+low);
            if(part===1||(page===9&&part===4)){
                focus.x-=.063;focus.y+=.045+.062*(1-step.lock);
            }
            if(!adjusting&&!hinge)focus.addScaledVector(shift,.56);
            if(part===2)focus.z+=.04*(1-step.lock);
            if(landing)focus.set(1.175,2.06+shift.y*.5,.15);
            if(hinge)focus.set(.39,2.10,.245);
            target.visible=adjusting;
            if(adjusting){
                const upper=kind==='upper';
                grip.copy(focus);
                target.position.copy(focus).setY((upper?2.7725:baseY)-(work.reverse?travel:0));
                focus.y=upper?2.62:.168;
            }
            const tower=access==='stairs',base=part===5;
            center.set(0,base?.58:tower?2.31:1.56,0);
            shot.radius=base?(tower?5.48:4.36):tower?8.48:5.92;
            shot.pitch=base?.46:.26;
            shot.angle=tower?-.39:.55;
            shot.detailAngle=hinge?1.34:.42;
            shot.detailPitch=hinge?1.07:.38;
            shot.detailRadius=hinge?1.64:adjusting?.82:1.22;
            const pinStage=part===1||part===2||(page===9&&part===4);
            let lines=0;
            for(const [member,pose] of poses){
                const delta=landing?landingShift:pose.shift;
                if(member.part!==part||(!landing&&pose.kind!==kind)||delta.lengthSq()<.001)continue;
                const point=part===0?member.start:member.joint;
                guideStart.copy(point).add(delta);
                if(delta.lengthSq()>.012){
                    direction.copy(delta).normalize().multiplyScalar(work.reverse?1:-1);
                    rotation.setFromUnitVectors(axis,direction);
                    temp.makeRotationFromQuaternion(rotation);
                    temp.setPosition(direction.lerpVectors(point,guideStart,.5));
                    arrows.setMatrixAt(arrows.count++,temp);
                }
                distances.setX(lines,0);distances.setX(lines+1,delta.length());
                coords.setXYZ(lines++,point.x,point.y,point.z);
                coords.setXYZ(lines++,guideStart.x,guideStart.y,guideStart.z);
            }
            paths.setDrawRange(0,lines);coords.needsUpdate=true;
            guide.visible=lines>0&&(!work.reverse||position>.0001);
            arrows.visible=guide.visible;
            distances.needsUpdate=true;arrows.instanceMatrix.needsUpdate=true;
            marker.visible=(!work.reverse||position>.0001)&&!adjusting&&!hinge&&!step.installed&&(pinStage?step.lock<1:step.seat<.999);
            marker.position.copy(focus);
            marker.scale.setScalar(1.3-.25*step.seat);
            rings.forEach(r=>{r.visible=part===5&&!adjusting;});
            for(const b of batches){
                const active=b.part===part&&b.kind===kind;
                const highlight=active||(b.part===part&&(adjusting||(hinge&&b.lid)));
                const done=memberPose(work,b.part,0,b.kind).installed;
                const future=!active&&!done;
                const minor=b.tint==='recess';
                b.mesh.visible=(!work.reverse||position>.0001)&&(!future||(!minor&&!b.pin&&b.tint!=='bright'));
                b.mesh.userData.pickable=!future;
                b.mesh.castShadow=!future;
                b.mesh.receiveShadow=!future;
                b.outline.visible=b.mesh.visible&&active&&!minor&&!step.installed&&step.seat<.987;
                const thread=b.tint==='bright'&&(b.part===5||(page===5&&b.part===3));
                b.mesh.material=future?ghost:highlight&&!minor&&!thread?
                    (b.pin||(b.tint==='gold'&&b.part!==6)?fastener:bright):b.tint==='steel'?surface:b.base;
                // Rebuild from the catalogue every frame, including when scrubbing backwards.
                for(let i=0;i<b.matrices.length;i++){
                    const {pose,origin,wheel}=b.instances[i];
                    temp.copy(b.matrices[i]);
                    if(wheel){
                        const fraction=b.part===5?work.lower:work.upper;
                        spin.makeRotationY((fraction-1)*turns*2*Math.PI);
                        spin.multiply(pivot.makeTranslation(-origin.x,0,-origin.z));
                        temp.premultiply(spin);
                        temp.elements[12]+=origin.x;
                        temp.elements[14]+=origin.z;
                    }
                    temp.elements[13]+=rise(b.part,wheel);
                    if(active){
                        const delta=landing?landingShift:pose.shift;
                        temp.elements[12]+=delta.x;temp.elements[13]+=delta.y;temp.elements[14]+=delta.z;
                        if(b.pin){
                            if(part===2)temp.elements[14]+=.14*Math.sign(temp.elements[14])*(1-pose.lock);
                            else temp.elements[13]+=.138*(1-pose.lock);
                        }
                    }
                    b.mesh.setMatrixAt(i,temp);
                }
                if(b.lid)poseLid(b.mesh,work.lid,zero);
                b.mesh.instanceMatrix.needsUpdate=true;b.mesh.boundingSphere=null;
            }
        },
        face(camera:T.Camera){marker.quaternion.copy(camera.quaternion);},
        dispose(){
            parent.remove(root);
            batches.forEach(b=>b.outline.dispose());
            arrows.dispose();
            for(const item of [plate,grid,marker,target,guide,arrows,...rings]){
                item.geometry.dispose();item.material.dispose();
            }
            [surface,bright,fastener,ghost,footprint].forEach(m=>m.dispose());
            rig.dispose();
        },
    };
}
