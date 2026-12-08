"""Static knowledge about faults and services. Mirrors the dealership seed data so names line up."""
from dataclasses import dataclass


@dataclass(frozen=True)
class FaultProfile:
    """Everything the workshop needs to know about one fault: service, skill, bay, time, price and keywords."""
    fault: str
    service_type: str
    skill: str
    bay_kind: str  # bay kind the job needs; GENERAL bays accept anything
    part_code: str  # suffix of the part SKU, e.g. BRKPAD
    minutes: int
    labor_inr: int
    severity: str  # LOW | MEDIUM | HIGH
    keywords: tuple[str, ...]
    follow_up_question: str
    safety_critical: bool = False


FAULT_CATALOG: tuple[FaultProfile, ...] = (
    FaultProfile("Brake Pad Wear", "Brake Pad Replacement", "BRAKES", "BRAKES", "BRKPAD", 95, 900, "HIGH",
                 ("brake", "squeak", "squeal", "grinding", "pedal", "stopping", "disc", "pad"),
                 "Does the sound happen while braking?", True),
    FaultProfile("Battery Failure", "Battery Replacement", "ELECTRICAL", "GENERAL", "BATTRY", 40, 300, "MEDIUM",
                 ("battery", "start", "cranking", "clicking", "dead", "jump", "flicker"),
                 "Does the engine crank slowly or only click when you turn the key?"),
    FaultProfile("AC Cooling Loss", "AC Repair", "AC", "GENERAL", "ACGAS", 75, 800, "LOW",
                 ("ac", "a/c", "cooling", "warm air", "air conditioner", "cold", "vent"),
                 "Is the AC weak at all fan speeds or only after driving for a while?"),
    FaultProfile("Engine Oil Due", "Periodic Service", "GENERAL", "GENERAL", "OILFLT", 60, 500, "LOW",
                 ("oil", "service due", "periodic", "10,000", "reminder", "oil change"),
                 "How many kilometres since your last service?"),
    FaultProfile("Clutch Wear", "Clutch Replacement", "TRANSMISSION", "GENERAL", "CLUTCH", 240, 2500, "HIGH",
                 ("clutch", "slipping", "gear", "shift", "shifting"),
                 "Does the engine rev up without the car speeding up?"),
    FaultProfile("Worn Suspension Bush", "Suspension Repair", "SUSPENSION", "GENERAL", "SUSBSH", 120, 1200, "MEDIUM",
                 ("suspension", "knocking", "bouncy", "speed breaker", "rough road", "bush", "shock"),
                 "Does the knocking happen over bumps or also when turning?", True),
    FaultProfile("Wheel Alignment Drift", "Wheel Alignment", "ALIGNMENT", "ALIGNMENT", "WHLWGT", 60, 700, "LOW",
                 ("alignment", "pulls", "steering", "tyre wear", "uneven", "vibration"),
                 "Does the steering pull to one side on a straight road?"),
    FaultProfile("Alternator Fault", "Alternator Replacement", "ELECTRICAL", "ELECTRICAL", "ALTRNT", 150, 1500, "HIGH",
                 ("alternator", "battery light", "warning light", "charging", "dim", "draining"),
                 "Is the battery warning light on while driving?"),
    FaultProfile("Coolant Leak", "Cooling System Repair", "ENGINE", "GENERAL", "RADHSE", 110, 1000, "MEDIUM",
                 ("coolant", "leak", "overheat", "temperature", "radiator", "green liquid", "puddle"),
                 "Do you see liquid under the car after parking?"),
    FaultProfile("Spark Plug Misfire", "Engine Tune-up", "ENGINE", "GENERAL", "SPKPLG", 50, 600, "MEDIUM",
                 ("misfire", "jerk", "rough idle", "shaking", "mileage", "spark"),
                 "Does the engine shake at idle or when accelerating?"),
    FaultProfile("Headlight Failure", "Lighting Repair", "ELECTRICAL", "GENERAL", "HDLBLB", 30, 200, "LOW",
                 ("headlight", "headlamp", "high beam", "bulb", "light not working"),
                 "Is it one headlight or both?"),
    FaultProfile("General Service", "General Service", "GENERAL", "GENERAL", "AIRFLT", 120, 1200, "LOW",
                 ("full service", "annual", "inspection", "check", "long trip", "air filter"),
                 "Is there a specific problem you want us to look at?"),
)

FAULTS_BY_NAME: dict[str, FaultProfile] = {f.fault: f for f in FAULT_CATALOG}

# Backup interview questions, used only when the model is unavailable or its question is not allowed.
# Why per fault: a brake noise must never get engine or battery questions. Each question tells the likely problem apart
# from its look-alikes, or tells the technician what to check first. Entries are (key, fact it fills or None, question);
# a question is skipped once its fact is known, and the key makes sure it is never asked twice.
INTERVIEW_QUESTIONS: dict[str, tuple[tuple[str, str | None, str], ...]] = {
    "Brake Pad Wear": (
        ("brake_only", "conditions", "Does the noise happen only when you press the brake pedal?"),
        ("brake_shake", None, "Does the brake pedal or steering wheel shake when you brake?"),
        ("brake_light", "warningLights", "Is the ABS or brake warning light on?"),
    ),
    "Battery Failure": (
        ("crank", None, "When you turn the key, does the engine crank slowly or only click?"),
        ("battery_age", None, "How old is the battery, if you know?"),
        ("battery_light", "warningLights", "Is the battery warning light on?"),
    ),
    "AC Cooling Loss": (
        ("ac_air", None, "Does the AC blow air that is not cold, or does very little air come out?"),
        ("ac_when", "conditions", "Is it worse when the car is standing still or in traffic?"),
        ("ac_noise", None, "Do you hear a noise when the AC is switched on?"),
    ),
    "Engine Oil Due": (
        ("oil_km", None, "About how many kilometres has the car run since the last oil change?"),
        ("oil_light", "warningLights", "Is the oil warning light on?"),
        ("oil_level", None, "Have you had to top up the engine oil between services?"),
    ),
    "Clutch Wear": (
        ("clutch_slip", None, "Does the engine speed rise without the car speeding up, especially uphill?"),
        ("clutch_pedal", None, "Does the clutch pedal feel harder, softer or higher than before?"),
        ("clutch_smell", "smellsLeaks", "Do you notice a burning smell after driving in traffic?"),
    ),
    "Worn Suspension Bush": (
        ("bump_noise", "conditions", "Do you hear a knock or clunk mainly over bumps or potholes?"),
        ("bump_where", "where", "Does the sound come from the front or the rear of the car?"),
        ("bump_steer", None, "Does the steering feel loose or does the car wander on the road?"),
    ),
    "Wheel Alignment Drift": (
        ("pulls", None, "Does the car pull to one side on a straight road?"),
        ("steer_centre", None, "Is the steering wheel off-centre when you drive straight?"),
        ("tyre_edge", None, "Are the tyres wearing more on one edge?"),
    ),
    "Alternator Fault": (
        ("lights_dim", None, "Do the headlights or dashboard lights go dim or flicker while driving?"),
        ("charge_light", "warningLights", "Is the battery warning light on while the engine is running?"),
        ("battery_flat", "recentWork", "Does the battery keep going flat, even after it was replaced?"),
    ),
    "Coolant Leak": (
        ("temp_gauge", "warningLights", "Does the temperature gauge go higher than usual or show a warning?"),
        ("puddle", "smellsLeaks", "Is there a green, pink or blue puddle under the car after parking?"),
        ("top_up", None, "Do you have to top up the coolant often?"),
    ),
    "Spark Plug Misfire": (
        ("jerk", "conditions", "Does the engine shake or jerk more when you accelerate?"),
        ("check_engine", "warningLights", "Is the check engine light on or blinking?"),
        ("rough_idle", None, "Is the engine rough or uneven when the car is standing still?"),
    ),
    "Headlight Failure": (
        ("which_light", "where", "Which light is not working: left, right or both?"),
        ("beam", None, "Is it on low beam, high beam or both?"),
        ("flicker", None, "Does the light flicker, or is it completely off?"),
    ),
    "General Service": (
        ("last_service", "recentWork", "When was the car last serviced?"),
        ("service_km", None, "About how many kilometres has the car run since then?"),
        ("anything_to_check", None, "Is there anything specific you want us to check?"),
    ),
}
UNKNOWN_FAULT = "General Service"

# Used when Node does not say otherwise; matches the seeded dealership.
SHOP_CLOSE_MIN = 18 * 60
