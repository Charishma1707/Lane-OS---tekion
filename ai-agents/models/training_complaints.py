"""Synthetic labelled complaints used to calibrate confidence (see train_calibration.py).

These are paraphrases of what customers say, labelled with the true fault. They are synthetic, so the
calibration they produce is a prototype stand-in for calibration on real, held-out labelled repairs.
"""

COMPLAINTS: dict[str, list[str]] = {
    "Brake Pad Wear": [
        "My brakes make a squeaking noise.", "Grinding sound when I press the brake pedal.",
        "Brake pedal feels soft and the car takes longer to stop.", "Squealing from the front wheels when braking.",
        "Brake pads look worn out, there is a metal scraping sound.",
    ],
    "Battery Failure": [
        "Car does not start in the morning, clicking sound only.", "Dashboard lights flicker and the engine cranks slowly.",
        "Battery seems dead, I needed a jump start yesterday.", "Engine will not start, only a clicking noise.",
    ],
    "AC Cooling Loss": [
        "AC blows warm air even at the lowest setting.", "Cooling is very weak after 10 minutes of driving.",
        "The air conditioner is not cold anymore.", "No cold air from the vents.",
    ],
    "Engine Oil Due": [
        "Service due, 10,000 km done. Please change engine oil and filter.", "Oil change reminder is on the dashboard.",
        "Periodic service is due, need an oil change.", "It has been a year, the service reminder is showing.",
    ],
    "Clutch Wear": [
        "Clutch is slipping when I accelerate uphill.", "Gear shifts are hard and the clutch pedal vibrates.",
        "Engine revs but the car does not speed up, clutch feels weak.", "Difficult shifting gears and the clutch smells burnt.",
    ],
    "Worn Suspension Bush": [
        "Knocking noise from the front over speed breakers.", "Car feels loose and bouncy on rough roads.",
        "Clunking from suspension on bumps.", "Rattle from the front suspension and the ride is rough.",
    ],
    "Wheel Alignment Drift": [
        "Steering pulls to the left on a straight road.", "Uneven tyre wear on the inside edges.",
        "Steering wheel is off-centre and the car pulls to one side.", "Vibration in the steering and uneven tyre wear.",
    ],
    "Alternator Fault": [
        "Battery warning light is on while driving.", "Headlights dim at idle and the battery keeps draining.",
        "The charging warning light came on and the battery is draining.", "Alternator seems faulty, battery light on and lights dim.",
    ],
    "Coolant Leak": [
        "Green liquid puddle under the car and temperature gauge rising.", "Coolant level keeps dropping every week.",
        "Engine is overheating and I see a coolant leak.", "Temperature gauge is high and there is a leak near the radiator.",
    ],
    "Spark Plug Misfire": [
        "Engine jerks at idle and mileage has dropped.", "Rough idle with occasional shaking at traffic lights.",
        "Engine misfire, shaking and poor mileage.", "The car jerks and the idle is rough.",
    ],
    "Headlight Failure": [
        "Right headlight stopped working.", "High beam is not working on either side.",
        "Headlamp bulb has gone, light not working.", "My left headlight is not working at night.",
    ],
    "General Service": [
        "Full service and inspection before a long trip.", "Annual service, also check the air filter.",
        "Please do a general inspection and full service.", "Need a full service and check before a long trip.",
    ],
}
