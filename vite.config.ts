import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import fs from 'fs';
import { defineConfig, Plugin } from 'vite';

function tilesetUploadPlugin(): Plugin {
  return {
    name: 'tileset-upload-plugin',
    configureServer(server) {
      server.middlewares.use('/api/save-spritesheet', (req, res) => {
        if (req.method === 'POST') {
          const chunks: Buffer[] = [];
          req.on('data', chunk => chunks.push(chunk));
          req.on('end', () => {
            try {
              const body = Buffer.concat(chunks);
              const data = JSON.parse(body.toString());
              if (!data.image) {
                res.statusCode = 400;
                res.end(JSON.stringify({ error: 'Missing image field' }));
                return;
              }
              const base64Data = data.image.replace(/^data:image\/\w+;base64,/, '');
              const imgBuffer = Buffer.from(base64Data, 'base64');
              const outDir = path.resolve(__dirname, 'public/assets/images');
              if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
              const outPath = path.join(outDir, 'spritesheet.png');
              fs.writeFileSync(outPath, imgBuffer);
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true, path: outPath }));
            } catch (err: any) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: err.message }));
            }
          });
        } else {
          res.statusCode = 405;
          res.end('Method Not Allowed');
        }
      });

      server.middlewares.use('/api/save-tiles', (req, res) => {
        if (req.method === 'POST') {
          const chunks: Buffer[] = [];
          req.on('data', chunk => chunks.push(chunk));
          req.on('end', () => {
            try {
              const body = Buffer.concat(chunks);
              const data = JSON.parse(body.toString());
              const tiles = data.tiles || {};
              const outDir = path.resolve(__dirname, 'public/assets/images');
              if (!fs.existsSync(outDir)) fs.mkdirSync(outDir, { recursive: true });
              let saved = 0;
              for (const [key, b64] of Object.entries(tiles)) {
                if (typeof b64 === 'string') {
                  const cleanB64 = b64.replace(/^data:image\/\w+;base64,/, '');
                  const buf = Buffer.from(cleanB64, 'base64');
                  fs.writeFileSync(path.join(outDir, `${key}.png`), buf);
                  saved++;
                }
              }
              res.setHeader('Content-Type', 'application/json');
              res.end(JSON.stringify({ success: true, count: saved }));
            } catch (err: any) {
              res.statusCode = 500;
              res.end(JSON.stringify({ error: err.message }));
            }
          });
        } else {
          res.statusCode = 405;
          res.end('Method Not Allowed');
        }
      });
    }
  };
}

export default defineConfig(() => {
  return {
    plugins: [react(), tailwindcss(), tilesetUploadPlugin()],
    resolve: {
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      port: 3000,
      host: '0.0.0.0',
      strictPort: true,
      hmr: false,
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
