# Folio RAG — Chat With Your Documents

A full-stack Retrieval-Augmented Generation (RAG) workspace built with **React**, **TypeScript**, **Tailwind CSS**, **Express**, and **@google/genai**. Upload multiple PDF, Word, Excel, CSV, TXT, or Markdown files and ask grounded questions with exact inline citations, source previews, deterministic spreadsheet calculations, and multi-provider LLM fallback.

## Architecture & Project Structure

```
├── server.ts                      # Express server entry point (API + Vite middleware)
├── shared/
│   └── types.ts                   # Shared TypeScript interfaces
├── server/
│   ├── config.ts                  # Limits, allowed extensions, provider catalog
│   ├── geminiClient.ts            # Server-side @google/genai client
│   ├── store/persistence.ts       # Atomic disk store (documents, units, chunks, vectors, chats)
│   ├── ingestion/
│   │   ├── pdfParser.ts           # Page-by-page PDF extraction + OCR fallback
│   │   ├── docxParser.ts          # Heading, paragraph & table extraction
│   │   ├── excelParser.ts         # Sheet, header & typed row extraction
│   │   ├── textParser.ts          # TXT & Markdown section extraction
│   │   ├── chunker.ts             # Overlapping structure-aware chunker
│   │   └── pipeline.ts            # Deduplication, async ingestion, smart suggestions
│   ├── rag/
│   │   ├── embeddings.ts          # gemini-embedding-2 batched embedding client
│   │   ├── vectorStore.ts         # Hybrid cosine vector + BM25 lexical search
│   │   ├── excelEngine.ts         # Deterministic sum/avg/min/max/median/stdDev engine
│   │   └── orchestrator.ts        # Grounded Q&A, prompt-injection defense, summarizer
│   ├── llm/
│   │   └── providerManager.ts     # Gemini, Groq, OpenRouter & HF fallback
│   └── routes/
│       ├── documents.ts           # /api/documents
│       ├── chats.ts               # /api/chats
│       └── settings.ts            # /api/settings
├── electron/
│   ├── main.cjs                   # Hardened Electron main process for Windows
│   └── preload.cjs                # Minimal sandboxed preload bridge
├── electron-builder.json          # Windows NSIS installer & portable .exe config
└── src/
    ├── App.tsx                    # Responsive workspace shell
    ├── index.css                  # Tailwind v4 + class-based dark theme
    ├── lib/
    │   ├── api.ts                 # Typed API client with XHR upload progress
    │   └── exportChat.ts          # TXT & PDF conversation export
    └── components/
        ├── Sidebar.tsx
        ├── WelcomeView.tsx
        ├── ChatView.tsx
        ├── InspectorDrawer.tsx
        ├── MarkdownContent.tsx
        └── SettingsModal.tsx
```

## API Endpoints

- `GET /api/health` — Server health check
- `GET /api/documents` — List workspace documents
- `POST /api/documents/upload` — Multi-file multipart upload (`files` field, max 20 MB each)
- `GET /api/documents/:id` — Document metadata + extracted pages/sheets/sections
- `GET /api/documents/:id/chunks/:chunkId` — Fetch single indexed chunk
- `POST /api/documents/:id/reindex` — Re-extract, re-chunk, and re-embed from stored file
- `POST /api/documents/:id/summarize` — Generate `complete`, `chapters`, `key_points`, `definitions`, or `action_items` summary
- `DELETE /api/documents/:id` — Remove document, stored file, chunks, and vectors
- `GET /api/chats` — List conversations
- `POST /api/chats` — Create conversation
- `GET /api/chats/:id` — Fetch conversation with messages & citations
- `POST /api/chats/:id/messages` — Ask a grounded RAG question
- `POST /api/chats/:id/clear` — Clear messages in a conversation
- `DELETE /api/chats/:id` — Delete conversation
- `GET /api/settings` — Provider health, embedding status, and RAG settings
- `PUT /api/settings` — Update preferred provider, models, fallback order, and retrieval parameters
- `POST /api/settings/providers/:providerId/test` — Live provider connectivity check

## Environment Variables

Configure these in **Settings > Secrets** (or `.env` for local runs). Keys remain strictly on the server:

- `GEMINI_API_KEY` — Primary LLM (`gemini-helium` / `gemini-3.5-flash-lite`) & embeddings (`gemini-embedding-2`)
- `GROQ_API_KEY` — Optional fallback (Groq)
- `OPENROUTER_API_KEY` — Optional fallback (OpenRouter)
- `HF_API_KEY` — Optional fallback (Hugging Face Inference)

## Local Development

```bash
npm install
npm run dev
```

## Building as a Native Windows Desktop App (.exe)

The repository includes Electron wrapper files (`electron/main.cjs`, `electron/preload.cjs`, and `electron-builder.json`) that bundle the web UI and local Express RAG backend into a native Windows application (storing documents safely inside `%APPDATA%\Folio RAG\data`).

On a Windows machine (with Node.js 22+ installed):

```bash
npm install
npm install -D electron electron-builder
npm run build
npx electron-builder --win
```

This outputs both an installer (`release/Folio RAG-0.0.0-x64.exe`) and a portable executable.

