/**
 * What each service type needs (skill, bay kind). The AI service has the same table for diagnosis;
 * the backend needs it to describe existing appointments to the scheduler. Keep the two in sync
 * (ai-agents/models/service_catalog.py is the source for diagnosis, this file for scheduling input).
 */
export interface ServiceRequirement {
  skill: string;
  bayKind: string;
}

const REQUIREMENTS: Record<string, ServiceRequirement> = {
  'Brake Pad Replacement': { skill: 'BRAKES', bayKind: 'BRAKES' },
  'Battery Replacement': { skill: 'ELECTRICAL', bayKind: 'GENERAL' },
  'AC Repair': { skill: 'AC', bayKind: 'GENERAL' },
  'Periodic Service': { skill: 'GENERAL', bayKind: 'GENERAL' },
  'Clutch Replacement': { skill: 'TRANSMISSION', bayKind: 'GENERAL' },
  'Suspension Repair': { skill: 'SUSPENSION', bayKind: 'GENERAL' },
  'Wheel Alignment': { skill: 'ALIGNMENT', bayKind: 'ALIGNMENT' },
  'Alternator Replacement': { skill: 'ELECTRICAL', bayKind: 'ELECTRICAL' },
  'Cooling System Repair': { skill: 'ENGINE', bayKind: 'GENERAL' },
  'Engine Tune-up': { skill: 'ENGINE', bayKind: 'GENERAL' },
  'Lighting Repair': { skill: 'ELECTRICAL', bayKind: 'GENERAL' },
  'General Service': { skill: 'GENERAL', bayKind: 'GENERAL' },
};

const FALLBACK: ServiceRequirement = { skill: 'GENERAL', bayKind: 'GENERAL' };

/** Skill and bay kind a service type needs; general work for anything not listed. */
export const requirementFor = (serviceType: string): ServiceRequirement => REQUIREMENTS[serviceType] ?? FALLBACK;

/** Diagnosis name when the problem cannot be named from a description: a technician has to look first. */
export const INSPECTION_FAULT = 'Needs inspection';

/** Marks a past service the customer added from their own paperwork: not our work, no price, not used to learn from. */
export const FROM_CUSTOMER_DOCUMENT = 'Added by the customer from their own service record';

/** Fault name (from diagnosis) -> service type shown to customers and sent to the scheduler. */
export const SERVICE_BY_FAULT: Record<string, string> = {
  'Brake Pad Wear': 'Brake Pad Replacement', 'Battery Failure': 'Battery Replacement', 'AC Cooling Loss': 'AC Repair',
  'Engine Oil Due': 'Periodic Service', 'Clutch Wear': 'Clutch Replacement', 'Worn Suspension Bush': 'Suspension Repair',
  'Wheel Alignment Drift': 'Wheel Alignment', 'Alternator Fault': 'Alternator Replacement', 'Coolant Leak': 'Cooling System Repair',
  'Spark Plug Misfire': 'Engine Tune-up', 'Headlight Failure': 'Lighting Repair', 'General Service': 'General Service',
};
