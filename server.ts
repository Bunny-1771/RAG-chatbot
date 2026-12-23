import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { db } from './server/store/persistence.ts';
import { documentsRouter } from './server/routes/documents.ts';
import { chatsRouter } from './server/routes/chats.ts';
import { settingsRouter } from './server/routes/settings.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  db.init();

  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'folio-rag' });
  });

  app.use('/api/documents', documentsRouter);
  app.use('/api/chats', chatsRouter);
  app.use('/api/settings', settingsRouter);

  // Unknown API route 404
  app.use('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  // Global error handler
  app.use(
    (
      err: Error,
      _req: express.Request,
      res: express.Response,
      _next: express.NextFunction
    ) => {
      console.error('Server error:', err.message);
      if (res.headersSent) return;
      res.status(500).json({ error: 'Internal server error.' });
    }
  );

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Folio RAG server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Folio RAG server:', err);
  process.exit(1);
});
