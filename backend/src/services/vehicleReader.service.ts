import { BadRequestError, ForbiddenError, UpstreamError } from '../errors/AppError';
import type { AiClient } from '../interfaces/aiClient';
import type { AuthUser } from '../types/auth';
import type { UploadedFile } from './upload.service';
import { recordSingleStep, type RunRecorder } from './recordRun';

const READABLE = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

/**
 * Reads a registration certificate or past invoice so the vehicle form can be filled in. Nothing is stored here:
 * the customer checks the details, and only what they save is kept.
 */
export class VehicleReaderService {
  constructor(private readonly ai: Pick<AiClient, 'readVehicleDocument'>, private readonly runs?: RunRecorder) {}

  async read(actor: AuthUser, file: UploadedFile) {
    if (!actor.customerId) throw new ForbiddenError('Only customers can register vehicles');
    const mime = file.mimetype.split(';')[0];
    if (!READABLE.has(mime)) throw new BadRequestError('Upload a photo (JPG, PNG, WebP) or a PDF');
    try {
      const started = Date.now();
      const { documentType, fields, engine } = await this.ai.readVehicleDocument(file.buffer, file.originalname, mime);
      // The document itself and its text are never recorded: they carry the owner's name and address.
      await recordSingleStep(this.runs, 'DOCUMENT', {
        agent: 'Document Reader', step: 'read_document', summary: `Read ${Object.keys(fields).length} details from a ${documentType.toLowerCase()}.`, durationMs: Date.now() - started,
        input: { fileType: mime, bytes: file.size }, output: { documentType, engine, fieldsFound: Object.keys(fields) },
      });
      return { documentType, fields };
    } catch (error) {
      console.warn('Could not read a vehicle document:', (error as Error).message);
      throw new UpstreamError('We could not read this document. Please type the details instead.');
    }
  }
}
