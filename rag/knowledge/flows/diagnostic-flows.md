---
title: Diagnostic flow descriptions
type: diagnostic-flow
system: all
language: en
vehicles: all
synthetic: true
---

# Diagnostic flow descriptions

> Synthetic training document for the LaneOS prototype. Values are illustrative, not OEM data.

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
