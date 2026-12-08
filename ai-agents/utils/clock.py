"""Clock formatting shared by the scheduler explanations (minutes since midnight)."""


def fmt_minute(minute: int) -> str:
    """Minutes since midnight -> '11:30 AM' for human-readable explanations."""
    hours, mins = divmod(minute % (24 * 60), 60)
    suffix = "AM" if hours < 12 else "PM"
    return f"{(hours % 12) or 12}:{mins:02d} {suffix}"
