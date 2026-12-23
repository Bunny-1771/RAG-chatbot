import { Router } from 'express';
import multer from 'multer';
import path from 'path';
import { z } from 'zod';
import {
  ALLOWED_EXTENSIONS,
  MAX_FILES_PER_UPLOAD,
  MAX_FILE_SIZE_BYTES,
  resolveSafeWorkspaceId,
} from '../config.ts';
import { db } from '../store/persistence.ts';
import {
  createAndQueueDocumentUpload,
  reindexStoredDocument,
} from '../ingestion/pipeline.ts';
import { generateDocumentSummary } from '../rag/orchestrator.ts';
import type { DocumentRecord, SummaryMode } from '../../shared/types.ts';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: MAX_FILES_PER_UPLOAD,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase();
    if (!ALLOWED_EXTENSIONS[ext]) {
      cb(
        new Error(
          `Unsupported file format "${ext || 'unknown'}". Allowed: PDF, DOCX, DOC, XLSX, XLS, CSV, TXT, MD.`
        )
      );
      return;
    }
    cb(null, true);
  },
});

const summarySchema = z.object({
  mode: z.enum(['complete', 'chapters', 'key_points', 'definitions', 'action_items']),
});

export const documentsRouter = Router();

function getWorkspace(req: { headers: Record<string, unknown>; query: Record<string, unknown> }) {
  return resolveSafeWorkspaceId(
    (req.headers['x-workspace-id'] as string | undefined) ??
      (req.query.workspaceId as string | undefined)
  );
}

documentsRouter.get('/', (req, res) => {
  const workspaceId = getWorkspace(req);
  const documents = db.listDocuments(workspaceId);
  res.json({ documents });
});

documentsRouter.post('/upload', (req, res) => {
  upload.array('files', MAX_FILES_PER_UPLOAD)(req, res, (err) => {
    if (err) {
      if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
        res.status(413).json({ error: `File exceeds the ${MAX_FILE_SIZE_BYTES / (1024 * 1024)} MB size limit.` });
        return;
      }
      res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed.' });
      return;
    }

    const files = (req.files as Express.Multer.File[] | undefined) ?? [];
    if (files.length === 0) {
      res.status(400).json({ error: 'No files provided.' });
      return;
    }

    const workspaceId = getWorkspace(req);
    const uploaded: Array<{ document: DocumentRecord; duplicate: boolean }> = [];

    for (const file of files) {
      const ext = path.extname(file.originalname).toLowerCase();
      const format = ALLOWED_EXTENSIONS[ext];
      if (!format) continue;

      if (file.buffer.length === 0) {
        res.status(400).json({ error: `File "${file.originalname}" is empty (0 bytes).` });
        return;
      }

      uploaded.push(
        createAndQueueDocumentUpload({
          workspaceId,
          originalFilename: file.originalname,
          format,
          buffer: file.buffer,
        })
      );
    }

    res.status(201).json({
      uploaded: uploaded.map((u) => u.document),
      duplicates: uploaded.filter((u) => u.duplicate).map((u) => u.document.filename),
    });
  });
});

documentsRouter.get('/:id', (req, res) => {
  const workspaceId = getWorkspace(req);
  const doc = db.getDocument(workspaceId, req.params.id);
  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  const units = db.getDocumentUnits(workspaceId, doc.id);
  res.json({ document: doc, units });
});

documentsRouter.get('/:id/chunks/:chunkId', (req, res) => {
  const workspaceId = getWorkspace(req);
  const chunk = db.getChunkById(workspaceId, req.params.chunkId);
  if (!chunk || chunk.documentId !== req.params.id) {
    res.status(404).json({ error: 'Chunk not found.' });
    return;
  }
  res.json({ chunk });
});

documentsRouter.post('/:id/reindex', async (req, res) => {
  const workspaceId = getWorkspace(req);
  const doc = await reindexStoredDocument(workspaceId, req.params.id);
  if (!doc) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  res.json({ document: doc });
});

documentsRouter.post('/:id/summarize', async (req, res) => {
  const parsed = summarySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid summary mode.' });
    return;
  }
  const workspaceId = getWorkspace(req);
  try {
    const summary = await generateDocumentSummary(
      workspaceId,
      req.params.id,
      parsed.data.mode as SummaryMode
    );
    res.json({ summary });
  } catch (err) {
    res.status(500).json({
      error: err instanceof Error ? err.message : 'Failed to generate document summary.',
    });
  }
});

documentsRouter.delete('/:id', (req, res) => {
  const workspaceId = getWorkspace(req);
  const ok = db.deleteDocument(workspaceId, req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Document not found.' });
    return;
  }
  res.json({ deleted: true, id: req.params.id });
});
