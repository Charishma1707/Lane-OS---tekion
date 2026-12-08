/**
 * Static reference data: vehicle models, part templates and the service catalogue.
 * Faults here are the same vocabulary the AI diagnosis agent uses, so retrieval
 * over repair history ("similar past repairs") lines up with real data.
 */

export interface VehicleModel {
  make: string;
  model: string;
  code: string; // used in SKUs
  priceFactor: number; // premium models cost more to repair
}

export const VEHICLE_MODELS: VehicleModel[] = [
  { make: 'Toyota', model: 'Innova Crysta', code: 'TOY-INN', priceFactor: 1.5 },
  { make: 'Toyota', model: 'Fortuner', code: 'TOY-FOR', priceFactor: 1.8 },
  { make: 'Toyota', model: 'Glanza', code: 'TOY-GLA', priceFactor: 1.0 },
  { make: 'Toyota', model: 'Urban Cruiser Hyryder', code: 'TOY-HYR', priceFactor: 1.3 },
  { make: 'Honda', model: 'City', code: 'HON-CIT', priceFactor: 1.2 },
  { make: 'Honda', model: 'Amaze', code: 'HON-AMA', priceFactor: 1.0 },
  { make: 'Honda', model: 'Elevate', code: 'HON-ELE', priceFactor: 1.3 },
  { make: 'Hyundai', model: 'Creta', code: 'HYU-CRE', priceFactor: 1.3 },
  { make: 'Hyundai', model: 'i20', code: 'HYU-I20', priceFactor: 1.0 },
  { make: 'Hyundai', model: 'Venue', code: 'HYU-VEN', priceFactor: 1.1 },
  { make: 'Hyundai', model: 'Verna', code: 'HYU-VER', priceFactor: 1.2 },
  { make: 'Kia', model: 'Seltos', code: 'KIA-SEL', priceFactor: 1.3 },
  { make: 'Kia', model: 'Sonet', code: 'KIA-SON', priceFactor: 1.1 },
  { make: 'Maruti Suzuki', model: 'Swift', code: 'MAR-SWI', priceFactor: 0.8 },
  { make: 'Maruti Suzuki', model: 'Baleno', code: 'MAR-BAL', priceFactor: 0.8 },
  { make: 'Maruti Suzuki', model: 'Brezza', code: 'MAR-BRE', priceFactor: 0.9 },
  { make: 'Maruti Suzuki', model: 'Ertiga', code: 'MAR-ERT', priceFactor: 0.9 },
  { make: 'Tata', model: 'Nexon', code: 'TAT-NEX', priceFactor: 1.0 },
  { make: 'Tata', model: 'Harrier', code: 'TAT-HAR', priceFactor: 1.4 },
  { make: 'Tata', model: 'Punch', code: 'TAT-PUN', priceFactor: 0.9 },
  { make: 'Mahindra', model: 'XUV700', code: 'MAH-XUV', priceFactor: 1.5 },
];

export interface PartTemplate {
  code: string;
  name: string;
  category: string;
  basePriceInr: number;
  safetyCritical: boolean;
}

export const PART_TEMPLATES: PartTemplate[] = [
  { code: 'BRKPAD', name: 'Front Brake Pad Set', category: 'BRAKES', basePriceInr: 2400, safetyCritical: true },
  { code: 'BRKDSC', name: 'Front Brake Disc', category: 'BRAKES', basePriceInr: 3800, safetyCritical: true },
  { code: 'BATTRY', name: 'Battery 12V', category: 'ELECTRICAL', basePriceInr: 6200, safetyCritical: false },
  { code: 'ACGAS', name: 'AC Gas Refill Kit', category: 'AC', basePriceInr: 1800, safetyCritical: false },
  { code: 'OILFLT', name: 'Oil Filter and Engine Oil Kit', category: 'ENGINE', basePriceInr: 2200, safetyCritical: false },
  { code: 'CLUTCH', name: 'Clutch Plate Set', category: 'TRANSMISSION', basePriceInr: 7500, safetyCritical: false },
  { code: 'SUSBSH', name: 'Suspension Bush Kit', category: 'SUSPENSION', basePriceInr: 1500, safetyCritical: true },
  { code: 'WHLWGT', name: 'Wheel Balancing Weight Kit', category: 'ALIGNMENT', basePriceInr: 600, safetyCritical: false },
  { code: 'ALTRNT', name: 'Alternator Assembly', category: 'ELECTRICAL', basePriceInr: 9800, safetyCritical: false },
  { code: 'RADHSE', name: 'Radiator Hose Set', category: 'ENGINE', basePriceInr: 1400, safetyCritical: false },
  { code: 'SPKPLG', name: 'Spark Plug Set', category: 'ENGINE', basePriceInr: 1200, safetyCritical: false },
  { code: 'HDLBLB', name: 'Headlight Bulb Pair', category: 'ELECTRICAL', basePriceInr: 900, safetyCritical: false },
  { code: 'AIRFLT', name: 'Air Filter', category: 'ENGINE', basePriceInr: 700, safetyCritical: false },
  { code: 'WIPER', name: 'Wiper Blade Set', category: 'BODY', basePriceInr: 650, safetyCritical: false },
  { code: 'TIMBLT', name: 'Timing Belt Kit', category: 'ENGINE', basePriceInr: 5400, safetyCritical: false },
  { code: 'FUELFL', name: 'Fuel Filter', category: 'ENGINE', basePriceInr: 1100, safetyCritical: false },
];

export interface ServiceDefinition {
  fault: string;
  serviceType: string;
  skill: string;
  bayKind: string; // GENERAL | BRAKES | ELECTRICAL | ALIGNMENT
  partCode: string;
  minutes: number;
  laborInr: number;
  severity: 'LOW' | 'MEDIUM' | 'HIGH';
  complaints: string[];
}

export const SERVICES: ServiceDefinition[] = [
  {
    fault: 'Brake Pad Wear', serviceType: 'Brake Pad Replacement', skill: 'BRAKES', bayKind: 'BRAKES', partCode: 'BRKPAD',
    minutes: 95, laborInr: 900, severity: 'HIGH',
    complaints: ['My brakes make a squeaking noise.', 'Grinding sound when I press the brake pedal.', 'Brake pedal feels soft and the car takes longer to stop.'],
  },
  {
    fault: 'Battery Failure', serviceType: 'Battery Replacement', skill: 'ELECTRICAL', bayKind: 'GENERAL', partCode: 'BATTRY',
    minutes: 40, laborInr: 300, severity: 'MEDIUM',
    complaints: ['Car does not start in the morning, clicking sound only.', 'Dashboard lights flicker and the engine cranks slowly.'],
  },
  {
    fault: 'AC Cooling Loss', serviceType: 'AC Repair', skill: 'AC', bayKind: 'GENERAL', partCode: 'ACGAS',
    minutes: 75, laborInr: 800, severity: 'LOW',
    complaints: ['AC blows warm air even at the lowest setting.', 'Cooling is very weak after 10 minutes of driving.'],
  },
  {
    fault: 'Engine Oil Due', serviceType: 'Periodic Service', skill: 'GENERAL', bayKind: 'GENERAL', partCode: 'OILFLT',
    minutes: 60, laborInr: 500, severity: 'LOW',
    complaints: ['Service due, 10,000 km done. Please change engine oil and filter.', 'Oil change reminder is on the dashboard.'],
  },
  {
    fault: 'Clutch Wear', serviceType: 'Clutch Replacement', skill: 'TRANSMISSION', bayKind: 'GENERAL', partCode: 'CLUTCH',
    minutes: 240, laborInr: 2500, severity: 'HIGH',
    complaints: ['Clutch is slipping when I accelerate uphill.', 'Gear shifts are hard and the clutch pedal vibrates.'],
  },
  {
    fault: 'Worn Suspension Bush', serviceType: 'Suspension Repair', skill: 'SUSPENSION', bayKind: 'GENERAL', partCode: 'SUSBSH',
    minutes: 120, laborInr: 1200, severity: 'MEDIUM',
    complaints: ['Knocking noise from the front over speed breakers.', 'Car feels loose and bouncy on rough roads.'],
  },
  {
    fault: 'Wheel Alignment Drift', serviceType: 'Wheel Alignment', skill: 'ALIGNMENT', bayKind: 'ALIGNMENT', partCode: 'WHLWGT',
    minutes: 60, laborInr: 700, severity: 'LOW',
    complaints: ['Steering pulls to the left on a straight road.', 'Uneven tyre wear on the inside edges.'],
  },
  {
    fault: 'Alternator Fault', serviceType: 'Alternator Replacement', skill: 'ELECTRICAL', bayKind: 'ELECTRICAL', partCode: 'ALTRNT',
    minutes: 150, laborInr: 1500, severity: 'HIGH',
    complaints: ['Battery warning light is on while driving.', 'Headlights dim at idle and the battery keeps draining.'],
  },
  {
    fault: 'Coolant Leak', serviceType: 'Cooling System Repair', skill: 'ENGINE', bayKind: 'GENERAL', partCode: 'RADHSE',
    minutes: 110, laborInr: 1000, severity: 'MEDIUM',
    complaints: ['Green liquid puddle under the car and temperature gauge rising.', 'Coolant level keeps dropping every week.'],
  },
  {
    fault: 'Spark Plug Misfire', serviceType: 'Engine Tune-up', skill: 'ENGINE', bayKind: 'GENERAL', partCode: 'SPKPLG',
    minutes: 50, laborInr: 600, severity: 'MEDIUM',
    complaints: ['Engine jerks at idle and mileage has dropped.', 'Rough idle with occasional shaking at traffic lights.'],
  },
  {
    fault: 'Headlight Failure', serviceType: 'Lighting Repair', skill: 'ELECTRICAL', bayKind: 'GENERAL', partCode: 'HDLBLB',
    minutes: 30, laborInr: 200, severity: 'LOW',
    complaints: ['Right headlight stopped working.', 'High beam is not working on either side.'],
  },
  {
    fault: 'General Service', serviceType: 'General Service', skill: 'GENERAL', bayKind: 'GENERAL', partCode: 'AIRFLT',
    minutes: 120, laborInr: 1200, severity: 'LOW',
    complaints: ['Full service and inspection before a long trip.', 'Annual service, also check the air filter.'],
  },
];

/** Skills a technician can hold; matches `ServiceDefinition.skill`. */
export const SKILLS = ['BRAKES', 'ELECTRICAL', 'AC', 'GENERAL', 'TRANSMISSION', 'SUSPENSION', 'ALIGNMENT', 'ENGINE'];

export const PRIMARY_CITY = 'Pune';
export const CUSTOMER_CITIES = ['Pune', 'Pune', 'Pune', 'Mumbai', 'Nashik', 'Satara', 'Kolhapur', 'Ahmednagar'];
