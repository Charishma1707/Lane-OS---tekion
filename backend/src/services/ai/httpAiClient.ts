import type { PaperFields } from '../../utils/documentCheck';
import { env } from '../../config/env';
import { UpstreamError } from '../../errors/AppError';
import type { AiClient, MaintenanceReviewRequest, MaintenanceReviewResult, VehicleDocumentReading } from '../../interfaces/aiClient';
import type { AssistantReply } from '../../types/assistant';
import type { IntakeResult, WorkflowResponse } from '../../types/ai';

/** REST client for the Python AI service. All failures surface as UpstreamError (HTTP 502/503). */
export class HttpAiClient implements AiClient {
  constructor(
    private readonly baseUrl: string = env.AI_SERVICE_URL,
    private readonly timeoutMs: number = env.AI_SERVICE_TIMEOUT_MS,
    private readonly apiKey: string | undefined = env.AI_SERVICE_API_KEY,
  ) {}

  private async request<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
    const headers: Record<string, string> = { ...(init.headers as Record<string, string>) };
    if (this.apiKey) headers['x-api-key'] = this.apiKey;
    if (init.json !== undefined) headers['content-type'] = 'application/json';

    let response: Response;
    try {
      response = await fetch(`${this.baseUrl}${path}`, {
        method: init.method ?? 'GET', headers,
        body: init.json !== undefined ? JSON.stringify(init.json) : init.body,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch (error) {
      throw new UpstreamError('The AI service is unreachable. Is it running?', { cause: (error as Error).message });
    }
    if (!response.ok) {
      const detail = await response.json().catch(() => ({}));
      const message = typeof detail?.detail === 'string' ? detail.detail : `AI service returned ${response.status}`;
      throw new UpstreamError(message, { status: response.status });
    }
    return (await response.json()) as T;
  }

  private upload<T>(path: string, file: Buffer, filename: string, mimeType: string): Promise<T> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(file)], { type: mimeType }), filename);
    return this.request<T>(path, { method: 'POST', body: form });
  }

  intakeTurn(request: Parameters<AiClient['intakeTurn']>[0]): Promise<IntakeResult> {
    return this.request('/v1/intake/turn', { method: 'POST', json: request });
  }
  transcribe(audio: Buffer, filename: string, mimeType: string) {
    return this.upload<{ text: string; language: string; engine: string }>('/v1/perception/transcribe', audio, filename, mimeType);
  }
  ocr(image: Buffer, filename: string, mimeType: string) {
    return this.upload<{ text: string; engine: string }>('/v1/perception/ocr', image, filename, mimeType);
  }
  readVehicleDocument(file: Buffer, filename: string, mimeType: string) {
    return this.upload<VehicleDocumentReading>('/v1/perception/vehicle-document', file, filename, mimeType);
  }
  checkDocument(text: string) {
    return this.request<{ kinds: string[]; fields: PaperFields }>('/v1/documents/check', { method: 'POST', json: { text } });
  }
  runBooking(input: Parameters<AiClient['runBooking']>[0]): Promise<WorkflowResponse> {
    return this.request('/v1/workflows/booking', { method: 'POST', json: input });
  }
  assistantAsk(message: string, language: string, inputEnglish = false, history: { role: 'customer' | 'assistant'; text: string }[] = [], topic = '') {
    return this.request<AssistantReply>('/v1/assistant/ask', { method: 'POST', json: { message, language, inputEnglish, history, topic } });
  }
  speak(text: string, language: string) {
    return this.request<{ audioBase64: string; mimeType: string; engine: string }>('/v1/speech/tts', { method: 'POST', json: { text, language } });
  }
  async translate(text: string, target: string, source = 'en') {
    const result = await this.request<{ text: string }>('/v1/translate', { method: 'POST', json: { text, target, source } });
    return result.text;
  }
  async searchKnowledge(query: string, filters: Record<string, string> = {}, k = 3) {
    const result = await this.request<{ hits: { title: string; heading: string; snippet: string; source: string }[] }>('/v1/rag/search', { method: 'POST', json: { query, k, filters } });
    return result.hits.map(({ title, heading, snippet, source }) => ({ title, heading, snippet, source }));
  }
  reviewMaintenance(request: MaintenanceReviewRequest) {
    return this.request<MaintenanceReviewResult>('/v1/maintenance/review', { method: 'POST', json: request });
  }
  classifyComplaint(text: string) {
    return this.request<{ available: boolean; component: string | null; score: number | null; sure: boolean }>('/v1/components/classify', { method: 'POST', json: { text } });
  }
  status() {
    return this.request<Record<string, unknown>>('/v1/status');
  }
}
