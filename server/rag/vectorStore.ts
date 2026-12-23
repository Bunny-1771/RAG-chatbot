import type { DocumentChunk } from '../../shared/types.ts';
import { db } from '../store/persistence.ts';

export interface ScoredChunk {
  chunk: DocumentChunk;
  score: number;
  vectorScore: number;
  lexicalScore: number;
  matchType: 'hybrid' | 'semantic' | 'lexical';
}

const STOP_WORDS = new Set([
  'the', 'a', 'an', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with',
  'by', 'from', 'as', 'is', 'was', 'are', 'were', 'be', 'been', 'being', 'have', 'has',
  'had', 'do', 'does', 'did', 'will', 'would', 'should', 'could', 'can', 'may', 'might',
  'this', 'that', 'these', 'those', 'it', 'its', 'they', 'them', 'their', 'we', 'our',
  'you', 'your', 'i', 'me', 'my', 'what', 'which', 'who', 'whom', 'where', 'when', 'why',
  'how', 'all', 'any', 'both', 'each', 'more', 'most', 'other', 'some', 'such', 'no',
  'nor', 'not', 'only', 'own', 'same', 'so', 'than', 'too', 'very', 'about', 'into',
]);

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9_.-]+/g, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length || a.length === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom > 0 ? dot / denom : 0;
}

function computeBm25Scores(query: string, chunks: DocumentChunk[]): Map<string, number> {
  const queryTerms = Array.from(new Set(tokenize(query)));
  const scores = new Map<string, number>();
  if (queryTerms.length === 0 || chunks.length === 0) return scores;

  const k1 = 1.5;
  const b = 0.75;

  const tokenizedDocs = chunks.map((chunk) => {
    const tokens = tokenize(`${chunk.documentName} ${chunk.unitLabel} ${chunk.text}`);
    const freq = new Map<string, number>();
    for (const t of tokens) {
      freq.set(t, (freq.get(t) ?? 0) + 1);
    }
    return { chunk, length: tokens.length, freq };
  });

  const avgLen =
    tokenizedDocs.reduce((sum, d) => sum + d.length, 0) / Math.max(1, tokenizedDocs.length);

  const docFreq = new Map<string, number>();
  for (const term of queryTerms) {
    let count = 0;
    for (const d of tokenizedDocs) {
      if (d.freq.has(term)) count++;
    }
    docFreq.set(term, count);
  }

  const N = tokenizedDocs.length;
  let maxScore = 0;

  for (const d of tokenizedDocs) {
    let score = 0;
    for (const term of queryTerms) {
      const tf = d.freq.get(term) ?? 0;
      if (tf === 0) continue;
      const df = docFreq.get(term) ?? 0;
      const idf = Math.log(1 + (N - df + 0.5) / (df + 0.5));
      const num = tf * (k1 + 1);
      const den = tf + k1 * (1 - b + b * (d.length / Math.max(1, avgLen)));
      score += idf * (num / den);
    }
    scores.set(d.chunk.id, score);
    if (score > maxScore) maxScore = score;
  }

  // Normalize to [0, 1]
  if (maxScore > 0) {
    for (const [id, val] of scores.entries()) {
      scores.set(id, val / maxScore);
    }
  }

  return scores;
}

export function hybridSearch(params: {
  workspaceId: string;
  query: string;
  queryVector: number[] | null;
  documentIds?: string[];
  topK: number;
  similarityThreshold: number;
  hybridWeightVector: number;
}): { results: ScoredChunk[]; mode: 'hybrid' | 'semantic' | 'lexical' } {
  const candidates = db.getWorkspaceChunks(params.workspaceId, params.documentIds);
  if (candidates.length === 0) {
    return { results: [], mode: 'lexical' };
  }

  const bm25Scores = computeBm25Scores(params.query, candidates);
  const vectorScores = new Map<string, number>();
  let hasAnyVectorMatch = false;

  if (params.queryVector && params.queryVector.length > 0) {
    for (const chunk of candidates) {
      const vec = db.getVector(chunk.id);
      if (vec && vec.length === params.queryVector.length) {
        const sim = Math.max(0, cosineSimilarity(params.queryVector, vec));
        vectorScores.set(chunk.id, sim);
        hasAnyVectorMatch = true;
      }
    }
  }

  const mode: 'hybrid' | 'semantic' | 'lexical' = hasAnyVectorMatch
    ? params.hybridWeightVector >= 0.99
      ? 'semantic'
      : 'hybrid'
    : 'lexical';

  const wVec = hasAnyVectorMatch ? Math.max(0, Math.min(1, params.hybridWeightVector)) : 0;
  const wLex = 1 - wVec;

  const scored: ScoredChunk[] = candidates.map((chunk) => {
    const vScore = vectorScores.get(chunk.id) ?? 0;
    const lScore = bm25Scores.get(chunk.id) ?? 0;
    const combined = vScore * wVec + lScore * wLex;
    return {
      chunk,
      score: combined,
      vectorScore: vScore,
      lexicalScore: lScore,
      matchType: mode,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  // Apply threshold with a floor fallback when semantic scores are slightly tight on lexical-only queries
  const effectiveThreshold = hasAnyVectorMatch ? params.similarityThreshold : Math.min(params.similarityThreshold, 0.12);
  let filtered = scored.filter((s) => s.score >= effectiveThreshold);

  // Ensure multi-document reasoning covers at least 1 strong chunk per selected document when comparing
  const distinctDocs = new Set(candidates.map((c) => c.documentId));
  if (distinctDocs.size > 1 && params.topK >= distinctDocs.size) {
    const picked = new Map<string, ScoredChunk>();
    // First pass: top chunk per doc if reasonably relevant
    for (const docId of distinctDocs) {
      const topForDoc = scored.find((s) => s.chunk.documentId === docId && s.score >= effectiveThreshold * 0.65);
      if (topForDoc) {
        picked.set(topForDoc.chunk.id, topForDoc);
      }
    }
    // Second pass: fill remaining topK slots by global rank
    for (const item of filtered) {
      if (picked.size >= params.topK) break;
      if (!picked.has(item.chunk.id)) {
        picked.set(item.chunk.id, item);
      }
    }
    filtered = Array.from(picked.values()).sort((a, b) => b.score - a.score);
  } else {
    filtered = filtered.slice(0, params.topK);
  }

  return { results: filtered.slice(0, params.topK), mode };
}
