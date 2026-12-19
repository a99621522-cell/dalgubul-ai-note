import type { APIRoute } from 'astro';
import fs from 'node:fs';
import zlib from 'node:zlib';
import yaml from 'js-yaml';
/** 분기별 근거자료 압축파일(07_근거자료)의 '법령 조문 원문' — rules.yml 이 근거로 든 조문과 경정청구 기본 조문을
    data/guidelines(국가법령정보센터 현행 원문, scripts/fetch_guidelines.py 가 받음)에서 조문 단위로 잘라 둔다.
    돌려받기 화면이 분기 서류를 만들 때만 받는다. 조문 글자 그대로 — 요약·해석 없음 */
const FILE: Record<string, string> = { act: 'vat-act', decree: 'vat-decree', rule: 'vat-rule', basic: 'national-tax-basic', special: 'special-tax-act', special_decree: 'special-tax-decree' };
const FIXED: [string, string][] = [['basic', '제45조의2'], ['act', '제38조'], ['act', '제39조'], ['act', '제40조'], ['decree', '제46조'], ['decree', '제74조'], ['decree', '제80조'], ['decree', '제81조'], ['decree', '제82조'], ['decree', '제4조'], ['decree', '제108조'], ['act', '제60조'], ['act', '제49조'], ['act', '제29조'], ['act', '제30조']];   /* 제29조·제30조: 함께 고치는 매출(confirmed.amend)의 과세표준·세율 */
function refs(x: unknown, out: Set<string>) {
  if (Array.isArray(x)) { for (const v of x) refs(v, out); return; }
  if (x && typeof x === 'object') { const o = x as Record<string, unknown>; if (typeof o.law === 'string' && typeof o.art === 'string') { const m = o.art.match(/^제\d+조(의\d+)?/); if (m && FILE[o.law]) out.add(`${o.law}|${m[0]}`); } for (const v of Object.values(o)) refs(v, out); }
}
function article(t: string, art: string): string | null {
  const m = new RegExp(`(^|\\n)\\s*${art}\\(`).exec(t); if (!m) return null;
  const s = m.index + m[1].length; const rest = t.slice(s + art.length + 1);
  const n = /\n\s*(제\d+조(의\d+)?(\(|\s+삭제)|부\s*칙)/.exec(rest);
  return t.slice(s, s + art.length + 1 + (n ? n.index : Math.min(rest.length, 20000))).trim().slice(0, 20000);
}
export const GET: APIRoute = () => {
  const set = new Set<string>(FIXED.map(([l, a]) => `${l}|${a}`));
  try { refs(yaml.load(fs.readFileSync('data/vat/rules.yml', 'utf-8')), set); } catch { /* 규칙 파일이 없으면 기본 조문만 */ }
  const txt: Record<string, string> = {}; const arts: Record<string, string> = {};
  for (const k of [...set].sort()) { const [law, art] = k.split('|'); const f = `data/guidelines/${FILE[law]}.txt.gz`;
    if (!(law in txt)) txt[law] = fs.existsSync(f) ? zlib.gunzipSync(fs.readFileSync(f)).toString('utf-8') : '';
    const a = txt[law] ? article(txt[law], art) : null; if (a) arts[k] = a; }
  let fetched = ''; try { fetched = (JSON.parse(fs.readFileSync('data/guidelines/index.json', 'utf-8')) as { fetched?: string }).fetched ?? ''; } catch { /* 없으면 비움 */ }
  return new Response(JSON.stringify({ v: 1, fetched, arts }), { headers: { 'content-type': 'application/json; charset=utf-8' } });
};
