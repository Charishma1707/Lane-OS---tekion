"""Knowledge-search test set: a customer question and the documents a good answer may come from.

A passage from any other document in the top three is counted as off-topic: it is what pulled suspension and battery
causes into the answer about the red oil light. Questions are written the way the assistant now searches them: a
follow-up is already rewritten into a standalone question before it reaches the search.
"""
WARNING = "owner/warning-lights.md"
SYMPTOMS = "troubleshooting/symptom-guide.md"
FAQ = "faq/faq-en.md"
SCHEDULE = "schedules/maintenance-schedule.md"

RETRIEVAL_CASES: list[tuple[str, set[str]]] = [
    ("What does the red oil can warning light mean?", {WARNING}),
    ("Possible causes of the red oil pressure warning light", {WARNING}),
    ("Is it safe to drive with the red oil can light on?", {WARNING}),
    ("What does the ABS light mean?", {WARNING}),
    ("Red thermometer light on the dashboard", {WARNING, "manuals/coolant-leak.md"}),
    ("Amber engine symbol on the dashboard", {WARNING}),
    ("The battery symbol light came on while driving", {WARNING, "manuals/alternator-fault.md"}),
    ("Steering feels heavy and a steering wheel light is on", {WARNING, SYMPTOMS}),
    ("How long does a brake pad replacement take?", {"manuals/brake-pad-wear.md", FAQ}),
    ("Why do my brakes squeal when I stop?", {"manuals/brake-pad-wear.md", SYMPTOMS}),
    ("The brake pedal feels soft", {"manuals/brake-pad-wear.md", WARNING, SYMPTOMS}),
    ("My car pulls to one side on a straight road", {"manuals/wheel-alignment-drift.md", SYMPTOMS}),
    ("Knocking noise when going over speed breakers", {"manuals/worn-suspension-bush.md", SYMPTOMS}),
    ("The AC is blowing warm air", {"manuals/ac-cooling-loss.md", SYMPTOMS}),
    ("Engine overheating in traffic", {"manuals/coolant-leak.md", WARNING, SYMPTOMS}),
    ("Green liquid under the car after parking", {"manuals/coolant-leak.md", SYMPTOMS}),
    ("The clutch is slipping", {"manuals/clutch-wear.md", SYMPTOMS}),
    ("The engine misfires and jerks when I accelerate", {"manuals/spark-plug-misfire.md", SYMPTOMS}),
    ("A headlight is not working", {"manuals/headlight-failure.md", SYMPTOMS}),
    ("The car won't start and only makes a clicking sound", {"manuals/battery-failure.md", SYMPTOMS}),
    ("How often should I change engine oil?", {"manuals/engine-oil-due.md", SCHEDULE, FAQ}),
    ("When is wheel alignment due?", {SCHEDULE, "manuals/wheel-alignment-drift.md"}),
    ("What does the warranty cover?", {"policies/warranty-policy.md", FAQ}),
    ("How are spare part prices decided?", {"catalogue/parts-catalogue.md", FAQ}),
    ("How long does a battery replacement take?", {"manuals/battery-failure.md", FAQ}),
    ("How long does a clutch replacement take?", {"manuals/clutch-wear.md", FAQ}),
    ("Can I get a refurbished brake part?", {"sops/parts-and-transfers.md", "catalogue/parts-catalogue.md",
                                             "policies/approval-policy.md"}),
    ("What happens when I hand over my car at the workshop?", {"sops/intake-and-handover.md", FAQ}),
]

# Questions the knowledge base has no answer for. The search still returns its closest passages; the answer step
# must then say it does not know (checked by the grounding eval), never make up hours or services.
UNANSWERABLE: list[str] = [
    "What are your opening hours?",
    "Do you offer pickup and drop?",
    "Do you sell car insurance?",
    "Can you wash my car?",
]
