"""Customer Experience Agent: turns a decision into a clear message in the customer's language.

Messages are templated on purpose. Times, technicians and ETAs must be exactly what the solver produced,
so we never let a language model rewrite the facts. Supported languages: English, Hindi, Marathi.
"""
from models.workflow import CustomerMessage
from utils.clock import fmt_minute

_TEMPLATES: dict[str, dict[str, dict[str, str]]] = {
    "REPLAN": {
        "en": {"title": "Your service time was updated",
               "body": "Hi {name}, a part for your {service} ({vehicle}) was delayed, so we found another source and re-planned. "
                       "New estimated ready time: {eta} ({delta}). {reason}"},
        "hi": {"title": "आपकी सर्विस का समय अपडेट हुआ",
               "body": "नमस्ते {name}, आपकी {service} ({vehicle}) के लिए एक पार्ट में देरी हुई, इसलिए हमने दूसरा स्रोत ढूंढकर योजना बदल दी। "
                       "नया अनुमानित समय: {eta} ({delta}). {reason}"},
        "mr": {"title": "तुमच्या सर्व्हिसची वेळ बदलली",
               "body": "नमस्कार {name}, तुमच्या {service} ({vehicle}) साठी एका पार्टला उशीर झाला, म्हणून आम्ही दुसरा स्रोत शोधून नियोजन बदलले. "
                       "नवीन अंदाजित वेळ: {eta} ({delta}). {reason}"},
    },
    "BOOKING": {
        "en": {"title": "Appointment confirmed",
               "body": "Hi {name}, your {service} ({vehicle}) is booked. Estimated ready time: {eta}. {reason}"},
        "hi": {"title": "अपॉइंटमेंट कन्फर्म हुई",
               "body": "नमस्ते {name}, आपकी {service} ({vehicle}) बुक हो गई है। अनुमानित समय: {eta}. {reason}"},
        "mr": {"title": "अपॉइंटमेंट निश्चित झाली",
               "body": "नमस्कार {name}, तुमची {service} ({vehicle}) बुक झाली आहे. अंदाजित वेळ: {eta}. {reason}"},
    },
}


class CustomerExperienceAgent:
    """Writes the customer's notification (in-app and email) from fixed templates in en, hi or mr."""

    def compose(self, kind: str, language: str, *, name: str, service: str, vehicle: str,
                eta_min: int, delta_min: int | None, reason: str) -> CustomerMessage:
        """Fill the template for `kind` in the customer's language; other languages fall back to English."""
        language = language if language in {"en", "hi", "mr"} else "en"
        template = _TEMPLATES[kind][language]
        delta = f"{delta_min:+d} min" if delta_min is not None else "new booking"
        body = template["body"].format(name=name, service=service, vehicle=vehicle, eta=fmt_minute(eta_min), delta=delta, reason=reason).strip()
        return CustomerMessage(
            title=template["title"], body=body, language=language,
            emailSubject=f"LaneOS: {template['title']}",
            emailBody=f"{body}\n\nTrack live progress in the LaneOS app.\n\n- LaneOS Service Team",
        )
