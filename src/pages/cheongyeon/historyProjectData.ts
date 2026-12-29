import source from './historyProjects.json';

export type HistoryProject = typeof source[number] & {
    startYear: number;
    startMonth: number | null;
    endYear: number;
    endMonth: number;
    status: string;
    milestones?: string[];
    system?: 5 | 9;
};

// 공사 실적의 원문과 진행 표기를 보존한다. 00월은 확인되지 않은 월이다.
function readPeriod(project: typeof source[number]): HistoryProject {
    const match = /^(\d{4})년 (\d{1,2})월 ~ (\d{4})년 (\d{1,2})월(?: \((.+)\))?$/.exec(project.period);
    if (!match) throw new Error(`공사기간 확인 필요 (현장 ${project.id})`);
    const [, start, month, end, endMonth, note] = match;
    return {
        ...project,
        startYear: Number(start), startMonth: Number(month) || null,
        endYear: Number(end), endMonth: Number(endMonth),
        status: note === '진행중' || note === '공사중' ? note : '',
    };
}

export const historyProjects = source.map(readPeriod).sort((a, b) =>
    a.startYear - b.startYear || (a.startMonth ?? 13) - (b.startMonth ?? 13) || a.id - b.id);

export const photoCount = historyProjects.reduce((count, project) => count + project.photos.length, 0);
const first = Math.min(...historyProjects.map(project => project.startYear));
const last = Math.max(...historyProjects.map(project => project.endYear));
export const projectYears = Array.from({ length: last - first + 1 }, (_, i) => first + i);
export const photoPath = (file: string) => /^(https:\/\/firebasestorage\.googleapis\.com\/|blob:)/.test(file) ? file : `/media/cheongyeon/history/${file}`;

export function projectsInYear(year: number, rows = historyProjects) {
    return rows.filter(project => project.startYear <= year && year <= project.endYear);
}

const normalize = (value: string) => value.toLowerCase().replace(/\s+/g, '');

export function findProjects(year: number | null, query: string, rows = historyProjects) {
    const terms = query.toLowerCase().trim().split(/\s+/);
    const projects = year === null ? rows : projectsInYear(year, rows);
    return projects.filter(({ name, location, contractor, partner, scale, period }) => {
        const text = normalize([name, location, contractor, partner, scale, period].join(' '));
        return terms.every(term => text.includes(term));
    });
}

export function periodLabel(project: HistoryProject) {
    const month = (value: number) => String(value).padStart(2, '0');
    const start = project.startMonth ? `${project.startYear}.${month(project.startMonth)}` : `${project.startYear} (월 미상)`;
    return `${start} – ${project.endYear}.${month(project.endMonth)}`;
}
