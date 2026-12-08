import bcrypt from 'bcryptjs';
import { env } from '../config/env';
import {
  BadRequestError, ConflictError, EmailNotVerifiedError, ForbiddenError, NotFoundError, TooManyRequestsError, UnauthorizedError, UpstreamError,
} from '../errors/AppError';
import type { Mailer } from '../interfaces/mailer';
import type { UserRepository } from '../repositories/user.repository';
import type { AuthUser } from '../types/auth';
import { signToken } from '../utils/jwt';
import type { InviteTechnicianInput, LoginInput, RegisterInput, UpdateProfileInput, VehicleInput, WalkInCustomer } from '../validators/auth.validator';
import { supabaseGoogleVerifier, type GoogleIdentityVerifier } from './auth/googleIdentity';
import { newOtp, newToken, safeEqual, sha256 } from './auth/secrets';
import { translateOrKeep, type Translate } from './notification/translateOrKeep';

const BCRYPT_ROUNDS = 10;
const CODE_MINUTES = 10;
const MAX_CODE_ATTEMPTS = 5;
const RESEND_COOLDOWN_SECONDS = 60;
const MAX_CODES_PER_HOUR = 5;
const INVITE_DAYS = 7;
/** Anyone can ask for a set-password link by typing an email, so it goes out no more often than a sign-up code may. */
const PUBLIC_LINK_EVERY_MS = 3_600_000 / MAX_CODES_PER_HOUR;

export type InviteResult = 'SENT' | 'FAILED' | 'NOT_NEEDED';
export interface Visit { serviceType: string; slotStart: Date; confirmed: boolean }

/** Walk-in customers who have not set a password yet. */
const isInvitedCustomer = (user: { role: string; status: string }) => user.role === 'CUSTOMER' && user.status === 'INVITED';

function visitLine(visit?: Visit): string {
  if (!visit) return 'Here is your link to set a password.';
  if (!visit.confirmed) return `We have your ${visit.serviceType} visit. We will email you the time once it is confirmed.`;
  const when = new Intl.DateTimeFormat('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true, timeZone: 'Asia/Kolkata' }).format(visit.slotStart);
  return `Your ${visit.serviceType} is booked for ${when}.`;
}

type Account = NonNullable<Awaited<ReturnType<UserRepository['findByEmail']>>>;

/** Never leak the password hash to API consumers. */
function toPublicUser(user: Account) {
  return {
    id: user.id, name: user.name, email: user.email, phone: user.phone, role: user.role, status: user.status,
    language: user.language, dealershipId: user.dealershipId,
    customerId: user.customer?.id ?? null, technicianId: user.technician?.id ?? null,
    emailVerified: Boolean(user.emailVerifiedAt),
  };
}

function toAuthUser(user: Account): AuthUser {
  return {
    id: user.id, role: user.role, customerId: user.customer?.id, technicianId: user.technician?.id,
    dealershipId: user.dealershipId ?? undefined,
  };
}

const session = (user: Account) => ({ token: signToken(toAuthUser(user)), user: toPublicUser(user) });

/** Sign up, email verification, login, technician invitations, and the first-admin bootstrap. */
export class AuthService {
  constructor(private readonly users: UserRepository, private readonly mailer: Mailer,
    private readonly verifyGoogle: GoogleIdentityVerifier = supabaseGoogleVerifier,
    private readonly translate?: Translate) {}

  // ---------------------------------------------------------------- Google sign-in (customers only)
  async loginWithGoogle(accessToken: string) {
    const profile = await this.verifyGoogle(accessToken);
    let user = await this.users.findByEmail(profile.email);
    if (!user) {
      const unusable = await bcrypt.hash(newToken(), BCRYPT_ROUNDS); // "Forgot password" can set one later
      user = await this.users.createGoogleCustomer(profile.email, profile.name, unusable, await this.users.findPrimaryDealershipId());
    }
    if (user.role !== 'CUSTOMER') throw new ForbiddenError('Staff accounts sign in with email and password.');
    // A walk-in claims the account: Google has proven the address.
    if (user.status === 'INVITED') user = await this.users.activateInvitedCustomer(user.id, await bcrypt.hash(newToken(), BCRYPT_ROUNDS));
    if (user.status !== 'ACTIVE') throw new ForbiddenError('This account has been disabled. Please contact support.');
    // An unverified account may have been created by someone else using this address: drop their password.
    if (!user.emailVerifiedAt) user = await this.users.claimWithGoogle(user.id, await bcrypt.hash(newToken(), BCRYPT_ROUNDS));
    return session(user);
  }

  // ---------------------------------------------------------------- customers
  async register(input: RegisterInput) {
    const existing = await this.users.findByEmail(input.email);
    if (existing && isInvitedCustomer(existing)) {
      // Nothing on the account changes until the person opens the link in their own inbox.
      if (await this.sendLinkAgain(existing.id) === 'FAILED') throw new UpstreamError('We could not send the email. Please try again.');
      return { email: existing.email, verificationRequired: false, inviteSent: true };
    }
    if (existing) throw new ConflictError('An account with this email already exists. Try signing in.');
    if (await this.users.vehicleExists(input.vehicle.registrationNo)) {
      throw new ConflictError('This vehicle number is already registered. Check the number, or sign in to the account that owns it.');
    }
    const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);
    const user = await this.users.createCustomer(input, passwordHash, await this.users.findPrimaryDealershipId());
    await this.sendVerificationCode(user.id, user.email, user.name);
    return { email: user.email, verificationRequired: true };
  }

  async verifyEmail(email: string, code: string) {
    const user = await this.users.findByEmail(email);
    const record = user ? await this.users.latestEmailCode(user.id) : null;
    // The code is always checked, even for a verified address: it is what proves who is asking.
    if (!user || !record || user.status !== 'ACTIVE') throw new BadRequestError('That code is not valid. Request a new one.');
    if (record.expiresAt < new Date()) throw new BadRequestError('That code has expired. Request a new one.');
    if (record.attempts >= MAX_CODE_ATTEMPTS) throw new TooManyRequestsError('Too many wrong codes. Request a new one.');
    if (!safeEqual(sha256(code), record.codeHash)) {
      await this.users.bumpCodeAttempts(record.id);
      throw new BadRequestError('That code is not correct. Check the email and try again.');
    }
    return session(await this.users.markEmailVerified(user.id, record.id));
  }

  async resendCode(email: string) {
    const user = await this.users.findByEmail(email);
    // Same response whether or not the account exists, so this cannot be used to discover accounts.
    if (!user || user.emailVerifiedAt || user.role !== 'CUSTOMER' || user.status !== 'ACTIVE') return { sent: true };
    const latest = await this.users.latestEmailCode(user.id);
    if (latest && Date.now() - latest.createdAt.getTime() < RESEND_COOLDOWN_SECONDS * 1000) {
      throw new TooManyRequestsError(`Please wait ${RESEND_COOLDOWN_SECONDS} seconds before asking for another code.`);
    }
    if (await this.users.countRecentCodes(user.id, new Date(Date.now() - 3_600_000)) >= MAX_CODES_PER_HOUR) throw new TooManyRequestsError();
    await this.sendVerificationCode(user.id, user.email, user.name);
    return { sent: true };
  }

  private async sendVerificationCode(userId: string, email: string, name: string) {
    const code = newOtp();
    await this.users.replaceEmailCode(userId, sha256(code), new Date(Date.now() + CODE_MINUTES * 60_000));
    await this.mailer.send(email, 'Your LaneOS verification code',
      `Hi ${name.split(' ')[0]},\n\nYour verification code is ${code}.\nIt works for ${CODE_MINUTES} minutes. If you did not create an account, you can ignore this email.\n\nLaneOS`);
  }

  // ---------------------------------------------------------------- forgot password
  /** Emails a reset code. The answer is always the same, so nobody can use this to find out who has an account. */
  async forgotPassword(email: string) {
    const user = await this.users.findByEmail(email);
    if (user && isInvitedCustomer(user)) await this.sendLinkAgain(user.id);
    if (!user || user.status !== 'ACTIVE') return { sent: true };
    const latest = await this.users.latestEmailCode(user.id, 'RESET_PASSWORD');
    if (latest && Date.now() - latest.createdAt.getTime() < RESEND_COOLDOWN_SECONDS * 1000) {
      throw new TooManyRequestsError(`Please wait ${RESEND_COOLDOWN_SECONDS} seconds before asking for another code.`);
    }
    if (await this.users.countRecentCodes(user.id, new Date(Date.now() - 3_600_000), 'RESET_PASSWORD') >= MAX_CODES_PER_HOUR) throw new TooManyRequestsError();
    const code = newOtp();
    await this.users.replaceEmailCode(user.id, sha256(code), new Date(Date.now() + CODE_MINUTES * 60_000), 'RESET_PASSWORD');
    await this.mailer.send(user.email, 'Reset your LaneOS password',
      `Hi ${user.name.split(' ')[0]},\n\nYour password reset code is ${code}. It works for ${CODE_MINUTES} minutes.\nIf you did not ask for this, you can ignore this email and your password stays the same.\n\nLaneOS`);
    return { sent: true };
  }

  async resetPassword(email: string, code: string, password: string) {
    const user = await this.users.findByEmail(email);
    const record = user ? await this.users.latestEmailCode(user.id, 'RESET_PASSWORD') : null;
    if (!user || !record || user.status !== 'ACTIVE') throw new BadRequestError('That code is not valid. Request a new one.');
    if (record.expiresAt < new Date()) throw new BadRequestError('That code has expired. Request a new one.');
    if (record.attempts >= MAX_CODE_ATTEMPTS) throw new TooManyRequestsError('Too many wrong codes. Request a new one.');
    if (!safeEqual(sha256(code), record.codeHash)) {
      await this.users.bumpCodeAttempts(record.id);
      throw new BadRequestError('That code is not correct. Check the email and try again.');
    }
    return session(await this.users.resetPassword(user.id, record.id, await bcrypt.hash(password, BCRYPT_ROUNDS)));
  }

  // ---------------------------------------------------------------- everyone
  async login(input: LoginInput) {
    const user = await this.users.findByEmail(input.email);
    // Same message for unknown email and wrong password so accounts cannot be enumerated.
    const valid = user && user.status !== 'INVITED' && (await bcrypt.compare(input.password, user.passwordHash));
    if (!user || !valid) throw new UnauthorizedError('Invalid email or password');
    if (user.status === 'DISABLED') throw new ForbiddenError('This account has been disabled. Please contact support.');
    if (!user.emailVerifiedAt) {
      await this.resendCode(user.email).catch(() => undefined); // best effort: make sure a fresh code is on its way
      throw new EmailNotVerifiedError(user.email);
    }
    return session(user);
  }

  async me(userId: string) {
    const user = await this.users.findById(userId);
    if (!user || user.status === 'DISABLED') throw new UnauthorizedError('Account no longer exists');
    return toPublicUser(user);
  }

  /** Name, mobile number and preferred language. The language drives the whole website and the assistant. */
  async updateProfile(userId: string, input: UpdateProfileInput) {
    return toPublicUser(await this.users.updateProfile(userId, input));
  }

  // ---------------------------------------------------------------- walk-in customers
  /** The account and car for someone at the desk, reusing whatever already exists. Everything is checked before anything is created. */
  async ensureWalkInCustomer(customer: WalkInCustomer, vehicle: VehicleInput) {
    let user = await this.users.findByEmail(customer.email);
    if (user && user.role !== 'CUSTOMER') throw new ConflictError('This email belongs to a staff account');
    if (user?.status === 'DISABLED') throw new ConflictError('This account is disabled');
    const car = await this.users.findVehicleByRegistration(vehicle.registrationNo);
    if (car && car.customerId !== user?.customer?.id) {
      throw new ConflictError('This car is registered to another customer. Search for it by its number.');
    }
    const sameName = (a: string, b: string) => a.trim().replace(/\s+/g, ' ').toLowerCase() === b.trim().replace(/\s+/g, ' ').toLowerCase();
    // A mistyped email must not put a new car (and its photos and updates) on someone else's account.
    if (user && !car && !sameName(user.name, customer.name)) {
      throw new ConflictError(`This email already belongs to ${user.name}. Check the email. If it is the same person, enter that name.`);
    }
    user ??= await this.users.createInvitedCustomer(customer, await bcrypt.hash(newToken(), BCRYPT_ROUNDS), await this.users.findPrimaryDealershipId());
    const vehicleId = car?.id ?? (await this.users.addVehicle(user.customer!.id, vehicle)).id;
    return { userId: user.id, vehicleId };
  }

  /** Emails the set-password link, with the visit when there is one. Never throws for a mail problem. */
  async inviteCustomer(userId: string, visit?: Visit, createdById?: string): Promise<InviteResult> {
    const user = await this.users.findById(userId);
    if (!user || !isInvitedCustomer(user)) return 'NOT_NEEDED';
    const token = newToken();
    await this.users.replaceInvitation(user.id, sha256(token), new Date(Date.now() + INVITE_DAYS * 86_400_000), createdById);
    const [subject, ...parts] = await translateOrKeep([
      'Your LaneOS account', `Hi ${user.name.split(' ')[0]},`, visitLine(visit),
      'Set your password to follow your car online. We will email you updates even if you do not.',
      `This link works for ${INVITE_DAYS} days.`,
    ], user.language, this.translate);
    const [greeting, about, invite, expiry] = parts;
    const link = `${env.APP_URL}/accept-invite?token=${token}`;
    try {
      await this.mailer.send(user.email, subject, [greeting, about, invite, link, expiry, 'LaneOS'].join('\n\n'));
      return 'SENT';
    } catch (error) {
      console.error('Could not email the invitation:', (error as Error).message);
      await this.users.deleteOpenInvitations(user.id); // so the next attempt is not held back by the cooldown
      return 'FAILED';
    }
  }

  /** For the public sign-up and forgot-password forms. */
  private async sendLinkAgain(userId: string): Promise<InviteResult> {
    const latest = await this.users.latestInvitation(userId);
    if (latest && Date.now() - latest.createdAt.getTime() < PUBLIC_LINK_EVERY_MS) return 'SENT';
    return this.inviteCustomer(userId);
  }

  // ---------------------------------------------------------------- technician invitations
  /** Admin creates the technician; they get an emailed link to set their own password. */
  async inviteTechnician(adminId: string, input: InviteTechnicianInput) {
    if (await this.users.findByEmail(input.email)) throw new ConflictError('An account with this email already exists');
    const dealershipId = await this.users.findPrimaryDealershipId();
    if (!dealershipId) throw new BadRequestError('No dealership is configured');
    const token = newToken();
    const unusable = await bcrypt.hash(newToken(), BCRYPT_ROUNDS); // nobody knows it: the invite link is the only way in
    const { user, technician } = await this.users.createInvitedTechnician(
      input, dealershipId, sha256(token), new Date(Date.now() + INVITE_DAYS * 86_400_000), adminId, unusable);
    await this.mailInvite(user.email, user.name, token);
    return { technicianId: technician.id, userId: user.id, email: user.email, status: user.status };
  }

  async resendInvitation(adminId: string, userId: string) {
    const user = await this.users.findById(userId);
    if (!user || user.role !== 'TECHNICIAN') throw new NotFoundError('Technician');
    if (user.status !== 'INVITED') throw new BadRequestError('This technician has already accepted the invitation');
    const token = newToken();
    await this.users.replaceInvitation(user.id, sha256(token), new Date(Date.now() + INVITE_DAYS * 86_400_000), adminId);
    await this.mailInvite(user.email, user.name, token);
    return { sent: true };
  }

  /** Shows who an invitation is for, so the set-password page can greet them. Reveals nothing for bad links. */
  async previewInvitation(token: string) {
    const invitation = await this.users.findInvitation(sha256(token));
    if (!invitation || invitation.acceptedAt || invitation.expiresAt < new Date()) {
      throw new BadRequestError('This invitation link is invalid or has expired.');
    }
    return { name: invitation.user.name, email: invitation.user.email, role: invitation.user.role };
  }

  async acceptInvitation(token: string, password: string) {
    await this.previewInvitation(token);
    const invitation = (await this.users.findInvitation(sha256(token)))!;
    const user = await this.users.acceptInvitation(invitation.id, invitation.userId, await bcrypt.hash(password, BCRYPT_ROUNDS));
    return session(user);
  }

  private mailInvite(email: string, name: string, token: string) {
    const link = `${env.APP_URL}/accept-invite?token=${token}`;
    return this.mailer.send(email, 'You have been invited to LaneOS',
      `Hi ${name.split(' ')[0]},\n\nYou have been added as a technician. Set your password to get started:\n${link}\n\nThis link works for ${INVITE_DAYS} days.\n\nLaneOS`);
  }

  // ---------------------------------------------------------------- first admin (seed script / environment variables)
  async ensureAdmin(email: string, password: string, name: string) {
    const dealershipId = await this.users.findPrimaryDealershipId();
    return this.users.upsertAdmin({ email, name, passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS), dealershipId });
  }

  /** Creates the developer account, or resets its password. An address already used by another kind of account is refused. */
  async ensureDeveloper(email: string, password: string, name: string) {
    const existing = await this.users.findByEmail(email);
    if (existing && existing.role !== 'DEVELOPER') throw new ConflictError('That email already belongs to another account. Use a different one.');
    return this.users.upsertDeveloper({ email, name, passwordHash: await bcrypt.hash(password, BCRYPT_ROUNDS) });
  }
}
