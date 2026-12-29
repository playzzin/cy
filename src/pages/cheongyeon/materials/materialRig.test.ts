import {makeMaterialRig} from './materialRig';
import {sheets} from './catalog';
import { Matrix4, Vector3 } from 'three';
import { cameraAngles, cameraFrame, nearestAngle } from './materialCamera';

it.each([5,9] as const)('%i쪽 모든 부재의 선택과 결합부 확대가 실제 선택 위치와 분해 위치를 따른다',page=>{
    const rig=makeMaterialRig(page);
    const target=new Vector3(), scale=new Vector3(1,1,1), size=new Vector3();
    try {
        for (const member of rig.members) for (const mode of ['solo','joint','member'] as const) {
            const {azimuth,elevation}=cameraAngles(member,mode);
            expect(Math.abs(nearestAngle(12,azimuth)-12)).toBeLessThanOrEqual(Math.PI);
            const center=mode==='joint' ? member.joint : member.bounds.getCenter(new Vector3());
            for (const fraction of [0,.37,1,0]) {
                const height=cameraFrame(member,mode,.86,azimuth,elevation,fraction,scale,target,size);
                expect(height).toBeGreaterThan(0);
                expect(target).toEqual(center.clone().addScaledVector(member.offset,fraction));
            }
        }
    } finally {rig.dispose();}
});

it.each([5,9] as const)('%i쪽 각 물리 부재의 단독 표시와 복귀가 인스턴스를 보존한다',page=>{
    const rig=makeMaterialRig(page);
    const matrix=new Matrix4();
    try {
        expect(rig.primary.map(m=>m.part)).toEqual([0,1,2,3,4,5]);
        const original=rig.pieces.map(({mesh})=>Array.from(mesh.instanceMatrix.array));
        for (const {mesh,part,offset,owners} of rig.pieces) {
            owners.forEach((owner,index)=>{
                expect(owner.part).toBe(part);
                expect(owner.offset.equals(offset)).toBe(true);
                expect(rig.memberAt(mesh,index)).toBe(owner);
            });
        }
        for (const member of rig.members) {
            rig.isolate(member);
            expect(member.bounds.isEmpty()).toBe(false);
            for (const {mesh,owners,matrices,assemblyOnly} of rig.pieces) {
                const expected=matrices.filter((_,i)=>!assemblyOnly && owners[i]===member);
                expect(mesh.count).toBe(expected.length);
                expect(mesh.visible).toBe(expected.length>0);
                expected.forEach((m,i)=>{
                    mesh.getMatrixAt(i,matrix);
                    expect(matrix.toArray()).toEqual(Array.from(new Float32Array(m.elements)));
                    expect(rig.memberAt(mesh,i)).toBe(member);
                });
            }
        }
        rig.isolate();
        rig.pieces.forEach(({mesh,matrices},i)=>{
            expect(mesh.count).toBe(matrices.length);
            expect(Array.from(mesh.instanceMatrix.array)).toEqual(original[i]);
        });
    } finally { rig.dispose(); }
});

it.each([5,9] as const)('조립도 %i의 여섯 부재 번호와 모델 선택 영역이 일치한다',page=>{
    const rig=makeMaterialRig(page);
    const expected=sheets.find(s=>s.page===page)!.assembly!.parts;
    try {
        expect(Array.from(new Set(rig.pieces.map(p=>p.part))).sort()).toEqual(expected.map((_,i)=>i));
        expect(rig.pieces.some(p=>p.offset.length()>0)).toBe(true);
        for(const index of expected.keys()) {
            rig.highlight(index);
            for(const {mesh,part} of rig.pieces) {
                expect(mesh.material.emissive.getHex()!==0).toBe(part===index);
                expect(mesh.userData.part).toBe(part);
            }
        }
        rig.highlight(-1);
        expect(rig.pieces.every(p=>p.mesh.material.emissive.getHex()===0)).toBe(true);
    } finally { rig.dispose(); }
});
