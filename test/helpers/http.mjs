import { createServer } from 'node:http';
export async function serve(t, handler) {
 const server=createServer(handler); await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 t.after(()=>new Promise(resolve=>server.close(resolve)));
 return `http://127.0.0.1:${server.address().port}`;
}
export function json(res, body, status=200, headers={}) { res.writeHead(status,{'content-type':'application/json',...headers}); res.end(JSON.stringify(body)); }
