import { EMBEDDING_MODEL } from '../config.ts';
import { getGeminiClient, isGeminiConfigured } from '../geminiClient.ts';

export interface EmbeddingBatchResult {
  vectors: number[][];
  model: string;
  dimension: number;
  mode: 'semantic' | 'lexical';
}

const BATCH_SIZE = 16;

async function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function embedBatchWithRetry(texts: string[], maxRetries = 2): Promise<number[][]> {
  const ai = getGeminiClient();
  let lastErr: unknown;

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const res = await ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: texts,
      });

      const embeddings = res.embeddings ?? [];
      if (embeddings.length !== texts.length) {
        throw new Error(`Expected ${texts.length} embeddings, received ${embeddings.length}`);
      }
      return embeddings.map((e) => {
        const vals = e.values;
        if (!Array.isArray(vals) || vals.length === 0) {
          throw new Error('Empty embedding vector returned by provider');
        }
        return vals;
      });
    } catch (err) {
      lastErr = err;
      if (attempt < maxRetries) {
        await sleep(500 * Math.pow(2, attempt));
      }
    }
  }
  throw lastErr;
}

export async function generateEmbeddings(texts: string[]): Promise<EmbeddingBatchResult> {
  if (texts.length === 0) {
    return { vectors: [], model: EMBEDDING_MODEL, dimension: 0, mode: 'lexical' };
  }

  if (!isGeminiConfigured()) {
    return { vectors: [], model: EMBEDDING_MODEL, dimension: 0, mode: 'lexical' };
  }

  try {
    const allVectors: number[][] = [];
    for (let i = 0; i < texts.length; i += BATCH_SIZE) {
      const batch = texts.slice(i, i + BATCH_SIZE).map((t) => t.slice(0, 8000));
      const vectors = await embedBatchWithRetry(batch);
      allVectors.push(...vectors);
    }
    const dimension = allVectors[0]?.length ?? 0;
    return {
      vectors: allVectors,
      model: EMBEDDING_MODEL,
      dimension,
      mode: dimension > 0 ? 'semantic' : 'lexical',
    };
  } catch (err) {
    console.warn(
      'Semantic embedding unavailable, falling back to BM25 lexical index:',
      err instanceof Error ? err.message : err
    );
    return { vectors: [], model: EMBEDDING_MODEL, dimension: 0, mode: 'lexical' };
  }
}

export async function embedQuery(query: string): Promise<number[] | null> {
  if (!isGeminiConfigured()) return null;
  try {
    const [vector] = await embedBatchWithRetry([query.slice(0, 4000)], 1);
    return vector ?? null;
  } catch {
    return null;
  }
}
