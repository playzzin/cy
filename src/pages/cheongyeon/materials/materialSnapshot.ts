// Composite the same projected measurement paths as the SVG. No preserved
// WebGL drawing buffer, external images or DOM rasterisation are required.
export function snapshot(canvas:HTMLCanvasElement, overlay:SVGSVGElement|null,title:string,subtitle:string) {
    const output=document.createElement('canvas');
    const width=canvas.clientWidth, height=canvas.clientHeight;
    const scale=Math.max(2,canvas.width/width);
    const header=64, footer=40;
    output.width=Math.round(width*scale);
    output.height=Math.round((height+header+footer)*scale);
    const ctx=output.getContext('2d');
    if(!ctx) throw new Error('2D canvas unavailable');
    ctx.scale(scale,scale);
    ctx.fillStyle='#0a2136';
    ctx.fillRect(0,0,width,height+header+footer);
    ctx.fillStyle='#a6f5e2';
    ctx.font='bold 14px sans-serif';
    ctx.fillText('청연ENG  /  '+title,12,23,width-24);
    ctx.fillStyle='#d6e7f5';
    ctx.font='12px sans-serif';
    ctx.fillText(subtitle,12,46,width-24);
    ctx.fillText('부재 식별용 예시 · 실제 축척 및 시공도와 다름',12,height+header+24,width-24);
    ctx.translate(0,header);
    const bg=ctx.createRadialGradient(width/2,height/2,0,width/2,height/2,Math.max(width,height)*.7);
    bg.addColorStop(0,'#164a5a');
    bg.addColorStop(1,'#0b2338');
    ctx.fillStyle=bg;
    ctx.fillRect(0,0,width,height);
    ctx.drawImage(canvas,0,0,width,height);
    ctx.textAlign='center';
    ctx.font='bold 12px sans-serif';
    for(const group of Array.from(overlay?.children ?? [])) {
        const [line,box,label]=Array.from(group.children);
        const x=Number(box.getAttribute('x')), y=Number(box.getAttribute('y'));
        const w=Number(box.getAttribute('width'));
        ctx.strokeStyle='#9beee4';
        ctx.stroke(new Path2D(line.getAttribute('d') ?? ''));
        ctx.fillStyle='#062337';
        ctx.fillRect(x,y,w,22);
        ctx.strokeRect(x,y,w,22);
        ctx.fillStyle='#e0fff9';
        ctx.fillText(label.textContent ?? '',x+w/2,y+15,w-6);
    }
    return new Promise<Blob>((resolve,reject)=>output.toBlob(blob=>blob ? resolve(blob) : reject(new Error('PNG')),'image/png'));
}
