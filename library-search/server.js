import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { libraries, search } from './libraries.js';

const port = Number(process.env.PORT ?? 3000);
const host = process.env.HOST ?? '127.0.0.1';
const page = new URL('./public/index.html', import.meta.url);

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

async function handle(req, res) {
  const url = new URL(req.url, 'http://localhost');
  if (req.method !== 'GET') return json(res, 405, { error: '지원하지 않는 요청입니다.' });

  if (url.pathname === '/') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(await readFile(page));
  }
  if (url.pathname === '/api/libraries') {
    return json(res, 200, libraries.map(({ id, name, note, parse }) => ({ id, name, note, supported: !!parse })));
  }
  if (url.pathname === '/api/search') {
    const library = libraries.find((l) => l.id === url.searchParams.get('lib'));
    const q = (url.searchParams.get('q') ?? '').trim();
    if (!library || !q || q.length > 100) return json(res, 400, { error: '검색어나 도서관이 올바르지 않습니다.' });
    const link = library.searchUrl(q);
    if (!library.parse) return json(res, 200, { link });
    try {
      return json(res, 200, { link, ...(await search(library, q)) });
    } catch (e) {
      return json(res, 502, { link, error: e.message });
    }
  }
  return json(res, 404, { error: '없는 주소입니다.' });
}

createServer((req, res) => {
  handle(req, res).catch((e) => {
    console.error(e);
    if (!res.headersSent) json(res, 500, { error: '서버 오류가 났습니다.' });
  });
}).listen(port, host, () => console.log(`http://${host === '0.0.0.0' ? 'localhost' : host}:${port} 에서 실행 중`));
