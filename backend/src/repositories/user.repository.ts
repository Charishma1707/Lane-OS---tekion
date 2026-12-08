import type { Prisma, PrismaClient } from '@prisma/client';
import { randomBytes } from 'node:crypto';
import type { InviteTechnicianInput, RegisterInput, VehicleInput, WalkInCustomer } from '../validators/auth.validator';

const withProfiles = { customer: true, technician: true } as const;

/** A new car row. The real VIN can be added later; the column is unique, so it gets a placeholder. */
const newVehicle = (vehicle: VehicleInput) => ({
  registrationNo: vehicle.registrationNo, make: vehicle.make, model: vehicle.model, year: vehicle.year, odometerKm: 0,
  vin: `PENDING${randomBytes(5).toString('hex').toUpperCase()}`,
});

/** All database access for accounts, verification codes and invitations lives here. */
export class UserRepository {
  constructor(private readonly db: PrismaClient) {}

  findByEmail(email: string) {
    return this.db.user.findUnique({ where: { email }, include: withProfiles });
  }

  findById(id: string) {
    return this.db.user.findUnique({ where: { id }, include: withProfiles });
  }

  updateProfile(id: string, data: { name?: string; phone?: string; language?: string }) {
    return this.db.user.update({ where: { id }, data, include: withProfiles });
  }

  findPrimaryDealershipId() {
    return this.db.dealership.findFirst({ where: { isPrimary: true }, select: { id: true } }).then((d) => d?.id);
  }

  /** User, customer profile and first vehicle are created together: all or nothing. */
  createCustomer(input: RegisterInput, passwordHash: string, dealershipId?: string) {
    return this.db.user.create({
      data: {
        email: input.email, passwordHash, name: input.name, phone: input.phone, language: input.language,
        role: 'CUSTOMER', dealershipId,
        customer: {
          create: {
            city: input.city,
            vehicles: { create: newVehicle(input.vehicle) },
          },
        },
      },
      include: withProfiles,
    });
  }

  /** A customer who arrived through Google: no vehicle yet, they add it in the portal. */
  createGoogleCustomer(email: string, name: string, passwordHash: string, dealershipId?: string) {
    return this.db.user.create({
      data: { email, name, passwordHash, role: 'CUSTOMER', dealershipId, emailVerifiedAt: new Date(), customer: { create: { city: '' } } },
      include: withProfiles,
    });
  }

  claimWithGoogle(id: string, passwordHash: string) {
    return this.db.user.update({ where: { id }, data: { passwordHash, emailVerifiedAt: new Date() }, include: withProfiles });
  }

  vehicleExists(registrationNo: string) {
    return this.db.vehicle.count({ where: { registrationNo } }).then((n) => n > 0);
  }

  // ---- walk-in customers --------------------------------------------------------------------------
  findVehicleByRegistration(registrationNo: string) {
    return this.db.vehicle.findUnique({ where: { registrationNo }, select: { id: true, customerId: true } });
  }

  /** An account nobody can sign in to yet: the emailed link (or Google) claims it. */
  createInvitedCustomer(input: WalkInCustomer, unusablePasswordHash: string, dealershipId?: string) {
    return this.db.user.create({
      data: {
        email: input.email, name: input.name, phone: input.phone, language: input.language, passwordHash: unusablePasswordHash,
        role: 'CUSTOMER', status: 'INVITED', dealershipId, customer: { create: { city: '' } },
      },
      include: withProfiles,
    });
  }

  addVehicle(customerId: string, vehicle: VehicleInput) {
    return this.db.vehicle.create({ data: { customerId, ...newVehicle(vehicle) }, select: { id: true } });
  }

  latestInvitation(userId: string) {
    return this.db.invitation.findFirst({ where: { userId, acceptedAt: null }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
  }

  async deleteOpenInvitations(userId: string) {
    await this.db.invitation.deleteMany({ where: { userId, acceptedAt: null } });
  }

  /** The address is already proven (Google), so the account opens without the emailed link. */
  async activateInvitedCustomer(userId: string, passwordHash: string) {
    const [, user] = await this.db.$transaction([
      this.db.invitation.updateMany({ where: { userId, acceptedAt: null }, data: { acceptedAt: new Date() } }),
      this.db.user.update({ where: { id: userId }, include: withProfiles, data: { passwordHash, status: 'ACTIVE', emailVerifiedAt: new Date() } }),
    ]);
    return user;
  }

  // ---- email verification -------------------------------------------------------------------------
  async replaceEmailCode(userId: string, codeHash: string, expiresAt: Date, purpose = 'VERIFY_EMAIL') {
    await this.db.$transaction([
      this.db.emailCode.deleteMany({ where: { userId, purpose } }),
      this.db.emailCode.create({ data: { userId, codeHash, expiresAt, purpose } }),
    ]);
  }

  latestEmailCode(userId: string, purpose = 'VERIFY_EMAIL') {
    return this.db.emailCode.findFirst({ where: { userId, purpose, consumedAt: null }, orderBy: { createdAt: 'desc' } });
  }

  countRecentCodes(userId: string, since: Date, purpose = 'VERIFY_EMAIL') {
    return this.db.emailCode.count({ where: { userId, purpose, createdAt: { gte: since } } });
  }

  bumpCodeAttempts(id: string) {
    return this.db.emailCode.update({ where: { id }, data: { attempts: { increment: 1 } } });
  }

  async markEmailVerified(userId: string, codeId: string) {
    const [user] = await this.db.$transaction([
      this.db.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() }, include: withProfiles }),
      this.db.emailCode.update({ where: { id: codeId }, data: { consumedAt: new Date() } }),
    ]);
    return user;
  }

  /** After a correct reset code: new password, address counted as verified, and the code is used up. */
  async resetPassword(userId: string, codeId: string, passwordHash: string) {
    const [user] = await this.db.$transaction([
      this.db.user.update({ where: { id: userId }, data: { passwordHash, emailVerifiedAt: new Date() }, include: withProfiles }),
      this.db.emailCode.update({ where: { id: codeId }, data: { consumedAt: new Date() } }),
    ]);
    return user;
  }

  // ---- invitations --------------------------------------------------------------------------------
  /** Creates the (not yet usable) login account, links or creates the technician record, and stores the invite. */
  createInvitedTechnician(input: InviteTechnicianInput, dealershipId: string, tokenHash: string, expiresAt: Date,
    createdById: string, unusablePasswordHash: string) {
    return this.db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: {
          email: input.email, name: input.name, phone: input.phone, role: 'TECHNICIAN', status: 'INVITED',
          passwordHash: unusablePasswordHash, dealershipId,
        },
      });
      const technician = await tx.technician.create({
        data: { dealershipId, name: input.name, skills: input.skills, userId: user.id },
      });
      await tx.invitation.create({ data: { userId: user.id, tokenHash, expiresAt, createdById } });
      return { user, technician };
    });
  }

  async replaceInvitation(userId: string, tokenHash: string, expiresAt: Date, createdById?: string) {
    await this.db.$transaction([
      this.db.invitation.deleteMany({ where: { userId, acceptedAt: null } }),
      this.db.invitation.create({ data: { userId, tokenHash, expiresAt, createdById } }),
    ]);
  }

  findInvitation(tokenHash: string) {
    return this.db.invitation.findUnique({ where: { tokenHash }, include: { user: { include: withProfiles } } });
  }

  async acceptInvitation(invitationId: string, userId: string, passwordHash: string) {
    const [, user] = await this.db.$transaction([
      this.db.invitation.update({ where: { id: invitationId }, data: { acceptedAt: new Date() } }),
      this.db.user.update({
        where: { id: userId }, include: withProfiles,
        data: { passwordHash, status: 'ACTIVE', emailVerifiedAt: new Date() }, // opening the emailed link proves the address
      }),
    ]);
    return user;
  }

  // ---- admin bootstrap ----------------------------------------------------------------------------
  upsertAdmin(data: { email: string; name: string; passwordHash: string; dealershipId?: string }) {
    const base: Prisma.UserUncheckedCreateInput = {
      ...data, role: 'ADMIN', status: 'ACTIVE', emailVerifiedAt: new Date(),
    };
    return this.db.user.upsert({ where: { email: data.email }, update: { passwordHash: data.passwordHash, role: 'ADMIN' }, create: base });
  }

  upsertDeveloper(data: { email: string; name: string; passwordHash: string }) {
    return this.db.user.upsert({
      where: { email: data.email }, update: { passwordHash: data.passwordHash },
      create: { ...data, role: 'DEVELOPER', status: 'ACTIVE', emailVerifiedAt: new Date() },
    });
  }
}
