"""Where can a part come from? One adapter per source kind, all behind the same interface.

Real dealer-management and marketplace integrations (CDK, Tekion ARC, vendor APIs) are out of scope for
the prototype, so these adapters read the stock and supplier data Node sends in the twin snapshot. The
marketplace pricing is simulated (a fixed markup over list price). Swap an adapter for a real API client
without touching the Inventory agent.
"""
from abc import ABC, abstractmethod

from models.service_catalog import SHOP_CLOSE_MIN
from models.twin import PartInfo, TwinSnapshot
from models.workflow import PartOption

MARKETPLACE_MARKUP = 1.12
REFURBISHED_DISCOUNT = 0.65
HANDLING_MIN = 5  # time to unpack, inspect and shelve a delivery


class PartSourceAdapter(ABC):
    """One kind of part source; `search` returns the options it can offer."""
    kind: str

    @abstractmethod
    def search(self, part: PartInfo, quantity: int, snapshot: TwinSnapshot) -> list[PartOption]:
        ...


def _option(kind: str, name: str, qty: int, price: int, ready: int, reliability: float, approval: bool, note: str) -> PartOption:
    return PartOption(sourceKind=kind, sourceName=name, quantity=qty, unitPriceInr=price, readyMin=ready,
                      reliability=reliability, score=0.0, needsApproval=approval, note=note)


class OwnStoreAdapter(PartSourceAdapter):
    """Stock already on our own shelves."""
    kind = "OWN_STORE"

    def search(self, part, quantity, snapshot):
        if part.ownStock < quantity:
            return []
        return [_option(self.kind, "Own store", quantity, part.unitPriceInr, snapshot.nowMin, 1.0, False, "In stock at this dealership")]


class SisterDealerAdapter(PartSourceAdapter):
    """Stock at a nearby dealer of the same group."""
    kind = "SISTER_DEALER"

    def search(self, part, quantity, snapshot):
        return [
            _option(self.kind, f"{loc.name} ({loc.city})", quantity, part.unitPriceInr,
                    snapshot.nowMin + loc.transferLeadMin + HANDLING_MIN, 0.97, True,
                    f"{loc.quantity} in stock; inter-dealer transfer needs advisor approval")
            for loc in snapshot.stockLocations
            if loc.partId == part.partId and loc.quantity >= quantity
        ]


class _SupplierAdapter(PartSourceAdapter):
    """Shared logic for vendor-style sources that are described by lead time, reliability and a price factor."""

    price_factor = 1.0
    allowed_for_safety_critical = True
    needs_approval = False

    def search(self, part, quantity, snapshot):
        if part.safetyCritical and not self.allowed_for_safety_critical:
            return []
        return [
            _option(self.kind, s.name, quantity, round(part.unitPriceInr * self.price_factor), snapshot.nowMin + s.leadTimeHrs * 60 + HANDLING_MIN,
                    s.reliability, self.needs_approval, f"{s.kind.title()} in {s.city}, lead time {s.leadTimeHrs} h")
            for s in snapshot.suppliers if s.kind == self.kind
        ]


class VendorAdapter(_SupplierAdapter):
    """The usual parts vendor."""
    kind = "VENDOR"


class MarketplaceAdapter(_SupplierAdapter):
    """Online marketplace: simulated price (markup over list) and always needs approval."""
    kind = "MARKETPLACE"
    price_factor = MARKETPLACE_MARKUP
    needs_approval = True  # unfamiliar seller: a human confirms before we spend


class RefurbishedAdapter(_SupplierAdapter):
    """Refurbished parts: cheaper, always need approval, never offered for safety-critical parts."""
    kind = "REFURBISHED"
    price_factor = REFURBISHED_DISCOUNT
    allowed_for_safety_critical = False  # never fit refurbished brake or suspension parts
    needs_approval = True


DEFAULT_ADAPTERS: tuple[PartSourceAdapter, ...] = (
    OwnStoreAdapter(), SisterDealerAdapter(), VendorAdapter(), MarketplaceAdapter(), RefurbishedAdapter(),
)


def score_option(option: PartOption, part: PartInfo, now_min: int) -> float:
    """Higher is better. Speed matters most because a waiting bay is the cost we are trying to remove."""
    wait = max(0, option.readyMin - now_min)
    speed = 1 - min(1.0, wait / (8 * 60))
    price = 1 - min(1.0, max(0.0, option.unitPriceInr / max(part.unitPriceInr, 1) - 0.5))
    after_close_penalty = 0.5 if option.readyMin >= SHOP_CLOSE_MIN else 0.0  # parts arriving after closing waste the day
    return round(0.55 * speed + 0.20 * price + 0.25 * option.reliability - after_close_penalty, 4)
