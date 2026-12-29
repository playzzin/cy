import { Vector3 } from 'three';
import { sheets } from './catalog';
import { getPartSpec } from './partSpecs';
import { makeMaterialRig, type SystemPage } from './materialRig';
import { catalogDetail } from './catalogDetail';
import { describeSpec, inquiryText, partSummary, presentation } from './materialStudio';

const spec=(page:SystemPage,part:number,index=0)=>getPartSpec(
    sheets.find(sheet=>sheet.page===page)!.assembly!.parts[part],{index,width:500})!;

it('카탈로그에 중량 열과 값이 모두 있을 때만 kg을 표기한다',()=>{
    expect(partSummary(spec(5,3))).toContain('판 두께 5.8 mm');
    expect(partSummary(spec(5,5))).not.toContain('kg');
    expect(partSummary(spec(9,5,1))).toContain('중량 5.5 kg');
    expect(partSummary(spec(9,2))).not.toContain('kg');
    expect(partSummary(spec(9,2,1))).toContain('중량 4.8 kg');
    for(const page of [5,9] as const) {
        for(const {part} of presentation(page,'deck')) {
            const summary=partSummary(spec(page,part));
            expect(summary).not.toMatch(/undefined|NaN|—|하중|인증/);
        }
    }
});

it('발주용 문구에는 선택한 부재의 중심 간격과 실제 길이를 별도로 넣는다',()=>{
    const ledger=spec(5,1);
    expect(describeSpec(ledger,false).metrics).toContain('중심 간격 1,829 mm');
    expect(describeSpec(spec(9,1),false).metrics).toContain('중심 간격 1,817 mm');
    const body=inquiryText('시스템동바리',[partSummary(ledger)]);
    expect(body).toContain('부재 길이 1,769 mm');
    expect(body).not.toContain('수직재');
});

it.each([5,9] as const)('%i쪽의 수직재·수평재 단독 도면은 길이와 외경 비율을 보존하고 삽입부를 제외한다',page=>{
    for(const part of [0,1]) spec(page,part).options.forEach((_,i)=>{
        const value=spec(page,part,i);
        const detail=catalogDetail(value)!;
        try {
            const {member,group}=detail;
            const size=member.start.distanceTo(member.end)*1000;
            expect(size).toBeCloseTo(Number((value.memberLength ?? value.row[1]).replace(',','')));
            const diameter=group.children[0].scale.x*2000;
            expect(diameter).toBeCloseTo(part===1 ? 42.7 : page===9 ? 48.6 : 60.5);
            const count=page===5 ? [2,2,1,1,1][i] : [8,4,2,1][i];
            expect(group.children).toHaveLength(part===0 ? 2+2*count : 11);
            expect(member.bounds.max.y).toBeGreaterThan(member.end.y);
        } finally {detail.dispose();}
    });
});

it.each([5,9] as const)('%i쪽의 연결판과 수평재가 같은 높이에서 만나고 투시 해제 시 재질을 복원한다',page=>{
    const rig=makeMaterialRig(page);
    try {
        const plates=rig.pieces.filter(p=>p.tint==='plate').flatMap(p=>p.matrices.map(m=>new Vector3().setFromMatrixPosition(m)));
        const bay=rig.members.filter(m=>!m.variant && m.part===1);
        expect(bay).toHaveLength(page===5 ? 12 : 8);
        for (const {start,end} of bay) {
            for(const p of [start,end]) expect(plates.some(v=>v.distanceTo(p)<1e-6)).toBe(true);
        }
        rig.highlight(1,rig.primary[1],true);
        expect(rig.pieces.some(p=>p.mesh.material.transparent)).toBe(true);
        expect(rig.pieces.filter(p=>p.tint==='pin').every(p=>!p.mesh.material.transparent)).toBe(true);
        rig.highlight(1,rig.primary[1]);
        expect(rig.pieces.every(p=>p.mesh.material.depthWrite && !p.mesh.material.transparent)).toBe(true);
    } finally {rig.dispose();}
});

it('단계별 조립의 부재 집합이 각각의 실제 표시 부재와 일치한다',()=>{
    expect(presentation(5,'deck').map(s=>s.name)).toEqual(['잭 베이스','수직재','커플링','수평재','대각재','U헤드','멍에재']);
    const rig=makeMaterialRig(9);
    try {
        for(const access of ['deck','hatch','stairs'] as const) {
            rig.isolate(undefined,access);
            const visible=new Set(rig.pieces.filter(p=>p.mesh.visible).map(p=>p.part));
            expect(new Set(presentation(9,access).map(s=>s.part))).toEqual(visible);
        }
    } finally {rig.dispose();}
});

it('받침과 커플링의 단독 보기에서 나사봉·전체 길이와 판 폭을 구분한다',()=>{
    for(const [value,mm,width] of [[spec(5,3),600,210],[spec(5,4),120,60.5],[spec(5,5),600,140]] as const) {
        const detail=catalogDetail(value)!;
        const {start,end,bounds}=detail.member;
        expect((end.y-start.y)*1000).toBeCloseTo(mm);
        expect(bounds.getSize(new Vector3()).x*1000).toBeCloseTo(width);
        detail.dispose();
    }
    expect(spec(9,5).diameter).toBe(34);
    expect(spec(9,5,1).diameter).toBe(42.7);
});
