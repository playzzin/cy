import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import SmartField from './SmartField';
import { fieldRenderer } from './renderer';

jest.mock('../../showcase/content',()=>({useMotionPlan:()=>({speed:1,auto:false})}));
jest.mock('./renderer',()=>({fieldRenderer:jest.fn()}));

const media=window.matchMedia;
beforeEach(()=>{
    window.matchMedia=jest.fn().mockReturnValue({matches:true});
    (fieldRenderer as jest.Mock).mockImplementation((canvas,state)=>({
        set:(next:typeof state)=>{state=next;},current:()=>state.progress,dispose:jest.fn(),
    }));
});
afterEach(()=>{window.matchMedia=media; jest.clearAllMocks();});

const button=(name:string)=>screen.getByRole('button',{name});
const select=(i:number)=>fireEvent.change(screen.getByLabelText('단계 선택'),{target:{value:String(i)}});
const dial=(name:string)=>screen.getByRole('slider',{name:name+' 손잡이 회전'});

test('설치 체험은 업무 메뉴 없이 시작하고 자재를 확인한 뒤 조절 중이던 단계로 복귀한다',async()=>{
    const {container}=render(<SmartField page={5} access="deck" classic={jest.fn()}/>);
    await screen.findByLabelText('카메라 초기화');
    expect(container).not.toHaveTextContent(/프로젝트|ERP/);
    select(1);
    fireEvent.click(button('하부 잭 높이기'));
    expect(dial('하부 잭')).toHaveAttribute('aria-valuenow','25');
    fireEvent.click(button('자재'));
    expect(screen.getByLabelText('체험관 부재 선택')).toHaveValue('5');
    fireEvent.click(button('도구 패널 닫기'));
    expect(dial('하부 잭')).toHaveAttribute('aria-valuenow','25');
    select(7);
    fireEvent.keyDown(dial('상부 U헤드'),{key:'End'});
    expect(dial('상부 U헤드')).toHaveAttribute('aria-valuenow','100');
    fireEvent.click(button('해체'));
    select(1);
    fireEvent.keyDown(dial('상부 U헤드'),{key:'ArrowDown'});
    expect(dial('상부 U헤드')).toHaveAttribute('aria-valuenow','75');
});

test('09쪽에서 선택한 해치를 직접 열고 닫아도 나머지 조립 단계가 되감기지 않는다',async()=>{
    render(<SmartField page={9} access="hatch" classic={jest.fn()}/>);
    await screen.findByLabelText('카메라 초기화');
    expect(screen.getByLabelText('체험 자재 선택')).toHaveValue('hatch');
    const {place}=(fieldRenderer as jest.Mock).mock.calls[0][2];
    select(9);
    act(()=>place());
    expect(button('덮개 닫기')).toBeInTheDocument();
    act(()=>place());
    expect(screen.getByLabelText('단계 선택')).toHaveValue('9');
    expect(button('해치 열기')).toBeInTheDocument();
    fireEvent.click(button('해체'));
    act(()=>place());
    expect(button('덮개 열기')).toBeInTheDocument();
    act(()=>place());
    expect(button('해치 닫기')).toBeInTheDocument();
    fireEvent.click(button('워킹타워'));
    expect(screen.getByLabelText('체험 자재 선택')).toHaveValue('stairs');
    select(7);
    expect(screen.getByText('하부 잭 · 8곳 연동')).toBeInTheDocument();
});
