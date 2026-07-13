export interface AiMessage {
  role: 'user' | 'assistant';
  content: string;
}

/** Metadata attached to every AI call for cost attribution and rate limiting. */
export interface AiCallMeta {
  tenantId: string;
  agentId:  string;
  costTag:  string;
  model?:   string;
}

export interface AiUsage {
  model:             string;
  promptTokens:      number;
  completionTokens:  number;
  totalTokens:       number;
  estimatedCostUsd:  number;
}

export interface AiCompleteOptions extends AiCallMeta {
  messages:   AiMessage[];
  system?:    string;
  maxTokens?: number;
}

export interface AiStreamOptions extends AiCompleteOptions {
  onChunk: (text: string) => void;
}

export interface AiEmbedOptions extends AiCallMeta {
  input: string;
  /** Voyage asymmetric embedding hint: 'query' for searches, 'document' for indexed content. */
  inputType?: 'query' | 'document';
}

export interface AiExtractOptions extends AiCallMeta {
  messages:   AiMessage[];
  schema:     Record<string, unknown>;
  system?:    string;
  maxTokens?: number;
}
