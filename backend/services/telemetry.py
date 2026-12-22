import threading
from collections import deque
from typing import Any, Deque, Dict


class TelemetryTracker:
    """Thread-safe in-memory telemetry highlighting Read/Write separation."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.catalog_cache_hits: int = 0
        self.catalog_cache_total_ms: float = 0.0
        self.oltp_reads: int = 0
        self.oltp_writes: int = 0
        self.oltp_write_total_ms: float = 0.0
        self.oltp_conflicts_blocked: int = 0
        self.recent_cache_queries: Deque[Dict[str, Any]] = deque(maxlen=25)

    def record_cache_hit(self, duration_ms: float, summary: str = "") -> None:
        with self._lock:
            self.catalog_cache_hits += 1
            self.catalog_cache_total_ms += duration_ms
            if summary:
                self.recent_cache_queries.appendleft(
                    {"summary": summary, "ms": round(duration_ms, 3)}
                )

    def record_oltp_read(self) -> None:
        with self._lock:
            self.oltp_reads += 1

    def record_oltp_write(self, duration_ms: float, blocked: bool = False) -> None:
        with self._lock:
            if blocked:
                self.oltp_conflicts_blocked += 1
            else:
                self.oltp_writes += 1
                self.oltp_write_total_ms += duration_ms

    def snapshot(self) -> Dict[str, Any]:
        with self._lock:
            avg_cache = (
                round(self.catalog_cache_total_ms / self.catalog_cache_hits, 3)
                if self.catalog_cache_hits
                else 0.0
            )
            avg_oltp = (
                round(self.oltp_write_total_ms / self.oltp_writes, 3)
                if self.oltp_writes
                else 0.0
            )
            return {
                "catalog_cache_hits": self.catalog_cache_hits,
                "avg_cache_ms": avg_cache,
                "oltp_reads": self.oltp_reads,
                "oltp_writes": self.oltp_writes,
                "avg_oltp_ms": avg_oltp,
                "oltp_conflicts_blocked": self.oltp_conflicts_blocked,
                "cache_isolation_ratio": (
                    round(
                        self.catalog_cache_hits
                        / max(1, self.catalog_cache_hits + self.oltp_writes)
                        * 100,
                        1,
                    )
                ),
                "recent_cache_queries": list(self.recent_cache_queries)[:8],
            }


telemetry = TelemetryTracker()
