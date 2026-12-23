import { readFile } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { json, securityHeaders } from '../respond.mjs';

const publicRoot = new URL('../../../public/', import.meta.url).pathname;
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.json': 'application/json; charset=utf-8' };

// Files from public/ only. The path is normalised and must stay inside public/, so ../ tricks get 404.
export async function staticRoutes(req, res, url) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return false;
  let requested; try { requested = decodeURIComponent(url.pathname); } catch { return json(res, 400, { error: 'bad_path' }); }
  if (requested === '/') requested = '/index.html';
  if (requested === '/app' || requested === '/lab') requested += '.html';
  const path = normalize(join(publicRoot, requested));
  const type = mime[extname(path)];
  if (!path.startsWith(publicRoot.endsWith(sep) ? publicRoot : publicRoot + sep) || !type) return json(res, 404, { error: 'not_found' });
  let file; try { file = await readFile(path); } catch { return json(res, 404, { error: 'not_found' }); }
  res.writeHead(200, { 'content-type': type, 'cache-control': /\.html$/.test(requested) ? 'no-cache' : 'public, max-age=300', ...securityHeaders });
  res.end(req.method === 'HEAD' ? undefined : file);
  return true;
}
