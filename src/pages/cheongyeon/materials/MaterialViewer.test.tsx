import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import '@testing-library/jest-dom';
import { MaterialViewer } from './MaterialViewer';
import { createMaterialScene } from './materialScene';

jest.mock('./materialScene',()=>({createMaterialScene:jest.fn()}));

const {IntersectionObserver:observer,WebGL2RenderingContext:webgl}=window;
beforeEach(()=>{
    Object.defineProperty(navigator,'hardwareConcurrency',{configurable:true,value:8});
    window.WebGL2RenderingContext=jest.fn() as unknown as typeof WebGL2RenderingContext;
    window.IntersectionObserver=jest.fn(notify=>({
        observe:()=>notify([{isIntersecting:true}]),disconnect:jest.fn(),unobserve:jest.fn(),
    })) as unknown as typeof IntersectionObserver;
});
afterEach(()=>{
    window.IntersectionObserver=observer;
    window.WebGL2RenderingContext=webgl;
    Reflect.deleteProperty(navigator,'hardwareConcurrency');
    jest.clearAllMocks();
});

it.each([5,9] as const)('%i쪽 전체화면과 도구 전환 중 캔버스와 분해 상태를 유지한다',async page=>{
    const api={setView:jest.fn(),dispose:jest.fn()};
    (createMaterialScene as jest.Mock).mockReturnValue(api);
    const pick=jest.fn(),access=jest.fn();
    const {unmount}=render(<><button>카탈로그</button>
        <MaterialViewer page={page} onPick={pick} onAccess={page===9 ? access : undefined} fallback={null}/>
    </>);
    const trigger=await screen.findByRole('button',{name:'전체화면'});
    const canvas=screen.getByRole('img');
    const other=screen.getByText('카탈로그');
    fireEvent.change(screen.getByRole('slider'),{target:{value:'37'}});
    fireEvent.click(trigger);
    expect(screen.getByRole('dialog')).toHaveAttribute('aria-modal','true');
    expect(api.setView).toHaveBeenLastCalledWith(expect.objectContaining({mode:37,fullscreen:true}));
    expect(other).toHaveAttribute('inert');
    fireEvent.change(screen.getByLabelText('부재 선택'),{target:{value:'1'}});
    expect(pick).toHaveBeenCalledWith(1);
    const chooser=screen.queryByLabelText('승강 방식');
    if (chooser) fireEvent.change(chooser,{target:{value:'6'}});
    expect(access.mock.calls).toEqual(page===9 ? [[6]] : []);
    fireEvent.click(screen.getByLabelText('조작 도구 숨기기'));
    expect(screen.getByRole('dialog')).toHaveAttribute('data-clean','true');
    fireEvent.click(screen.getByLabelText('조작 도구 보기'));
    fireEvent.keyDown(document,{key:'Escape'});
    expect(trigger).toHaveFocus();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(other).not.toHaveAttribute('inert');
    expect(screen.getByRole('img')).toBe(canvas);
    expect(screen.getByRole('slider')).toHaveValue('37');
    expect(api.setView).toHaveBeenLastCalledWith(expect.objectContaining({mode:37,fullscreen:false}));
    expect(api.dispose).not.toHaveBeenCalled();
    fireEvent.click(trigger);
    unmount();
    expect(api.dispose).toHaveBeenCalledTimes(1);
    expect(other).not.toHaveAttribute('inert');
});

it('브라우저에서 전체화면을 종료해도 조립 단계와 기존 비활성 영역을 보존한다',async()=>{
    const api={setView:jest.fn(),dispose:jest.fn()};
    (createMaterialScene as jest.Mock).mockReturnValue(api);
    render(<><div>배경</div><MaterialViewer page={9} onPick={jest.fn()} fallback={null}/></>);
    const other=screen.getByText('배경');
    other.setAttribute('inert','');
    fireEvent.click(await screen.findByText('단계 조립'));
    fireEvent.click(screen.getByLabelText('다음 단계'));
    fireEvent.click(screen.getByLabelText('전체화면'));
    act(()=>{document.dispatchEvent(new Event('fullscreenchange'));});
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('2 / 6');
    expect(other).toHaveAttribute('inert');
});

it('덮개 전환을 렌더러에 전달하고 워킹타워로 전환하면 계단 전체 구조로 복귀한다',async()=>{
    const api={setView:jest.fn(),dispose:jest.fn()};
    (createMaterialScene as jest.Mock).mockReturnValue(api);
    const common={page:9 as const,onPick:jest.fn(),fallback:null};
    const {rerender}=render(<MaterialViewer {...common} active={6} access="hatch" />);
    fireEvent.click(await screen.findByRole('button',{name:'해치 닫기'}));
    expect(api.setView).toHaveBeenLastCalledWith(expect.objectContaining({hatchOpen:false,access:'hatch'}));
    fireEvent.click(screen.getByRole('button',{name:'부재만 보기'}));
    fireEvent.click(screen.getByRole('button',{name:'해치 열기'}));
    expect(api.setView).toHaveBeenLastCalledWith(expect.objectContaining({hatchOpen:true,solo:true}));
    rerender(<MaterialViewer {...common} active={8} access="stairs" assemblyRequest={1} />);
    expect(screen.queryByRole('button',{name:'해치 닫기'})).not.toBeInTheDocument();
    expect(api.setView).toHaveBeenLastCalledWith(expect.objectContaining({mode:'assembled',solo:false,access:'stairs'}));
});

it.each([5,9] as const)('%i쪽 분해 정도와 조립 상태가 일치하고 단독·복귀·그림 보기에서 초기화한다',async page=>{
    const api={setView:jest.fn(),reset:jest.fn(),replay:jest.fn(),dispose:jest.fn(),turn:jest.fn(),magnify:jest.fn()};
    (createMaterialScene as jest.Mock).mockReturnValue(api);
    render(<MaterialViewer page={page} active={3} onPick={jest.fn()} fallback={<div>조립도</div>} />);
    const slider=await screen.findByRole('slider',{name:'분해 정도'});
    const press=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
    const expectMode=(mode:string|number,solo=false)=>expect(api.setView).toHaveBeenLastCalledWith(
        expect.objectContaining({mode,solo,part:3,spinning:false}));
    expectMode('assembled');
    expect(slider).toHaveValue('0');
    press('자동 회전 시작');
    for (const percent of [1,37,50,99,100,0,42]) {
        fireEvent.change(slider,{target:{value:String(percent)}});
        expectMode(percent);
        expect(slider).toHaveAttribute('aria-valuetext',percent+'%');
        expect(screen.getByRole('button',{name:'분해'})).toHaveAttribute('aria-pressed',String(percent===100));
    }
    press('재조립');
    expectMode('assembled');
    expect(slider).toHaveValue('0');
    press('분해');
    expectMode('expanded');
    expect(slider).toHaveValue('100');
    press('부재만 보기');
    expectMode('assembled',true);
    expect(slider).toBeDisabled();
    press('전체 보기');
    expect(slider).toBeEnabled();
    press('결합부 확대');
    expectMode('joint');
    fireEvent.change(slider,{target:{value:'78'}});
    expectMode(78);
    press('기본 시점으로 복귀');
    expectMode('assembled');
    expect(api.reset).toHaveBeenCalledTimes(1);
    press('그림 보기');
    expect(screen.queryByRole('slider')).not.toBeInTheDocument();
    expect(screen.getByText('조립도')).toBeVisible();
    expect(api.dispose).toHaveBeenCalledTimes(1);
});

it.each([5,9] as const)('%i쪽에서 시점, 투시, 단계 조립과 부재 표시를 독립적으로 조작한다',async page=>{
    const api={setView:jest.fn(),preset:jest.fn(),reset:jest.fn(),dispose:jest.fn()};
    (createMaterialScene as jest.Mock).mockReturnValue(api);
    render(<MaterialViewer page={page} active={1} onPick={jest.fn()} fallback={null}/>);
    const press=(name:string)=>fireEvent.click(screen.getByRole('button',{name}));
    const state=(expected:object)=>expect(api.setView).toHaveBeenLastCalledWith(expect.objectContaining(expected));
    fireEvent.click(await screen.findByRole('button',{name:'자동 회전 시작'}));
    press('정면');
    expect(api.preset).toHaveBeenCalledWith('front');
    state({spinning:false});
    press('결합부 확대');
    press('투시 보기');
    state({mode:'joint',xray:true});
    press('조립');
    state({mode:'assembled',xray:false});
    press('부재 표시');
    fireEvent.click(screen.getByRole('checkbox',{name:page===9?'대각가새':'대각재'}));
    state({hidden:[2]});
    press('단계 조립');
    state({stage:5,spinning:false});
    press('단계 일시정지');
    press('다음 단계');
    state({stage:0});
    press('이전 단계');
    state({stage:5});
    press('단계 종료');
    state({stage:undefined,hidden:[]});
});
