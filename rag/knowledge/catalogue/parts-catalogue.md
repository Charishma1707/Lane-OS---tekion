---
title: Parts catalogue and price factors
type: parts-catalogue
system: parts
language: en
vehicles: all
synthetic: true
---

# Parts catalogue and price factors

> Synthetic training document for the LaneOS prototype. Values are illustrative, not OEM data.

A part's price is its base price multiplied by the model's price factor. SKU format: `<model code>-<part code>`, for example `TOY-INN-BRKPAD`.

## Part templates
| Code | Part | Category | Base price INR | Safety critical |
|---|---|---|---|---|
| `BRKPAD` | Front Brake Pad Set | BRAKES | 2400 | yes |
| `BRKDSC` | Front Brake Disc | BRAKES | 3800 | yes |
| `BATTRY` | Battery 12V | ELECTRICAL | 6200 | no |
| `ACGAS` | AC Gas Refill Kit | AC | 1800 | no |
| `OILFLT` | Oil Filter and Engine Oil Kit | ENGINE | 2200 | no |
| `CLUTCH` | Clutch Plate Set | TRANSMISSION | 7500 | no |
| `SUSBSH` | Suspension Bush Kit | SUSPENSION | 1500 | yes |
| `WHLWGT` | Wheel Balancing Weight Kit | ALIGNMENT | 600 | no |
| `ALTRNT` | Alternator Assembly | ELECTRICAL | 9800 | no |
| `RADHSE` | Radiator Hose Set | ENGINE | 1400 | no |
| `SPKPLG` | Spark Plug Set | ENGINE | 1200 | no |
| `HDLBLB` | Headlight Bulb Pair | ELECTRICAL | 900 | no |
| `AIRFLT` | Air Filter | ENGINE | 700 | no |
| `WIPER` | Wiper Blade Set | BODY | 650 | no |
| `TIMBLT` | Timing Belt Kit | ENGINE | 5400 | no |
| `FUELFL` | Fuel Filter | ENGINE | 1100 | no |

## Models and price factors
| Model | Code | Price factor |
|---|---|---|
| Toyota Innova Crysta | `TOY-INN` | x1.5 |
| Toyota Fortuner | `TOY-FOR` | x1.8 |
| Toyota Glanza | `TOY-GLA` | x1.0 |
| Toyota Urban Cruiser Hyryder | `TOY-HYR` | x1.3 |
| Honda City | `HON-CIT` | x1.2 |
| Honda Amaze | `HON-AMA` | x1.0 |
| Honda Elevate | `HON-ELE` | x1.3 |
| Hyundai Creta | `HYU-CRE` | x1.3 |
| Hyundai i20 | `HYU-I20` | x1.0 |
| Hyundai Venue | `HYU-VEN` | x1.1 |
| Hyundai Verna | `HYU-VER` | x1.2 |
| Kia Seltos | `KIA-SEL` | x1.3 |
| Kia Sonet | `KIA-SON` | x1.1 |
| Maruti Suzuki Swift | `MAR-SWI` | x0.8 |
| Maruti Suzuki Baleno | `MAR-BAL` | x0.8 |
| Maruti Suzuki Brezza | `MAR-BRE` | x0.9 |
| Maruti Suzuki Ertiga | `MAR-ERT` | x0.9 |
| Tata Nexon | `TAT-NEX` | x1.0 |
| Tata Harrier | `TAT-HAR` | x1.4 |
| Tata Punch | `TAT-PUN` | x0.9 |
| Mahindra XUV700 | `MAH-XUV` | x1.5 |
