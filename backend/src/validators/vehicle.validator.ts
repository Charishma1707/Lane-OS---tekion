import { z } from 'zod';

const currentYear = new Date().getFullYear();
export const FUEL_TYPES = ['PETROL', 'DIESEL', 'CNG', 'ELECTRIC', 'HYBRID'] as const;
export const TRANSMISSIONS = ['MANUAL', 'AUTOMATIC', 'AMT', 'CVT', 'DCT'] as const;

/** Optional details a customer can add to a vehicle. Empty strings from forms count as "not set". */
const optionalText = (max: number) => z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().max(max).optional());
const optionalDate = z.preprocess((v) => (v === '' || v == null ? undefined : v), z.coerce.date().optional());
const details = {
  variant: optionalText(60),
  fuelType: z.preprocess((v) => (v === '' ? undefined : v), z.enum(FUEL_TYPES).optional()),
  transmission: z.preprocess((v) => (v === '' ? undefined : v), z.enum(TRANSMISSIONS).optional()),
  insuranceProvider: optionalText(80),
  insurancePolicyNo: optionalText(60),
  insuranceExpires: optionalDate,
  warrantyExpires: optionalDate,
};

export const createVehicleSchema = z.object({
  registrationNo: z.string().trim().toUpperCase().regex(/^[A-Z]{2}\d{1,2}[A-Z]{0,3}\d{4}$/, 'Use a format like MH12AB1234'),
  vin: z.preprocess((v) => (v === '' ? undefined : v), z.string().trim().toUpperCase().length(17, 'VIN must be 17 characters').optional()),
  make: z.string().trim().min(2).max(40),
  model: z.string().trim().min(1).max(40),
  year: z.coerce.number().int().min(1990).max(currentYear + 1),
  odometerKm: z.coerce.number().int().min(0).max(1_000_000),
  ...details,
  // The last service done elsewhere, as the customer confirmed it from their paperwork.
  lastServiceName: optionalText(80),
  lastServiceDate: z.preprocess((v) => (v === '' || v == null ? undefined : v),
    z.coerce.date().max(new Date(Date.now() + 86_400_000), 'The service date cannot be in the future').optional()),
});

export const updateVehicleSchema = z.object({
  odometerKm: z.coerce.number().int().min(0).max(1_000_000).optional(),
  make: z.string().trim().min(2).max(40).optional(),
  model: z.string().trim().min(1).max(40).optional(),
  year: z.coerce.number().int().min(1990).max(currentYear + 1).optional(),
  ...details,
});

export type CreateVehicleInput = z.infer<typeof createVehicleSchema>;
export type UpdateVehicleInput = z.infer<typeof updateVehicleSchema>;
