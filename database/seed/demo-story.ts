/**
 * `npm run db:demo` (from /backend): gives the demo accounts a believable past, dated to the day it is run.
 *
 * It only adds and replaces its own records (they have fixed ids) and fills in the demo customer's car details.
 * Nothing else is touched, so it can be run again before every rehearsal. Run `npm run db:seed` first only if the
 * rest of the sample data has gone stale (that one erases everything).
 *
 * Real photos are optional: put problem.jpg, before.jpg and after.jpg in /demo-photos and they are attached.
 */
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { PrismaClient, type AppointmentStatus, type RepairStage, type VehicleDocumentType } from '@prisma/client';
import { createFileStorage } from '../../backend/src/services/storage';
import { addMinutes, istDate } from './helpers';
import { DEMO_ACCOUNTS } from './people';
import { textPdf } from './textPdf';

const prisma = new PrismaClient();
const storage = createFileStorage();

/** The same name always gives the same id, which is how a second run finds and replaces the first. */
function id(name: string): string {
  const h = createHash('sha1').update(`laneos-demo-story:${name}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

type Line = [sender: 'CUSTOMER' | 'ASSISTANT', kind: 'TEXT' | 'QUESTION' | 'SAFETY' | 'SUMMARY', text: string];

interface Visit {
  key: string;
  plate: string;
  skill: string;
  technicianEmail?: string;
  service: string;
  fault: string;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  confidence: number;
  partCode: string;
  labourInr: number;
  dayOffset: number;
  hour: number;
  minute?: number;
  minutes: number;
  status: AppointmentStatus;
  why: string;
  customerNote?: string;
  chat: Line[];
  stages: [RepairStage, string][];
  notes?: string[];
  finding?: string;
}

const VISITS: Visit[] = [
  {
    key: 'ac', plate: 'MH12AB4821', skill: 'AC', service: 'AC Repair', fault: 'AC Cooling Loss', severity: 'MEDIUM',
    confidence: 0.91, partCode: 'ACGAS', labourInr: 800, dayOffset: -18, hour: 10, minutes: 70, status: 'COMPLETED',
    why: 'Cooling is weak at idle and better while moving, which usually means low AC gas.',
    chat: [
      ['CUSTOMER', 'TEXT', 'AC is not cooling properly since last week, very hot inside in the afternoon'],
      ['ASSISTANT', 'QUESTION', 'Is the air warm all the time, or only when the car is standing still?'],
      ['CUSTOMER', 'TEXT', 'mostly in traffic. on highway it is a bit ok'],
      ['ASSISTANT', 'QUESTION', 'Do you notice any unusual smell or noise when the AC is on?'],
      ['CUSTOMER', 'TEXT', 'no smell. no noise'],
      ['ASSISTANT', 'QUESTION', 'Has the AC been serviced or refilled in the last year?'],
      ['CUSTOMER', 'TEXT', 'not that i remember'],
      ['ASSISTANT', 'SUMMARY', 'This looks like low AC gas. You can book a visit now.'],
    ],
    stages: [
      ['VEHICLE_RECEIVED', 'Car received at the service desk.'],
      ['DIAGNOSIS_COMPLETE', 'AC pressure was low. Small leak at a joint.'],
      ['REPAIR_IN_PROGRESS', 'Joint seal replaced and gas refilled.'],
      ['QUALITY_CHECK', 'Cooling checked at idle for 15 minutes.'],
      ['VEHICLE_READY', 'Car is ready for pickup.'],
      ['DELIVERED', 'Handed over to the customer.'],
    ],
    notes: ['Replaced the seal on the low pressure line. Please tell us if cooling drops again within 3 months.'],
    finding: 'Low gas from a leaking joint seal',
  },
  {
    key: 'service', plate: 'MH09KL7794', skill: 'GENERAL', technicianEmail: DEMO_ACCOUNTS.technician, service: 'Periodic Service',
    fault: 'Engine Oil Due', severity: 'LOW', confidence: 0.97, partCode: 'OILFLT', labourInr: 1200, dayOffset: -74, hour: 14,
    minutes: 90, status: 'COMPLETED', why: 'The car was due for its regular service by distance and date.',
    chat: [
      ['CUSTOMER', 'TEXT', 'service is due for my city, please do general servicing'],
      ['ASSISTANT', 'QUESTION', 'Have you noticed any warning light or change in how the car drives?'],
      ['CUSTOMER', 'TEXT', 'nothing, running fine'],
      ['ASSISTANT', 'SUMMARY', 'This is a periodic service. You can book a visit now.'],
    ],
    stages: [
      ['VEHICLE_RECEIVED', 'Car received at the service desk.'],
      ['REPAIR_IN_PROGRESS', 'Oil and filter change, fluids topped up.'],
      ['QUALITY_CHECK', 'Road test done.'],
      ['VEHICLE_READY', 'Car is ready for pickup.'],
      ['DELIVERED', 'Handed over to the customer.'],
    ],
    notes: ['Rear tyres are about halfway worn. Check them at the next service.'],
    finding: 'Routine service, nothing else needed',
  },
  {
    key: 'knock', plate: 'MH09KL7794', skill: 'SUSPENSION', technicianEmail: DEMO_ACCOUNTS.technician2, service: 'Suspension Repair',
    fault: 'Worn Suspension Bush', severity: 'MEDIUM', confidence: 0.84, partCode: 'SUSBSH', labourInr: 1100, dayOffset: 0, hour: 9,
    minute: 30, minutes: 150, status: 'IN_PROGRESS', why: 'A knock over bumps from the front, worse on one side, points to a worn bush.',
    customerNote: 'Need the car back by evening if possible.',
    chat: [
      ['CUSTOMER', 'TEXT', 'there is a knocking sound from the front when i go over speed breakers'],
      ['ASSISTANT', 'QUESTION', 'Is the sound from the left side, the right side, or both?'],
      ['CUSTOMER', 'TEXT', 'left side i think'],
      ['ASSISTANT', 'QUESTION', 'Does the steering shake or pull to one side?'],
      ['CUSTOMER', 'TEXT', 'no pulling, only the sound'],
      ['ASSISTANT', 'QUESTION', 'When did it start?'],
      ['CUSTOMER', 'TEXT', 'about 10 days back, after a long drive to satara'],
      ['ASSISTANT', 'SUMMARY', 'This looks like a worn suspension part on the front left. You can book a visit now.'],
    ],
    stages: [
      ['VEHICLE_RECEIVED', 'Car received at the service desk.'],
      ['DIAGNOSIS_COMPLETE', 'Front left lower arm bush is cracked.'],
      ['REPAIR_IN_PROGRESS', 'Removing the lower arm to fit a new bush.'],
    ],
    notes: ['Found a cracked bush on the front left. Replacing it now, we will road test before handover.'],
  },
  {
    key: 'upcoming', plate: 'MH12TL5361', skill: 'GENERAL', technicianEmail: DEMO_ACCOUNTS.technician, service: 'Periodic Service',
    fault: 'Engine Oil Due', severity: 'LOW', confidence: 0.95, partCode: 'OILFLT', labourInr: 1200, dayOffset: 3, hour: 11,
    minutes: 90, status: 'CONFIRMED', why: 'The car is due for its regular service.',
    chat: [
      ['CUSTOMER', 'TEXT', 'book servicing for my punch this week'],
      ['ASSISTANT', 'QUESTION', 'Is there anything you would like us to look at during the service?'],
      ['CUSTOMER', 'TEXT', 'wiper is leaving lines on the glass'],
      ['ASSISTANT', 'SUMMARY', 'This is a periodic service, and we will check the wipers. You can book a visit now.'],
    ],
    stages: [],
  },
];

const DOCUMENTS: { key: string; plate: string; type: VehicleDocumentType; title: string; daysAgo: number; lines: string[] }[] = [
  { key: 'rc', plate: 'MH12AB4821', type: 'REGISTRATION', title: 'Registration certificate', daysAgo: 160,
    lines: ['Registration: MH12AB4821', 'Owner: Rahul Sharma', 'Vehicle: Toyota Innova Crysta', 'Fuel: Diesel'] },
  { key: 'insurance', plate: 'MH12AB4821', type: 'INSURANCE', title: 'Insurance policy', daysAgo: 150,
    lines: ['Insurer: Sample General Insurance', 'Policy: SGI-2217-884512', 'Vehicle: MH12AB4821', 'Cover: Comprehensive'] },
  { key: 'ac-invoice', plate: 'MH12AB4821', type: 'INVOICE', title: 'AC repair invoice', daysAgo: 18,
    lines: ['LaneOS Motors Pune (Baner)', 'Vehicle: MH12AB4821', 'Work: AC joint seal and gas refill'] },
  { key: 'report', plate: 'MH09KL7794', type: 'SERVICE_REPORT', title: 'Periodic service report', daysAgo: 74,
    lines: ['LaneOS Motors Pune (Baner)', 'Vehicle: MH09KL7794', 'Oil and filter changed', 'Rear tyres halfway worn'] },
];

const CARS: Record<string, { variant: string; fuelType: string; transmission: string; insurer: string; insuranceInDays: number; odometerKm?: number }> = {
  MH12AB4821: { variant: '2.4 VX', fuelType: 'DIESEL', transmission: 'MANUAL', insurer: 'Sample General Insurance', insuranceInDays: 21 },
  MH09KL7794: { variant: 'VX CVT', fuelType: 'PETROL', transmission: 'CVT', insurer: 'Sample General Insurance', insuranceInDays: 190 },
  MH09WZ8693: { variant: 'Adventure', fuelType: 'DIESEL', transmission: 'AUTOMATIC', insurer: 'Sample General Insurance', insuranceInDays: 240 },
  MH12TL5361: { variant: 'Creative', fuelType: 'PETROL', transmission: 'AMT', insurer: 'Sample General Insurance', insuranceInDays: 75, odometerKm: 16400 },
  MH09SM1168: { variant: 'V Hybrid', fuelType: 'HYBRID', transmission: 'AUTOMATIC', insurer: 'Sample General Insurance', insuranceInDays: 130 },
};

/**
 * Each demo car's manufacturer warranty, using the standard terms the maker publishes in India (checked December 2026):
 * Toyota 3 years or 1,00,000 km (Innova Crysta spec sheet, toyotabharat.com); Tata 3 years or 1,00,000 km since the
 * 2023 BS6 phase 2 update, 2 years or 1,00,000 km when the Harrier launched in 2019; Honda 3 years with no km limit
 * (hondacarindia.com). The delivery dates are made up. The Innova's ends about five weeks after the story date
 * (12 January 2027), so the "check before the warranty ends" reminder has something to show.
 */
const WARRANTIES: { plate: string; maker: string; delivered: string; years: number; km: number | null; extended?: string; source: string }[] = [
  { plate: 'MH12AB4821', maker: 'Toyota Kirloskar Motor', delivered: '2024-01-12', years: 3, km: 100000, extended: 'Extended warranty can take this to 5 years or 2,20,000 km.', source: 'toyotabharat.com' },
  { plate: 'MH09SM1168', maker: 'Toyota Kirloskar Motor', delivered: '2024-08-20', years: 3, km: 100000, extended: 'Extended warranty can take this to 5 years or 2,20,000 km.', source: 'toyotabharat.com' },
  { plate: 'MH12TL5361', maker: 'Tata Motors', delivered: '2025-03-10', years: 3, km: 100000, source: 'tatamotors.com' },
  { plate: 'MH09WZ8693', maker: 'Tata Motors', delivered: '2019-03-18', years: 2, km: 100000, source: 'tatamotors.com' },
  { plate: 'MH09KL7794', maker: 'Honda Cars India', delivered: '2020-10-05', years: 3, km: null, source: 'hondacarindia.com' },
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const day = (date: Date) => `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()]} ${date.getUTCFullYear()}`;
const km = (n: number) => n.toLocaleString('en-IN');

/** The day the warranty ends: the day before the anniversary of delivery. */
function warrantyEnd(delivered: string, years: number): Date {
  const end = new Date(`${delivered}T12:00:00Z`);
  end.setUTCFullYear(end.getUTCFullYear() + years);
  end.setUTCDate(end.getUTCDate() - 1);
  return end;
}

function warrantyLines(w: (typeof WARRANTIES)[number], car: { make: string; model: string; variant: string | null; fuelType: string | null; year: number; registrationNo: string; vin: string }, owner: string, today: Date): string[] {
  const ends = warrantyEnd(w.delivered, w.years);
  const limit = w.km ? `${w.years} years or ${km(w.km)} km, whichever comes first` : `${w.years} years, no limit on km`;
  return [
    'Recorded by: LaneOS Motors Pune (Baner)',
    `Owner: ${owner}`,
    `Vehicle: ${car.make} ${car.model} ${car.variant ?? ''}, ${(car.fuelType ?? '').toLowerCase()}, ${car.year}`.replace(/ ,/g, ','),
    `Registration: ${car.registrationNo}`,
    `VIN: ${car.vin}`,
    `Delivered on: ${day(new Date(`${w.delivered}T12:00:00Z`))}`,
    `Manufacturer warranty: ${limit}`,
    `Warranty valid until: ${day(ends)}${w.km ? ` or ${km(w.km)} km` : ''}`,
    `Status on ${day(today)}: ${ends > today ? 'active' : 'ended'}`,
    'Covers: manufacturing defects in parts and workmanship, repaired free at authorised workshops.',
    'Usually not covered: wear parts (brake pads, clutch, tyres, wipers, bulbs), accident damage, routine service.',
    ...(w.extended ? [w.extended] : []),
    `Standard terms as published by ${w.maker} (${w.source}).`,
  ];
}

/** Removes what an earlier run made, including anything the app later attached to those visits. */
async function removeStory(userIds: string[]): Promise<void> {
  const appointmentIds = VISITS.map((v) => id(`appointment:${v.key}`));
  const complaintIds = VISITS.map((v) => id(`complaint:${v.key}`));
  const documentIds = [...DOCUMENTS.map((d) => id(`document:${d.key}`)), ...WARRANTIES.map((w) => id(`document:warranty:${w.plate}`))];
  const byAppointment = { appointmentId: { in: appointmentIds } };

  await prisma.approval.deleteMany({ where: byAppointment });
  await prisma.invoice.deleteMany({ where: byAppointment });
  await prisma.scheduleAssignment.deleteMany({ where: byAppointment });
  await prisma.disruption.deleteMany({ where: byAppointment });
  await prisma.supplierOrder.updateMany({ where: byAppointment, data: { appointmentId: null } });
  await prisma.appointment.deleteMany({ where: { id: { in: appointmentIds } } });
  await prisma.complaint.deleteMany({ where: { id: { in: complaintIds } } });
  await prisma.repairHistory.deleteMany({ where: { id: { in: VISITS.map((v) => id(`history:${v.key}`)) } } });
  await prisma.vehicleDocument.deleteMany({ where: { id: { in: documentIds } } });
  await prisma.notification.deleteMany({ where: { userId: { in: userIds }, id: { in: NOTICE_KEYS.map((k) => id(`notice:${k}`)) } } });
}

async function photo(name: string, key: string): Promise<{ storageKey: string; url: string } | null> {
  const file = path.resolve(__dirname, '../../demo-photos', `${name}.jpg`);
  const data = await fs.readFile(file).catch(() => null);
  if (!data) return null;
  await storage.put(key, data, 'image/jpeg');
  return { storageKey: key, url: `/uploads/${key}` };
}

async function main(): Promise<void> {
  const customerUser = await prisma.user.findUniqueOrThrow({
    where: { email: DEMO_ACCOUNTS.customer }, include: { customer: { include: { vehicles: true } } },
  });
  const customer = customerUser.customer!;
  const technicians = await prisma.technician.findMany({ include: { user: true }, orderBy: { name: 'asc' } });
  const technicianUsers = [DEMO_ACCOUNTS.technician, DEMO_ACCOUNTS.technician2]
    .map((email) => technicians.find((t) => t.user?.email === email)!.user!.id);
  const dealership = await prisma.dealership.findFirstOrThrow({ where: { isPrimary: true } });
  const bays = await prisma.serviceBay.findMany({ where: { dealershipId: dealership.id } });

  await removeStory([customerUser.id, ...technicianUsers]);

  const car = (plate: string) => {
    const found = customer.vehicles.find((v) => v.registrationNo === plate);
    if (!found) throw new Error(`The demo customer has no car ${plate}. Run "npm run db:seed" first.`);
    return found;
  };

  for (const [plate, details] of Object.entries(CARS)) {
    await prisma.vehicle.update({
      where: { id: car(plate).id },
      data: {
        variant: details.variant, fuelType: details.fuelType, transmission: details.transmission,
        insuranceProvider: details.insurer, insurancePolicyNo: `SGI-2217-${plate.slice(-4)}12`,
        insuranceExpires: istDate(details.insuranceInDays, 12),
        ...(details.odometerKm ? { odometerKm: details.odometerKm } : {}),
      },
    });
  }

  const today = new Date();
  for (const w of WARRANTIES) {
    const vehicle = await prisma.vehicle.update({ where: { id: car(w.plate).id }, data: { warrantyExpires: warrantyEnd(w.delivered, w.years) } });
    const lines = warrantyLines(w, vehicle, customerUser.name, today);
    const title = `Warranty: ${vehicle.make} ${vehicle.model}`;
    const pdf = textPdf(title, [...lines, '', 'Sample document for demonstration only.']);
    const key = `demo/${id(`document:warranty:${w.plate}`)}.pdf`;
    await storage.put(key, pdf, 'application/pdf');
    await prisma.vehicleDocument.create({
      data: {
        id: id(`document:warranty:${w.plate}`), vehicleId: vehicle.id, customerId: customer.id, type: 'WARRANTY', title, storageKey: key,
        mimeType: 'application/pdf', sizeBytes: pdf.length, ocrText: lines.join('\n'), uploadedById: customerUser.id, createdAt: istDate(-120, 18),
      },
    });
  }

  for (const visit of VISITS) {
    const vehicle = car(visit.plate);
    const start = istDate(visit.dayOffset, visit.hour, visit.minute ?? 0);
    const end = addMinutes(start, visit.minutes);
    // The chat came a day before the visit, but never later than now (a visit booked ahead was reported earlier today).
    const reported = new Date(Math.min(addMinutes(start, -26 * 60).getTime(), Date.now() - 2 * 60 * 60 * 1000));
    const technician = visit.technicianEmail
      ? technicians.find((t) => t.user?.email === visit.technicianEmail)!
      : technicians.find((t) => t.skills.includes(visit.skill) && t.status === 'ON_SHIFT')!;

    // A bay nobody else holds at that time, so the day's plan stays believable.
    const busy = await prisma.appointment.findMany({
      where: { status: { not: 'CANCELLED' }, slotStart: { lt: end }, slotEnd: { gt: start } }, select: { bayId: true },
    });
    const bay = bays.find((b) => !busy.some((a) => a.bayId === b.id)) ?? bays[0];

    const part = await prisma.part.findFirst({ where: { sku: { endsWith: visit.partCode }, compatibleModels: { has: vehicle.model } } });
    const partInr = part?.unitPriceInr ?? 1500;
    const complaintId = id(`complaint:${visit.key}`);
    const diagnosisId = id(`diagnosis:${visit.key}`);
    const appointmentId = id(`appointment:${visit.key}`);
    const said = visit.chat.filter(([sender]) => sender === 'CUSTOMER').map(([, , text]) => text);
    const problemPhoto = visit.key === 'knock' ? await photo('problem', `demo/${complaintId}.jpg`) : null;

    await prisma.complaint.create({
      data: {
        id: complaintId, customerId: customer.id, vehicleId: vehicle.id, text: said[0], language: 'en', state: 'READY',
        category: visit.fault === 'Engine Oil Due' ? 'ROUTINE' : 'FAULT', answerCount: said.length - 1, createdAt: reported,
      },
    });
    await prisma.complaintMessage.createMany({
      data: visit.chat.map(([sender, kind, text], seq) => ({
        id: id(`message:${visit.key}:${seq}`), complaintId, seq: seq + 1, sender, kind, text, createdAt: addMinutes(reported, seq),
      })),
    });
    if (problemPhoto) {
      await prisma.complaintImage.create({ data: { complaintId, messageId: id(`message:${visit.key}:0`), ...problemPhoto, createdAt: reported } });
    }
    await prisma.diagnosis.create({
      data: {
        id: diagnosisId, complaintId, fault: visit.fault, severity: visit.severity, confidence: visit.confidence,
        confidenceBreakdown: { classProbability: visit.confidence, retrievalAgreement: visit.confidence, partFit: 0.98, raw: visit.confidence, calibrated: visit.confidence },
        estimatedMinutes: visit.minutes, estimatedCostInr: visit.labourInr + partInr, explanation: visit.why, createdAt: reported,
        ...(part ? { parts: { create: [{ partId: part.id, quantity: 1, fitScore: 0.98 }] } } : {}),
      },
    });
    await prisma.appointment.create({
      data: {
        id: appointmentId, dealershipId: dealership.id, customerId: customer.id, vehicleId: vehicle.id, diagnosisId,
        technicianId: technician.id, bayId: bay.id, status: visit.status, serviceType: visit.service,
        slotStart: start, slotEnd: end, eta: end, customerNote: visit.customerNote, createdAt: addMinutes(reported, 10),
      },
    });

    if (visit.stages.length) {
      const done = visit.status === 'COMPLETED';
      const step = Math.floor(visit.minutes / visit.stages.length);
      const repair = await prisma.repair.create({
        data: {
          id: id(`repair:${visit.key}`), appointmentId, stage: visit.stages[visit.stages.length - 1][0],
          ...(done && visit.finding
            ? { predictedFault: visit.fault, actualFault: visit.fault, predictionCorrect: true, outcomeNote: visit.finding, outcomeAt: end }
            : {}),
        },
      });
      await prisma.repairEvent.createMany({
        data: visit.stages.map(([stage, note], index) => ({ repairId: repair.id, stage, note, createdAt: addMinutes(start, index * step) })),
      });
      await prisma.repairNote.createMany({
        data: (visit.notes ?? []).map((text) => ({
          repairId: repair.id, authorId: technician.user?.id ?? technicianUsers[0], text, visibleToCustomer: true, createdAt: addMinutes(start, step),
        })),
      });
      for (const name of done ? ['after'] : ['before']) {
        const shot = await photo(name, `demo/${repair.id}-${name}.jpg`);
        if (shot) await prisma.repairImage.create({ data: { repairId: repair.id, ...shot, caption: name === 'after' ? 'After the repair' : 'What we found', createdAt: addMinutes(start, step) } });
      }
    }

    if (visit.status === 'COMPLETED') {
      const lines = [
        { description: `Labour: ${visit.service}`, amountInr: visit.labourInr },
        { description: 'Parts and consumables', amountInr: partInr },
      ];
      const gst = Math.round((visit.labourInr + partInr) * 0.18);
      lines.push({ description: 'GST 18%', amountInr: gst });
      await prisma.invoice.create({ data: { appointmentId, lines, totalInr: visit.labourInr + partInr + gst, issuedAt: end } });
      await prisma.repairHistory.create({
        data: {
          id: id(`history:${visit.key}`), vehicleId: vehicle.id, fault: visit.fault,
          summary: `${visit.service}: ${visit.finding}`, costInr: visit.labourInr + partInr + gst, performedAt: end,
        },
      });
    }

    if (visit.key === 'knock') {
      await prisma.partRequest.create({
        data: { appointmentId, requestedById: technician.user!.id, partName: 'Front lower arm bush (left)', quantity: 1, reason: 'Cracked, found on inspection', createdAt: addMinutes(start, 35) },
      });
    }
  }

  for (const doc of DOCUMENTS) {
    const vehicle = car(doc.plate);
    const pdf = textPdf(doc.title, [...doc.lines, '', 'Sample document for demonstration only.']);
    const key = `demo/${id(`document:${doc.key}`)}.pdf`;
    await storage.put(key, pdf, 'application/pdf');
    await prisma.vehicleDocument.create({
      data: {
        id: id(`document:${doc.key}`), vehicleId: vehicle.id, customerId: customer.id, type: doc.type, title: doc.title, storageKey: key,
        mimeType: 'application/pdf', sizeBytes: pdf.length, ocrText: doc.lines.join(' '), uploadedById: customerUser.id,
        createdAt: istDate(-doc.daysAgo, 18),
      },
    });
  }

  const userFor = { customer: customerUser.id, ramesh: technicianUsers[0], suresh: technicianUsers[1] };
  await prisma.notification.createMany({
    data: NOTICES.map(([key, who, title, body, dayOffset, hour, read]) => ({
      id: id(`notice:${key}`), userId: userFor[who], title, body, createdAt: istDate(dayOffset, hour), readAt: read ? istDate(dayOffset, hour + 1) : null,
    })),
  });

  console.log(`Demo story ready: ${VISITS.length} visits, ${DOCUMENTS.length + WARRANTIES.length} documents, ${NOTICES.length} notifications for ${DEMO_ACCOUNTS.customer}.`);
}

type Notice = [key: string, who: 'customer' | 'ramesh' | 'suresh', title: string, body: string, dayOffset: number, hour: number, read: boolean];

const NOTICES: Notice[] = [
  ['ac-ready', 'customer', 'Vehicle ready for pickup', 'Your AC Repair for the Innova Crysta is complete.', -18, 12, true],
  ['knock-booked', 'customer', 'Appointment confirmed', 'Your Suspension Repair for the Honda City is booked for today.', -1, 17, true],
  ['knock-found', 'customer', 'Update on your car', 'We found a cracked part on the front left of your City and are replacing it.', 0, 10, false],
  ['upcoming', 'customer', 'Appointment confirmed', 'Your Periodic Service for the Tata Punch is booked.', -1, 19, false],
  ['job-knock', 'suresh', 'New job today', 'Honda City MH09KL7794: Suspension Repair.', -1, 17, false],
  ['job-upcoming', 'ramesh', 'New booking', 'Tata Punch MH12TL5361: Periodic Service.', -1, 19, false],
];
const NOTICE_KEYS = NOTICES.map(([key]) => key);

main()
  .catch((error) => { console.error(error instanceof Error ? error.message : error); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
