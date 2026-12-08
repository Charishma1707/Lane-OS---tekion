---
title: Wheel Alignment procedure
type: service-manual
system: alignment
language: en
vehicles: all
synthetic: true
---

# Wheel Alignment procedure

> Synthetic training document for the LaneOS prototype. Values are illustrative, not OEM data.

## Overview
- Service: **Wheel Alignment** (fault name used by the AI: `Wheel Alignment Drift`)
- Typical time: **60 minutes**; labour from INR 700
- Technician skill needed: **ALIGNMENT**
- Severity: **LOW**
- Main part: Wheel Balancing Weight Kit (code `WHLWGT`, base price INR 600, safety critical: no)

## Customer symptoms
- Steering pulls to one side
- Uneven or inner-edge tyre wear
- Steering wheel off-centre
- Vibration at highway speed

## Likely causes
- Kerb or pothole impact
- Worn suspension parts
- Incorrect tyre pressure
- Previous repair without alignment

## Inspection checklist
1. Check tyre pressures and wear pattern
2. Inspect tie rods and bushes
3. Mount sensors and read camber, caster, toe
4. Compare with the model specification

## Repair procedure
1. Set tyre pressures
2. Mount the aligner heads and run the compensation
3. Adjust toe on the tie rods
4. Adjust camber where the model allows
5. Balance wheels if vibration was reported
6. Print the before and after report for the customer

## Notes and warnings
- Balance weights are consumed; check the weight kit is in stock.
- Worn parts must be replaced before alignment.
