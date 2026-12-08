/**
 * Checks whether the text read from a document belongs to a given car, by its number plate or VIN.
 * Text read from a photo often mixes up O and 0, I and 1, so those are treated as the same character.
 */

// Indian state and union territory codes, so that an invoice or bill number is not mistaken for a number plate.
const STATES = 'AN|AP|AR|AS|BR|CG|CH|DD|DL|DN|GA|GJ|HP|HR|JH|JK|KA|KL|LA|LD|MH|ML|MN|MP|MZ|NL|OD|OR|PB|PY|RJ|SK|TN|TR|TS|UK|UP|WB';
const PLATE = new RegExp(`\\b(?:${STATES})[ -]?\\d{1,2}[ -]?[A-Z]{0,3}[ -]?\\d{4}\\b`, 'g');
const VIN = /\b(?=[A-HJ-NPR-Z0-9]*\d)(?=[A-HJ-NPR-Z0-9]*[A-Z])[A-HJ-NPR-Z0-9]{17}\b/g;

const compact = (value: string) => value.toUpperCase().replace(/[^A-Z0-9]/g, '');
const fold = (value: string) => compact(value).replace(/O/g, '0').replace(/I/g, '1');

export type DocumentMatch = { result: 'match' } | { result: 'other'; found: string } | { result: 'unknown' };

/** Whether the text names this car's plate or VIN, another car's, or neither (O/0 and I/1 slips allowed). */
export function matchVehicle(text: string, car: { registrationNo: string; vin?: string | null }): DocumentMatch {
  const folded = fold(text);
  const mine = [car.registrationNo, car.vin].filter((v): v is string => Boolean(v && compact(v).length >= 6)).map(fold);
  if (mine.some((id) => folded.includes(id))) return { result: 'match' };

  const upper = text.toUpperCase();
  const others = [...(upper.match(PLATE) ?? []), ...(upper.match(VIN) ?? [])].map(compact).filter((id) => !mine.includes(fold(id)));
  return others.length ? { result: 'other', found: others[0] } : { result: 'unknown' };
}
