"""Voice/text assistant: the entry point. It routes each message; only general questions are answered here.

Steps
  1. Translate the question to English (the knowledge base is English; Hindi/Marathi FAQs help too).
     A complaint, booking or status message is handed over with a button; nothing is diagnosed or scheduled here.
  2. For a question, `RagService.ask()` finds cited passages and writes (or extracts) an answer.
  3. Clean the answer so it reads and sounds natural (no [1] marks, no table pipes).
  4. Translate it back to the user's language.
  5. Suggest follow-up questions and buttons ("actions") the app can show.
Failure cases  Translation unavailable: the English answer is returned with `translated: false`.
               Nothing found: an honest "I could not find this" message in the user's language when possible.
"""
import logging
import re

from agents.router_agent import RouterAgent
from providers.sarvam_language import SarvamLanguage, normalise_language
from rag.followup import MAX_TURNS, current_topic, standalone
from rag.service import RagService
from tools.off_topic import POLITE_REPLY
from tools.safety import RedFlag, red_flag
from tools.speech_text import readable

log = logging.getLogger(__name__)

NOT_FOUND = "I could not find this in our service information. Please ask a service advisor."
# For insults, small talk and other topics: stay polite, steer back to the car, never search or diagnose.
OFF_TOPIC_REPLY = POLITE_REPLY
FOLLOW_UPS = {
    "brakes": ["Is a brake job safety critical?", "What parts are needed for brake pads?", "How do I book a brake service?"],
    "engine": ["How often should I change engine oil?", "What does the engine warning light mean?"],
    "electrical": ["How do I know if it is the battery or the alternator?", "How long does a battery replacement take?"],
    "transmission": ["How long does a clutch replacement take?", "What are the signs of a worn clutch?"],
    # Shown when no topic list fits, so it names no car system: a brake question once appeared under an AC chat.
    "default": ["What does the warranty cover?", "When is my next service due?", "What happens when I hand over my car?"],
}
# The words that show a question is about each topic above.
SYSTEM_WORDS = {
    "brakes": {"brake", "brakes", "braking", "pad", "pads", "abs", "disc"},
    "engine": {"engine", "oil", "coolant", "overheat", "overheating", "misfire", "spark", "radiator", "temperature"},
    "electrical": {"battery", "alternator", "electrical", "charging", "headlight", "bulb", "starting"},
    "transmission": {"clutch", "gear", "gears", "gearbox", "transmission"},
    "air-conditioning": {"ac", "aircon", "compressor", "refrigerant"},
}
MANUAL_ACTION = {"type": "navigate", "label": "Report this problem", "href": "/portal/complaint/new"}
# An answer that already tells the customer to stop does not need the safety advice in front of it.
_SAYS_STOP = re.compile(r"\b(?:stop|do not drive|don't drive|pull over|switch (?:the engine |it )?off)\b", re.I)
# Where a message that is not a general question goes: what to say, and the buttons to show.
ROUTES = {
    "COMPLAINT": ("That sounds like a problem with your car. Report it, and we will check what it could be before you book.",
                  [("Report this problem", "/portal/complaint/new")]),
    "BOOKING": ("You can book a visit or change one from here.",
                [("Report a problem and book", "/portal/complaint/new"), ("Choose a technician", "/portal/technicians"),
                 ("My appointments", "/portal/appointments")]),
    "STATUS": ("Open your appointments to see where each visit stands.", [("My appointments", "/portal/appointments")]),
    "OTHER": (OFF_TOPIC_REPLY, []),
}


def _admits_not_knowing(answer: str) -> bool:
    return bool(re.fullmatch(r"\W*(?:i\s+)?(?:do not|don't) know\b.{0,80}", answer.strip(), re.IGNORECASE | re.DOTALL))


def clean_for_speech(text: str) -> str:
    """Remove citation marks, markdown and table pipes so the answer is readable and speakable."""
    return readable(text)


class Assistant:
    """The customer assistant: routes each message, answers questions from the guides and adds safety advice."""

    def __init__(self, rag: RagService, language: SarvamLanguage, router: RouterAgent | None = None):
        self.rag, self.language = rag, language
        self.router = router or RouterAgent(rag.provider)
        self._ui_cache: dict[tuple[str, str], str] = {}  # (english text, language) -> translation; these strings never change

    def ask(self, message: str, language: str = "en", input_is_english: bool = False, history: list[dict] | None = None,
            topic: str = "") -> dict:
        """`history`: the earlier turns, oldest first, as {"role": "customer" | "assistant", "text"}; assistant turns in English.
        `topic`: the `topic` of the previous reply, sent back by the website. The chat's subject is kept with the chat
        itself (no state on the server), so follow-ups stay on it after the message that named it leaves `history`."""
        lang = normalise_language(language)
        # Voice input is already English when the speech engine ran in translate mode, so skip translating it again.
        english_question = message if input_is_english else (self.language.translate(message, lang, "en") or message)
        # "What may be the problem?" after "a red oil can light is on" must be searched as a question about that light.
        # Routing reads the customer's own words, as before: an earlier "my brakes squeal" added to the question would
        # turn a question about it into a fault report. Only the search uses the standalone question.
        intent = self.router.detect(english_question)
        # Red flags (red oil light, brake failure, overheating, smoke) are checked in the customer's own words, by rules,
        # so the stop-the-car advice comes first even when the model is down. Earlier turns are not re-checked: the
        # advice was given then, and repeating it under "how much does it cost" helps no one.
        flag = red_flag(english_question) if intent != "OTHER" else None
        english_history = self._english_history(history or [], lang)
        pinned = current_topic(english_question, english_history, topic) if intent != "OTHER" else topic.strip()
        searched = standalone(english_question, english_history, self.rag.provider, topic) \
            if intent == "QUESTION" else english_question
        if intent != "QUESTION":
            return {**self._routed(intent, lang, flag), "searchedFor": searched, "topic": pinned}
        result = self._search(searched)
        # A generated answer that only admits it does not know is not an answer, and one the model marks as a guess is
        # not shown: possible causes that are not in our guides are worse than sending the customer to an advisor.
        unsure = result["mode"] == "llm" and result.get("confident") is False
        found = result["mode"] != "none" and not unsure and not _admits_not_knowing(result["answer"])
        english_answer = self._english_answer(result) if found else NOT_FOUND
        if flag and not _SAYS_STOP.search(english_answer):
            english_answer = f"{flag.advice} {english_answer}"

        translated = self.language.translate(english_answer, "en", lang)
        answer = translated if translated else english_answer
        citations = result["citations"] if found else []
        asked = set(re.findall(r"[a-z]+", f"{searched} {pinned}".lower()))  # the question and the chat's subject
        system = next((name for name, words in SYSTEM_WORDS.items() if words & asked), None)
        return {
            "intent": intent, "answer": answer, "answerEnglish": english_answer, "language": lang if translated else "en",
            "translated": bool(translated) or lang == "en", "mode": result["mode"], "confident": result["confident"],
            "citations": citations, "searchedFor": searched, "safety": flag.name if flag else None, "topic": pinned,
            "suggestions": self._suggestions(result if found else {}, citations, asked, lang),
            "actions": [{**MANUAL_ACTION, "label": self._ui(MANUAL_ACTION["label"], lang)}]
            if flag or self._offer_check(result if found else {}, citations, system) else [],
        }

    def _suggestions(self, result: dict, citations: list[dict], asked: set[str], lang: str) -> list[str]:
        """The model's own follow-ups for this answer when it gave usable ones, else the fixed list for the topic."""
        # Written suggestions that name a car system the chat is not about are dropped: an overheating chat was once
        # offered "Can I drive if the red battery symbol is on?". A chat with no system of its own keeps them all.
        chat_systems = {name for name, words in SYSTEM_WORDS.items() if words & asked}
        written = [t for t in result.get("followUps") or []
                   if not chat_systems or not {name for name, words in SYSTEM_WORDS.items()
                                               if words & set(re.findall(r"[a-z]+", t.lower()))} - chat_systems]
        if written:
            # Written fresh for each answer, so translated directly rather than kept in the interface-text cache.
            return written if lang == "en" else [self.language.translate(t, "en", lang) or t for t in written]
        # Fixed lists follow a cited passage only when its topic is the question's topic: a weak battery passage once
        # put "battery or alternator?" under an answer about the red oil light.
        system = next((c["system"] for c in citations
                       if c["system"] in FOLLOW_UPS and SYSTEM_WORDS.get(c["system"], set()) & asked), None)
        # A general guide (warning lights, FAQ) has no topic of its own: then the question's topic decides.
        system = system or next((name for name, words in SYSTEM_WORDS.items() if words & asked), "default")
        return [self._ui(t, lang) for t in FOLLOW_UPS.get(system, FOLLOW_UPS["default"])]

    @staticmethod
    def _offer_check(result: dict, citations: list[dict], topic: str | None) -> bool:
        """'Report this problem' when the model says the question is about a fault on the car. Without the model's
        view (or with no answer found), when the answer comes from a repair guide or the question names a car system:
        offering a check is better than leaving a car problem with no next step."""
        if isinstance(result.get("serviceCheck"), bool):
            return result["serviceCheck"]
        return any("manuals/" in c["source"] for c in citations) or topic is not None

    def answer(self, message: str, language: str = "en") -> str | None:
        """Just the answer to a general question, in the customer's language, for the problem chat. None if nothing was found."""
        lang = normalise_language(language)
        english_question = self.language.translate(message, lang, "en") or message
        result = self._search(english_question)
        # Only a written, confident answer: a copied passage can be loosely related or meant for staff.
        if result["mode"] != "llm" or not result.get("confident") or _admits_not_knowing(result["answer"]):
            return None
        english = self._english_answer(result)
        return (self.language.translate(english, "en", lang) or english) if lang != "en" else english

    def _english_history(self, history: list[dict], lang: str) -> list[dict]:
        """Customer turns arrive in the customer's language; only the newest ones are translated (assistant turns are English)."""
        turns = [t for t in history if t.get("role") in ("customer", "assistant") and str(t.get("text", "")).strip()][-MAX_TURNS:]
        if lang == "en":
            return turns
        return [{**t, "text": self.language.translate(t["text"], lang, "en") or t["text"]} if t["role"] == "customer" else t
                for t in turns]

    def _search(self, question: str) -> dict:
        """The knowledge base answer. If the search itself fails, the customer is sent to an advisor, never shown an error."""
        try:
            return self.rag.ask(question)
        except Exception as exc:
            log.warning("knowledge search failed: %s", exc)
            return {"mode": "none", "answer": "", "confident": False, "citations": []}

    def _routed(self, intent: str, lang: str, flag: RedFlag | None = None) -> dict:
        english, buttons = ROUTES[intent]
        answer = self._ui(english, lang)
        translated = lang == "en" or answer != english
        if flag:  # "there is smoke from the bonnet" is a fault report, but the safety advice still comes first
            english, answer = f"{flag.advice} {english}", f"{self._ui(flag.advice, lang)} {answer}"
            if MANUAL_ACTION["href"] not in [href for _, href in buttons]:
                buttons = [(MANUAL_ACTION["label"], MANUAL_ACTION["href"]), *buttons]
        return {
            "intent": intent, "answer": answer, "answerEnglish": english, "language": lang if translated else "en",
            "translated": translated, "mode": "route", "confident": True, "citations": [],
            "safety": flag.name if flag else None,
            "suggestions": [self._ui(t, lang) for t in FOLLOW_UPS["default"]],
            "actions": [{"type": "navigate", "label": self._ui(label, lang), "href": href} for label, href in buttons],
        }

    @staticmethod
    def _english_answer(result: dict) -> str:
        """An LLM answer is already prose. An extractive answer starts with a 'Title > Heading' line: drop it."""
        text = result["answer"]
        if result["mode"] == "extractive":
            lines = text.splitlines()
            text = "\n".join(lines[1:]) if len(lines) > 1 else text
        return clean_for_speech(text)

    def _ui(self, text: str, lang: str) -> str:
        """Translate a fixed interface string once, then reuse it. Falls back to English if translation fails."""
        if lang == "en":
            return text
        key = (text, lang)
        if key not in self._ui_cache:
            translated = self.language.translate(text, "en", lang)
            if not translated:
                return text  # do not cache failures, so a later call can succeed
            self._ui_cache[key] = translated
        return self._ui_cache[key]
