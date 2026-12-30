import * as T from 'three';
import { bay } from './bay';
import { chapters, sceneAt } from './installation';
import { fitDrag, fittingOrder, fittingStep } from './fitting';
import { makeMaterialRig } from '../materialRig';

test.each([5,9] as const)('%s쪽 양 끝 체결은 부재를 맞춘 후에만 가능하며 해체할 때는 정확히 반대 순서다',page=>{
    const rig=makeMaterialRig(page);
    const members=rig.members.filter(m=>!m.variant||m.variant==='deck');
    const steps=chapters(page);
    const counts={member:0,wedge:0,pin:0};
    steps.forEach(([part],i)=>{
        const {actions,total}=fittingOrder(members,page,part);
        const fastener=part===2?'pin':part===1||(page===9&&part===4)?'wedge':null;
        expect(total).toBeGreaterThan(0);
        for(let j=1;j<=total;j++){
            const group=actions.filter(a=>a.number===j);
            expect(group.map(a=>[a.kind,a.end])).toEqual(fastener?
                [['member',-1],[fastener,0],[fastener,1]]:[['member',-1]]);
            expect(group.every(a=>a.owner===group[0].owner)).toBe(true);
        }
        const reverse=sceneAt(page,steps.length-1-i,true);
        actions.forEach((step,j)=>{
            counts[step.kind]++;
            const undo=fittingStep(members,reverse,actions.length-j-1);
            expect(undo.action).toEqual(step);
            expect(undo.completed).toHaveLength(j);
        });
    });
    expect(counts).toEqual(page===5?{member:32,wedge:24,pin:4}:{member:28,wedge:32,pin:4});
    rig.dispose();
});

test.each([5,9] as const)('%s쪽 모든 조작에서 실제 부재를 잡고, 종료 후 자동 재생의 인스턴스와 좌표가 복원된다',page=>{
    const parent=new T.Group(),scene=bay(parent,page);
    const steps=chapters(page);
    const sample=()=>{
        const values:number[]=[];
        scene.root.traverseVisible(obj=>{
            if(obj instanceof T.InstancedMesh&&obj.userData.system===page)
                values.push(obj.count,...obj.instanceMatrix.array);
        });
        return new Float32Array(values);
    };
    scene.update(sceneAt(page,steps.length));
    const original=sample(),size=scene.root.children.length;
    for(const reverse of [false,true]){
        for(let chapter=0;chapter<steps.length;chapter++){
            const work=sceneAt(page,chapter,reverse);
            scene.update(work,0);
            const count=scene.direct!.hint.count;
            for(let i=0;i<count;i++){
                scene.update(work,i);
                const item=scene.direct!;
                expect(item.held.children.length).toBeGreaterThan(0);
                expect(item.from.distanceTo(item.to)).toBeGreaterThan(0);
                expect(item.held.position.equals(item.start)).toBe(true);
                expect((reverse?item.start:item.goal).lengthSq()).toBe(0);
                expect(scene.root.children).toHaveLength(size+2);
            }
        }
    }
    scene.update(sceneAt(page,steps.length));
    expect(scene.direct).toBeUndefined();
    expect(scene.root.children).toHaveLength(size);
    expect(sample()).toEqual(original);
    scene.dispose();
});

test.each([false,true])('단순 탭·반대 방향·빗나간 드래그는 체결되지 않는다 (터치 %s)',touch=>{
    const a=new T.Vector2(25,10),b=new T.Vector2(25,95);
    const drag=(x:number,y:number,pin=true)=>fitDrag(a,b,new T.Vector2(x,y),pin,touch);
    for(const pin of [true,false]){
        expect(drag(0,0,pin).close).toBe(false);
        expect(drag(0,-85,pin).close).toBe(false);
        expect(drag(65,85,pin).close).toBe(false);
        expect(drag(0,35,pin).close).toBe(false);
        expect(drag(3,83,pin).close).toBe(true);
    }
    expect(drag(22,40).offset.x).toBe(0);
    expect(drag(22,40,false).offset.x).toBe(22);
    expect(fitDrag(a,a,new T.Vector2(0,5),true,touch).close).toBe(false);
});
