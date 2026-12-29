import {makeMaterialRig} from './materialRig';
import {sheets} from './catalog';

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
