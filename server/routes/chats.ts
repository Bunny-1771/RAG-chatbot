import { Router } from 'express';
import { v4 as uuidv4 } from 'uuid';
import { z } from 'zod';
import { resolveSafeWorkspaceId } from '../config.ts';
import { db } from '../store/persistence.ts';
import { answerRagQuestion } from '../rag/orchestrator.ts';
import type { ChatMessage, ChatThread } from '../../shared/types.ts';

const askSchema = z.object({
  question: z.string().trim().min(1).max(4000),
  documentIds: z.array(z.string().min(1)).optional(),
  responseStyle: z.enum(['concise', 'detailed']).optional(),
});

export const chatsRouter = Router();

function getWorkspace(req: { headers: Record<string, unknown>; query: Record<string, unknown> }) {
  return resolveSafeWorkspaceId(
    (req.headers['x-workspace-id'] as string | undefined) ??
      (req.query.workspaceId as string | undefined)
  );
}

chatsRouter.get('/', (req, res) => {
  const workspaceId = getWorkspace(req);
  const chats = db.listChats(workspaceId).map((c) => ({
    id: c.id,
    title: c.title,
    createdAt: c.createdAt,
    updatedAt: c.updatedAt,
    messageCount: c.messages.length,
  }));
  res.json({ chats });
});

chatsRouter.post('/', (req, res) => {
  const workspaceId = getWorkspace(req);
  const now = new Date().toISOString();
  const title =
    typeof req.body?.title === 'string' && req.body.title.trim()
      ? req.body.title.trim().slice(0, 80)
      : 'New Chat';
  const thread: ChatThread = {
    id: uuidv4(),
    workspaceId,
    title,
    createdAt: now,
    updatedAt: now,
    messages: [],
  };
  db.upsertChat(thread);
  res.status(201).json({ chat: thread });
});

chatsRouter.get('/:id', (req, res) => {
  const workspaceId = getWorkspace(req);
  const chat = db.getChat(workspaceId, req.params.id);
  if (!chat) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json({ chat });
});

chatsRouter.post('/:id/messages', async (req, res) => {
  const parsed = askSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid question (1–4000 characters).' });
    return;
  }

  const workspaceId = getWorkspace(req);
  const chat = db.getChat(workspaceId, req.params.id);
  if (!chat) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }

  const userMsg: ChatMessage = {
    id: uuidv4(),
    role: 'user',
    content: parsed.data.question,
    createdAt: new Date().toISOString(),
    documentScopeIds: parsed.data.documentIds,
  };

  if (chat.messages.length === 0) {
    chat.title = parsed.data.question.slice(0, 60) + (parsed.data.question.length > 60 ? '...' : '');
  }

  const priorHistory = [...chat.messages];
  chat.messages.push(userMsg);
  chat.updatedAt = new Date().toISOString();
  db.upsertChat(chat);

  try {
    const ragResult = await answerRagQuestion({
      workspaceId,
      question: parsed.data.question,
      history: priorHistory,
      documentIds: parsed.data.documentIds,
      responseStyleOverride: parsed.data.responseStyle,
    });

    const assistantMsg: ChatMessage = {
      id: uuidv4(),
      role: 'assistant',
      content: ragResult.answer,
      createdAt: new Date().toISOString(),
      citations: ragResult.citations,
      calculations: ragResult.calculations,
      providerUsed: ragResult.providerUsed,
      modelUsed: ragResult.modelUsed,
      retrievalMode: ragResult.retrievalMode,
      documentScopeIds: parsed.data.documentIds,
      grounded: ragResult.grounded,
    };

    chat.messages.push(assistantMsg);
    chat.updatedAt = new Date().toISOString();
    db.upsertChat(chat);

    res.json({ userMessage: userMsg, assistantMessage: assistantMsg, chat });
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : 'Failed to generate answer.';
    const assistantMsg: ChatMessage = {
      id: uuidv4(),
      role: 'assistant',
      content: errorMsg,
      createdAt: new Date().toISOString(),
      error: errorMsg,
      grounded: false,
    };
    chat.messages.push(assistantMsg);
    chat.updatedAt = new Date().toISOString();
    db.upsertChat(chat);
    res.status(500).json({ error: errorMsg, userMessage: userMsg, assistantMessage: assistantMsg, chat });
  }
});

chatsRouter.post('/:id/clear', (req, res) => {
  const workspaceId = getWorkspace(req);
  const chat = db.getChat(workspaceId, req.params.id);
  if (!chat) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  chat.messages = [];
  chat.title = 'New Chat';
  chat.updatedAt = new Date().toISOString();
  db.upsertChat(chat);
  res.json({ chat });
});

chatsRouter.delete('/:id', (req, res) => {
  const workspaceId = getWorkspace(req);
  const ok = db.deleteChat(workspaceId, req.params.id);
  if (!ok) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  res.json({ deleted: true, id: req.params.id });
});
