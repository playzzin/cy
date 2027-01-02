// Shared by the daily report uploader and the local workbook review.
export const dailyFields = [
    { key: 'date', label: '날짜', required: true, example: '2024-01-01', aliases: ['작업일', '일자', '날짜'] },
    { key: 'siteName', label: '현장명', required: true, example: '강남역 복합개발', aliases: ['현장', '현장이름', '공사명'] },
    { key: 'teamName', label: '팀명', required: true, example: '1공구팀', aliases: ['팀', '소속팀', '조'] },
    { key: 'workerName', label: '작업자명', required: true, example: '김철수', aliases: ['이름', '성명', '작업자', '인원'] },
    { key: 'manDay', label: '공수', required: true, example: '1.0', aliases: ['M/D', '출력'] },
    { key: 'role', label: '직종', required: false, example: '보통인부', aliases: ['역할', '공종'] },
    { key: 'unitPrice', label: '단가', required: false, example: '180000', aliases: ['일당', '임금', '노임'] },
    { key: 'payType', label: '구분', required: false, example: '일급제', aliases: ['급여형태', '임금유형', '급여방식'] },
    { key: 'workContent', label: '작업내용', required: false, example: '자재 정리', aliases: ['내용', '비고'] },
    { key: 'responsibleTeamName', label: '현장담당', required: false, example: '1공구팀', aliases: ['담당팀', '책임팀', '해당팀'] },
    { key: 'companyName', label: '회사', required: false, example: '(주)대한건설', aliases: ['회사명', '발주처', '건설사'] }
];
