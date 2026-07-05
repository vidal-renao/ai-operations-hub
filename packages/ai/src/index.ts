// T-0401: @hub/ai gateway — complete/stream/embed/extract + provider adapters (Anthropic)
export { complete, stream, embed, extract } from './gateway.js';
export type {
  AiMessage,
  AiCallMeta,
  AiUsage,
  AiCompleteOptions,
  AiStreamOptions,
  AiEmbedOptions,
  AiExtractOptions,
} from './types.js';
