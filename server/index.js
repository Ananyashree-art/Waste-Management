// Starts WMS on one port: the /api routes plus the React pages.
//   npm run dev  -> Vite runs inside Express (hot reload while editing)
//   npm start    -> serves the built files in dist/ (run npm run build first)
import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { openDb } from './db.js';
import { createApp } from './app.js';
import { seed } from './seed.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT) || 5108;
// on a host that sets PORT the app has to listen on all interfaces; locally it stays on this computer
const HOST = process.env.HOST || (process.env.PORT ? '0.0.0.0' : '127.0.0.1');
const prod = process.argv.includes('--prod');

const db = openDb();
if (db.get('SELECT COUNT(*) AS n FROM users').n === 0) {
  console.log(seed(db));
}

const app = createApp(db);
const server = http.createServer(app);

if (prod) {
  const dist = path.join(ROOT, 'dist');
  if (!fs.existsSync(path.join(dist, 'index.html'))) {
    console.error('dist/ is missing. Run "npm run build" first, or use "npm run dev".');
    process.exit(1);
  }
  app.use(express.static(dist));
  app.get(/^(?!\/api).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
} else {
  const { createServer } = await import('vite');
  const vite = await createServer({ root: ROOT, server: { middlewareMode: true, hmr: { server } }, appType: 'spa' });
  app.use(vite.middlewares);
}

server.listen(PORT, HOST, () => {
  console.log(`WMS running at http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT} (${prod ? 'production build' : 'dev mode'})`);
});
