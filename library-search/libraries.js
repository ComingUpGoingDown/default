// 도서관별 검색 주소 생성과 결과 HTML 해석.
// 결과를 해석하지 못하면 "0건"으로 보이지 않도록 반드시 오류를 던진다.

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', middot: '·' };

function text(html = '') {
  return html
    .replace(/<[^>]+>/g, '')
    .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (all, e) => {
      if (e[0] !== '#') return ENTITIES[e.toLowerCase()] ?? all;
      const code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : Number(e.slice(1));
      return code <= 0x10ffff ? String.fromCodePoint(code) : all;
    })
    .replace(/\s+/g, ' ')
    .trim();
}

const pick = (html, re) => text(html.match(re)?.[1]);

function checked(total, items) {
  if (total > 0 && (items.length === 0 || items.some((i) => !i.title))) {
    throw new Error('검색 결과를 해석하지 못했습니다. 사이트 구조가 바뀌었을 수 있습니다.');
  }
  return { total, items };
}

function findTotal(html, re) {
  const m = html.match(re);
  if (!m) throw new Error('검색 결과 페이지가 아닙니다. 사이트 구조가 바뀌었을 수 있습니다.');
  return Number(m[1].replaceAll(',', ''));
}

// 성남·송파가 함께 쓰는 종이책 검색 시스템
export function parsePlus(html, detailUrl) {
  const total = findTotal(html, /총\s*<strong[^>]*>\s*([\d,]+)\s*건/);
  const items = html.split(/<li>\s*<span class="num">/).slice(1).map((block) => {
    const ids = block.match(/fnSearchResultDetail\('?(\d+)'?,\s*'?(\d+)'?,\s*'(\w+)'/);
    const state = pick(block, /<p class="txt">([\s\S]*?)<\/p>/);
    return {
      title: pick(block, /<dt class="tit">[\s\S]*?<a\b[^>]*>([\s\S]*?)<\/a>/),
      author: pick(block, /<span>\s*저자\s*:([\s\S]*?)<\/span>/),
      publisher: pick(block, /<span>\s*발행자\s*:([\s\S]*?)<\/span>/),
      year: pick(block, /<span>\s*발행연도\s*:([\s\S]*?)<\/span>/),
      isbn: pick(block, /ISBN\s*:\s*([\dXx-]+)/),
      place: [
        pick(block, /<span>\s*도서관\s*:([\s\S]*?)<\/span>/),
        pick(block, /<span>\s*자료실\s*:([\s\S]*?)<\/span>/),
        pick(block, /청구기호\s*:([\s\S]*?)(?:<a\b|<\/span>)/),
      ].filter(Boolean).join(' · '),
      available: /대출\s*가능/.test(state) ? true : /대출\s*불가/.test(state) ? false : null,
      state: state || '상태 정보 없음',
      url: ids
        ? `${detailUrl}?${new URLSearchParams({ recKey: ids[1], bookKey: ids[2], publishFormCode: ids[3] })}`
        : null,
    };
  });
  return checked(total, items);
}

// 교보문고 전자도서관
export function parseKyobo(html, detailUrl) {
  if (/검색 결과가 없습니다/.test(html)) return { total: 0, items: [] };
  const total = findTotal(html, /검색결과\s*<strong>\s*총\s*([\d,]+)\s*개/);
  const list = html.split(/<ul class="book_resultList">/)[1] ?? '';
  const items = list.split(/<div class="img">/).slice(1).map((block) => {
    const ids = block.match(/fnContentClick\(this,\s*'([^']*)',\s*'([^']*)',\s*'([^']*)',\s*'([^']*)'/);
    const writer = block.match(/<li class="writer">([\s\S]*?)<span>([\s\S]*?)<\/span>([\s\S]*?)<\/li>/);
    const use = pick(block, /<p class="use">([\s\S]*?)<\/p>/);
    const loan = use.match(/대출\s*:\s*(\d+)\s*\/\s*(\d+)/);
    const waiting = Number(use.match(/예약\s*:\s*(\d+)/)?.[1] ?? 0);
    const available = loan ? Number(loan[1]) < Number(loan[2]) && waiting === 0 : null;
    return {
      title: pick(block, /<li class="tit">\s*<a\b[^>]*>([\s\S]*?)<\/a>/),
      author: text(writer?.[1]),
      publisher: text(writer?.[2]),
      year: text(writer?.[3]).slice(0, 4),
      isbn: '',
      place: pick(block, /<span class="small[^"]*">([\s\S]*?)<\/span>/),
      available,
      state: loan
        ? `${available ? '대출가능' : '대출불가'} · 대출 ${loan[1]}/${loan[2]} · 예약 ${waiting}명`
        : '상태 정보 없음',
      url: ids
        ? `${detailUrl}?${new URLSearchParams({ cttsDvsnCode: ids[1], brcd: ids[2], ctgrId: ids[3], sntnAuthCode: ids[4] })}`
        : null,
    };
  });
  return checked(total, items);
}

const PLUS = { searchType: 'SIMPLE', searchCategory: 'BOOK', searchKey: 'ALL', recordCountPerPage: 30 };
const link = (base, params) => `${base}?${new URLSearchParams(params)}`;

const SEONGNAM = 'https://www.snlib.go.kr/wr';
const SONGPA = 'https://www.splib.or.kr/spwlib/program';
const VODBOOK = 'https://vodbook.snlib.go.kr/elibrary-front';
const HYNIX = 'https://skhynix.dkyobobook.co.kr';

export const libraries = [
  {
    id: 'seongnam',
    name: '성남 위례도서관',
    searchUrl: (q) => link(`${SEONGNAM}/plusSearchResultList.do`, { ...PLUS, searchLibraryArr: 'MR', searchKeyword: q }),
    parse: (html) => parsePlus(html, `${SEONGNAM}/plusSearchResultDetail.do`),
  },
  {
    id: 'songpa',
    name: '송파위례도서관',
    // 도서관 코드를 아직 몰라 지정하지 않는다. 다른 구립도서관 책이 섞일 수 있어 화면에 도서관 이름을 표시한다.
    note: '실제 결과로 검증하지 못했습니다. 송파구 다른 도서관 책이 섞일 수 있으니 도서관 이름을 확인하세요.',
    searchUrl: (q) => link(`${SONGPA}/plusSearchResultList.do`, { ...PLUS, searchKeyword: q }),
    parse: (html) => parsePlus(html, `${SONGPA}/plusSearchResultDetail.do`),
  },
  {
    id: 'hanam',
    name: '하남시 위례도서관',
    note: '아직 자동 검색을 지원하지 않습니다. 사이트에서 직접 검색해 주세요.',
    searchUrl: () => 'https://www.hanamlib.go.kr/wilib/searchSimple.do',
    parse: null,
  },
  {
    id: 'kyobo-seongnam',
    name: '교보 · 성남시 전자도서관',
    searchUrl: (q) => link(`${VODBOOK}/search/searchList.ink`, { schClst: 'all', schTxt: q }),
    parse: (html) => parseKyobo(html, `${VODBOOK}/content/contentView.ink`),
  },
  {
    id: 'kyobo-hynix',
    name: '교보 · SK하이닉스',
    searchUrl: (q) => link(`${HYNIX}/search/searchList.ink`, { schClst: 'all', schTxt: q }),
    parse: (html) => parseKyobo(html, `${HYNIX}/content/contentView.ink`),
  },
];

export async function search(library, q, fetchImpl = fetch) {
  let res;
  try {
    res = await fetchImpl(library.searchUrl(q), {
      headers: { 'User-Agent': 'Mozilla/5.0' },
      signal: AbortSignal.timeout(15000),
    });
  } catch (e) {
    throw new Error(e.name === 'TimeoutError' ? '응답이 너무 늦습니다.' : '사이트에 연결하지 못했습니다.');
  }
  if (!res.ok) throw new Error(`사이트가 오류를 돌려줬습니다 (HTTP ${res.status}).`);
  return library.parse(await res.text());
}
