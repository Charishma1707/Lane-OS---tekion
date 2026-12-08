"""Generate the synthetic knowledge base and sample documents for LaneOS.

What it does
    Writes Markdown documents under rag/knowledge/ (service manuals, SOPs, policies,
    FAQs in English/Hindi/Marathi, parts catalogue) and under rag/samples/ (invoices,
    inspection reports, repair history). The RAG module will index rag/knowledge/.

Input   database/seed/catalog.ts  (vehicle models, part templates, services), read as text
Output  rag/knowledge/**.md, rag/samples/**.md
Run     python scripts/generate_mock_documents.py
Notes   Everything is SYNTHETIC. Torque values, times and policies are illustrative and must
        never be used on a real vehicle. Output is deterministic (fixed random seed).
"""
from __future__ import annotations

import random
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CATALOG = ROOT / "database" / "seed" / "catalog.ts"
KNOWLEDGE = ROOT / "rag" / "knowledge"
SAMPLES = ROOT / "rag" / "samples"
DISCLAIMER = "> Synthetic training document for the LaneOS prototype. Values are illustrative, not OEM data."


def write(path: Path, title: str, doc_type: str, system: str, body: str, language: str = "en") -> None:
    """Write one Markdown file with the metadata block the RAG loader reads."""
    path.parent.mkdir(parents=True, exist_ok=True)
    meta = f"---\ntitle: {title}\ntype: {doc_type}\nsystem: {system}\nlanguage: {language}\nvehicles: all\nsynthetic: true\n---\n\n"
    path.write_text(meta + f"# {title}\n\n{DISCLAIMER}\n\n{body.strip()}\n", encoding="utf-8")


# --------------------------------------------------------------------------- catalogue parsing
def read_catalog() -> tuple[list[dict], list[dict], list[dict]]:
    """Pull vehicle models, part templates and services out of catalog.ts with regexes."""
    text = CATALOG.read_text(encoding="utf-8")
    models = [dict(make=m[0], model=m[1], code=m[2], factor=float(m[3])) for m in re.findall(
        r"make: '([^']+)', model: '([^']+)', code: '([^']+)', priceFactor: ([\d.]+)", text)]
    parts = [dict(code=m[0], name=m[1], category=m[2], price=int(m[3]), safety=m[4] == "true") for m in re.findall(
        r"code: '(\w+)', name: '([^']+)', category: '(\w+)', basePriceInr: (\d+), safetyCritical: (true|false)", text)]
    services = [dict(fault=m[0], service=m[1], skill=m[2], part=m[3], minutes=int(m[4]), labor=int(m[5]), severity=m[6])
                for m in re.findall(
        r"fault: '([^']+)', serviceType: '([^']+)', skill: '(\w+)', bayKind: '\w+', partCode: '(\w+)',\s*minutes: (\d+), laborInr: (\d+), severity: '(\w+)'", text)]
    return models, parts, services


# --------------------------------------------------------------------------- manual content per fault
# symptoms, causes, checks, steps, notes. One entry per fault in the service catalogue.
MANUAL = {
    "Brake Pad Wear": dict(system="brakes",
        symptoms=["Squealing or squeaking when braking", "Grinding metal-on-metal noise", "Soft or low brake pedal", "Longer stopping distance", "Brake warning light"],
        causes=["Friction material worn below 3 mm", "Glazed pads from heavy use", "Seized caliper slider", "Low or contaminated brake fluid"],
        checks=["Measure pad thickness on all four wheels", "Inspect disc for scoring and lip (replace if under minimum thickness)", "Check brake fluid level and colour", "Check caliper slide pins move freely", "Road test for pull or vibration"],
        steps=["Lift vehicle on the brake bay lift and remove front wheels", "Retract caliper piston and remove worn pads", "Clean and lubricate slide pins with brake grease", "Fit new pads with shims and anti-rattle clips", "Refit wheels, torque to specification, pump pedal until firm", "Bed in the pads with 10 gentle stops from 40 km/h"],
        notes=["SAFETY CRITICAL: a technician must sign off the road test, and the advisor must approve the job.", "Always replace pads as a full axle set.", "If discs are scored beyond limit, add Front Brake Disc to the estimate."]),
    "Battery Failure": dict(system="electrical",
        symptoms=["Engine cranks slowly or only clicks", "Dashboard lights flicker at start", "Battery warning light", "Battery older than 4 years"],
        causes=["Cells sulphated with age", "Parasitic drain from accessories", "Loose or corroded terminals", "Faulty alternator undercharging (check this before blaming the battery)"],
        checks=["Measure resting voltage (healthy 12.4 V to 12.7 V)", "Load test the battery", "Clean and inspect terminals", "Measure charging voltage at 2000 rpm (13.8 V to 14.6 V expected)"],
        steps=["Switch off ignition and note radio and clock settings", "Disconnect negative terminal first, then positive", "Remove hold-down clamp and old battery", "Clean tray and terminals, fit new battery", "Reconnect positive first, then negative, apply terminal grease", "Verify start and charging voltage"],
        notes=["If charging voltage is low, quote Alternator Fault instead.", "Dispose of the old battery through the registered recycler."]),
    "AC Cooling Loss": dict(system="air-conditioning",
        symptoms=["Warm air at all fan speeds", "Weak cooling after some minutes", "Hissing or clicking from the compressor", "Musty smell"],
        causes=["Refrigerant leak", "Compressor clutch not engaging", "Blocked condenser fins", "Choked cabin filter"],
        checks=["Read high and low side pressures on the manifold gauge", "Look for oil traces at joints (leak sign)", "Check condenser fan operation", "Inspect cabin air filter"],
        steps=["Recover remaining refrigerant", "Vacuum the system for 30 minutes and confirm it holds", "Add compressor oil if lost", "Charge the specified weight of refrigerant", "Check vent temperature (below 10 degrees C at the centre vent is healthy)"],
        notes=["A system that loses gas again within weeks has a leak; add leak test with UV dye.", "Never release refrigerant into the air."]),
    "Engine Oil Due": dict(system="engine",
        symptoms=["Service reminder on dashboard", "Oil level low on dipstick", "Engine noisier than usual", "Oil dark and gritty"],
        causes=["Service interval reached", "Oil degraded by heat and short trips"],
        checks=["Dipstick level and colour", "Check for leaks at sump plug and filter", "Check air filter condition", "Check fluids: coolant, brake, washer"],
        steps=["Warm engine for 3 minutes, then switch off", "Drain oil and replace sump washer", "Replace oil filter, lubricate the new seal", "Fill with the specified grade and quantity", "Run engine, check for leaks, recheck level", "Reset the service reminder"],
        notes=["Use the grade in the owner's manual; synthetic grades extend the interval.", "Record the odometer on the job card for the next reminder."]),
    "Clutch Wear": dict(system="transmission",
        symptoms=["Engine revs rise without matching speed (slipping)", "Hard gear shifts", "Judder when pulling away", "High clutch bite point"],
        causes=["Friction plate worn", "Oil contamination from a leaking seal", "Weak pressure plate", "Riding the clutch pedal"],
        checks=["Road test: slip test in top gear at low speed", "Measure pedal free play", "Check for rear main seal leaks", "Check hydraulic fluid level"],
        steps=["Remove gearbox following the model procedure", "Remove pressure plate and friction plate", "Inspect flywheel; resurface or replace if heat-spotted", "Fit new clutch set and align with the tool", "Refit gearbox and bleed hydraulics", "Road test and re-check bite point"],
        notes=["Long job (about 4 hours); check bay and technician availability before promising a time.", "Replace the release bearing at the same time."]),
    "Worn Suspension Bush": dict(system="suspension",
        symptoms=["Knocking over speed breakers", "Loose or bouncy ride", "Uneven tyre wear", "Steering wander"],
        causes=["Rubber bushes cracked or perished", "Worn link or mount", "Overloading and rough roads"],
        checks=["Lift and check play on each arm with a pry bar", "Inspect bushes for cracks and oil", "Check shock absorbers for leaks", "Road test over bumps"],
        steps=["Support the vehicle and remove wheels", "Press out the old bushes", "Press in new bushes to the marked position", "Torque fasteners with the vehicle weight on the suspension", "Wheel alignment check is required afterwards"],
        notes=["SAFETY CRITICAL: failed bushes affect steering control.", "Always recommend a wheel alignment after this job."]),
    "Wheel Alignment Drift": dict(system="alignment",
        symptoms=["Steering pulls to one side", "Uneven or inner-edge tyre wear", "Steering wheel off-centre", "Vibration at highway speed"],
        causes=["Kerb or pothole impact", "Worn suspension parts", "Incorrect tyre pressure", "Previous repair without alignment"],
        checks=["Check tyre pressures and wear pattern", "Inspect tie rods and bushes", "Mount sensors and read camber, caster, toe", "Compare with the model specification"],
        steps=["Set tyre pressures", "Mount the aligner heads and run the compensation", "Adjust toe on the tie rods", "Adjust camber where the model allows", "Balance wheels if vibration was reported", "Print the before and after report for the customer"],
        notes=["Balance weights are consumed; check the weight kit is in stock.", "Worn parts must be replaced before alignment."]),
    "Alternator Fault": dict(system="electrical",
        symptoms=["Battery warning light while driving", "Headlights dim at idle", "Battery keeps draining", "Whining noise from the engine bay"],
        causes=["Worn brushes or bearings", "Failed rectifier or regulator", "Slipping drive belt", "Loose wiring"],
        checks=["Measure charging voltage (below 13.5 V at 2000 rpm indicates failure)", "Check drive belt tension", "Inspect wiring and fuses", "Rule out a bad battery first"],
        steps=["Disconnect the battery negative", "Release belt tension and remove the belt", "Unplug and unbolt the alternator", "Fit the new unit, refit the belt, and set tension", "Reconnect the battery and check charging voltage"],
        notes=["Replace the battery too if the deep discharge damaged it.", "Check part availability early: this part is often transferred from a sister dealer."]),
    "Coolant Leak": dict(system="engine",
        symptoms=["Coolant puddle (green or pink liquid) under the car", "Temperature gauge rising, engine overheating in traffic", "Coolant level dropping", "Sweet smell from the engine bay"],
        causes=["Perished radiator hose", "Loose clamp", "Radiator or water pump seep", "Failed cap"],
        checks=["Pressure test the cooling system", "Inspect hoses, clamps and the radiator", "Check the oil for a milky colour (head gasket warning)", "Check the water pump weep hole"],
        steps=["Allow the engine to cool fully", "Drain coolant into a clean container", "Replace the hoses and clamps", "Refill with the specified coolant mix and bleed air", "Pressure test again and run to temperature", "Recheck level after a road test"],
        notes=["Never open the cap on a hot engine.", "Milky oil means stop and escalate to a senior technician."]),
    "Spark Plug Misfire": dict(system="engine",
        symptoms=["Rough idle and shaking at traffic lights", "Engine jerks under load", "Drop in mileage", "Engine warning light"],
        causes=["Worn or fouled spark plugs", "Failing ignition coil", "Dirty injectors", "Clogged air filter"],
        checks=["Read diagnostic codes", "Inspect plugs for wear and deposits", "Swap coils between cylinders to find a weak coil", "Check air filter"],
        steps=["Remove the ignition coils", "Remove the old plugs and check the gap", "Fit new plugs at the specified torque", "Refit coils, clear fault codes", "Road test and re-scan"],
        notes=["Replace plugs as a full set.", "A misfire that returns means the coil or injector is the cause."]),
    "Headlight Failure": dict(system="electrical",
        symptoms=["One or both headlights out", "High beam not working", "Flickering light", "Hyper-flash on the indicator"],
        causes=["Blown bulb", "Blown fuse or failed relay", "Corroded connector"],
        checks=["Check the fuse and relay", "Test the connector with a test lamp", "Inspect the housing for moisture", "Check both beams"],
        steps=["Open the bonnet and access the headlight rear", "Disconnect the connector, replace the bulb without touching the glass", "Check dipped and high beam", "Check the aim"],
        notes=["Replace bulbs in pairs for even brightness.", "Driving at night with a failed headlight is unsafe; prioritise the slot."]),
    "General Service": dict(system="general",
        symptoms=["Annual or mileage service due", "Pre-trip inspection", "General check requested"],
        causes=["Scheduled maintenance"],
        checks=["Fluids: engine oil, coolant, brake, washer", "Tyres: pressure, tread, spare", "Brakes, lights, wipers, horn", "Battery health", "Air filter and cabin filter", "Underbody and leaks"],
        steps=["Run the full inspection checklist", "Change the oil and filter if due", "Replace the air filter if dirty", "Top up fluids", "Report findings and recommend extra work with prices"],
        notes=["Use the General Service checklist; any safety-critical finding goes to the advisor straight away."]),
}


def slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def build_manuals(services: list[dict], parts: dict[str, dict]) -> None:
    """One manual per fault in the service catalogue."""
    for svc in services:
        m = MANUAL[svc["fault"]]
        part = parts[svc["part"]]
        body = f"""## Overview
- Service: **{svc['service']}** (fault name used by the AI: `{svc['fault']}`)
- Typical time: **{svc['minutes']} minutes**; labour from INR {svc['labor']}
- Technician skill needed: **{svc['skill']}**
- Severity: **{svc['severity']}**
- Main part: {part['name']} (code `{part['code']}`, base price INR {part['price']}, safety critical: {'yes' if part['safety'] else 'no'})

## Customer symptoms
{chr(10).join('- ' + s for s in m['symptoms'])}

## Likely causes
{chr(10).join('- ' + s for s in m['causes'])}

## Inspection checklist
{chr(10).join(f'{i}. {s}' for i, s in enumerate(m['checks'], 1))}

## Repair procedure
{chr(10).join(f'{i}. {s}' for i, s in enumerate(m['steps'], 1))}

## Notes and warnings
{chr(10).join('- ' + s for s in m['notes'])}
"""
        write(KNOWLEDGE / "manuals" / f"{slug(svc['fault'])}.md", f"{svc['service']} procedure", "service-manual", m["system"], body)


# --------------------------------------------------------------------------- generic documents
def build_reference_docs(services: list[dict], parts: list[dict], models: list[dict]) -> None:
    rows = "\n".join(f"| {s['fault']} | {s['service']} | {s['severity']} | {s['minutes']} min |" for s in services)
    write(KNOWLEDGE / "troubleshooting" / "symptom-guide.md", "Symptom to fault guide", "troubleshooting", "all", f"""
Use this table to map what the customer says to a fault name. If two faults fit, ask one follow-up question.

| Customer says | Most likely fault | First question to ask |
|---|---|---|
| Squeaking or grinding when braking | Brake Pad Wear | Is the pedal soft too? |
| Car will not start, only clicking | Battery Failure | Did the lights dim when you turned the key? |
| Battery light on while driving | Alternator Fault | Does the car stall or lose power? |
| AC warm, engine fine | AC Cooling Loss | Is the compressor clicking on? |
| Oil reminder, 10,000 km done | Engine Oil Due | When was the last service? |
| Slipping when accelerating | Clutch Wear | Does the engine rev without speed? |
| Knocking over bumps | Worn Suspension Bush | Is the knock at the front or back? |
| Pulls to one side | Wheel Alignment Drift | Does the tyre wear unevenly? |
| Green puddle, temperature rising | Coolant Leak | Is the coolant level dropping weekly? |
| Jerking at idle | Spark Plug Misfire | Is the engine light on? |
| Light not working | Headlight Failure | One side or both? |

## All faults and times
| Fault | Service | Severity | Typical time |
|---|---|---|---|
{rows}
""")

    write(KNOWLEDGE / "flows" / "diagnostic-flows.md", "Diagnostic flow descriptions", "diagnostic-flow", "all", """
## Will not start
1. Do the dashboard lights come on? No: battery or terminals. Yes: continue.
2. Does the engine crank slowly? Yes: battery (test it) then alternator. No: continue.
3. Clicking only? Battery or starter relay. Silent? Starter or immobiliser; escalate.

## Noise when braking
1. Squeal that stops when braking: pad wear indicator. Grinding: pads gone, discs at risk.
2. Vibration through the pedal: warped disc.
3. Soft pedal: check fluid and air in the lines. **Safety critical: advisor approval is required.**

## Overheating
1. Check coolant level (engine cold). Low: find the leak (hoses, radiator).
2. Level fine: thermostat or fan. Milky oil: stop, escalate.

## Pulling to one side
1. Compare tyre pressures. Equal: alignment. Uneven wear: alignment plus suspension check.
2. Pulls only when braking: caliper sticking (treat as safety critical).
""")

    write(KNOWLEDGE / "sops" / "intake-and-handover.md", "Workshop SOP: intake, checks and handover", "sop", "process", """
## Intake
1. Greet the customer and confirm registration number, odometer and warranty status.
2. Record the complaint in the customer's own words and attach any photos or voice note.
3. Run the AI diagnosis; the advisor confirms or edits it.
4. Give the customer an estimate (parts, labour, ETA) and get consent before work starts.

## Safety-critical work
Brakes, steering, suspension and tyres are safety critical. A senior technician signs off the road test, and
the advisor approves the plan regardless of AI confidence.

## During repair
- Update the stage on the job card (Diagnosis, Parts, Repair, Quality check, Ready).
- Upload photos of removed parts for the customer timeline.

## Quality check and handover
1. Road test and recheck torque on all wheel fasteners.
2. Wash and clean the interior, remove protective covers.
3. Explain what was done, show the old parts, hand over the invoice and warranty note.
""")

    write(KNOWLEDGE / "sops" / "parts-and-transfers.md", "Workshop SOP: sourcing parts and transfers", "sop", "parts", """
Order of preference when a part is missing or delayed:
1. Own store stock.
2. Sister dealer in the same city (transfer takes about 2 to 4 hours; needs advisor approval).
3. Marketplace vendor (4 to 12 hours).
4. Refurbished part (6 to 24 hours; never for safety-critical parts).
5. Regular vendor (12 to 72 hours).

Rules:
- Any transfer needs advisor approval.
- Any spend over INR 15,000 needs manager approval.
- Safety-critical parts must be new and genuine.
- Prefer sources with higher reliability scores when time is similar.
""")

    write(KNOWLEDGE / "policies" / "warranty-policy.md", "Warranty and goodwill policy", "policy", "warranty", """
## Standard cover
- New vehicle warranty: 3 years or 100,000 km, whichever comes first.
- Repair warranty: 6 months or 10,000 km on parts we fit, 3 months on labour.

## What is not covered
- Wear items: brake pads, wiper blades, bulbs, clutch plates (unless a defect is proven).
- Damage from accidents, flooding, misuse, or unapproved modifications.
- Repairs by other workshops.

## Delays
If a delay is caused by parts availability, the customer is offered the earliest alternative slot and a free
wash. Delays over 24 hours are escalated to the service manager.

## Goodwill
A manager may approve goodwill up to INR 3,000 for service-related inconvenience.
""")

    write(KNOWLEDGE / "policies" / "approval-policy.md", "AI approval policy", "policy", "governance", """
The AI may plan on its own only when **all** of these are true:
- Confidence is at least 95%.
- The job is not safety critical.
- No part transfer is needed.
- Total spend is INR 15,000 or less.

Otherwise the plan waits for an advisor. The advisor sees the reasons, the old and new schedule, the cost and
the customer impact, and can approve, reject or ask for another option.
""")

    write(KNOWLEDGE / "schedules" / "maintenance-schedule.md", "Maintenance schedule by mileage", "maintenance-schedule", "general", """
| Mileage | Work |
|---|---|
| 1,000 km | Free first inspection |
| 10,000 km or 12 months | Engine oil and filter, general inspection |
| 20,000 km | Above plus air filter, brake inspection, wheel alignment check |
| 30,000 km | Above plus spark plugs (petrol), coolant check, cabin filter |
| 40,000 km | Brake fluid change, battery test, suspension check |
| 60,000 km | Timing belt (if fitted), coolant change, clutch check |
| 100,000 km | Full inspection, review of suspension and brakes |

Dusty roads, heavy traffic or heavy loads shorten these intervals by about 25%.
""")

    write(KNOWLEDGE / "owner" / "warning-lights.md", "Dashboard warning lights", "owner-manual", "general", """
| Light | Meaning | What to do |
|---|---|---|
| Red brake symbol | Brake fluid low or parking brake on | Stop safely; do not drive if the pedal is soft |
| Red battery symbol | Charging fault | Switch off non-essential electrics, drive to the workshop |
| Red thermometer | Engine overheating | Stop, switch off, let it cool, do not open the cap |
| Red oil can | Low oil pressure | Stop at once |
| Amber engine symbol | Engine fault stored | Book a scan soon |
| Amber spanner | Service due | Book a service |
| Amber tyre symbol | Low tyre pressure | Check and inflate |
""")

    for lang, name, content in FAQ:
        write(KNOWLEDGE / "faq" / f"faq-{lang}.md", f"Customer FAQ ({name})", "faq", "customer", content, language=lang)

    catalogue_rows = "\n".join(f"| `{p['code']}` | {p['name']} | {p['category']} | {p['price']} | {'yes' if p['safety'] else 'no'} |" for p in parts)
    model_rows = "\n".join(f"| {m['make']} {m['model']} | `{m['code']}` | x{m['factor']} |" for m in models)
    write(KNOWLEDGE / "catalogue" / "parts-catalogue.md", "Parts catalogue and price factors", "parts-catalogue", "parts", f"""
A part's price is its base price multiplied by the model's price factor. SKU format: `<model code>-<part code>`, for example `TOY-INN-BRKPAD`.

## Part templates
| Code | Part | Category | Base price INR | Safety critical |
|---|---|---|---|---|
{catalogue_rows}

## Models and price factors
| Model | Code | Price factor |
|---|---|---|
{model_rows}
""")


FAQ = [
    ("en", "English", """
**How long does a brake pad replacement take?** About 95 minutes.

**Can I wait while you service my car?** A periodic service takes about an hour; longer jobs like a clutch replacement need the vehicle for most of a day.

**Why did my appointment move?** A part was delayed or a bay became unavailable. We replan automatically and an advisor confirms important changes. You are told the new time and the reason.

**Is my work under warranty?** Parts we fit carry 6 months or 10,000 km; labour 3 months. See the warranty policy.

**How do I send my complaint?** Type it, speak it in English, Hindi or Marathi, or upload a photo.

**Can I see progress?** Yes. The timeline shows each stage with photos from the technician.
"""),
    ("hi", "Hindi", """
**ब्रेक पैड बदलने में कितना समय लगता है?** लगभग 95 मिनट।

**क्या मैं सर्विस के दौरान इंतज़ार कर सकता हूँ?** सामान्य सर्विस में लगभग एक घंटा लगता है। क्लच बदलने जैसे बड़े काम में गाड़ी पूरे दिन के लिए चाहिए।

**मेरी अपॉइंटमेंट का समय क्यों बदला?** कोई पार्ट देर से आया या बे उपलब्ध नहीं था। हम अपने आप नई योजना बनाते हैं और सलाहकार ज़रूरी बदलावों की पुष्टि करते हैं। आपको नया समय और कारण बताया जाता है।

**क्या मेरा काम वारंटी में है?** हमारे लगाए पार्ट पर 6 महीने या 10,000 किमी और मज़दूरी पर 3 महीने की वारंटी है।

**मैं अपनी शिकायत कैसे भेजूँ?** लिखकर, हिंदी, मराठी या अंग्रेज़ी में बोलकर, या फ़ोटो अपलोड करके।

**क्या मैं काम की प्रगति देख सकता हूँ?** हाँ, टाइमलाइन में हर चरण और तकनीशियन की फ़ोटो दिखती हैं।
"""),
    ("mr", "Marathi", """
**ब्रेक पॅड बदलायला किती वेळ लागतो?** साधारण ९५ मिनिटे.

**सर्व्हिसच्या वेळी मी थांबू शकतो का?** नियमित सर्व्हिसला साधारण एक तास लागतो. क्लच बदलण्यासारख्या मोठ्या कामासाठी गाडी दिवसभर लागते.

**माझी अपॉइंटमेंट का बदलली?** एखादा पार्ट उशिरा आला किंवा बे उपलब्ध नव्हता. आम्ही आपोआप नवीन नियोजन करतो आणि महत्त्वाचे बदल सल्लागार मंजूर करतात. तुम्हाला नवीन वेळ आणि कारण कळवले जाते.

**माझे काम वॉरंटीमध्ये आहे का?** आम्ही बसवलेल्या पार्टवर ६ महिने किंवा १०,००० किमी आणि मजुरीवर ३ महिने वॉरंटी आहे.

**माझी तक्रार कशी पाठवू?** लिहून, मराठी, हिंदी किंवा इंग्रजीत बोलून, किंवा फोटो अपलोड करून.

**मला कामाची प्रगती दिसते का?** हो, टाइमलाइनमध्ये प्रत्येक टप्पा आणि तंत्रज्ञांचे फोटो दिसतात.
"""),
]


# --------------------------------------------------------------------------- sample records
def build_samples(services: list[dict], parts: dict[str, dict], models: list[dict]) -> None:
    """Invoices, inspection reports and repair history for demo and RAG retrieval tests."""
    rnd = random.Random(42)
    names = ["Rahul Sharma", "Priya Patil", "Amit Kulkarni", "Sneha Deshmukh", "Vikram Joshi", "Neha Pawar", "Rohan More", "Anjali Shinde", "Kiran Jadhav", "Pooja Bhosale"]
    records = []
    for i in range(30):
        svc, model, name = rnd.choice(services), rnd.choice(models), rnd.choice(names)
        part = parts[svc["part"]]
        price = round(part["price"] * model["factor"] / 10) * 10
        odo = rnd.randint(8000, 120000)
        plate = f"MH12{rnd.choice('ABCDEFGH')}{rnd.choice('KLMNPQRS')}{rnd.randint(1000, 9999)}"
        records.append(dict(n=i + 1, svc=svc, model=model, name=name, part=part, price=price, odo=odo, plate=plate,
                            date=f"2026-{rnd.randint(1, 11):02d}-{rnd.randint(1, 28):02d}"))

    for r in records[:10]:
        s, total = r["svc"], r["price"] + r["svc"]["labor"]
        gst = round(total * 0.18)
        write(SAMPLES / "invoices" / f"INV-{r['n']:04d}.md", f"Invoice INV-{r['n']:04d}", "invoice", s["fault"].lower(), f"""
- Date: {r['date']}
- Customer: {r['name']} (dummy)
- Vehicle: {r['model']['make']} {r['model']['model']}, {r['plate']}, {r['odo']} km

| Item | Amount INR |
|---|---|
| {r['part']['name']} for {r['model']['model']} | {r['price']} |
| Labour: {s['service']} | {s['labor']} |
| GST 18% | {gst} |
| **Total** | **{total + gst}** |
""")

    for r in records[10:20]:
        s = r["svc"]
        write(SAMPLES / "inspection-reports" / f"INSP-{r['n']:04d}.md", f"Inspection report {r['n']:04d}", "inspection-report", s["fault"].lower(), f"""
- Date: {r['date']}
- Vehicle: {r['model']['make']} {r['model']['model']}, {r['plate']}, {r['odo']} km
- Finding: **{s['fault']}** (severity {s['severity']})
- Recommended work: {s['service']}, about {s['minutes']} minutes
- Technician note: {MANUAL[s['fault']]['symptoms'][0]} confirmed on road test.
- Customer advised: {'urgent, safety critical' if r['part']['safety'] else 'book within two weeks'}
""")

    lines = "\n".join(
        f"| {r['date']} | {r['plate']} | {r['model']['model']} | {r['odo']} | {r['svc']['fault']} | {r['svc']['service']} | {r['svc']['minutes']} min |"
        for r in records)
    write(SAMPLES / "repair-history" / "repair-history.md", "Repair history (30 jobs)", "repair-history", "all", f"""
| Date | Registration | Model | Odometer km | Fault | Service | Time |
|---|---|---|---|---|---|---|
{lines}
""")


def main() -> None:
    models, parts_list, services = read_catalog()
    assert models and parts_list and services, "catalog.ts could not be parsed"
    parts = {p["code"]: p for p in parts_list}
    build_manuals(services, parts)
    build_reference_docs(services, parts_list, models)
    build_samples(services, parts, models)
    count = len(list(KNOWLEDGE.rglob("*.md"))) + len(list(SAMPLES.rglob("*.md")))
    print(f"Wrote {count} documents ({len(services)} manuals, {len(models)} models, {len(parts_list)} parts)")


if __name__ == "__main__":
    main()
