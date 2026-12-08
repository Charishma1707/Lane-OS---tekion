"""Inventory Agent: finds the fastest safe source for a part."""
from models.twin import PartInfo, TwinSnapshot
from models.workflow import PartOption
from tools.parts_sources import DEFAULT_ADAPTERS, PartSourceAdapter, score_option


class InventoryAgent:
    """Finds and ranks every source that can supply a part (own store, sister dealer, vendors, marketplace)."""

    def __init__(self, adapters: tuple[PartSourceAdapter, ...] = DEFAULT_ADAPTERS):
        self._adapters = adapters

    def find_options(
        self,
        part: PartInfo,
        quantity: int,
        snapshot: TwinSnapshot,
        delayed_original: PartOption | None = None,
    ) -> list[PartOption]:
        """All feasible sources, best first. `delayed_original` is the supplier that just slipped."""
        options: list[PartOption] = [o for adapter in self._adapters for o in adapter.search(part, quantity, snapshot)]
        if delayed_original:
            options.append(delayed_original)
        for option in options:
            option.score = score_option(option, part, snapshot.nowMin)
        return sorted(options, key=lambda o: o.score, reverse=True)

    def choose(self, options: list[PartOption]) -> PartOption | None:
        """Best-scoring source; a delayed original is only chosen if nothing is faster."""
        return options[0] if options else None

    @staticmethod
    def delayed_original(part: PartInfo, quantity: int, new_ready_min: int, supplier_name: str = "Original supplier (delayed)") -> PartOption:
        """The original supplier's order re-expressed as an option with its new, later arrival time."""
        return PartOption(
            sourceKind="VENDOR", sourceName=supplier_name, quantity=quantity, unitPriceInr=part.unitPriceInr,
            readyMin=new_ready_min, reliability=0.6, score=0.0, needsApproval=False,
            note="Original order, delivery has slipped",
        )
