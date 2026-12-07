import http from 'node:http';
import path from 'node:path';
import express from 'express';
import { initDatabase } from './server/db.ts';
import { registerRoutes } from './server/routes.ts';
import { setupWebSocket } from './server/ws.ts';

const PORT = Number(process.env.PORT) || 3000;

async function startServer() {
  initDatabase();

  const app = express();
  app.use(express.json({ limit: '10mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Serve user uploaded media safely
  app.use('/uploads', express.static(path.resolve(process.cwd(), 'uploads')));

  registerRoutes(app);

  const server = http.createServer(app);
  setupWebSocket(server);

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`VYGRAM server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start VYGRAM server:', err);
  process.exit(1);
});
