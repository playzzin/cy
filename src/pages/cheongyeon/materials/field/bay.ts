import * as T from 'three';
import { makeMaterialRig, Member, SystemPage } from '../materialRig';
import { Chapter, memberPose } from './installation';
import { ease } from './model';
import { group } from './yard';
import { fittingModel, FittingModel } from './fittingModel';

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
    const height=part===5?.35:part===0?.48:part===4?.31:part===6?.42:.41;
    return vector().set(0,height,0);
}

export function bay(parent:T.Object3D,page:SystemPage){
    const root=group(parent);
    const rig=makeMaterialRig(page);
    rig.isolate(undefined,'deck');
    const members=rig.members.filter(m=>!m.variant||m.variant==='deck');
    const poses=new Map(members.map(member=>{
        const primary=member===rig.representative(member.part,'deck');
        const order=primary?1:member.start.z<0?0:.54;
        return [member,{offset:offsetFor(member,page),order,shift:vector(),lock:0}];
    }));
    const surface=new T.MeshStandardMaterial({color:0xa6c2d4,metalness:.42,roughness:.39});
    const bright=new T.MeshStandardMaterial({color:mint,metalness:.27,roughness:.32,emissive:0x024638});
    const fastener=new T.MeshStandardMaterial({color:gold,metalness:.31,roughness:.35,emissive:0x834104});
    const ghost=new T.MeshBasicMaterial({color:0x95cfef,transparent:true,opacity:.095,depthWrite:false});
    const footprint=new T.MeshBasicMaterial({color:mint,transparent:true,opacity:.17,depthWrite:false});
    const batches=rig.pieces.filter(p=>p.mesh.visible).map(piece=>{
        const {mesh,owners,part,tint,matrices}=piece;
        mesh.userData={system:page,part};
        mesh.frustumCulled=false;
        root.add(mesh);
        const pin=tint==='pin'||(part===2&&tint==='gold');
        const outline=new T.InstancedMesh(mesh.geometry,footprint,mesh.count);
        matrices.forEach((matrix,i)=>outline.setMatrixAt(i,matrix));
        root.add(outline);
        return {mesh:mesh as T.InstancedMesh,outline,part,pin,tint,owners,base:mesh.material,matrices,poses:owners.map(owner=>poses.get(owner)!)};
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
    const axis=new T.Vector3(0,1,0),direction=vector(),rotation=new T.Quaternion();
    root.add(arrows);
    const guide=new T.LineSegments(paths,new T.LineDashedMaterial({color:0xffdb89,dashSize:.048,gapSize:.03,transparent:true,opacity:.96}));
    guide.frustumCulled=false;root.add(guide);
    const temp=new T.Matrix4();
    const focus=vector(),center=vector(),guideStart=vector();
    const dark=new T.Color(0x123047);
    let previous=-1,priorT=-1;
    let direct:FittingModel|undefined,previousCursor='';
    return {
        root,focus,center,dark,
        get direct(){return direct;},
        update(work:Chapter,cursor?:number){
            const {part,position}=work;
            const key=cursor===undefined?'':cursor+'/'+work.reverse;
            if(previous===part&&priorT===position&&key===previousCursor)return;
            previousCursor=key;direct?.dispose();direct=undefined;
            previous=part;priorT=position;arrows.count=0;
            const selected=rig.representative(part,'deck');
            if(!selected)return;
            const step=memberPose(work,part,1);
            const primary=poses.get(selected)!;
            for(const [member,pose] of poses){
                if(member.part!==part)continue;
                const {seat,lock}=memberPose(work,member.part,pose.order);
                pose.shift.copy(pose.offset).multiplyScalar(1-seat);
                pose.lock=lock;
            }
            const anchor=selected.joint;
            focus.copy(anchor);
            if(part===0)focus.copy(selected.start);
            if(part===5)focus.setY(.12);
            if(page===5&&part===3)focus.y+=.14;
            if(part===1||(page===9&&part===4)){
                focus.x-=.063;focus.y+=.045+.062*(1-step.lock);
            }
            focus.addScaledVector(primary.shift,.56);
            if(part===2)focus.z+=.04*(1-step.lock);
            center.set(0,part===5?.6:1.59,0);
            const pinStage=part===1||part===2||(page===9&&part===4);
            let lines=0;
            for(const [member,pose] of poses){
                if(member.part!==part||pose.shift.lengthSq()<.001)continue;
                const point=part===0?member.start:member.joint;
                guideStart.copy(point).add(pose.shift);
                if(pose.shift.lengthSq()>.012){
                    direction.copy(pose.shift).normalize().multiplyScalar(work.reverse?1:-1);
                    rotation.setFromUnitVectors(axis,direction);
                    temp.makeRotationFromQuaternion(rotation);
                    temp.setPosition(vector().lerpVectors(point,guideStart,.5));
                    arrows.setMatrixAt(arrows.count++,temp);
                }
                distances.setX(lines,0);distances.setX(lines+1,pose.shift.length());
                coords.setXYZ(lines++,point.x,point.y,point.z);
                coords.setXYZ(lines++,guideStart.x,guideStart.y,guideStart.z);
            }
            paths.setDrawRange(0,lines);coords.needsUpdate=true;
            guide.visible=lines>0;
            distances.needsUpdate=true;arrows.instanceMatrix.needsUpdate=true;
            marker.visible=!step.installed&&(pinStage?step.lock<1:step.seat<.999);
            marker.position.copy(focus);
            marker.scale.setScalar(1.3-.25*ease(step.seat));
            rings.forEach(r=>{r.visible=part===5;});
            for(const b of batches){
                const selected=b.part===part;
                const done=memberPose(work,b.part,0).installed;
                const future=!selected&&!done;
                const minor=b.tint==='recess';
                b.mesh.visible=!future||(!minor&&!b.pin&&b.tint!=='bright');
                b.mesh.userData.pickable=!future;
                b.mesh.castShadow=!future;
                b.mesh.receiveShadow=!future;
                b.outline.visible=selected&&!minor&&!step.installed&&step.seat<.987;
                b.mesh.material=future?ghost:selected&&!minor?
                    (b.pin||(b.tint==='gold'&&b.part!==6)?fastener:bright):b.tint==='steel'?surface:b.base;
                // Start from the immutable catalogue transform even after seeking backwards.
                for(let i=0;i<b.matrices.length;i++){
                    temp.copy(b.matrices[i]);
                    if(selected){
                        const {shift,lock}=b.poses[i];
                        temp.elements[12]+=shift.x;temp.elements[13]+=shift.y;temp.elements[14]+=shift.z;
                        if(b.pin){
                            if(part===2)temp.elements[14]+=.14*Math.sign(temp.elements[14])*(1-lock);
                            else temp.elements[13]+=.138*(1-lock);
                        }
                    }
                    b.mesh.setMatrixAt(i,temp);
                }
                b.mesh.instanceMatrix.needsUpdate=true;b.mesh.boundingSphere=null;
            }
            if(cursor!==undefined){
                direct=fittingModel(root,members,batches,work,cursor);
                marker.visible=guide.visible=false;arrows.count=0;
            }
        },
        face(camera:T.Camera){marker.quaternion.copy(camera.quaternion);},
        dispose(){
            direct?.dispose();parent.remove(root);
            batches.forEach(b=>b.outline.dispose());
            arrows.dispose();
            for(const item of [plate,grid,marker,guide,arrows,...rings]){
                item.geometry.dispose();item.material.dispose();
            }
            [surface,bright,fastener,ghost,footprint].forEach(m=>m.dispose());
            rig.dispose();
        },
    };
}
