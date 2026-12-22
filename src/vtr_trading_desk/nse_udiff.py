"""Strict parser for manually obtained NSE CM UDiFF final bhavcopy files.

This parser is for owner-authorised Investment Desk EOD valuation only.
It does not download NSE data or enable use in backtests/paper trading.
"""
from __future__ import annotations

import csv
import io
import re
import zipfile
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation
from pathlib import PurePosixPath


class NSEBhavcopyError(ValueError):
    """Raised when an NSE UDiFF file cannot be safely interpreted."""


@dataclass(frozen=True)
class NSEClosePrice:
    isin: str
    symbol: str
    series: str
    trade_date: date
    close_price: Decimal
    previous_close: Decimal | None
    volume: int
    instrument_id: str
    source_filename: str


_REQUIRED = {
    "TradDt", "BizDt", "Sgmt", "Src", "FinInstrmId", "ISIN",
    "TckrSymb", "SctySrs", "ClsPric", "PrvsClsgPric", "TtlTradgVol",
}
_FILENAME = re.compile(
    r"^BhavCopy_NSE_CM_0_0_0_(\\d{8})_F_0000\\.csv\\.zip$",
    re.IGNORECASE,
)


def _decimal(value: str, field: str, *, allow_zero: bool = False) -> Decimal:
    try:
        number = Decimal(value.strip())
    except (InvalidOperation, AttributeError) as exc:
        raise NSEBhavcopyError(f"Invalid {field} value") from exc
    if not number.is_finite() or (number < 0 if allow_zero else number <= 0):
        raise NSEBhavcopyError(f"Invalid {field} value")
    return number


def parse_nse_udiff_csv(
    csv_bytes: bytes, *, source_filename: str, expected_date: date | None = None
) -> list[NSEClosePrice]:
    """Parse one NSE CM UDiFF CSV; identify securities by ISIN, never ticker alone."""
    match = _FILENAME.fullmatch(PurePosixPath(source_filename).name)
    if not match:
        raise NSEBhavcopyError("Source must be an NSE CM final UDiFF bhavcopy ZIP filename")
    filename_date = date.strptime(match.group(1), "%Y%m%d") if hasattr(date, "strptime") else date(
        int(match.group(1)[:4]), int(match.group(1)[4:6]), int(match.group(1)[6:8])
    )
    if expected_date is not None and filename_date != expected_date:
        raise NSEBhavcopyError("Filename date does not match the requested session")
    try:
        text = csv_bytes.decode("utf-8-sig")
        reader = csv.DictReader(io.StringIO(text))
    except (UnicodeDecodeError, csv.Error) as exc:
        raise NSEBhavcopyError("Bhavcopy is not a readable UTF-8 CSV") from exc
    if reader.fieldnames is None or not _REQUIRED.issubset(set(reader.fieldnames)):
        raise NSEBhavcopyError("UDiFF CSV is missing required columns")
    results: list[NSEClosePrice] = []
    seen: set[str] = set()
    for line_number, row in enumerate(reader, start=2):
        if (row.get("Sgmt") or "").strip() != "CM" or (row.get("Src") or "").strip() != "NSE":
            continue
        isin = (row.get("ISIN") or "").strip().upper()
        symbol = (row.get("TckrSymb") or "").strip().upper()
        series = (row.get("SctySrs") or "").strip().upper()
        if not isin:
            continue
        if not re.fullmatch(r"[A-Z]{2}[A-Z0-9]{10}", isin):
            raise NSEBhavcopyError(f"Invalid ISIN on CSV line {line_number}")
        if not symbol or not series:
            raise NSEBhavcopyError(f"Missing symbol or series on CSV line {line_number}")
        if isin in seen:
            raise NSEBhavcopyError(f"Duplicate ISIN in CM final bhavcopy: {isin}")
        seen.add(isin)
        raw_date = (row.get("TradDt") or "").strip()
        try:
            trade_date = date.fromisoformat(raw_date)
        except ValueError as exc:
            raise NSEBhavcopyError(f"Invalid trade date on CSV line {line_number}") from exc
        if trade_date != filename_date:
            raise NSEBhavcopyError("CSV trade date does not match final-file date")
        close = _decimal(row.get("ClsPric") or "", "closing price")
        previous_raw = (row.get("PrvsClsgPric") or "").strip()
        previous = _decimal(previous_raw, "previous close") if previous_raw else None
        volume_decimal = _decimal(row.get("TtlTradgVol") or "", "volume", allow_zero=True)
        if volume_decimal != volume_decimal.to_integral_value():
            raise NSEBhavcopyError(f"Non-integer volume on CSV line {line_number}")
        results.append(NSEClosePrice(
            isin=isin, symbol=symbol, series=series, trade_date=trade_date,
            close_price=close, previous_close=previous, volume=int(volume_decimal),
            instrument_id=(row.get("FinInstrmId") or "").strip(),
            source_filename=PurePosixPath(source_filename).name,
        ))
    if not results:
        raise NSEBhavcopyError("No ISIN-bearing NSE CM securities found")
    return results


def parse_nse_udiff_final_zip(
    archive_bytes: bytes, *, source_filename: str, expected_date: date | None = None
) -> list[NSEClosePrice]:
    """Parse a manually downloaded final ZIP; require exactly one CSV member."""
    try:
        with zipfile.ZipFile(io.BytesIO(archive_bytes)) as archive:
            members = [name for name in archive.namelist() if name.lower().endswith(".csv")]
            if len(members) != 1:
                raise NSEBhavcopyError("Final bhavcopy ZIP must contain exactly one CSV")
            payload = archive.read(members[0])
    except (zipfile.BadZipFile, OSError, KeyError) as exc:
        raise NSEBhavcopyError("Invalid or unreadable bhavcopy ZIP") from exc
    return parse_nse_udiff_csv(
        payload, source_filename=source_filename, expected_date=expected_date
    )
