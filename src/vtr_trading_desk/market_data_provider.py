"""Provider-neutral daily market-data contract and synthetic test provider.

The in-memory provider is for deterministic tests and local development only.
It is not a production data source and must never be represented as live data.
"""
from __future__ import annotations

from dataclasses import dataclass
from datetime import date
from typing import Protocol, Sequence

from .market_data import DailyBar, validate_daily_bars


class MarketDataProviderError(RuntimeError):
    """Provider request or response could not be completed safely."""


@dataclass(frozen=True)
class InstrumentRef:
    """Canonical instrument identity plus provider-specific lookup key."""

    instrument_id: str
    exchange: str
    isin: str
    provider: str
    provider_instrument_key: str


class DailyMarketDataProvider(Protocol):
    """Minimal provider contract for completed daily candles."""

    @property
    def provider_name(self) -> str: ...

    def get_daily_bars(
        self, instrument: InstrumentRef, start_date: date, end_date: date
    ) -> Sequence[DailyBar]: ...


class InMemoryDailyBarProvider:
    """Deterministic fixture provider; never use as a live or licensed feed."""

    provider_name = "synthetic_fixture"

    def __init__(self, bars: Sequence[DailyBar]):
        self._bars = tuple(bars)
        if not self._bars:
            raise MarketDataProviderError("fixture requires at least one daily bar")
        instrument_ids = {bar.instrument_id for bar in self._bars}
        if len(instrument_ids) != 1:
            raise MarketDataProviderError("fixture bars must contain exactly one instrument")
        try:
            self._bars = tuple(validate_daily_bars(self._bars))
        except ValueError as exc:
            raise MarketDataProviderError("fixture contains invalid daily bars") from exc

    def get_daily_bars(
        self, instrument: InstrumentRef, start_date: date, end_date: date
    ) -> list[DailyBar]:
        if start_date > end_date:
            raise MarketDataProviderError("start_date must not be after end_date")
        if not instrument.instrument_id or instrument.instrument_id != self._bars[0].instrument_id:
            raise MarketDataProviderError("instrument is not available in this fixture")
        return [
            bar for bar in self._bars
            if start_date <= bar.session_date <= end_date
        ]
