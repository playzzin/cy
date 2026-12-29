import { OrthographicCamera, Vector3 } from 'three';
import { ledgers, sheets, widths } from './catalog';
import { makeMaterialRig, type SystemPage } from './materialRig';
import { detailScale, measurementLayout } from './materialMeasurements';
import { getPartSpec } from './partSpecs';

const parts=(system:SystemPage)=>sheets.find(s=>s.page===system)!.assembly!.parts;
const spec=(system:SystemPage,part:number,index=0,width=500)=>getPartSpec(parts(system)[part],{index,width})!;
const texts=(system:SystemPage,part:number,index=0,solo=false)=>spec(system,part,index).dimensions(solo).map(d=>d.text);

it('규격표에서 모델에 맞는 중심 간격, 길이, 폭과 지름을 가져온다',()=>{
    ledgers.forEach(([,length,shoring,scaffold],index)=>{
        for(const [page,part,span] of [[5,1,shoring],[9,1,scaffold],[9,4,scaffold]] as const) {
            expect(texts(page,part,index)).toEqual(['중심 간격 '+span+' mm','Ø42.7 mm']);
            expect(texts(page,part,index,true)).toEqual(['길이 '+length+' mm','Ø42.7 mm']);
        }
    });
    expect(texts(5,0)).toContain('Ø60.5 mm');
    expect(texts(9,0)).toContain('Ø48.6 mm');
    expect(texts(5,2)).toEqual(['길이 2,139 mm','적용 폭 1,512 mm']);
    expect(texts(9,2)).toEqual(['길이 2,629 mm','적용 폭 1,817 mm']);
    expect(texts(5,3)).toEqual(['나사봉 600 mm','상부 폭 210 mm','Ø43 mm']);
    expect(texts(5,4)).toEqual(['길이 120 mm','Ø60.5 mm']);
    expect(texts(5,5)).toEqual(['나사봉 600 mm','판 폭 140 mm','Ø43 mm']);
    expect(texts(9,5,0)).toEqual(['나사봉 600 mm','Ø34.0 mm']);
    expect(texts(9,5,1)).toEqual(['나사봉 600 mm','Ø42.7 mm']);
    expect(spec(5,6).options.map((_,i)=>texts(5,6,i)[0])).toEqual(
        ['4,000','3,000','2,500','2,000','1,500','1,000'].map(s=>'길이 '+s+' mm'));
    expect(texts(9,6)).toEqual(['길이 1,817 mm','폭 500 mm']);
    expect(texts(9,7)).toEqual(['길이 1,700 mm','폭 400 mm']);
    expect(texts(9,8,0)).toEqual(['경사 길이 2,637 mm','폭 500 mm']);
    expect(texts(9,8,1)).toEqual(['경사 길이 2,637 mm','폭 400 mm']);
});

it('발판 15개 조합에서 단독 발판만 비율을 조정하고 조립도는 원래 비율을 유지한다',()=>{
    for(const [index,[,,,length]] of ledgers.slice(0,5).entries()) for(const width of widths) {
        const board=spec(9,3,index,width);
        expect(board.dimensions(true).map(d=>d.text)).toEqual(['길이 '+length+' mm','폭 '+width+' mm']);
        expect(detailScale(board,true,new Vector3()).toArray()).toEqual([Number(length.replace(',',''))/1817,1,width/500]);
        expect(detailScale(board,false,new Vector3()).toArray()).toEqual([1,1,1]);
    }
});

it.each([5,9] as const)('%i쪽 모든 부재의 치수선은 회전·부분 분해 중에도 화면 안에 서로 겹치지 않게 배치한다',page=>{
    const rig=makeMaterialRig(page);
    try {
        for (const member of rig.primary) {
            const part=spec(page,member.part);
            for (const [width,height,angle] of [[240,270,0],[310,300,Math.PI/2],[580,410,2.7]]) {
                const camera=new OrthographicCamera(-2,2,2,-2,.05,40);
                camera.position.setFromSphericalCoords(9,1.2,angle);
                camera.lookAt(0,1.2,0);
                camera.updateMatrixWorld();
                const labels=measurementLayout(member,part.dimensions(false),camera,new Vector3(1,1,1),member.offset.clone().multiplyScalar(.45),width,height);
                expect(labels.length).toBeGreaterThan(0);
                labels.forEach(({x,y,box,path,text},i)=>{
                    expect(text).toMatch(/\d mm$/);
                    expect(path).not.toMatch(/NaN|Infinity/);
                    expect(x-box/2>=0 && x+box/2<=width && y>=11 && y<=height-11).toBe(true);
                    for (const p of labels.slice(0,i)) expect(Math.abs(x-p.x)>=(box+p.box)/2 || Math.abs(y-p.y)>=22).toBe(true);
                });
            }
        }
    } finally { rig.dispose(); }
});
