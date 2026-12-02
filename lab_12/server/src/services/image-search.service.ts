import type { SearchImageResponse } from "../types/image-rag.types.js";
import { getEmbeddingService } from "./openrouter-embedding.service.js";
import { getPgVectorService } from "./pgvector.service.js";
import { getRerankerAgentService } from "./reranker-agent.service.js";

const VECTOR_CANDIDATE_LIMIT = 20;
const MIN_VECTOR_SIMILARITY = 0.2;

export class ImageSearchService {
  async search(query: string): Promise<SearchImageResponse> {
    const trimmed = query.trim();
    const embedding = await getEmbeddingService().embedText(trimmed);
   
    const candidates = await getPgVectorService().searchByEmbedding(
      embedding,
      VECTOR_CANDIDATE_LIMIT,
      MIN_VECTOR_SIMILARITY
    );
   // dog => [1,2,3,4] => DB []
    if (candidates.length === 0) {
      return { query: trimmed, results: [] }; // fallback go to regular sql query on keywords or before
    } // flower // trash // missle 

    const reranked = await getRerankerAgentService().rerank({
      query: trimmed, //plain text => cars 
      candidates: candidates.map((candidate) => ({
        id: candidate.id,
        title: candidate.title,
        description: candidate.description,
        tags: candidate.tags,
        objects: candidate.objects,
        extractedText: candidate.extractedText,
        indexedText: candidate.indexedText,
        similarity: candidate.similarity,
      })),
    });

    console.log("candidates", candidates);
    console.log("reranked", reranked);
   
    const candidateById = new Map(candidates.map((c) => [c.id, c]));

    const results = reranked.results
      .map((item) => {
        const candidate = candidateById.get(item.id);
        if (!candidate) return null;

        return {
          id: candidate.id,
          imageUrl: candidate.imageUrl,
          title: candidate.title,
          description: candidate.description,
          tags: candidate.tags,
          objects: candidate.objects,
          similarity: candidate.similarity,
          relevanceScore: item.relevanceScore,
          rerankerReason: item.reason,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item !== null);

    return { query: trimmed, results };
  }
}

let imageSearchService: ImageSearchService | null = null;

export function getImageSearchService(): ImageSearchService {
  if (!imageSearchService) {
    imageSearchService = new ImageSearchService();
  }
  return imageSearchService;
}
