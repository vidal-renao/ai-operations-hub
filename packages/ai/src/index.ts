// @hub/ai gateway — complete/stream/embed/extract + provider adapters (Anthropic LLM, Voyage embeddings)
export { complete, stream, embed, embedMany, extract, extractDocument } from './gateway.js';
export {
  EmbedTimeoutError, EmbedHttpError,
  VOYAGE_DEFAULT_MODEL, EMBEDDING_DIMENSIONS, embedTimeoutMs,
} from './voyage.js';
export type { EmbedInputType } from './voyage.js';
export type {
  AiMessage,
  AiCallMeta,
  AiUsage,
  AiCompleteOptions,
  AiStreamOptions,
  AiEmbedOptions,
  AiExtractOptions,
  AiExtractDocumentOptions,
  AiMediaInput,
} from './types.js';
