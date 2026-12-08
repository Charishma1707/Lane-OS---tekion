import { bayOutOn, onLeaveOn } from '../utils/availability';
import { toAppLanguage, type AppLanguage } from '../config/languages';
import { INSPECTION_FAULT } from '../config/serviceCatalog';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../errors/AppError';
import type { FileStorage } from '../interfaces/fileStorage';
import type { TechnicianDirectoryRepository } from '../repositories/technicianDirectory.repository';
import type { AuthUser } from '../types/auth';
import { addMinutes, istDateKey, istDayRange } from '../utils/time';
import type { BookingInput, BookingService } from './booking.service';
import { localise } from './content.service';
import { withFileUrl } from './fileLinks';
import { freeStarts, type Busy } from './technicianSlots';
import type { UploadService, UploadedFile } from './upload.service';
import { currentMinuteOfDay } from './workflow/clock';

const DAYS_AHEAD = 7;
const DAY_MS = 86_400_000;
const CHECKUP_MINUTES = 60;
const EXPLANATION = 'A technician needs to inspect the car to find out what is needed. The cost is confirmed after the inspection.';

export interface CheckupInput { vehicleId: string; date: string; time: string; problem: string; extraServices?: BookingInput['extraServices'] }

type Row = NonNullable<Awaited<ReturnType<TechnicianDirectoryRepository['technician']>>>;

const hhmm = (date: Date) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(date);

/** What customers see about technicians, booking a check-up with one, rating a visit, and the technician's photo. */
export class TechnicianDirectoryService {
  constructor(
    private readonly repo: TechnicianDirectoryRepository,
    private readonly files: FileStorage,
    private readonly uploads: Pick<UploadService, 'saveImage'>,
    private readonly booking: Pick<BookingService, 'book'>,
    private readonly now: () => Date = () => new Date(),
    private readonly planMinute: (now: Date) => number = currentMinuteOfDay,
  ) {}

  async list(actor: AuthUser, lang: AppLanguage) {
    const dealershipId = await this.dealershipOf(actor);
    const [technicians, shared] = await Promise.all([this.repo.technicians(dealershipId), this.shared(dealershipId)]);
    return Promise.all(technicians.map(async (t) => {
      const { days: _days, ...card } = await this.card(t, lang, shared);
      return card;
    }));
  }

  async detail(actor: AuthUser, id: string, lang: AppLanguage) {
    const dealershipId = await this.dealershipOf(actor);
    const technician = await this.require(id, dealershipId);
    const [shared, reviews, types, visits] = await Promise.all([
      this.shared(dealershipId), this.repo.reviews(id), this.repo.serviceTypes(),
      actor.customerId ? this.repo.visitsWith(actor.customerId, id) : [],
    ]);
    const local = types.map((type) => ({ english: type.name, ...localise(type, toAppLanguage(lang), ['name', 'description']) }));
    const names = new Map(local.map((s) => [s.english, s.name]));
    return {
      ...(await this.card(technician, lang, shared)),
      reviews,
      // Only what is on offer and this person is trained for. Labour cost and other internal fields stay private.
      services: local.filter((s) => s.active && technician.skills.includes(s.skill))
        .map(({ id: serviceId, name, description, durationMin, priceFromInr }) => ({ id: serviceId, name, description, durationMin, priceFromInr })),
      myVisits: visits.map((v) => ({
        appointmentId: v.id, service: names.get(v.serviceType) ?? v.serviceType, date: v.slotStart,
        vehicle: `${v.vehicle.make} ${v.vehicle.model}, ${v.vehicle.registrationNo}`, rating: v.rating, totalInr: v.invoice?.totalInr ?? null,
      })),
    };
  }

  /** The customer picks a free time and says what is wrong; the technician finds out the rest, so there is no price yet. */
  async bookCheckup(actor: AuthUser, technicianId: string, input: CheckupInput) {
    if (!actor.customerId) throw new ForbiddenError('Only customers can book here');
    const vehicle = await this.repo.vehicle(input.vehicleId);
    if (!vehicle || vehicle.customerId !== actor.customerId) throw new NotFoundError('Vehicle');
    const dealershipId = await this.dealershipOf(actor);
    const technician = await this.require(technicianId, dealershipId);
    const shared = await this.shared(dealershipId);
    const open = this.freeDays(technician, shared).find((d) => d.date === input.date);
    if (!open?.times.some((start) => hhmm(start) === input.time)) throw new ConflictError('That time was just taken. Please choose another time.');

    const { complaintId, diagnosisId } = await this.repo.createCheckup({
      customerId: actor.customerId, vehicleId: vehicle.id, text: input.problem, language: 'en',
      fault: INSPECTION_FAULT, severity: shared.checkup?.severity ?? 'MEDIUM', minutes: shared.checkup?.durationMin ?? CHECKUP_MINUTES, explanation: EXPLANATION,
    });
    try {
      return await this.booking.book(actor, {
        diagnosisId, preferredDate: input.date, preferredTime: input.time, customerNote: input.problem, technicianId, exactTime: true,
        extraServices: input.extraServices,
      });
    } catch (error) {
      // Nothing was booked, so the problem is not kept as a half-finished request.
      await this.repo.deleteComplaint(complaintId).catch((e: Error) => console.error('Could not remove an unbooked check-up:', e.message));
      throw error;
    }
  }

  async rate(actor: AuthUser, appointmentId: string, input: { stars: number; comment?: string }) {
    const visit = await this.repo.appointmentForRating(appointmentId);
    // Someone else's visit looks the same as one that does not exist.
    if (!visit || !actor.customerId || visit.customerId !== actor.customerId) throw new NotFoundError('Appointment');
    if (visit.status !== 'COMPLETED' || !visit.technicianId) throw new BadRequestError('You can rate a visit once it is finished');
    if (visit.rating) throw new ConflictError('You have already rated this visit');
    const comment = input.comment?.trim();
    return this.repo.createRating({
      appointmentId, technicianId: visit.technicianId, customerId: actor.customerId, stars: input.stars, ...(comment ? { comment } : {}),
    });
  }

  async setPhoto(actor: AuthUser, file: UploadedFile) {
    if (!actor.technicianId) throw new ForbiddenError('This account is not linked to a technician profile');
    const { key } = await this.uploads.saveImage(file, 'technicians');
    await this.repo.setPhoto(actor.technicianId, key);
    return { photoUrl: await this.link(key) };
  }

  private async card(t: Row, lang: AppLanguage, shared: Awaited<ReturnType<TechnicianDirectoryService['shared']>>) {
    const days = this.freeDays(t, shared);
    const rating = shared.ratings.get(t.id);
    return {
      id: t.id, name: t.name, photoUrl: await this.link(t.photoKey),
      skills: t.skills.map((code) => shared.skills.get(code)).filter((s) => s !== undefined).map((s) => localise(s, toAppLanguage(lang), ['name']).name),
      languages: t.languages, specializations: t.specializations, experienceYears: t.experienceYears, bio: t.bio,
      shiftStartMin: t.shiftStartMin, shiftEndMin: t.shiftEndMin, accepting: !onLeaveOn(t, istDateKey(this.now())),
      rating: { average: rating ? Math.round((rating._avg.stars ?? 0) * 10) / 10 : null, count: rating?._count._all ?? 0 },
      nextFree: days.find((d) => d.times.length)?.times[0].toISOString() ?? null,
      days: days.map((d) => ({ date: d.date, times: d.times.map(hhmm) })),
    };
  }

  /** Everything the free times and cards need, read once however many technicians there are. */
  private async shared(dealershipId: string) {
    const today = istDayRange(this.now()).start;
    const [skills, ratings, bays, visits, checkup] = await Promise.all([
      this.repo.skills(), this.repo.ratingSummary(), this.repo.bays(dealershipId),
      this.repo.busy(dealershipId, today, new Date(today.getTime() + DAYS_AHEAD * DAY_MS)), this.repo.checkupService(INSPECTION_FAULT),
    ]);
    return {
      skills: new Map(skills.map((s) => [s.code, s])),
      ratings: new Map(ratings.map((r) => [r.technicianId, r])),
      bays,
      busy: visits.map((v): Busy => ({ start: v.slotStart, end: v.slotEnd, technicianId: v.technicianId, bayId: v.bayId })),
      checkup,
    };
  }

  private freeDays(t: Row, shared: Awaited<ReturnType<TechnicianDirectoryService['shared']>>): { date: string; times: Date[] }[] {
    if (t.status === 'ON_LEAVE' && !t.leaveUntil) return []; // on leave with no end date
    const now = this.now();
    const today = istDayRange(now).start;
    // The planner's idea of "now" can be set later than the clock (demo mode), and it books nothing before it.
    const planNow = addMinutes(today, this.planMinute(now));
    return Array.from({ length: DAYS_AHEAD }, (_, offset) => {
      const dayStart = new Date(today.getTime() + offset * DAY_MS);
      const date = istDateKey(dayStart);
      // No times on their leave days, and a bay under maintenance that day is not offered.
      if (onLeaveOn(t, date)) return { date, times: [] };
      const bayIds = shared.bays.filter((b) => !bayOutOn(b, date)).map((b) => b.id);
      const times = freeStarts({
        dayStart, shiftStartMin: t.shiftStartMin, shiftEndMin: t.shiftEndMin, durationMin: shared.checkup?.durationMin ?? CHECKUP_MINUTES,
        now: planNow > now ? planNow : now, technicianId: t.id, bayIds, busy: shared.busy,
      });
      return { date, times };
    });
  }

  private async link(photoKey: string | null): Promise<string | null> {
    if (!photoKey) return null;
    return (await withFileUrl(this.files, { url: '', storageKey: photoKey })).url || null;
  }

  private async dealershipOf(actor: AuthUser) {
    const id = actor.dealershipId ?? (await this.repo.primaryDealershipId());
    if (!id) throw new BadRequestError('No dealership is configured');
    return id;
  }

  private async require(id: string, dealershipId: string) {
    const technician = await this.repo.technician(id, dealershipId);
    if (!technician) throw new NotFoundError('Technician');
    return technician;
  }
}
