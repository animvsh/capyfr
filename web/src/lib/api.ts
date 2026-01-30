import type { StreamEvent, DeduplicatedLead, ParsedQuery } from '@/types';

const API_BASE = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:8000';

export interface DiscoveryOptions {
  maxResults?: number;
  timeout?: number;
  filters?: {
    minRating?: number;
    hasEmail?: boolean;
    hasPhone?: boolean;
    categories?: string[];
  };
  options?: {
    skipCache?: boolean;
    maxSources?: number;
  };
}

export interface StreamCallbacks {
  onStart?: (traceId: string) => void;
  onParsed?: (query: ParsedQuery) => void;
  onSources?: (sources: string[], count: number) => void;
  onLead?: (lead: DeduplicatedLead) => void;
  onProgress?: (completed: number, total: number, source?: string) => void;
  onComplete?: (leads: DeduplicatedLead[], processingTimeMs: number) => void;
  onError?: (error: string) => void;
}

export async function discoverLeadsStream(
  query: string,
  options: DiscoveryOptions = {},
  callbacks: StreamCallbacks = {}
): Promise<void> {
  let response: Response;
  
  try {
    response = await fetch(API_BASE, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Accept': 'text/event-stream',
      },
      body: JSON.stringify({
        query,
        maxResults: options.maxResults || 50,
        timeout: options.timeout || 30000,
        filters: options.filters,
        options: options.options,
      }),
    });
  } catch (networkError) {
    const errorMessage = networkError instanceof Error 
      ? `Network error: ${networkError.message}` 
      : 'Unable to connect to the server. Please check your connection.';
    callbacks.onError?.(errorMessage);
    throw new Error(errorMessage);
  }

  if (!response.ok) {
    const errorMessage = `Server error (${response.status}): ${response.statusText || 'Unknown error'}`;
    callbacks.onError?.(errorMessage);
    throw new Error(errorMessage);
  }

  const reader = response.body?.getReader();
  if (!reader) {
    throw new Error('No response body');
  }

  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;

      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n\n');
      buffer = lines.pop() || '';

      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const data = line.slice(6);
          if (data === '[DONE]') {
            return;
          }

          try {
            const event: StreamEvent = JSON.parse(data);
            handleStreamEvent(event, callbacks);
          } catch (e) {
            console.error('Failed to parse event:', e);
          }
        }
      }
    }
  } finally {
    reader.releaseLock();
  }
}

function handleStreamEvent(event: StreamEvent, callbacks: StreamCallbacks) {
  switch (event.type) {
    case 'start':
      callbacks.onStart?.((event.data as { traceId: string }).traceId);
      break;
    case 'parsed':
      callbacks.onParsed?.(event.data as ParsedQuery);
      break;
    case 'sources':
      const sourcesData = event.data as { sources: string[]; count: number };
      callbacks.onSources?.(sourcesData.sources, sourcesData.count);
      break;
    case 'lead':
      callbacks.onLead?.(event.data as DeduplicatedLead);
      break;
    case 'progress':
      const progressData = event.data as { completed: number; total: number; source?: string };
      callbacks.onProgress?.(progressData.completed, progressData.total, progressData.source);
      break;
    case 'complete':
      const completeData = event.data as { leads: DeduplicatedLead[]; processingTimeMs: number };
      callbacks.onComplete?.(completeData.leads, completeData.processingTimeMs);
      break;
    case 'error':
      callbacks.onError?.((event.data as { message: string }).message);
      break;
  }
}

// Non-streaming version for simpler use cases
export async function discoverLeads(
  query: string,
  options: DiscoveryOptions = {}
): Promise<{ leads: DeduplicatedLead[]; metrics: Record<string, unknown> }> {
  let response: Response;
  
  try {
    response = await fetch(API_BASE, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        query,
        maxResults: options.maxResults || 50,
        timeout: options.timeout || 30000,
        filters: options.filters,
        options: options.options,
      }),
    });
  } catch (networkError) {
    throw new Error(
      networkError instanceof Error 
        ? `Network error: ${networkError.message}` 
        : 'Unable to connect to the server. Please check your connection.'
    );
  }

  if (!response.ok) {
    throw new Error(`Server error (${response.status}): ${response.statusText || 'Unknown error'}`);
  }

  try {
    return await response.json();
  } catch {
    throw new Error('Invalid response from server');
  }
}
