import {makeMaterialRig,poseLid} from './materialRig';
import {sheets} from './catalog';
import { Color, Matrix4, Vector3 } from 'three';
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
        expect(rig.primary.map(m=>m.part)).toEqual(sheets.find(s=>s.page===page)!.assembly!.parts.map((_,i)=>i));
        const original=rig.pieces.map(({mesh})=>({count:mesh.count,data:Array.from(mesh.instanceMatrix.array)}));
        const post=rig.primary[0];
        rig.highlight(0,post);
        const color=new Color();
        for (const {mesh,owners} of rig.pieces.filter(p=>p.part===0)) {
            owners.forEach((member,i)=>{
                mesh.getColorAt(i,color);
                expect(color.g>1).toEqual(member===post);
            });
        }
        rig.highlight(-1);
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
        rig.pieces.forEach(({mesh},i)=>{
            expect(mesh.count).toBe(original[i].count);
            expect(Array.from(mesh.instanceMatrix.array)).toEqual(original[i].data);
        });
    } finally { rig.dispose(); }
});

it('해치는 사다리 위의 작은 덮개만 짧은 변을 축으로 세로 90도까지 열리고 다시 수평으로 닫힌다',()=>{
    const rig=makeMaterialRig(9);
    try {
        rig.isolate(undefined,'hatch');
        const lid=rig.pieces.find(p=>p.lid && p.tint==='steel')!;
        const pivot=rig.primary[6].joint;
        const end=pivot.clone().add(new Vector3(.616,0,0));
        const size=new Vector3().setFromMatrixScale(lid.matrices[0]);
        expect(size.x).toBeLessThan(rig.primary[6].start.distanceTo(rig.primary[6].end)/2);
        expect(rig.primary[7].start.x).toBeGreaterThan(pivot.x);
        expect(rig.primary[7].start.x).toBeLessThan(end.x);
        for (const shift of [new Vector3(),rig.primary[6].offset]) {
            for(const progress of [0,.5,1,0]) {
                poseLid(lid.mesh,progress,shift);
                lid.mesh.updateMatrix();
                const held=pivot.clone().applyMatrix4(lid.mesh.matrix).sub(shift);
                expect(held.distanceTo(pivot)).toBeLessThan(1e-9);
                const edge=end.clone().applyMatrix4(lid.mesh.matrix).sub(shift).sub(pivot);
                expect(edge.x).toBeCloseTo(size.x*Math.cos(progress*Math.PI/2));
                expect(edge.y).toBeCloseTo(size.x*Math.sin(progress*Math.PI/2));
                expect(edge.z).toBeCloseTo(0);
            }
        }
        expect(rig.pieces.filter(p=>p.lid).every(p=>p.part===6 && !p.assemblyOnly)).toBe(true);
        expect(rig.pieces.filter(p=>!p.lid).every(p=>p.mesh.matrix.equals(new Matrix4()))).toBe(true);
    } finally { rig.dispose(); }
});

it('기본·해치 발판에 별도 테두리가 없고 워킹타워의 금속 계단참은 유지된다',()=>{
    const rig=makeMaterialRig(9);
    try {
        for (const mode of ['deck','hatch'] as const) {
            rig.isolate(undefined,mode);
            const decks=rig.pieces.filter(p=>p.mesh.visible && (p.part===3 || p.part===6));
            expect(decks.some(p=>p.assemblyOnly)).toBe(false);
            expect(decks.some(p=>p.tint==='deck')).toBe(true);
            expect(decks.some(p=>p.lid)).toBe(mode==='hatch');
        }
        rig.isolate(undefined,'stairs');
        const landings=rig.pieces.filter(p=>p.mesh.visible && p.part===8 && p.assemblyOnly);
        for (const tint of ['cast','deck']) {
            expect(landings.filter(p=>p.tint===tint).flatMap(p=>p.matrices)).toHaveLength(3);
        }
    } finally { rig.dispose(); }
});

it('비계의 기본 발판·해치와 별도 워킹타워는 겹치지 않고 워킹타워에 두 계단이 있다',()=>{
    const rig=makeMaterialRig(9);
    try {
        for (const mode of ['hatch','stairs','deck'] as const) {
            rig.isolate(undefined,mode);
            const visible=new Set(rig.pieces.filter(p=>p.mesh.visible).flatMap(p=>p.owners));
            expect([...visible].filter(m=>m.part===3)).toHaveLength(mode==='deck'?2:mode==='hatch'?1:0);
            expect([...visible].filter(m=>m.part>=6).map(m=>m.part)).toEqual(mode==='hatch'?[6,7]:mode==='stairs'?[8,8]:[]);
        }
        rig.isolate(undefined,'stairs');
        const tower=rig.pieces.filter(p=>p.mesh.visible).flatMap(p=>p.owners);
        expect(tower.every(m=>m.variant==='stairs')).toBe(true);
        const [lower,upper]=[...new Set(tower.filter(m=>m.part===8))];
        expect(lower.end.y).toBeCloseTo(upper.start.y);
        expect(lower.end.x).toBeCloseTo(upper.start.x);
        expect(lower.end.z).not.toEqual(upper.start.z);
        const rails=tower.filter(m=>m.part===4);
        const posts=tower.filter(m=>m.part===0);
        expect(rails.length).toBeGreaterThan(0);
        for (const rail of new Set(rails)) {
            expect(rail.start.y).toEqual(rail.end.y);
            for (const p of [rail.start,rail.end]) {
                expect(posts.some(post=>post.start.x===p.x && post.start.z===p.z)).toBe(true);
            }
            expect(rail.offset.equals(lower.offset)).toBe(false);
            expect(rail.offset.equals(upper.offset)).toBe(false);
        }
        expect(rig.pieces.filter(p=>p.part===8 && p.mesh.visible).every(p=>p.part===8 && p.mesh.geometry.type==='BoxGeometry')).toBe(true);
        rig.isolate(upper,'stairs');
        expect(rig.pieces.some(p=>p.mesh.visible && (p.part===4 || p.assemblyOnly))).toBe(false);
    } finally {rig.dispose();}
});

it.each([5,9] as const)('조립도 %i의 모든 부재 번호와 모델 선택 영역이 일치한다',page=>{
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
