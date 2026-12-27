import { createReadStream } from 'node:fs';
import { realpath, stat } from 'node:fs/promises';
import { createServer } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const projectRoot = await realpath(fileURLToPath(new URL('../', import.meta.url)));
const argumentsList = process.argv.slice(2);
const production = argumentsList.includes('--production');
let port = production ? 4173 : 5173;
for (let index = 0; index < argumentsList.length; index++) {
  const argument = argumentsList[index];
  if (argument === '--production') continue;
  if (argument === '--port') {
    const requested = argumentsList[++index];
    if (!/^\d+$/.test(requested ?? '') || Number(requested) < 1 || Number(requested) > 65535) {
      throw new Error('--port needs a number between 1 and 65535.');
    }
    port = Number(requested);
  } else throw new Error(`Unknown argument: ${argument}`);
}

const siteRoot = production ? path.join(projectRoot, 'dist') : projectRoot;
try {
  await stat(path.join(siteRoot, 'index.html'));
} catch {
  throw new Error(production ? 'No production build found. Run npm run build first.' : 'No index.html found in the project.');
}

const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.json': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function isInside(directory, filename) {
  const relative = path.relative(directory, filename);
  return relative === '' || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative));
}

const server = createServer(async (request, response) => {
  response.setHeader('X-Content-Type-Options', 'nosniff');
  response.setHeader('Cache-Control', production ? 'no-cache' : 'no-store');
  const reply = (status, message) => {
    response.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8' });
    response.end(request.method === 'HEAD' ? undefined : message);
  };
  if (!['GET', 'HEAD'].includes(request.method)) {
    response.setHeader('Allow', 'GET, HEAD');
    reply(405, 'Method not allowed.');
    return;
  }

  try {
    const rawPath = (request.url ?? '/').split('?')[0];
    const decoded = decodeURIComponent(rawPath);
    if (!decoded.startsWith('/') || decoded.startsWith('//') || /[\\\0:]/.test(decoded) || decoded.split('/').some(part => part === '..' || part.startsWith('.'))) {
      reply(400, 'Invalid path.');
      return;
    }
    let relative = decoded.slice(1);
    if (!relative) relative = 'index.html';
    let allowedRoot;
    let filename;
    if (production) {
      allowedRoot = siteRoot;
      filename = path.resolve(siteRoot, relative);
    } else if (relative === 'index.html') {
      allowedRoot = projectRoot;
      filename = path.join(projectRoot, 'index.html');
    } else if (relative.startsWith('src/')) {
      allowedRoot = path.join(projectRoot, 'src');
      filename = path.resolve(projectRoot, relative);
    } else {
      allowedRoot = path.join(projectRoot, 'public');
      filename = path.resolve(allowedRoot, relative);
    }
    if (!isInside(allowedRoot, filename)) {
      reply(404, 'Not found.');
      return;
    }
    const resolved = await realpath(filename);
    const resolvedRoot = await realpath(allowedRoot);
    if (!isInside(resolvedRoot, resolved)) {
      reply(404, 'Not found.');
      return;
    }
    const details = await stat(resolved);
    if (!details.isFile()) {
      reply(404, 'Not found.');
      return;
    }
    response.writeHead(200, { 'Content-Type': types[path.extname(resolved).toLowerCase()] ?? 'application/octet-stream', 'Content-Length': details.size });
    if (request.method === 'HEAD') response.end();
    else {
      const stream = createReadStream(resolved);
      stream.on('error', () => response.destroy());
      stream.pipe(response);
    }
  } catch (error) {
    if (error instanceof URIError) reply(400, 'Invalid path.');
    else if (['ENOENT', 'ENOTDIR', 'EACCES'].includes(error.code)) reply(404, 'Not found.');
    else {
      console.error('Request failed:', error.message);
      reply(500, 'Unable to serve this file.');
    }
  }
});

server.on('error', error => {
  console.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use. Choose another with --port <number>.` : error.message);
  process.exitCode = 1;
});
server.listen(port, '127.0.0.1', () => {
  console.log(`Flagz ${production ? 'production preview' : 'local development'}`);
  console.log(`Local: http://127.0.0.1:${port}/`);
  console.log('Press Ctrl+C to stop.');
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => server.close());
