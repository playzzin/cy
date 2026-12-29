import { PDFDocument } from 'pdf-lib';

// Rasterise Hangul with the site's own font. No remote typeface or network upload.
export async function selectionPdf(label:string, items:string[], image?:Blob) {
    const pdf=await PDFDocument.create();
    const canvas=document.createElement('canvas');
    canvas.width=1240; canvas.height=1754;
    const ctx=canvas.getContext('2d')!;
    const bitmap=image && await createImageBitmap(image);
    try {
        for(let i=0;i<items.length;i+=7){
            ctx.fillStyle='#ffffff';ctx.fillRect(0,0,1240,1754);
            ctx.fillStyle='#00766d';ctx.font='bold 30px sans-serif'; ctx.fillText('청연 ENG    /    MATERIALS',70,96);
            ctx.fillStyle='#122e46';ctx.font='bold 50px sans-serif';ctx.fillText(label+' · 선택 규격',70,180);
            if(bitmap){
                const ratio=Math.min(1100/bitmap.width,465/bitmap.height);
                ctx.drawImage(bitmap,(1240-bitmap.width*ratio)/2,215,bitmap.width*ratio,bitmap.height*ratio);
            }
            ctx.font='26px sans-serif';
            ctx.fillText(bitmap?'현재 뷰어 참고 이미지 · 아래 목록의 조립 결과가 아닙니다.':'카탈로그 선택 목록',70,727);
            items.slice(i,i+7).forEach((line,j)=>{
                const [name,description]=line.split(' | ');
                ctx.fillStyle='#eff6f7';ctx.fillRect(70,760+j*116,1100,106);
                ctx.fillStyle='#074e52';ctx.font='bold 30px sans-serif';ctx.fillText((i+j+1)+'. '+name,95,803+j*116);
                ctx.font='26px sans-serif';ctx.fillText(description||'',95,845+j*116,1040);
            });
            ctx.fillText('수량·하중·현장 적용 조건은 별도 확인     /     '+(i/7+1)+' of '+Math.ceil(items.length/7),70,1660);
            const jpg=await pdf.embedJpg(canvas.toDataURL('image/jpeg',.94));
            pdf.addPage([620,877]).drawImage(jpg,{x:0,y:0,width:620,height:877});
        }
        return new Blob([new Uint8Array(await pdf.save())],{type:'application/pdf'});
    } finally { bitmap?.close(); }
}
