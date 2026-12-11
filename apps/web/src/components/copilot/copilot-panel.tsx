'use client';

import { useState, useRef, useEffect } from 'react';
import type { AiMessage } from '@hub/ai';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

interface GroundingInfo {
  sources: number;
}

interface Props {
  tenantSlug: string;
  placeholder: string;
  sendLabel:   string;
  groundedLabel: string;
  emptyLabel:    string;
  limitLabel:    string;
  requestFailedLabel: string;
}

export function CopilotPanel({
  tenantSlug,
  placeholder,
  sendLabel,
  groundedLabel,
  emptyLabel,
  limitLabel,
  requestFailedLabel,
}: Props) {
  const [messages,   setMessages]   = useState<Message[]>([]);
  const [input,      setInput]      = useState('');
  const [streaming,  setStreaming]  = useState(false);
  const [grounding,  setGrounding]  = useState<GroundingInfo | null>(null);
  const [error,      setError]      = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  async function send() {
    const text = input.trim();
    if (!text || streaming) return;

    setInput('');
    setError(null);
    setGrounding(null);

    const userMsg: Message = { role: 'user', content: text };
    setMessages((prev) => [...prev, userMsg]);

    const assistantPlaceholder: Message = { role: 'assistant', content: '' };
    setMessages((prev) => [...prev, assistantPlaceholder]);
    setStreaming(true);

    const history: AiMessage[] = messages.map((m) => ({
      role:    m.role,
      content: m.content,
    }));

    try {
      const res = await fetch('/api/copilot/stream', {
        method:  'POST',
        headers: { 'Content-Type': 'application/json' },
        body:    JSON.stringify({ tenantSlug, message: text, history }),
      });

      if (res.status === 429) {
        setMessages((prev) => prev.slice(0, -1));
        setError(limitLabel);
        setStreaming(false);
        return;
      }

      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          const json = line.slice(6).trim();
          if (!json) continue;

          try {
            const event = JSON.parse(json) as
              | { type: 'grounded'; sources: number }
              | { type: 'delta'; content: string }
              | { type: 'done'; usage: unknown }
              | { type: 'error'; message: string };

            if (event.type === 'grounded') {
              setGrounding({ sources: event.sources });
            } else if (event.type === 'delta') {
              setMessages((prev) => {
                const copy = [...prev];
                const last = copy[copy.length - 1];
                if (last?.role === 'assistant') {
                  copy[copy.length - 1] = { ...last, content: last.content + event.content };
                }
                return copy;
              });
            } else if (event.type === 'error') {
              setError(requestFailedLabel);
            }
          } catch {
            // ignore parse errors on partial lines
          }
        }
      }
    } catch {
      setError(requestFailedLabel);
      setMessages((prev) => prev.slice(0, -1));
    } finally {
      setStreaming(false);
    }
  }

  function handleKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void send();
    }
  }

  return (
    <div className="flex flex-col h-full">
      {/* Grounded indicator (T-0404 trust surface) */}
      {grounding !== null && (
        <div
          className="flex items-center gap-2 px-4 py-2 bg-success/10 border-b border-success/20 text-success text-small"
          role="status"
          aria-live="polite"
        >
          <span aria-hidden>✦</span>
          <span>
            {groundedLabel.replace('{n}', String(grounding.sources))}
          </span>
        </div>
      )}

      {/* Message thread */}
      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <p className="text-hub-slate-400 text-center py-16 text-body">{emptyLabel}</p>
        )}
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              className={`max-w-[80%] rounded-lg px-4 py-2.5 text-body whitespace-pre-wrap ${
                msg.role === 'user'
                  ? 'bg-primary text-white'
                  : 'bg-hub-slate-100 text-ink'
              }`}
            >
              {msg.content}
              {msg.role === 'assistant' && streaming && idx === messages.length - 1 && (
                <span className="inline-block w-1.5 h-4 ml-0.5 bg-current animate-pulse rounded-sm align-middle" />
              )}
            </div>
          </div>
        ))}
        {error && (
          <p className="text-red-600 text-small text-center">{error}</p>
        )}
        <div ref={bottomRef} />
      </div>

      {/* Input area */}
      <div className="border-t border-hub-slate-200 p-4">
        <div className="flex gap-2">
          <textarea
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKey}
            placeholder={placeholder}
            rows={2}
            disabled={streaming}
            className="flex-1 resize-none rounded-md border border-hub-slate-200 px-3 py-2 text-body text-ink placeholder-hub-slate-400 focus:outline-none focus:ring-2 focus:ring-primary/40 disabled:opacity-50"
            aria-label={placeholder}
          />
          <button
            onClick={() => void send()}
            disabled={streaming || !input.trim()}
            className="self-end px-4 py-2 rounded-md bg-primary text-white text-body font-medium hover:opacity-90 transition-opacity disabled:opacity-40"
            aria-label={sendLabel}
          >
            {sendLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
