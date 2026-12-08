"""Builds the sample lane used by the evaluations: mirrors the seeded dealership scenario (Innova brake job in Bay 3)."""
from models.twin import BayState, JobState, PartInfo, StockLocation, SupplierInfo, TechnicianState, TwinSnapshot

DEMO_JOB = "appt-demo"
BRAKE_PAD = "part-brake-pad"
NOW = 11 * 60  # 11:00 AM, the time of the sample day


def build_demo_snapshot() -> TwinSnapshot:
    techs = [
        TechnicianState(id="tech-a", name="Ramesh Patil", skills=["BRAKES", "GENERAL"]),
        TechnicianState(id="tech-b", name="Suresh Kulkarni", skills=["BRAKES", "SUSPENSION", "GENERAL"]),
        *[TechnicianState(id=f"tech-{i}", name=f"Tech {i}", skills=["GENERAL", "ELECTRICAL", "ENGINE"]) for i in range(3, 8)],
    ]
    kinds = ["GENERAL", "GENERAL", "BRAKES", "GENERAL", "BRAKES", "ELECTRICAL", "GENERAL", "GENERAL"]
    bays = [BayState(id=f"bay-{i + 1}", code=f"Bay {i + 1}", kind=k) for i, k in enumerate(kinds)]

    jobs = [
        # The customer's brake job: Tech A, Bay 3, 11:30-13:05, part promised for 10:45.
        JobState(appointmentId=DEMO_JOB, label="Brake Pad Replacement", customerName="Rahul Sharma",
                 vehicleLabel="Toyota Innova Crysta", skill="BRAKES", bayKind="BRAKES", durationMin=95,
                 status="CONFIRMED", techId="tech-a", bayId="bay-3", startMin=690, endMin=785,
                 partIds=[BRAKE_PAD], partsReadyMin=645, promisedEndMin=785),
        # Next job in the same bay and technician right after, so the delay actually collides with it.
        JobState(appointmentId="appt-next", label="General Service", skill="GENERAL", bayKind="GENERAL", durationMin=90,
                 status="CONFIRMED", techId="tech-a", bayId="bay-3", startMin=800, endMin=890, promisedEndMin=890),
        # A job already in progress elsewhere (must never move).
        JobState(appointmentId="appt-busy", label="AC Repair", skill="GENERAL", bayKind="GENERAL", durationMin=75,
                 status="IN_PROGRESS", techId="tech-3", bayId="bay-1", startMin=600, endMin=675, promisedEndMin=675),
        # Unassigned pending job.
        JobState(appointmentId="appt-pending", label="Battery Replacement", skill="ELECTRICAL", bayKind="GENERAL",
                 durationMin=40, status="PENDING", startMin=840, endMin=880),
    ]
    parts = [PartInfo(partId=BRAKE_PAD, sku="TOY-INN-BRKPAD", name="Toyota Innova Crysta Front Brake Pad Set",
                      unitPriceInr=3600, safetyCritical=True, ownStock=0)]
    stock = [StockLocation(name="LaneOS Motors Mumbai", city="Mumbai", partId=BRAKE_PAD, quantity=7, transferLeadMin=55)]
    suppliers = [
        SupplierInfo(id="s1", name="Sai Auto Components", kind="VENDOR", city="Pune", leadTimeHrs=24, reliability=0.92),
        SupplierInfo(id="s2", name="QuickParts Marketplace", kind="MARKETPLACE", city="Pune", leadTimeHrs=6, reliability=0.88),
        SupplierInfo(id="s3", name="ReNew Spares", kind="REFURBISHED", city="Mumbai", leadTimeHrs=8, reliability=0.85),
    ]
    return TwinSnapshot(nowMin=NOW, technicians=techs, bays=bays, jobs=jobs, parts=parts, stockLocations=stock, suppliers=suppliers)
