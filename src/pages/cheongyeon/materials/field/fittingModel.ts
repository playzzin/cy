import * as T from 'three';
import { Member } from '../materialRig';
import { Chapter } from './installation';
import { endOf, fitPath, fittingStep } from './fitting';

type Batch={
    mesh:T.InstancedMesh;outline:T.InstancedMesh;part:number;pin:boolean;
    matrices:T.Matrix4[];owners:Member[];base:T.MeshStandardMaterial;
};

// Re-use the source geometries. Only the held member (or one pin) is split off for dragging.
export function fittingModel(root:T.Object3D,members:Member[],batches:Batch[],work:Chapter,cursor:number){
    const {action,completed,hint}=fittingStep(members,work,cursor);
    const {owner,kind}=action;
    const held=new T.Group(),slot=new T.Group();
    root.add(held,slot);
    const active=new T.MeshStandardMaterial({color:kind==='member'?0x36f4ce:0xffb53e,
        emissive:kind==='member'?0x02695c:0x8d5103,roughness:.31,metalness:.19});
    const target=new T.MeshBasicMaterial({color:0xc9f5ff,opacity:.35,transparent:true,depthWrite:false});
    const pieces:T.InstancedMesh[]=[];
    const fitted=new Map<Member,Set<number>>();
    for(const done of completed){
        if(!fitted.has(done.owner))fitted.set(done.owner,new Set());
        fitted.get(done.owner)!.add(done.end);
    }
    const bounds=new T.Box3();
    const originals=new Map<T.InstancedMesh,number>();
    for(const b of batches){
        if(b.part!==work.part)continue;
        b.outline.visible=false;
        const moving:T.Matrix4[]=[];
        let installed=0;
        originals.set(b.mesh,b.mesh.count);
        b.matrices.forEach((matrix,i)=>{
            const member=b.owners[i];
            const end=b.pin?endOf(member,matrix):-1;
            if(member===owner&&action.end===end)moving.push(matrix);
            else if(fitted.get(member)?.has(end))b.mesh.setMatrixAt(installed++,matrix);
        });
        b.mesh.count=installed;b.mesh.visible=installed>0;b.mesh.material=b.base;
        b.mesh.instanceMatrix.needsUpdate=true;b.mesh.boundingSphere=null;
        if(!moving.length)continue;
        for(const container of [held,slot]){
            const mesh=new T.InstancedMesh(b.mesh.geometry,container===held?active:target,moving.length);
            moving.forEach((matrix,i)=>mesh.setMatrixAt(i,matrix));
            mesh.castShadow=container===held;
            pieces.push(mesh);container.add(mesh);
            if(container===held){mesh.computeBoundingBox();bounds.union(mesh.boundingBox!);}
        }
    }
    const path=fitPath(action,work,bounds.getCenter(new T.Vector3()));
    const zero=new T.Vector3();
    const start=work.reverse?zero:path.out,goal=work.reverse?path.out:zero;
    held.position.copy(start);slot.position.copy(goal);
    const from=path.anchor.clone().add(start),to=path.anchor.clone().add(goal);
    return {held,from,to,start,goal,hint,view:path.view,
        highlight(ok:boolean){
            target.color.setHex(ok?0x44ffe2:0xc9f5ff);
            active.emissive.setHex(ok?0x058653:kind==='member'?0x02695c:0x8d5103);
        },
        dispose(){
            originals.forEach((count,mesh)=>{mesh.count=count;mesh.boundingSphere=null;});
            pieces.forEach(p=>p.dispose());
            active.dispose();target.dispose();root.remove(held,slot);
        }};
}
export type FittingModel=ReturnType<typeof fittingModel>;
