// Plain text exercise sheets only, without government marks, ID numbers or portrait.
export function demoDocument(kind: 'receipt' | 'worker' | 'bank', suffix: string, transaction?: {merchant:string; amount:number; note:string; date?:string; cancelled?:boolean}) {
  const canvas = document.createElement('canvas');
  const receipt = kind === 'receipt';
  canvas.width = 980;
  canvas.height = receipt ? 774 : 596;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('가상 자료를 만들지 못했습니다.');
  const color = receipt ? '#006457' : '#254680';
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, canvas.width, 112);
  ctx.fillStyle = '#fff';
  ctx.font = 'bold 43px "Malgun Gothic", sans-serif';
  ctx.fillText(receipt ? (transaction?.merchant||'가상한식당')+'  ·  영수증' : kind === 'worker' ? '신분증  ·  작업자 인적 사항' : '통장 사본  ·  가상은행', 52, 72);
  ctx.font = 'bold 29px "Malgun Gothic", sans-serif';
  ctx.fillText('연습용 가상 자료', 700, 69);
  const date = transaction?.date || new Date(Date.now() + 9 * 3600000).toISOString().slice(0, 10);
  const name = '가상연습인';
  const amount=(transaction?.amount||12000).toLocaleString('ko-KR')+' 원';
  const rows = transaction ? [
    ['거래 일자', date], ['거래 내역', transaction.note], ['합계 금액', amount], ['현금 결제', amount],
    ['거래 상태',transaction.cancelled?'전액 취소 · 환불 완료':'정상 승인'],
  ] : receipt ? [
    ['거래 일자', date], ['메뉴', '점심 백반  1인분'], ['합계 금액', '12,000 원'], ['현금 결제', '12,000 원'], ['거래 상태', '정상 승인'],
  ] : kind === 'worker' ? [
    ['성명', name], ['주소', '가상시 가상구 연습로 10'], ['본인 연락처', '010-0000-' + suffix],
  ] : [
    ['은행', '가상은행'], ['예금주', name], ['계좌번호', '000-1000-' + suffix],
  ];
  rows.forEach(([label, value], index) => {
    const y = 201 + index * 98;
    ctx.fillStyle = '#4b6174';
    ctx.font = '33px "Malgun Gothic", sans-serif';
    ctx.fillText(label, 52, y);
    ctx.fillStyle = '#102032';
    ctx.font = 'bold 38px "Malgun Gothic", sans-serif';
    ctx.fillText(value, 388, y);
    ctx.fillStyle = '#dae2e7';
    ctx.fillRect(52, y + 34, 876, 2);
  });
  ctx.font = '28px "Malgun Gothic", sans-serif';
  ctx.fillStyle = color;
  ctx.fillText('청연 ERP 연습용  # ' + suffix + '     ·     실제 증빙으로 사용할 수 없습니다.', 52, canvas.height - 55);
  return { contentType: 'image/png', base64: canvas.toDataURL('image/png').split(',')[1] };
}
