import * as T from 'three';
import { assembly, Building, buildings, FieldState, layout, stairPosition, storey } from './model';
import { kit } from './yard';
import { structure, detail } from './structure';
import { navigation } from './navigation';
import { sheets } from '../catalog';

function state(type:Building):FieldState{
    return {type,time:1,quality:0,view:'전체',level:1,system:9,part:0,lid:false,xray:false,
        progress:4,playing:false,travel:0,reset:0,opacity:1};
}

test('공정 이동과 역방향 탐색에서 조립 상태를 복원한다',()=>{
    expect(assembly(0)).toEqual({shoring:0,scaffold:0});
    expect(assembly(2)).toEqual({shoring:1,scaffold:0});
    expect(assembly(5.99)).toEqual(assembly(0));
    expect(assembly(4.2)).toEqual({shoring:1,scaffold:1});
    expect(assembly(5.35).shoring).toBeLessThan(1);
    expect(assembly(5.35).scaffold).toBeGreaterThan(0);
});

test('계단 경로가 각 계단참에서 이어지고 위아래 경계를 넘지 않는다',()=>{
    for(const t of [.25,.5,.75]){
        const a=stairPosition(t-.0001,6),b=stairPosition(t,6);
        expect(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z,a.angle-b.angle)).toBeLessThan(.01);
    }
    expect(stairPosition(-1,6)).toEqual(stairPosition(0,6));
    expect(stairPosition(2,6).y-stairPosition(0,6).y).toBeCloseTo(2*storey);
});

test.each(Object.keys(buildings) as Building[])('%s 골조에 동바리와 비계를 별도로 표시하고 층을 분리한다',type=>{
    const assets=kit(),root=new T.Group();
    jest.spyOn(assets,'sign').mockImplementation(()=>{});
    const apply=structure(root,type,assets);
    const read=(s:FieldState,p:number,cut=false)=>{
        apply(s,p,cut,1);root.updateMatrixWorld();
        const parts=new Set<string>();
        root.traverseVisible(o=>{
            if(o instanceof T.InstancedMesh){
                for(const part of o.userData.parts)parts.add(o.userData.system+'-'+part);
            }
        });
        return [...parts].sort();
    };
    const s=state(type);
    expect(read(s,.5)).toHaveLength(0);
    const complete=read(s,4);
    for(const page of [5,9]){
        const names=sheets.find(x=>x.page===page)!.assembly!.parts;
        names.forEach((_,i)=>expect(complete).toContain(page+'-'+i));
    }
    const level=layout(type).levels;
    const cut=read({...s,view:'단면',level},4,true);
    expect(cut).toEqual(complete.filter(v=>v.startsWith('5-')));
    expect(root.children.filter(f=>f.visible).map(f=>f.position.y)).toEqual([(level-1)*storey]);
    expect(read(s,5.99)).toHaveLength(0);
    expect(read(s,4)).toEqual(complete);
    assets.dispose(root);
});

test.each([5,9] as const)('%s쪽 모든 단품과 결합부에 유효한 카탈로그 도형과 시점이 있다',page=>{
    const root=new T.Group();
    const names=sheets.find(x=>x.page===page)!.assembly!.parts;
    names.forEach((_,i)=>{
        for(const connection of [false,true]){
            const model=detail(root,page,i,connection);
            model.update(1);
            expect(model.distance).toBeGreaterThan(0);
            const box=new T.Box3().setFromObject(root);
            expect(box.isEmpty()).toBe(false);
            expect(Number.isFinite(box.max.y)).toBe(true);
            model.dispose();
            expect(root.children).toHaveLength(0);
        }
    });
});

test('발판 조이스틱과 드론 키 이동을 멈추고 공정 일시정지 시 카메라 방향을 유지한다',()=>{
    const canvas=document.createElement('canvas'),draw=jest.fn();
    const api=navigation(canvas,draw,jest.fn(),jest.fn());
    const camera=new T.PerspectiveCamera(),s=state('apartment');
    const tick=()=>api.place(camera,s,4.4,.2,0);
    s.playing=true;tick();
    const orientation=camera.quaternion.clone();
    s.playing=false;tick();
    expect(camera.quaternion.angleTo(orientation)).toBeCloseTo(0);
    s.view='발판';tick();api.joystick(0,1);tick();
    expect(api.travel()).toBeGreaterThan(0);
    api.stop();expect(tick()).toBe(false);
    api.walk(9);expect(api.travel()).toBe(1);
    s.view='드론';tick();
    const z=camera.position.z;
    canvas.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW'}));tick();
    expect(camera.position.z).toBeLessThan(z);
    window.dispatchEvent(new Event('blur'));expect(tick()).toBe(false);
    api.dispose();draw.mockClear();
    canvas.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW'}));
    expect(draw).not.toHaveBeenCalled();
});
