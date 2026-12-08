import { BadRequestError } from '../errors/AppError';
import type { AiClient } from '../interfaces/aiClient';
import type { ComplaintRepository } from '../repositories/complaint.repository';
import type { AuthUser } from '../types/auth';
import { withFileUrl, withFileUrls } from './fileLinks';
import { type RunRecorder, recordSingleStep } from './recordRun';
import type { UploadedFile, UploadService } from './upload.service';

/** Service documents (job cards, invoices, warranty books): stored, then read with OCR. */
export class DocumentService {
  constructor(
    private readonly complaints: ComplaintRepository,
    private readonly ai: AiClient,
    private readonly uploads: UploadService,
    private readonly runs?: RunRecorder,
  ) {}

  async upload(actor: AuthUser, file: UploadedFile, kind = 'SERVICE_DOCUMENT') {
    if (!actor.customerId) throw new BadRequestError('Only customers can upload service documents');
    const stored = await this.uploads.saveDocument(file, 'documents');

    let ocr: { text: string; engine: string } | null = null;
    let ocrError: string | null = null;
    const started = Date.now();
    try {
      ocr = await this.ai.ocr(stored.buffer, stored.filename, stored.mimeType);
    } catch (error) {
      ocrError = (error as Error).message; // keep the upload; the text can be extracted later
    }
    await recordSingleStep(this.runs, 'DOCUMENT', {
      agent: 'OCR', step: 'ocr', durationMs: Date.now() - started,
      summary: ocr ? `Read ${ocr.text.length} characters with ${ocr.engine}.` : `Could not read the document: ${ocrError}`,
      input: { kind, mime: stored.mimeType }, output: { engine: ocr?.engine ?? null, characters: ocr?.text.length ?? 0, error: ocrError },
    });

    const document = await this.complaints.createDocument({ customerId: actor.customerId, url: stored.url, storageKey: stored.key, kind, ocrText: ocr?.text ?? null });
    return { document: await withFileUrl(this.uploads.storage, document), ocrEngine: ocr?.engine ?? null, ocrError };
  }

  async list(actor: AuthUser) {
    if (!actor.customerId) throw new BadRequestError('Only customers have documents');
    return withFileUrls(this.uploads.storage, await this.complaints.listDocuments(actor.customerId));
  }
}
