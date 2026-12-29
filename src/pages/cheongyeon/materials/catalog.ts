// 청연ENG 가설자재 카탈로그. Preserve the printed precision, model identifiers and separate measurement bases.
import { EXCEL_MATERIAL_CATALOG } from '../../../constants/materialCatalog';

export const pdfUrl = '/company-materials/cheongyeon-eng.pdf';
export const figure = (key: string) => '/company-materials/' + key + '.webp';
// The ruler uses the assembled model from above. Use the matching oblique
// illustration when enlarged so the upturned lid and hinge are visible.
export const hatchFigure = {
    plan: '13-hatch-top', open: '13-hatch-open', label: '세로 개방 구조 예시 · AI 생성 이미지',
    notice: '청연 보유품의 덮개 크기, 개방 각도와 걸쇠 형상은 미확인입니다.',
    source: 'https://www.myungjin.kr/bbs/content.php?co_id=03_01',
};

export const chapters = [
    { name: '크기 비교', start: 3, image: '4-1' },
    { name: '시스템동바리', start: 5, image: '5-1' },
    { name: '시스템비계', start: 9, image: '9-1' },
    { name: '동바리와 비계 비교', start: 15, image: '6-6' },
    { name: '서포트', start: 16, image: '17-6' },
    { name: '강관 및 부속자재', start: 18, image: '18-6' },
    { name: 'B/T 틀비계', start: 20, image: '21-5' },
    { name: '안전시설재', start: 22, image: '22-5' },
    { name: '참고 자료', start: 24, image: '19-1' },
    { name: '상부 지지와 승강', start: 25, image: '25-beam' },
];

export interface Spec {
    name: string;
    headers: string[];
    rows: string[][];
    pictures: string[];
    note?: string;
    detail?: string;
    caption?: string;
    layout?: 'upright' | 'length' | 'gallery' | 'platform' | 'ledger';
}
export interface Sheet {
    page: number;
    title: string;
    intro: string;
    blocks: Spec[];
    caution?: string;
    assembly?: { image: string; parts: [string, string, number, number, number][] };
}

export const lengths: [string, string, number, number][] = [
    ['단관 파이프', 'Ø48.6', 6000, 18], ['비계 트러스', 'TR-5451', 5451, 11],
    ['슈퍼 서포트', 'SV-5', 4900, 16], ['비계 수직재', 'PB-38', 3800, 10],
    ['잭 서포트', '3,300~3,600', 3600, 17], ['비계 계단', '폭 500', 2637, 13],
    ['비계 대각가새', 'B-1918', 2629, 11], ['동바리 대각재', 'B-1715', 2139, 7],
    ['안전발판', '500 × 1,817', 1817, 12], ['동바리 수직재', 'P-17', 1725, 6],
];
export const diameters: [string, string, number][] = [
    ['동바리 수직재', '60.5', 6], ['비계 수직재', '48.6', 10], ['수평재', '42.7', 15],
    ['커플링', '60.5', 8], ['나사봉', '43', 8], ['비계 대각가새', '34', 11],
];
export const ledgers = [
    ['H-18', '1,769', '1,829', '1,817', '4.6'], ['H-15', '1,463', '1,524', '1,512', '4.0'],
    ['H-12', '1,158', '1,219', '1,207', '3.3'], ['H-09', '853', '914', '902', '2.6'],
    ['H-06', '549', '610', '598', '2.0'], ['H-03', '244', '305', '293', '1.7'],
];
const pictures = (page: number, start: number, count: number) =>
    Array.from({ length: count }, (_, i) => page + '-' + (i + start));
const ledger = (shoring: boolean): Spec => ({
    name: '수평재', headers: ['모델', '수직재 중심 간격 L', '중량 (kg)'], layout: 'length',
    pictures: pictures(shoring ? 6 : 10, 7, 6),
    rows: ledgers.map(row => [row[0], row[shoring ? 2 : 3], row[4]]),
    note: 'H-18의 수직재 중심 간격은 동바리에서 1,829 mm, 비계에서 1,817 mm입니다. 두 규격은 15쪽에서 비교할 수 있습니다.',
});
const assemblyNote = '그림은 부재를 구별하기 위한 예시입니다. 실제 배치와 연결 방법은 현장별 설계도서와 제품 시방서를 따르세요.';
const beamLengths = EXCEL_MATERIAL_CATALOG.find(item=>item.category==='동바리' && item.itemName==='멍에재')!.specs;
const accessRows = [['시스템 계단','500 × 2,637'],['시스템 계단','400 × 2,637'],['개폐형 발판','500 × 1,817'],['수직사다리','400 × 1,700']];
export type Access = 'deck' | 'hatch' | 'stairs';
export function accessFor(part:number):Access {
    return part===8 ? 'stairs' : part===6 || part===7 ? 'hatch' : 'deck';
}

export const sheets: Sheet[] = [
    { page: 3, title: '대표 자재 길이 비교', intro: '같은 눈금에서 열 가지 자재를 비교하세요. 길이 조절형은 최대로 늘린 상태이며 수직재는 상부 삽입부를 뺀 길이입니다.', blocks: [] },
    { page: 4, title: '실물 크기 단면 비교', intro: '화면에서는 외경의 비율을 비교하세요. 실제 크기는 PDF 4쪽을 A4에 100%로 인쇄하고 검증선이 50 mm인지 확인하세요.', blocks: [],
        caution: '실제 크기로 인쇄해도 외경만 1:1입니다. 안쪽 구멍과 두께는 형태 참고용입니다. 나사봉은 8쪽의 잭 베이스와 U헤드, 대각가새는 명진공업 제품 기준입니다.' },
    { page: 5, title: '시스템동바리 구성', intro: '거푸집을 받치는 구조입니다. 상단 멍에재부터 U헤드, 수직재, 잭 베이스까지 연결 위치를 확인하세요.',
        assembly: { image: '5-beam', parts: [
            ['수직재', '상부 하중을 아래로 전달', 6, 13, 53], ['수평재', '수직재 사이를 가로로 연결', 6, 38, 81],
            ['대각재', '수평력에 의한 변형을 억제', 7, 38, 61], ['U헤드', '상단에서 멍에를 받치는 부재', 8, 13, 21],
            ['커플링', '삽입관과 U헤드를 연결', 8, 65, 35], ['잭 베이스', '바닥과 기둥 사이의 높이를 조절', 8, 65, 89],
            ['멍에재','U헤드 위에서 장선을 받치는 수평 부재',25,78,20],
        ] },
        blocks: [{ name: '수직재와 수평재의 결합부', headers: [], rows: [], pictures: [], detail: '5-2',
            caption: '수평재 끝의 결합부가 수직재의 연결판에 걸립니다. 수평재 규격은 양쪽 수직재의 중심 사이 거리로 구분합니다.' }], caution: assemblyNote },
    { page: 6, title: '수직재 · 수평재', intro: '수직재는 상부 삽입부를 제외한 길이, 수평재는 수직재 중심 사이의 간격으로 구분합니다.', blocks: [
        { name: '수직재', headers: ['모델', '길이 L', '중량 (kg)'], layout: 'upright',
            rows: [['P-17','1,725','8.0'],['P-12','1,291','6.2'],['P-08','863','4.6'],['P-04','432','3.0'],['P-02','216','2.2']],
            pictures: ['3-10', ...pictures(6,2,4)], detail: '6-6', caption: '연결부 형태 확대' }, ledger(true),
    ] },
    { page: 7, title: '대각재 · 보받침 트러스', intro: '대각재는 길이와 결합 위치를 함께 확인하세요. 제품군에 따라 폭을 재는 기준이 다릅니다.', blocks: [
        { name: '대각재', headers: ['모델', '길이 L', '높이 A', '폭 B', '중량 (kg)'], layout: 'length',
            pictures: ['3-8', ...pictures(7,2,5)], rows: [
                ['B-1715','2,139','1,725','1,512','5.3'],['B-1712','1,974','1,725','1,207','5.0'],['B-1709','1,845','1,725','902','4.7'],
                ['BDS-B1215','1,808','1,291','1,512','4.6'],['BDS-B1212','1,609','1,291','1,207','4.2'],['BDS-B1209','1,448','1,291','902','3.8'],
            ], note: 'A와 B는 제품 규격표의 기준 높이와 폭입니다. BDS 세 모델은 보문가설의 공개 규격입니다.' },
        { name: '보받침 트러스', headers: ['모델','바깥 기둥 중심 간격','높이','중량 (kg)'], rows: [['TR-1524','1,524','432','18.0']],
            pictures: ['7-7'], note: '기둥 간격은 457 · 610 · 457 mm입니다. 보 아래의 하중을 기둥으로 전달합니다.' },
    ] },
    { page: 8, title: '잭 베이스 · U헤드 · 커플링', intro: '잭 베이스와 U헤드는 나사봉 길이, 커플링은 전체 길이로 비교합니다.', blocks: [
        { name: '받침과 연결 부재', headers: ['품명','지름 × 길이','받침판·상부 폭','판 두께'], pictures: pictures(8,1,3), layout: 'gallery',
            rows: [['잭 베이스','Ø43 × 600','140','5.8'],['U헤드','Ø43 × 600','210','5.8'],['커플링','Ø60.5 × 120','—','—']],
            detail: '8-4', caption: '커플링은 수직재 상부 삽입관과 U헤드를 연결할 때 사용합니다.' },
    ] },
    { page: 9, title: '시스템비계 구성', intro: '기본 작업발판과 두 가지 승강 방식을 비교하세요. 발판 가장자리의 파란색 부재는 발끝막이판입니다.',
        assembly: { image: '9-deck', parts: [
            ['수직재','발판과 난간을 지지하는 기둥',10,14,50], ['수평재','기둥 사이의 간격을 유지',10,44,82],
            ['대각가새','비계의 좌우 흔들림을 억제',11,44,63], ['안전발판','작업자가 서거나 이동하는 면',12,48,39],
            ['난간용 수평재','작업발판 가장자리의 난간',10,44,20], ['잭 베이스','기둥 아래에서 높이를 조절',14,75,88],
            ['해치발판','덮개를 열어 오르내리는 개폐형 발판',13,57,30],
            ['수직사다리','해치발판의 개구부로 연결되는 사다리',13,72,55],
            ['시스템 계단','워킹타워의 계단참 사이를 잇는 부재',13,52,65],
        ] },
        blocks: [{ name: '연결판과 결합 방향', headers: [], rows: [], pictures: [], detail: '9-2',
            caption: '수직재의 원형 연결판에 수평재와 대각가새가 연결됩니다. 연결판 형식과 구멍 수는 제품에 따라 다릅니다.' }], caution: assemblyNote },
    { page: 10, title: '수직재 · 수평재', intro: '수직재는 상부 삽입부를 뺀 길이입니다. 연결판의 간격은 475 mm입니다.', blocks: [
        { name: '수직재', headers: ['모델','길이 L','중량 (kg)'], layout: 'upright', pictures: ['3-4',...pictures(10,2,3)],
            rows: [['PB-38','3,800','12.6'],['PB-19','1,900','6.7'],['PB-09','950','3.6'],['PB-04','475','2.2']] },
        { name: '연결판', headers: ['형식','연결판 간격'], rows: [['4방향','475'],['8방향','475']], pictures: ['10-5','9-2'], layout: 'gallery' }, ledger(false),
    ] },
    { page: 11, title: '대각가새 · 트러스', intro: '대각가새는 부재 길이와 적용 폭을, 개구부용 트러스는 경간과 중량을 함께 확인하세요.', blocks: [
        { name: '대각가새', headers: ['모델','폭 W','길이 L','중량 (kg)'], pictures: ['3-7','11-2','11-3'], layout: 'length',
            rows: [['B-1918','1,817','2,629','—'],['D15','1,512','2,428','4.8'],['D12','1,207','2,251','4.1']],
            note: 'B-1918은 위쪽 고리와 아래쪽 핀으로 체결합니다. D15와 D12는 아래쪽을 쐐기로 고정하는 명진공업 제품입니다.' },
        { name: '개구부용 트러스', headers: ['모델','경간','길이','중량 (kg)'], pictures: ['11-4','3-2'], layout: 'length',
            rows: [['TR-3634','1,817 × 2','3,634','19.5'],['TR-5451','1,817 × 3','5,451','29.2']],
            note: '기둥 사이를 가로질러 출입구 등 통로 위의 공간을 확보할 때 사용합니다. 같은 길이도 제품에 따라 중량이 달라집니다. 표의 중량은 위 두 모델에 해당합니다.' },
    ] },
    { page: 12, title: '안전발판', intro: '비계 기준 길이 다섯 가지와 폭 세 가지를 비교합니다. 괄호 안은 같은 발판에 함께 표시되는 겸용 규격입니다.', blocks: [
        { name: '발판 폭과 길이 비교', headers: ['비계 기준 길이 L','겸용 규격','폭'], layout: 'platform',
            rows: ledgers.slice(0,5).map(row => [row[3], '(' + row[2] + ')', '250 · 400 · 500']),
            pictures: ['12-1','12-2','3-9',...pictures(12,4,12)], detail: '12-16', caption: '발판 양 끝에 걸쇠가 있고 윗면에는 미끄럼을 줄이는 돌기가 있습니다.' },
    ], caution: '폭 250 mm는 명진공업의 공개 규격입니다. 발주할 때는 폭, 길이와 함께 걸쇠 형식을 확인하세요.' },
    { page: 13, title: '계단 · 개폐형 발판 · 사다리', intro: '계단은 경사면을 따라 잰 길이이며 수직 높이와 다릅니다. 개폐형 발판과 사다리는 긴 쪽이 길이입니다.', blocks: [
        { name: '승강 자재 4종', headers: ['품명','폭 × 길이'], pictures: ['3-6','13-2',hatchFigure.plan,'13-4'], layout: 'length',
            rows: accessRows,
            detail: '13-5', caption: '시스템 계단의 발판 폭은 400 mm와 500 mm입니다.' },
        { name: '개폐형 발판', headers: [], rows: [], pictures: [], detail: hatchFigure.open, caption: '사다리 위의 작은 덮개만 세로로 여는 모습을 표현했습니다. ' + hatchFigure.label },
    ], caution: '명진공업·협동의 공개 규격을 참고했습니다.' },
    { page: 14, title: '브래킷 · 벽이음재 · 잭 베이스', intro: '명진공업의 제품별 규격입니다. 브래킷의 상하 결합부 간격은 협동의 같은 치수 제품을 참고했습니다.', blocks: [
        { name: '비계 브래킷', headers: ['모델','내민 길이','중량 (kg)'], pictures: ['14-1','14-2'], layout: 'gallery',
            rows: [['B06','598','6.3'],['B09','902','7.3']], note: '상하 결합부 간격 475 mm. 수직재 옆으로 작업발판을 더 내밀어 받치는 부재입니다.' },
        { name: '벽이음재', headers: ['모델','조절 범위','중량 (kg)'], pictures: pictures(14,3,3), layout: 'length',
            rows: [['SS34','300 ~ 400','1.4'],['SS46','430 ~ 650','1.7'],['SS79','700 ~ 920','2.5']], note: '비계버팀대는 최대 길이로 표시했습니다.' },
        { name: '잭 베이스', headers: ['모델','나사봉 외경','길이','중량 (kg)'], pictures: ['14-6','14-7'], layout: 'length',
            rows: [['JB34','Ø34.0','600','3.2'],['JB42','Ø42.7','600','5.5']], note: '나사봉 길이가 같아도 외경과 중량이 다릅니다.' },
    ] },
    { page: 15, title: '수평재 길이와 기둥 간격', intro: '부재 양 끝과 기둥 중심, 두 기준을 비교하세요.', blocks: [
        { name: 'H-18 결합 전후', headers: ['구분','길이 또는 중심 간격'], layout: 'ledger', pictures: ['15-1','6-7','10-7'],
            rows: [['부재 길이','1,769'],['동바리','1,829'],['비계','1,817']], note: '동바리와 비계의 수치는 양쪽 기둥의 중심에서 중심까지 잰 거리입니다.' },
        { name: '모델별 길이와 중심 간격', headers: ['모델','수평재 길이','동바리 중심 간격','비계 중심 간격','간격 차이'],
            rows: ledgers.map(row=>[...row.slice(0,4),'12']), pictures: ['15-1',...pictures(15,5,5)], layout: 'length',
            note: '한국시스템 공개 규격 기준으로 여섯 모델 모두 두 시스템의 중심 간격이 12 mm씩 다릅니다. 다른 제품군은 제조사 규격을 확인하세요.' },
    ], caution: '이 표만으로 호환 여부를 판단할 수 없습니다. 수직재 외경과 결합구 형식을 함께 확인하세요.' },
    { page: 16, title: '파이프 서포트', intro: '최대 사용 높이로 세운 모습입니다. V1부터 V4까지는 최저 높이와 최고 높이, 핸들 조절 범위를 함께 확인하세요.', blocks: [
        { name: '파이프 서포트', headers: ['모델','최저 높이','최고 높이','핸들 조절 범위','중량 (kg)'], layout: 'upright', pictures: pictures(16,1,4),
            rows: [['V1','1,800','3,200','125','11.5'],['V2','2,000','3,400','125','12.0'],['V3','2,400','3,800','125','13.0'],['V4','2,600','4,000','125','13.8']],
            detail: '16-6', caption: '조절부 확대' },
        { name: '슈퍼 파이프 서포트', headers: ['모델','최대 사용 길이','내관 지름','외관 지름','중량 (kg)'], pictures: ['3-3'],
            rows: [['SV-5','4,900','Ø60.5','Ø70.0','20.5']] },
    ] },
    { page: 17, title: '잭 서포트', intro: '강관 외경은 Ø139.8 mm, 두께는 4.5 mm입니다. 각 제품의 조절 범위는 300 mm입니다.', blocks: [
        { name: '최소·최대 길이별 규격', headers: ['구분','최소 길이','최대 길이','조절 범위','중량 (kg)'], layout: 'upright', pictures: [...pictures(17,1,4),'3-5'],
            rows: [['01','2,400','2,700','300','64.5'],['02','2,700','3,000','300','68.0'],['03','2,900','3,200','300','71.0'],['04','3,100','3,400','300','74.5'],['05','3,300','3,600','300','78.0']],
            detail: '17-6', caption: '하부 조절부 확대' },
    ], caution: '허용하중은 사용 길이와 설치 조건에 따라 달라집니다. 제품 사양서와 현장 구조 검토 결과를 확인하세요.' },
    { page: 18, title: '단관 파이프', intro: '바깥지름이 같은 단관 파이프 5종입니다. 길이는 양 끝 사이의 거리입니다.', blocks: [
        { name: '단관 파이프', headers: ['길이 (m)','외경'], pictures: ['3-1', ...pictures(18,2,4)], layout: 'length',
            rows: ['6 m','4 m','3 m','2 m','1 m'].map(size=>[size,'Ø48.6']), detail: '18-6', caption: '단관 끝단 확대 · 단관의 굵기는 바깥지름으로 구분합니다.' },
    ] },
    { page: 19, title: '클램프 · 연결 부속', intro: '클램프는 전체 치수가 기재되지 않아 형태와 형식별 중량을 비교합니다.', blocks: [
        { name: '클램프', headers: ['품명','규격 · 형식','고정형 중량 (kg)','회전형 중량 (kg)'], layout: 'gallery', pictures: pictures(19,1,3),
            rows: [['전용 클램프','단관용','0.59','0.58'],['서포트 클램프','Ø60.5 × Ø48.6','0.77','0.76'],['철골 클램프','퀵 타입 · 34 mm','1.00','1.00']] },
        { name: '연결 부속', headers: ['품명','중량 (kg)'], layout: 'gallery', pictures: ['19-4','19-5'],
            rows: [['베이스 플레이트 표준형','0.85'],['단관핀','0.65']] },
    ] },
    { page: 20, title: '기본 부재 · 난간', intro: '틀비계의 기본 부재와 난간을 규격에 따라 비교합니다.', blocks: [
        { name: '기본 부재', headers: ['품명','치수'], layout: 'gallery', pictures: pictures(20,1,3),
            rows: [['수직재','1,219 × 1,700'],['수평재','1,829 × 1,050'],['가새','1,829 × 1,219']] },
        { name: '수평난간대', headers: ['품명','길이'], layout: 'length', pictures: ['20-4','20-5'],
            rows: [['수평난간대','1,829'],['수평난간대','1,219']] },
        { name: '안전난간대', headers: ['구분','치수'], layout: 'gallery', pictures: ['20-6','20-7'], rows: [['장변','1,829 × 900'],['단변','1,219 × 900']] },
    ] },
    { page: 21, title: '발판 · 계단 · 부속재', intro: 'B/T 계단과 안전발판은 폭이 500 mm로 같습니다. 계단은 경사면을 따라 잰 길이입니다.', blocks: [
        { name: '계단과 안전발판', headers: ['품명','폭 × 길이'], layout: 'length', pictures: ['21-1','21-2'], rows: [['B/T 계단','500 × 2,515'],['안전발판','500 × 1,829']], note: '길이 차이 686 mm' },
        { name: '틀비계 부속재', headers: ['품명','용도 · 규격'], layout: 'gallery', pictures: pictures(21,3,3),
            rows: [['전도방지대','틀비계 하부 지지용'],['연결핀','외경 Ø36.4'],['바퀴(캐스터)','6인치형 / 지름 약 150']], note: '부속재는 형태를 보여 주는 확대 이미지입니다.' },
    ] },
    { page: 22, title: '안전난간대 · 안전계단', intro: '안전난간대는 전체 치수가 기재되지 않아 형태만 비교합니다.', blocks: [
        { name: '안전난간대', headers: ['형식'], layout: 'gallery', pictures: pictures(22,1,3), rows: [['발코니용'],['슬래브·계단 겸용'],['매립형']] },
        { name: '안전계단과 계단발판', headers: ['품명','형식','치수'], layout: 'gallery', pictures: ['22-4','22-5'],
            rows: [['안전계단','비계 기둥 고정','발판 너비 914 / 디딤면 깊이 250'],['계단발판','BD-A / 각도 조절형','폭 250 / 길이 914']] },
    ] },
    { page: 23, title: '브래킷', intro: 'L은 바깥쪽으로 내민 길이입니다. 치수 A의 기준은 브래킷 종류에 따라 다릅니다.', blocks: [
        { name: '발코니용 브래킷', headers: ['구분','돌출 길이 L','수평 간격 A','중량 (kg)'], layout: 'gallery', pictures: ['23-1','23-2'],
            rows: [['외줄','740','100~260','9.4'],['쌍줄','950','100~260','10.0']] },
        { name: '슬래브용 브래킷', headers: ['구분','돌출 길이 L','수직 간격 A','중량 (kg)'], layout: 'gallery', pictures: ['23-3','23-4'],
            rows: [['외줄','750','100~250','10.6'],['쌍줄','1,000','100~250','11.2']] },
        { name: '측벽용 브래킷', headers: ['구분','돌출 길이 L','상하 고정판 간격 A','중량 (kg)'], layout: 'gallery', pictures: ['23-5','23-6'],
            rows: [['외줄','500','600','7.9'],['쌍줄','950','1,200','14.4']] },
    ] },
    { page: 24, title: '규격 기준과 참고 자료', intro: '같은 품명이라도 제조사와 제품군에 따라 부재 길이, 중량, 연결 방식이 다를 수 있습니다.', blocks: [],
        caution: '공개 규격은 비교용입니다. 실제 청연ENG 공급 품목, 중량과 호환 여부는 발주 전에 확인하세요. 3D 이미지는 부재 식별용입니다. 허용하중과 설치 조건은 해당 제품의 인증서와 현장 설계도서에서 확인하세요.' },
    { page: 25, title: '동바리 멍에재와 U헤드', intro: '멍에재는 장선을 받쳐 상부 하중을 U헤드로 전달합니다. 멍에 길이는 부재 양 끝 사이의 길이입니다.',
        blocks: [
            {name:'멍에재',headers:['품목 규격','길이 L'], rows:beamLengths.map(code=>[code,(parseFloat(code)*1000).toLocaleString('ko-KR')]),
                pictures:[], detail:'25-beam', caption:'멍에재와 U헤드의 위치 관계 · 단면 형상은 예시입니다.',
                note:'청연 자재 품목표의 동바리 멍에재 기준입니다. 단면 치수와 중량은 품목표에 기재되어 있지 않습니다.'},
        ], caution:assemblyNote },
    { page: 26, title: '비계 해치·사다리와 워킹타워', intro:'해치발판과 수직사다리를 연결한 예시와 별도의 계단식 승강 구조인 워킹타워를 비교합니다.',
        blocks:[
            {name:'수직 이동',headers:[],rows:[],pictures:[],detail:'9-hatch',caption:'개폐형 발판(해치발판)의 덮개와 아래쪽 수직사다리입니다.',
                note:'해치발판 '+accessRows[2][1]+' mm · 수직사다리 '+accessRows[3][1]+' mm. '+hatchFigure.notice},
            {name:'워킹타워',headers:[],rows:[],pictures:[],detail:'9-stairs',caption:'두 계단이 중간 계단참에서 방향을 바꿉니다. 청연 예시의 난간은 외곽 기둥 사이의 수평재입니다. 계단 길이는 경사를 따라 잰 값입니다.',
                note:'시스템 계단 '+accessRows[0][1]+' mm 또는 '+accessRows[1][1]+' mm · 명진공업 공개 규격 예시'},
        ], caution:assemblyNote },
];

export const lastPage=sheets[sheets.length-1].page;

export const references = [
    ['한국건설가설협회','시스템 동바리용 수직재','본체 길이와 연결조인트 구분','https://www.kaseol.or.kr/page/htm/301.htm'],
    ['한국건설가설협회','시스템 동바리용 수평재','중심 간격의 정의','https://www.kaseol.or.kr/page/htm/302.htm'],
    ['모든가설비계공사','시스템동바리','수직재 Ø60.5와 수평재 Ø42.7','https://www.xn--o39a81o30e1vh.com/sub3.php?num=3_2'],
    ['보문가설','시스템써포트','동바리 대각재 BDS-B12 계열','https://www.bmgs.co.kr/main_kr/main.php?ctt=../contents_kr/m_3_7'],
    ['한국시스템','시스템동바리','부재 길이와 동바리 기둥 간격','http://hks.kr/page/ma01'],
    ['한국시스템','시스템비계','부재 길이와 비계 기둥 간격','http://hks.kr/page/ma02'],
    ['명진공업','시스템비계','외경, 대각가새, 벽이음재와 받침','https://www.myungjin.kr/bbs/content.php?co_id=03_02'],
    ['명진공업','안전발판','폭 250 발판, 개폐형 발판과 계단',hatchFigure.source],
    ['협동','시스템비계','브래킷 결합 간격과 승강 자재','http://hdhdsystem.com/sub/sub2_1.html'],
    ['안전보건공단','거푸집 및 동바리','D-C-9-2026 · 그림 10, U헤드와 멍에 위치','https://portal.kosha.or.kr/openapi/v1/file/down/CTC2026012914300744191890/2#page=22'],
    ['안전보건공단','비계 구조와 안전작업','D-C-7-2026 · 시스템비계와 작업계단','https://portal.kosha.or.kr/openapi/v1/file/down/CTC2026012914243912403149/3'],
    ['건설기술정보시스템','거푸집 및 동바리공사','KCS 21 50 05 (2023) · 상부 지지 관계','https://www.codil.or.kr/filebank/moct2014/202302/MOCT3005_0.PDF?nserialno=3005#page=17'],
];

export const chapterOf = (page: number) => chapters.filter(item => page >= item.start).slice(-1)[0];
export const contents = (start: number) => sheets.filter(sheet => chapterOf(sheet.page).start === start);
export const widths = [250, 400, 500];
const normalize = (s: string) => s.normalize('NFKC').toLowerCase()
    .replace(/(\d)\s*(?:mm|밀리미터|미리)/g, '$1').replace(/[\s,·‐‑–-]/g, '').replace(/[x×*✕]/g, '×');
export const millimeters = (value: string) => Number(value.replace(/[(),]/g, ''));

export function searchCatalog(term: string) {
    const tokens = term.normalize('NFKC').trim().replace(/\s*(?:mm|밀리미터|미리)/gi, '')
        .replace(/\s*([xX×*✕])\s*/g, '$1').split(/\s+/).map(normalize).filter(Boolean);
    if (!tokens.length) return [];
    const matches = (value: string) => tokens.every(t => normalize(value).includes(t));
    return sheets.flatMap(sheet => {
        const text = normalize([chapterOf(sheet.page).name, sheet.title, sheet.intro, sheet.caution,
            ...sheet.blocks.flatMap(b => [b.name, b.note, b.caption, ...b.headers, ...b.rows.flat(),
                ...(b.layout === 'platform' ? b.rows.flatMap(([length, , widths]) =>
                    widths.split('·').map(width => width + '×' + length)) : [])]),
            ...(sheet.assembly?.parts.flatMap(([name, description]) => [name, description]) || []),
            ...(sheet.page === 3 ? lengths.flat() : []),
            ...(sheet.page === 4 ? diameters.flat() : []), ...(sheet.page === 24 ? references.flat() : [])].join(' '));
        const hits = sheet.blocks.flatMap((block, b) => block.rows.flatMap((row, r) => {
            const description = [chapterOf(sheet.page).name, sheet.title, block.name].join(' ');
            const platform = block.layout === 'platform';
            const options = platform ? widths : [0];
            return options.flatMap(width => {
                const dimensions = platform ? [row[0], row[1].slice(1,-1)].map(length =>
                    width + '×' + length + ' 폭' + width + ' 길이' + length).join(' ') : row.join(' ');
                const alias = row[0]==='개폐형 발판' ? '해치 해치발판' : row[0]==='시스템 계단' ? '계단발판' : '';
                if (!matches(description + ' ' + dimensions+' '+alias)) return [];
                const model = block.headers[0] === '모델' ? row[0] : undefined;
                const selection: Record<string, string> = {};
                if (platform) {
                    selection.width = String(width);
                    selection.length = String(millimeters(row[0]));
                } else if (model) selection.model = model;
                else selection.item = (b+1) + '.' + (r+1);
                const label = platform ? width + ' × ' + row[0] + ' mm' : [block.name, row[0], row[1]].filter(Boolean).join(' · ');
                return [{ selection, label, model, width }];
            });
        }));
        if (!hits.length && !matches(text)) return [];
        // A heading or partial match must never silently choose one of several models.
        const modelHit = hits.find(hit=>hit.model && tokens.includes(normalize(hit.model)));
        const exact = modelHit ?? (hits.length === 1 ? hits[0] : undefined);
        const selection: Record<string, string> = exact?.selection ?? {};
        if (hits.length > 1 && hits[0].width && hits.every(hit => hit.width === hits[0].width)) {
            selection.width = String(hits[0].width);
        }
        return [{ ...sheet, selection, match: exact?.label, rank: exact ? 0 : hits.length ? 1 : 2 }];
    }).sort((a, b) => a.rank - b.rank);
}
