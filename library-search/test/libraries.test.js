import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { libraries, parseKyobo, parsePlus, search } from '../libraries.js';

const fixture = (name) => readFileSync(new URL(`./fixtures/${name}.html`, import.meta.url), 'utf8');

test('성남: 책 정보와 대출 상태를 읽는다', () => {
  const { total, items } = parsePlus(fixture('plus'), 'https://x/detail');
  assert.equal(total, 4);
  assert.equal(items.length, 4);
  assert.equal(items[0].title, '트렌드 코리아 2026= Trend Kroea');
  assert.equal(items[0].author, '김난도 [외]지음');
  assert.equal(items[0].isbn, '9791193638859');
  assert.match(items[0].place, /^위례도서관 · .* · 320\.911-ㅌ94-2026$/);
  assert.equal(items[0].url, 'https://x/detail?recKey=1951820164&bookKey=1951820166&publishFormCode=BO');
  assert.deepEqual(items.map((i) => i.available), [true, true, false, true]);
  assert.match(items[2].state, /예약 6명.*2027\.01\.09/);
});

test('교보: 모두 대출 중이면 대출불가다', () => {
  const { total, items } = parseKyobo(fixture('kyobo'), 'https://x/view');
  assert.equal(total, 81);
  assert.equal(items.length, 3);
  assert.equal(items[1].title, '트렌드 코리아 2027');
  assert.equal(items[1].publisher, '미래의창');
  assert.equal(items[1].year, '2026');
  assert.equal(items[1].available, false);
  assert.equal(items[1].state, '대출불가 · 대출 10/10 · 예약 37명');
  assert.match(items[1].url, /brcd=4801124073484/);
});

test('교보: 남은 권수가 있고 예약이 없으면 대출가능이다', () => {
  const html = fixture('kyobo').replace('10/10', '3/10').replace('<strong>37</strong>', '<strong>0</strong>');
  assert.equal(parseKyobo(html, 'https://x').items[1].available, true);
});

test('결과 0건은 오류가 아니다', () => {
  assert.deepEqual(parsePlus(fixture('plus-empty'), ''), { total: 0, items: [] });
  assert.deepEqual(parseKyobo(fixture('kyobo-empty'), ''), { total: 0, items: [] });
});

test('구조가 바뀌면 0건이 아니라 오류를 낸다', () => {
  for (const parse of [parsePlus, parseKyobo]) assert.throws(() => parse('<html>점검 중</html>', ''));
  assert.throws(() => parsePlus('총 <strong>5건</strong>', ''));
  assert.throws(() => parseKyobo('검색결과 <strong>총 5개</strong>', ''));
});

test('접속 실패와 HTTP 오류를 알린다', async () => {
  const lib = libraries[0];
  await assert.rejects(search(lib, 'a', async () => { throw new TypeError('reset'); }), /연결하지 못했습니다/);
  await assert.rejects(search(lib, 'a', async () => new Response('', { status: 503 })), /503/);
});
