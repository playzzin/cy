import type { Site } from '../../services/siteService';

export type SiteAerial = {
    title: string;
    address: string;
    area: string;
    shortAddress: string;
    image: string;
    reference: string;
};

// Each entry was checked against a project drawing or architectural documentation.
// Short forms must also match the location in the site name. Never guess by proximity.
export const siteAerials: SiteAerial[] = [
    {
        title: '현대모비스 의왕연구소', address: '경기도 의왕시 철도박물관로 37',
        area: '의왕', shortAddress: '철도박물관로 37', image: '/media/site-aerials/uiwang-mobis.webp',
        reference: '/media/cheongyeon/history/05-a-f6f3b79e4a.png',
    },
    {
        title: '당산역 SK V1 타워', address: '서울특별시 영등포구 당산동5가 9-9',
        area: '영등포', shortAddress: '당산동5가 9-9', image: '/media/site-aerials/dangsan-sk-v1.webp',
        reference: '/media/cheongyeon/history/10-a-8024ac9c47.jpg',
    },
    {
        title: '아크로 여의도 더원', address: '서울특별시 영등포구 여의도동 25-11',
        area: '여의도', shortAddress: '여의도동 25-11', image: '/media/site-aerials/yeouido-acro.webp',
        reference: '/media/cheongyeon/history/11-a-96f2c7792a.jpg',
    },
    {
        title: '한강 수자인 오브센트', address: '경기도 김포시 북변동 184',
        area: '김포', shortAddress: '북변동 184', image: '/media/site-aerials/gimpo-sujain.webp',
        reference: '/media/cheongyeon/history/20-a-9b471a3c38.jpg',
    },
    {
        title: '오창 미래코브', address: '충청북도 청주시 청원구 오창읍 양청리 810-7',
        area: '오창', shortAddress: '양청리 810-7', image: '/media/site-aerials/ochang-miraecove.webp',
        reference: '/media/cheongyeon/history/24-b-5f1b86343f.jpg',
    },
    {
        title: '부천대학교 소사캠퍼스', address: '경기도 부천시 소사로 56',
        area: '부천대', shortAddress: '부천대 소사캠퍼스 내', image: '/media/site-aerials/bucheon-sosa.webp',
        reference: '/media/cheongyeon/history/25-a-f8873953f0.jpg',
    },
    {
        title: '청담 건영아파트', address: '서울특별시 강남구 청담동 108',
        area: '강남', shortAddress: '청담동 108', image: '/media/site-aerials/cheongdam-geonyeong.webp',
        reference: '/media/cheongyeon/history/26-a-b93c21ac3c.jpg',
    },
    {
        title: '서울역 북부역세권 복합개발', address: '서울특별시 중구 봉래동2가 122',
        area: '서울', shortAddress: '봉래동2가 122', image: '/media/site-aerials/seoul-station-north.webp',
        reference: '/media/cheongyeon/history/29-a-517ed655c8.jpg',
    },
    {
        title: '농심 본사', address: '서울특별시 동작구 여의대방로 112',
        area: '동작구', shortAddress: '서울 농심본사', image: '/media/site-aerials/nongshim-hq.webp',
        reference: 'https://www.nongshim.com/customer/location/index',
    },
    {
        title: '안성맞춤종합운동장', address: '경기도 안성시 보개면 종합운동장안길 14',
        area: '안성', shortAddress: '안성종합운동장', image: '/media/site-aerials/anseong-stadium.webp',
        reference: 'https://asimc.or.kr/portal/contents.do?mid=0101000000',
    },
    {
        title: '코엑스', address: '서울특별시 강남구 영동대로 513',
        area: '코엑스', shortAddress: '삼성동 코엑스 내', image: '/media/site-aerials/samseong-coex.webp',
        reference: 'https://www.coex.co.kr/guide/directions/',
    },
    {
        title: '국립중앙박물관', address: '서울특별시 용산구 서빙고로 137',
        area: '용산', shortAddress: '용산 국립중앙박물관', image: '/media/site-aerials/yongsan-museum.webp',
        reference: 'https://www.museum.go.kr/MUSEUM/contents/M0804010000.do',
    },
    {
        title: '롯데월드타워 광장', address: '서울특별시 송파구 올림픽로 300',
        area: '잠실', shortAddress: '롯데타워광장', image: '/media/site-aerials/jamsil-lotte.webp',
        reference: 'https://www.kpf.com/news/lotte-world-tower-opens-in-seoul',
    },
];

const normalize = (address: string) => address.normalize('NFKC').replace(/\s+/g, '').replace(/(\d)번지$/, '$1');

const fullAddressIndex = new Map(siteAerials.map(item => [normalize(item.address), item]));
const shortAddressIndex = new Map(siteAerials.map(item => [item.area + '|' + normalize(item.shortAddress), item]));

export function findSiteAerial(site: Pick<Site, 'name' | 'address'>): SiteAerial | undefined {
    const address = normalize(site.address || '');
    if (!address) return undefined;
    const area = site.name.trim().split(/\s+/, 1)[0];
    return fullAddressIndex.get(address) ?? shortAddressIndex.get(area + '|' + address);
}
