/**
 * Decides whether a customer's uploaded paper can be saved on a car: it must be for this car (number plate or VIN,
 * and the make and model when the paper names them) and really be an invoice, service report or warranty paper.
 * The kinds and details come from the AI service, which only returns what the text says; this compares them with the
 * car as the database knows it.
 */
import type { VehicleDocumentType } from '@prisma/client';
import type { DocumentMatch } from './documentMatch';

export const RECORD_KINDS: VehicleDocumentType[] = ['SERVICE_REPORT', 'INVOICE', 'WARRANTY'];

export interface PaperFields {
  registrationNo?: string; vin?: string; make?: string; model?: string; date?: string; warrantyUntil?: string;
  odometerKm?: number; amountInr?: number; garage?: string; work?: string;
}

export interface Check { check: 'PLATE' | 'VIN' | 'MAKE_MODEL' | 'KIND'; value: string }
export interface Refusal { reason: 'WRONG_CAR' | 'NO_CAR_ID' | 'WRONG_MODEL' | 'WRONG_KIND' | 'NOT_A_RECORD'; found?: string; car?: string; plate?: string }

export interface Verdict {
  kind: VehicleDocumentType;
  corrected: boolean;
  checks: Check[];
  updates: { odometerKm?: number; warrantyExpires?: string };
  refusal?: Refusal;
}

interface Car { registrationNo: string; vin?: string | null; make: string; model: string; odometerKm: number; warrantyExpires: Date | null }

const MAX_JUMP_KM = 200_000; // a bigger jump is a misread, not driving
const fold = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/O/g, '0').replace(/I/g, '1');
const words = (value: string) => new Set(value.toLowerCase().match(/[a-z0-9]+/g) ?? []);
const overlaps = (a: string, b: string) => [...words(a)].some((w) => words(b).has(w));
const realVin = (vin?: string | null) => !!vin && vin.length === 17 && !vin.startsWith('PENDING');

/** Accept, correct or refuse a customer's paper for this car, and list the checks and the record updates it allows. */
export function judgeDocument(input: {
  chosen: VehicleDocumentType; kinds: string[] | null; fields: PaperFields; match: DocumentMatch; car: Car;
}): Verdict {
  const { chosen, kinds, fields, match, car } = input;
  const verdict: Verdict = { kind: chosen, corrected: false, checks: [], updates: {} };
  const refuse = (refusal: Refusal) => ({ ...verdict, refusal });

  // 1. Which car. A VIN on the paper must be this car's; the plate check reads the whole text.
  const vinIsMine = !!fields.vin && realVin(car.vin) && fold(fields.vin) === fold(car.vin!);
  if (fields.vin && realVin(car.vin) && !vinIsMine) return refuse({ reason: 'WRONG_CAR', found: fields.vin, plate: car.registrationNo });
  if (match.result === 'other' && !vinIsMine) return refuse({ reason: 'WRONG_CAR', found: match.found, plate: car.registrationNo });
  if (match.result === 'unknown' && !vinIsMine) return refuse({ reason: 'NO_CAR_ID' });
  if (match.result === 'match') verdict.checks.push({ check: 'PLATE', value: car.registrationNo });
  if (vinIsMine) verdict.checks.push({ check: 'VIN', value: car.vin! });

  // 2. Make and model, when the paper names them.
  const named = [fields.make, fields.model].filter(Boolean).join(' ');
  if (named) {
    const sameMake = !fields.make || overlaps(fields.make, car.make);
    const sameModel = !fields.model || overlaps(fields.model, car.model);
    if (!sameMake || !sameModel) return refuse({ reason: 'WRONG_MODEL', found: named, car: `${car.make} ${car.model}` });
    verdict.checks.push({ check: 'MAKE_MODEL', value: `${car.make} ${car.model}` });
  }

  // 3. What kind of paper. Without an answer from the reader, the customer's choice stands.
  if (kinds) {
    if (!kinds.includes(chosen)) {
      const best = kinds[0] as VehicleDocumentType | undefined;
      if (!best) return refuse({ reason: 'NOT_A_RECORD' });
      if (!RECORD_KINDS.includes(best)) return refuse({ reason: 'WRONG_KIND', found: best });
      verdict.kind = best;
      verdict.corrected = true;
    }
    verdict.checks.push({ check: 'KIND', value: verdict.kind });
  }

  // 4. What the car's record can learn from it.
  if (fields.odometerKm && fields.odometerKm > car.odometerKm && fields.odometerKm - car.odometerKm < MAX_JUMP_KM) verdict.updates.odometerKm = fields.odometerKm;
  if (fields.warrantyUntil && !car.warrantyExpires) verdict.updates.warrantyExpires = fields.warrantyUntil;
  return verdict;
}
