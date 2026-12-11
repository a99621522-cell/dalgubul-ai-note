import type { APIRoute } from 'astro';
import { getCollection } from 'astro:content';
import { programs, fmtEok } from '../lib/csv';
import { CATEGORIES } from '../categories';
import { REPORT_FILES } from '../lib/reportFiles';

/** 통합 검색(/search/)용 경량 색인. 기업은 /companies-index.json 을 따로 받는다.
 *  reports: 리포트(REPORT_FILES — 기업 리포트 포함, 운영자 지시 2026-12-11 '기업 리포트를 앱에서 검색 가능하게') t=제목 u=주소 d=요약 g=주제 y=날짜 c=회사 이름(제목의 쉼표 앞)
 *  posts: t=제목 u=주소 d=핵심 문장 c=분류 g=태그 y=날짜 / programs: n=사업명 m=부처 e=수행기관 b=2026 예산(억 원) w=신규 */
export const GET: APIRoute = async () => {
  const posts = (await getCollection('posts', p => !p.data.draft)).sort((a, b) => b.data.date.getTime() - a.data.date.getTime())
    .map(p => ({ t: p.data.title.replace(/^\[정책제안\]\s*/, ''), u: `/posts/${p.id}/`, d: (p.data.description ?? p.data.summary ?? '').slice(0, 160), c: CATEGORIES[p.data.category]?.name ?? '', g: p.data.tags ?? [], y: p.data.date.toISOString().slice(0, 10) }));
  const nat = programs().filter(p => p.corp).map(p => ({ n: p.name, m: p.ministry, e: p.executor || '', b: p.b26 ? fmtEok(p.b26) : '', w: p.isNew ? 1 : 0 }));
  const reports = REPORT_FILES.map(f => ({ t: f.title, u: `/policy/${f.slug}/`, d: f.summary.slice(0, 200), g: f.topics, y: f.date, c: f.title.split(/[,，]/)[0].trim() }));
  const body = JSON.stringify({ posts, reports, programs: nat });
  return new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
};
