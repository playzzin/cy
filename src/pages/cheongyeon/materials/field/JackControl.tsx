import React, { useRef } from 'react';
import { Minus, Plus } from 'lucide-react';
import { clamp } from './model';
import { Chapter, turns } from './installation';

type Props = {
    work: Chapter;
    turn: (height: number, animate?: boolean, relative?: boolean) => void;
};

// This dial and the 3D handwheel control the same normalized chapter, including in reverse.
export function JackControl({work,turn}:Props){
    const upper=work.kind==='upper';
    const current=upper?work.upper:work.lower;
    const name=upper?'상부 U헤드':'하부 잭';
    const aligned=work.reverse?current===0:current===1;
    const angle=useRef(0);
    const position=useRef(current);
    const pointerAngle=(e:React.PointerEvent<HTMLDivElement>)=>{
        const box=e.currentTarget.getBoundingClientRect();
        return Math.atan2(e.clientY-box.top-box.height/2,e.clientX-box.left-box.width/2);
    };
    const rotate=(direction:number)=>turn(direction/turns,true,true);
    const label=aligned?'기준선 일치':work.reverse?'낮춰서 맞추기':'높여서 맞추기';
    return <div className="cyf-jack" data-aligned={aligned}>
        <div className="cyf-gauge">
            <strong>{name} · {work.access==='stairs'?8:4}곳 연동</strong>
            <span>{label}</span>
            <div><i style={{transform:'scaleX('+(work.reverse?1-current:current)+')'}}/></div>
        </div>
        <button type="button" disabled={!current} aria-label={name+' 낮추기'} onClick={()=>rotate(-1)}><Minus/></button>
        <div className="cyf-dial" role="slider" tabIndex={0} aria-label={name+' 손잡이 회전'}
            aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(current*100)}
            aria-valuetext={label+' · '+Math.round(current*100)+'%'}
            onPointerDown={e=>{
                if(!e.isPrimary)return;
                e.currentTarget.setPointerCapture(e.pointerId);
                angle.current=pointerAngle(e);
                position.current=current;
            }}
            onPointerMove={e=>{
                if(!e.currentTarget.hasPointerCapture(e.pointerId))return;
                const next=pointerAngle(e),delta=next-angle.current;
                position.current=clamp(position.current+Math.atan2(Math.sin(delta),Math.cos(delta))/(turns*2*Math.PI));
                angle.current=next;
                turn(position.current);
            }}
            onKeyDown={e=>{
                if(['ArrowDown','ArrowLeft'].includes(e.key))rotate(-1);
                else if(['ArrowUp','ArrowRight'].includes(e.key))rotate(1);
                else if(e.key==='Home'||e.key==='End')turn(e.key==='Home'?0:1,true);
                else return;
                e.preventDefault();
            }}>
            <i style={{transform:'rotate('+current*turns*360+'deg)'}}/>
        </div>
        <button type="button" disabled={current===1} aria-label={name+' 높이기'} onClick={()=>rotate(1)}><Plus/></button>
    </div>;
}
