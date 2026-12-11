import { defineConfig } from 'vite';
import path from 'node:path';
import fs from 'node:fs';

const reelNames = new Set(['kimi-demo-10s.mp4', 'kimi-demo-10s.webm']);
const maxReelBytes = 64 * 1024 * 1024;

function saveReelPlugin() {
  return {
    name: 'save-kimi-reel',
    configureServer(server) {
      server.middlewares.use('/__save-reel', (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405;
          res.end('Method Not Allowed');
          return;
        }
        const { host, origin } = req.headers;
        if (origin && origin !== `http://${host}` && origin !== `https://${host}`) {
          res.statusCode = 403;
          res.end('Forbidden');
          return;
        }
        const url = new URL(req.url || '/', 'http://localhost');
        const safeName = url.searchParams.get('name') || 'kimi-demo-10s.webm';
        if (!reelNames.has(safeName)) {
          res.statusCode = 400;
          res.end('Invalid reel filename');
          return;
        }
        const outPath = path.resolve(__dirname, safeName);
        const chunks = [];
        let bytes = 0;
        req.on('data', (chunk) => {
          if (res.writableEnded) return;
          bytes += chunk.length;
          if (bytes > maxReelBytes) {
            chunks.length = 0;
            res.statusCode = 413;
            res.end('Reel file is too large');
            return;
          }
          chunks.push(chunk);
        });
        req.on('end', () => {
          if (res.writableEnded) return;
          fs.writeFile(outPath, Buffer.concat(chunks), (error) => {
            if (error) {
              res.statusCode = 500;
              res.end('Could not save reel');
              return;
            }
            res.setHeader('Content-Type', 'application/json');
            res.end(JSON.stringify({ ok: true, path: outPath }));
          });
        });
      });
    },
  };
}

export default defineConfig({
  plugins: [saveReelPlugin()],
  server: {
    watch: {
      ignored: [
        path.resolve(__dirname, 'assets/**'),
      ],
    },
  },
});
