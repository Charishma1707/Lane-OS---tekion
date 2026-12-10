import { toAppLanguage, type AppLanguage } from '../config/languages';
import { BadRequestError, UpstreamError } from '../errors/AppError';
import type { AiClient } from '../interfaces/aiClient';
import type { AssistantReply } from '../types/assistant';
import type { AuthUser } from '../types/auth';
import type { ChatTurn } from '../validators/assistant.validator';
import { bookingAnswer, statusAnswer, type OpenVisit } from './visitAnswers';
import type { UploadedFile } from './upload.service';
import { recordSingleStep, type RunRecorder } from './recordRun';


/**
 * The chat's entry point: typed question, spoken question, and text to speech. The AI service decides where a message
 * belongs; for status and booking, the answer comes from the customer's own bookings. Only the record of the run is kept.
 */
export class AssistantService {
  constructor(private readonly ai: AiClient, private readonly visits?: { openFor(customerId: string): PromiseLike<OpenVisit[]> }, private readonly runs?: RunRecorder) {}

  /** `history`: the earlier turns of this chat, oldest first, so a follow-up such as "what may be the problem?" keeps its subject.
   *  `topic`: the previous reply's topic, which keeps the subject after the message that named it leaves `history`. */
  async ask(message: string, language: AppLanguage, actor?: AuthUser, history: ChatTurn[] = [], topic = ''): Promise<AssistantReply> {
    return this.route(message, language, () => this.ai.assistantAsk(message, language, false, history, topic), actor);
  }

  /** Voice question: transcribe (Sarvam, English text + detected language), then answer in that language. */
  async askByVoice(audio: UploadedFile, preferred?: AppLanguage, actor?: AuthUser, history: ChatTurn[] = [], topic = ''): Promise<AssistantReply & { transcript: string }> {
    const heard = await this.ai.transcribe(audio.buffer, audio.originalname, audio.mimetype.split(';')[0]);
    if (!heard.text) throw new UpstreamError('I could not hear that clearly. Please try again or type your question.');
    const language = preferred ?? toAppLanguage(heard.language);
    // Speech comes back as English text (so the answer is understood); the customer sees their words in their own language.
    const shownTranscript = language === 'en' ? Promise.resolve(heard.text) : this.ai.translate(heard.text, language).catch(() => heard.text);
    const [reply, transcript] = await Promise.all([
      this.route(heard.text, language, () => this.ai.assistantAsk(heard.text, language, true, history, topic), actor, 'voice'),
      shownTranscript,
    ]);
    return { ...reply, transcript };
  }

  private async route(message: string, language: AppLanguage, ask: () => Promise<AssistantReply>, actor?: AuthUser, by = 'typing') {
    const started = Date.now();
    const routed = await ask();
    const reply = await this.fromBookings(routed, language, actor);
    await recordSingleStep(this.runs, 'ASSISTANT', {
      agent: 'Chat Assistant', step: 'route_message', summary: `Treated the message as ${reply.intent ?? 'a general question'}.`, durationMs: Date.now() - started,
      input: { message, language, askedBy: by }, output: { fromAiService: routed, shownToCustomer: reply },
    });
    return reply;
  }

  private async fromBookings(reply: AssistantReply, language: AppLanguage, actor?: AuthUser): Promise<AssistantReply> {
    if ((reply.intent !== 'STATUS' && reply.intent !== 'BOOKING') || !actor?.customerId || !this.visits) return reply;
    const open = await this.visits.openFor(actor.customerId);
    const { answer, actions } = reply.intent === 'STATUS' ? statusAnswer(open) : bookingAnswer(open);
    let translated = true;
    const local = async (text: string) => {
      if (language === 'en') return text;
      try {
        return await this.ai.translate(text, language);
      } catch {
        translated = false;
        return text;
      }
    };
    const shown = await local(answer);
    const labels = await Promise.all(actions.map(async (a) => ({ ...a, label: await local(a.label) })));
    return { ...reply, answer: shown, answerEnglish: answer, language: translated ? language : 'en', translated, actions: labels };
  }

  async speak(text: string, language: AppLanguage) {
    if (!text.trim()) throw new BadRequestError('Nothing to speak');
    return this.ai.speak(text, language);
  }
}
