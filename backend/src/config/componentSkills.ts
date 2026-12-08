/**
 * Which kind of work each component name of the complaint model belongs to, used only to say whether a repeat problem
 * looks like the same part as the earlier job. Components with no workshop skill here are left to the advisor.
 */
export const COMPONENT_SKILLS: Record<string, string[]> = {
  'SERVICE BRAKES': ['BRAKES'],
  ENGINE: ['ENGINE'],
  'FUEL SYSTEM': ['ENGINE'],
  'POWER TRAIN': ['TRANSMISSION'],
  'ELECTRICAL SYSTEM': ['ELECTRICAL'],
  'EXTERIOR LIGHTING': ['ELECTRICAL'],
  SUSPENSION: ['SUSPENSION'],
  STEERING: ['ALIGNMENT', 'SUSPENSION'],
};
