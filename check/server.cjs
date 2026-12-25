// Tiny static server for docs/, so checks run over http like GitHub Pages does.
const http = require('http'), fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..', 'docs');
const types = { '.html': 'text/html; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.md': 'text/plain; charset=utf-8' };
// start(page), or PAGE=file: serve docs/, but answer "/" with the given html file (for trying a variant). Option: { noJs: true } not needed here.
exports.start = (page = process.env.PAGE) => new Promise(res => {
  const srv = http.createServer((req, rsp) => {
    let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
    let f = path.join(root, p);
    if (page && p === '/index.html') f = path.resolve(page);
    if (!(f.startsWith(root) || (page && f === path.resolve(page))) || !fs.existsSync(f)) { rsp.writeHead(404); return rsp.end('nope'); }
    rsp.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); rsp.end(fs.readFileSync(f));
  }).listen(0, '127.0.0.1', () => res({ srv, url: 'http://127.0.0.1:' + srv.address().port + '/' }));
});
