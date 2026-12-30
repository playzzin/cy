import * as T from 'three';
import { bay, travel } from './bay';
import { chapters, memberPose, playhead, resume, sceneAt, turns } from './installation';
import { makeMaterialRig } from '../materialRig';
import { sheets } from '../catalog';

const examples = [
    {page:5,access:'deck',parts:[0,1,2,3,4,5,6],posts:4},
    {page:9,access:'deck',parts:[0,1,2,3,4,5],posts:4},
    {page:9,access:'hatch',parts:[0,1,2,3,4,5,6,7],posts:4},
    {page:9,access:'stairs',parts:[0,1,2,4,5,8],posts:8},
] as const;
const meshes=(root:T.Object3D)=>root.children.filter((obj):obj is T.InstancedMesh=>
    obj instanceof T.InstancedMesh&&!!obj.userData.system);
const read=(mesh:T.InstancedMesh,index=0)=>{
    const matrix=new T.Matrix4();
    mesh.getMatrixAt(index,matrix);
    return matrix;
};

test.each(examples)('$page · $access 단계와 카탈로그 부재를 대조하고 해체 시 연결과 고정 동작을 되감는다',({page,access,parts})=>{
    const steps=chapters(page,false,access);
    const catalogue=sheets.find(s=>s.page===page)!.assembly!.parts;
    expect([...new Set(steps.map(([part])=>part))].sort()).toEqual(parts);
    expect(chapters(page,true,access).map(s=>[s[0],s[4]])).toEqual([...steps].reverse().map(s=>[s[0],s[4]]));
    for(const [i,[part,,,,kind]] of steps.entries()){
        expect(catalogue[part]).toBeDefined();
        expect(sceneAt(page,i,false,access).part).toBe(part);
        expect(sceneAt(page,steps.length-i-.5,true,access).part).toBe(part);
        for(const p of [.05,.34,.75,.9]){
            const a=memberPose(sceneAt(page,i+p,false,access),part,1,kind);
            const b=memberPose(sceneAt(page,steps.length-i-p,true,access),part,1,kind);
            expect(a.lock).toBeCloseTo(b.lock);
            expect(a.seat).toBeCloseTo(b.seat);
            expect(a.lock===0||a.seat===1).toBe(true);
        }
    }
});

test.each(examples)('$page · $access 조립 완료, 역방향, 임의 탐색 후 설치 좌표와 모든 핀을 복원한다',({page,access})=>{
    const root=new T.Group(),scene=bay(root,page,access);
    const rig=makeMaterialRig(page,true);
    rig.isolate(undefined,access);
    const steps=chapters(page,false,access);
    const sample=()=>new Float32Array(meshes(scene.root).filter(m=>m.visible).flatMap(m=>Array.from(m.instanceMatrix.array)));
    scene.update(sceneAt(page,steps.length,false,access));
    const expected=rig.pieces.filter(p=>p.mesh.visible).flatMap(p=>Array.from(p.mesh.instanceMatrix.array));
    const complete=sample();
    expect(complete.length).toBeGreaterThan(100);
    expect(complete).toEqual(new Float32Array(expected));
    scene.update(sceneAt(page,steps.length,true,access));
    expect(sample()).toHaveLength(0);
    scene.update(sceneAt(page,2.73,false,access));
    const partial=sample();
    scene.update(sceneAt(page,steps.length-2.73,true,access));
    expect(sample()).toEqual(partial);
    scene.update(sceneAt(page,0,true,access));
    expect(sample()).toEqual(complete);
    scene.dispose();rig.dispose();
    expect(root.children).toHaveLength(0);
});

test.each(examples)('$page · $access 하부 받침판은 고정하고 모든 나사의 손잡이가 회전하며 올라간다',({page,access,posts})=>{
    const scene=bay(new T.Group(),page,access);
    const rig=makeMaterialRig(page,true);
    rig.isolate(undefined,access);
    const visible=rig.pieces.filter(piece=>piece.mesh.visible);
    const values=meshes(scene.root);
    const instances=(plates:boolean)=>visible.flatMap((piece,i)=>piece.part!==5?[]:
        piece.matrices.flatMap((matrix,j)=>{
            const matches=plates?piece.mesh.geometry.type==='BoxGeometry':
                piece.tint==='cast'&&rig.handwheels.has(matrix);
            return matches?[()=>read(values[i],j)]:[];
        }));
    const plates=instances(true),wheels=instances(false);
    expect(plates).toHaveLength(posts);
    expect(wheels).toHaveLength(posts);
    scene.update(sceneAt(page,1,false,access));
    const fixed=plates.map(get=>get()),before=wheels.map(get=>get());
    scene.update(sceneAt(page,1+1/(turns*4),false,access));
    wheels.forEach((get,i)=>expect(get().elements[6]).not.toBeCloseTo(before[i].elements[6]));
    scene.update(sceneAt(page,1.99999,false,access));
    expect(plates.map(get=>get())).toEqual(fixed);
    wheels.forEach((get,i)=>expect(get().elements[13]-before[i].elements[13]).toBeCloseTo(travel));
    scene.dispose();rig.dispose();
});

test('동바리 상부 너트는 커플링 위에서 제자리 회전하고 U헤드만 높이가 달라진다',()=>{
    const scene=bay(new T.Group(),5);
    const parts=meshes(scene.root).filter(m=>m.userData.part===3);
    const cradle=parts.find(m=>m.geometry.type==='BoxGeometry')!;
    const y=(m:T.InstancedMesh)=>read(m).elements[13];
    scene.update(sceneAt(5,7));
    const before=y(cradle);
    const nut=parts.find(m=>Math.abs(y(m)-2.5115)<.001)!;
    scene.update(sceneAt(5,7.99999));
    expect(y(nut)).toBeCloseTo(2.5115);
    expect(y(cradle)-before).toBeCloseTo(travel);
    scene.dispose();
});

test('해치의 작은 덮개만 세로로 돌며 틀과 사다리는 움직이지 않는다',()=>{
    const scene=bay(new T.Group(),9,'hatch');
    const parts=meshes(scene.root),lid=parts.find(m=>m.userData.lid)!;
    const attachments=parts.filter(m=>[6,7].includes(m.userData.part)&&!m.userData.lid);
    const snapshot=()=>attachments.map(m=>[...m.position.toArray(),...m.quaternion.toArray(),...m.instanceMatrix.array]);
    scene.update(sceneAt(9,9,false,'hatch'));
    const fixed=snapshot();
    expect(lid.rotation.z).toBeCloseTo(0);
    scene.update(sceneAt(9,10,false,'hatch'));
    expect(lid.rotation.z).toBeCloseTo(Math.PI/2);
    expect(snapshot()).toEqual(fixed);
    scene.update(sceneAt(9,1,true,'hatch'));
    expect(lid.rotation.z).toBeCloseTo(0);
    scene.dispose();
});

test('워킹타워는 계단참과 두 계단을 따로 조립하고 난간은 수평재로만 표현한다',()=>{
    const rig=makeMaterialRig(9);
    const rails=rig.members.filter(m=>m.variant==='stairs'&&m.part===4);
    expect(rails.length).toBeGreaterThan(0);
    expect(rails.every(m=>m.start.y===m.end.y)).toBe(true);
    const scene=bay(new T.Group(),9,'stairs');
    const stairs=meshes(scene.root).filter(m=>m.userData.part===8);
    for(const [i,kind] of ['landing','first','return'].entries()){
        scene.update(sceneAt(9,i+5.5,false,'stairs'));
        expect(stairs.filter(m=>m.userData.kind===kind).every(m=>m.userData.pickable)).toBe(true);
        const future=stairs.filter(m=>['landing','first','return'].indexOf(m.userData.kind)>i);
        expect(future.every(m=>!m.userData.pickable)).toBe(true);
    }
    rig.dispose();scene.dispose();
});

test('한 단계 실행은 다음 부재 직전에 멈추고 끝에서는 처음으로 재생한다',()=>{
    for(const n of [7,9,10]){
        let p=0;
        for(let i=0;i<n;i++){
            const one=playhead(resume(p,n),2.4,n,true);
            expect(one.done).toBe(true);
            expect(one.progress).toBeCloseTo(i+1);
            p=one.progress;
        }
        expect(resume(p,n)).toBe(0);
        expect(playhead(1.98,.2,n,false).done).toBe(false);
        expect(playhead(n-.03,.3,n,false)).toEqual({done:true,progress:n});
    }
});
