-- A bay taken out for maintenance is recorded as a disruption like a late part or a technician on leave.
ALTER TYPE "DisruptionType" ADD VALUE IF NOT EXISTS 'BAY_UNAVAILABLE';
