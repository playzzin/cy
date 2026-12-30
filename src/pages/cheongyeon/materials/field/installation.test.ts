import * as T from 'three';
import { bay } from './bay';
import { chapters, memberPose, playhead, resume, sceneAt } from './installation';
import { makeMaterialRig } from '../materialRig';
import { sheets } from '../catalog';

test.each([5,9] as const)('%s쪽 부재를 카탈로그 순번으로 찾고 해체를 역순으로 표시한다',page=>{
    const steps=chapters(page);
    const catalogue=sheets.find(s=>s.page===page)!.assembly!.parts;
    const parts=steps.map(([part])=>part).sort();
    expect(parts).toEqual(page===5?[0,1,2,3,4,5,6]:[0,1,2,3,4,5]);
    expect(chapters(page,true)).toEqual([...steps].reverse());
    for(const [i,[part]] of steps.entries()){
        expect(catalogue[part]).toBeDefined();
        expect(sceneAt(page,i).part).toBe(part);
        expect(sceneAt(page,steps.length-i-.5,true).part).toBe(part);
        for(const p of [.05,.34,.75,.9]){
            const a=memberPose(sceneAt(page,i+p),part,1);
            const b=memberPose(sceneAt(page,steps.length-i-p,true),part,1);
            expect(a.lock).toBeCloseTo(b.lock);
            expect(a.seat).toBeCloseTo(b.seat);
            expect(a.lock===0||a.seat===1).toBe(true);
        }
    }
});

test.each([5,9] as const)('%s쪽 설치 완료 시 모든 부재와 핀이 카탈로그의 원래 좌표로 돌아온다',page=>{
    const root=new T.Group(),scene=bay(root,page);
    const rig=makeMaterialRig(page);
    const steps=chapters(page);
    const sample=()=>{
        const values:number[]=[];
        scene.root.traverseVisible(obj=>{
            if(obj instanceof T.InstancedMesh&&obj.userData.system===page){
                values.push(...obj.instanceMatrix.array);
            }
        });
        return new Float32Array(values);
    };
    scene.update(sceneAt(page,steps.length));
    const expected=rig.pieces.filter(p=>p.mesh.visible).flatMap(p=>Array.from(p.mesh.instanceMatrix.array));
    const complete=sample();
    expect(complete.length).toBeGreaterThan(100);
    expect(complete).toEqual(new Float32Array(expected));
    scene.update(sceneAt(page,steps.length,true));
    expect(sample()).not.toEqual(complete);
    scene.update(sceneAt(page,2.73));
    const partial=sample();
    scene.update(sceneAt(page,steps.length-2.73,true));
    expect(sample()).toEqual(partial);
    scene.update(sceneAt(page,0,true));
    expect(sample()).toEqual(complete);
    scene.dispose();rig.dispose();
    expect(root.children).toHaveLength(0);
});

test('한 단계 실행은 다음 부재 직전에 멈추고 끝에서는 처음으로 재생한다',()=>{
    for(const n of [6,7]){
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
