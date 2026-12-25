// Local verification helper: serve dist/ under the same sub-path used by GitHub Pages
// (https://<user>.github.io/<repo>/). Not a production server.
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', 'dist');
const prefix = process.env.SERVE_PREFIX || '/daodao-changsheng';
const port = Number(process.env.PORT || 4174);
const mime = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || '/', `http://${req.headers.host}`);
    if (url.pathname === '/' || url.pathname === '') {
      res.writeHead(302, { location: `${prefix}/` });
      res.end();
      return;
    }
    if (!url.pathname.startsWith(prefix)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    let relative = decodeURIComponent(url.pathname.slice(prefix.length));
    if (relative === '' || relative === '/') relative = '/index.html';
    const normalized = path.posix.normalize(relative);
    if (normalized.includes('..')) {
      res.writeHead(400);
      res.end('Bad request');
      return;
    }
    const filePath = path.join(root, normalized);
    let data;
    try {
      const info = await stat(filePath);
      if (info.isDirectory()) {
        data = await readFile(path.join(filePath, 'index.html'));
      } else {
        data = await readFile(filePath);
      }
    } catch {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    const type = mime[path.extname(filePath)] || 'application/octet-stream';
    res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' });
    res.end(data);
  } catch (error) {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
    res.end(`Server error: ${error instanceof Error ? error.message : 'unknown'}`);
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Serving dist/ at http://127.0.0.1:${port}${prefix}/`);
});
