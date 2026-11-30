import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.dirname(fileURLToPath(import.meta.url));
const port = Number(process.env.PORT || 4173);
const host = process.env.HOST || (process.argv.includes('--lan') ? '0.0.0.0' : '127.0.0.1');
const types = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.mjs':'text/javascript; charset=utf-8', '.wasm':'application/wasm', '.css':'text/css; charset=utf-8', '.json':'application/json; charset=utf-8', '.svg':'image/svg+xml', '.webp':'image/webp', '.glb':'model/gltf-binary', '.hdr':'image/vnd.radiance', '.txt':'text/plain; charset=utf-8' };
const server = http.createServer(async (req,res) => {
  try {
    const requestedURL=new URL(req.url,'http://localhost');
    const pathname = decodeURIComponent(requestedURL.pathname);
    if(pathname==='/'&&!requestedURL.search){
      res.writeHead(302,{'Location':'/home.html'}).end();return;
    }
    if(pathname==='/'&&requestedURL.searchParams.get('navigation')==='1'){
      res.writeHead(302,{'Location':'/navigation.html'}).end();return;
    }
    if(pathname==='/'&&requestedURL.searchParams.get('cargo')==='1'){
      res.writeHead(302,{'Location':'/cargo.html'}).end();return;
    }
    if((pathname==='/'||pathname==='/index.html')&&requestedURL.searchParams.get('harbor')==='1'){
      res.writeHead(302,{'Location':'/harbor.html'}).end();return;
    }
    if(process.env.HAISI_PORTABLE==='1'&&pathname==='/__shipyard'){
      res.writeHead(200,{'Content-Type':'text/plain','Cache-Control':'no-store'}).end(process.env.HAISI_PORTABLE_BUILD || 'haisi-portable');return;
    }
    const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
    const relative = path.relative(root,file);
    if (relative.startsWith('..') || path.isAbsolute(relative) || relative.split(path.sep).some(p=>p.startsWith('.'))) { res.writeHead(403).end(); return; }
    if(process.env.HAISI_PORTABLE==='1'&&!/^(?:(?:index|home|legacy|navigation|cargo|harbor)\.html$|favicon\.svg$|(?:game|research|vendor|examples|src)\/)/.test(relative.split(path.sep).join('/'))){
      res.writeHead(404).end();return;
    }
    if (!(await stat(file)).isFile()) { res.writeHead(404).end(); return; }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control':'no-cache', 'X-Content-Type-Options':'nosniff' });
    res.end(await readFile(file));
  } catch { res.writeHead(404).end('Not found'); }
});
server.listen(port, host, () => {
  const boundPort = server.address().port;
  process.send?.({port: boundPort});
  console.log(`海丝造船坊 http://${host === '0.0.0.0' ? '<本机局域网 IP>' : host}:${boundPort}`);
});
