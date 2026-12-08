import { BadRequestError } from '../errors/AppError';
import type { AuthUser } from '../types/auth';
import type { WalkInInput } from '../validators/workflow.validator';
import type { AuthService } from './auth.service';
import type { BookingService } from './booking.service';
import type { ComplaintService } from './complaint.service';

/** A customer arrives without an appointment: register them if needed, diagnose, then schedule as soon as possible. */
export class WalkInService {
  constructor(
    private readonly complaints: ComplaintService,
    private readonly bookings: BookingService,
    private readonly accounts: Pick<AuthService, 'ensureWalkInCustomer' | 'inviteCustomer'>,
  ) {}

  async create(actor: AuthUser, input: WalkInInput) {
    const vehicleId = input.vehicleId ?? (await this.accounts.ensureWalkInCustomer(input.customer!, input.vehicle!)).vehicleId;
    const { complaint } = await this.complaints.submit(actor, { vehicleId, text: input.text }, { images: [] });
    const diagnosisId = complaint?.diagnosis?.id;
    if (!diagnosisId) throw new BadRequestError('Please describe what is wrong with the car.');
    const { customerUserId, ...booking } = await this.bookings.book(actor, { diagnosisId, source: 'WALK_IN' });
    // Only after the visit exists, so the email can say when it is. People who have signed in before get no invitation.
    const invite = await this.accounts.inviteCustomer(
      customerUserId, { serviceType: booking.serviceType, slotStart: booking.slotStart, confirmed: !booking.requiresApproval }, actor.id);
    return { complaintId: complaint.id, diagnosis: complaint.diagnosis, ...booking, invite };
  }
}
