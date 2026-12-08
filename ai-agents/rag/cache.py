"""Cache for search results and answers (Redis when configured, otherwise in memory).

Why          Embedding a question and searching costs time (and API calls). Repeated questions are common
             ("how long does a brake job take?"), so the answer is remembered for RAG_CACHE_TTL_SECONDS.
What it does `TTLCache` keeps entries in memory. `RedisCache` is used when REDIS_URL is set, so several
             server copies share one cache (needed once the service runs on more than one instance).
Failure case Redis down or slow: calls are swallowed and treated as a cache miss, so search still works.
"""
import json
import logging
import time
from abc import ABC, abstractmethod

log = logging.getLogger(__name__)


class Cache(ABC):
    """Interface for the search and answer cache."""

    @abstractmethod
    def get(self, key: str) -> dict | None: ...

    @abstractmethod
    def set(self, key: str, value: dict, ttl: int) -> None: ...


class TTLCache(Cache):
    """In-process cache with per-entry expiry and a size cap."""

    def __init__(self, max_items: int = 512):
        self._data: dict[str, tuple[float, dict]] = {}
        self._max = max_items

    def get(self, key: str) -> dict | None:
        item = self._data.get(key)
        if not item:
            return None
        expires, value = item
        if expires < time.monotonic():
            self._data.pop(key, None)
            return None
        return value

    def set(self, key: str, value: dict, ttl: int) -> None:
        if len(self._data) >= self._max:  # drop the oldest entry; simple and good enough for a prototype
            self._data.pop(next(iter(self._data)))
        self._data[key] = (time.monotonic() + ttl, value)


class RedisCache(Cache):
    """Shared cache in Redis; any Redis error counts as a miss."""

    def __init__(self, url: str, prefix: str = "laneos:rag:"):
        import redis  # imported here so the package is optional

        self._client = redis.Redis.from_url(url, socket_timeout=1.5, socket_connect_timeout=1.5)
        self._prefix = prefix

    def get(self, key: str) -> dict | None:
        try:
            raw = self._client.get(self._prefix + key)
            return json.loads(raw) if raw else None
        except Exception as exc:
            log.warning("Redis get failed (%s); treating as a miss", type(exc).__name__)
            return None

    def set(self, key: str, value: dict, ttl: int) -> None:
        try:
            self._client.setex(self._prefix + key, ttl, json.dumps(value))
        except Exception as exc:
            log.warning("Redis set failed (%s); skipping the cache", type(exc).__name__)


def make_cache(redis_url: str) -> Cache:
    """RedisCache when a Redis URL is given and the package is installed, otherwise TTLCache."""
    if redis_url:
        try:
            return RedisCache(redis_url)
        except ImportError:
            log.warning("REDIS_URL is set but the 'redis' package is missing; using the in-memory cache")
    return TTLCache()
