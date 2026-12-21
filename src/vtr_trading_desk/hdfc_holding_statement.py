"""Read-only parser for HDFC SKY / HDFC Securities Demat Holding Statements.

Only the holdings table and report date are extracted. Client name, address,
BO ID, DP ID and other account identifiers are deliberately discarded.
"""
from __future__ import annotations
import hashlib
import re
from datetime import date
from decimal import Decimal, InvalidOperation
from io import BytesIO
from typing import Any

_NUMBER = re.compile(r"^-?\d+(?:,\d{3})*(?:\.\d+)?$")
_ROW = re.compile(r"^\s*(\d+)\s+(.+?)\s+([A-Z0-9]{12})\s+(.+?)\s*$")
_REPORT_DATE = re.compile(r"Holding Statement As on\s+(\d{1,2}-[A-Za-z]{3}-\d{4})", re.I)
_TOTAL = re.compile(r"Total Value\s*\(Rs\.\)\s*of Holdings\s*:\s*([\d,]+(?:\.\d+)?)", re.I)
_SERIAL_LINE = re.compile(r"^\s*(\d+)\s+")

class HoldingStatementError(ValueError):
    """Raised when the source cannot be safely interpreted."""

def _amount(value: str) -> Decimal:
    if not _NUMBER.fullmatch(value):
        raise HoldingStatementError(f"Invalid numeric field: {value!r}")
    try:
        result = Decimal(value.replace(",", ""))
    except InvalidOperation as exc:
        raise HoldingStatementError(f"Invalid numeric field: {value!r}") from exc
    if not result.is_finite():
        raise HoldingStatementError(f"Non-finite numeric field: {value!r}")
    return result

def parse_holding_statement_text(text: str, *, source_sha256: str | None = None) -> dict[str, Any]:
    """Parse extracted PDF text into a privacy-minimised snapshot."""
    if not isinstance(text, str) or not text.strip():
        raise HoldingStatementError("The statement contains no extractable text.")
    if source_sha256 is not None and not re.fullmatch(r"[a-f0-9]{64}", source_sha256):
        raise HoldingStatementError("source_sha256 must be a lowercase SHA-256 digest.")
    date_match = _REPORT_DATE.search(text)
    if not date_match:
        raise HoldingStatementError("Could not identify the holding statement date.")
    try:
        report_date = __import__("datetime").datetime.strptime(date_match.group(1), "%d-%b-%Y").date()
    except ValueError as exc:
        raise HoldingStatementError("The holding statement date is malformed.") from exc
    if re.search(r"Holding Statement As on\s+\S+", text, re.I) is None:
        raise HoldingStatementError("Could not identify the holding statement date.")
    total_match = _TOTAL.search(text)
    if not total_match:
        raise HoldingStatementError("Could not identify the statement holdings total.")
    reported_total = _amount(total_match.group(1))
    positions: list[dict[str, Any]] = []
    exceptions: list[dict[str, str]] = []
    seen_rows: set[int] = set()
    serials: list[int] = []
    candidate_count = 0
    for line_number, line in enumerate(text.splitlines(), start=1):
        if _SERIAL_LINE.match(line):
            candidate_count += 1
        match = _ROW.match(line)
        if not match:
            if _SERIAL_LINE.match(line):
                exceptions.append({"code": "unparsed_holding_row", "line": str(line_number)})
            continue
        serial, company, isin, numeric_text = match.groups()
        if int(serial) in seen_rows:
            exceptions.append({"code": "duplicate_source_row", "row": serial, "line": str(line_number)})
            continue
        seen_rows.add(int(serial))
        serials.append(int(serial))
        fields = numeric_text.split()
        if len(fields) != 11:
            exceptions.append({"code": "unparsed_holding_row", "row": serial, "line": str(line_number)})
            continue
        try:
            values = [_amount(item) for item in fields]
        except HoldingStatementError:
            exceptions.append({"code": "invalid_numeric_field", "row": serial, "line": str(line_number)})
            continue
        (current, free, frozen, pledge_setup, pledged, lockin, earmark,
         pending_demat, pending_remat, closing_price, market_value) = values
        if any(value < 0 for value in values):
            exceptions.append({"code": "negative_value", "row": serial, "line": str(line_number)})
            continue
        positions.append({
            "source_row": int(serial), "instrument_name_raw": company.strip(),
            "isin": isin, "instrument_type": "unclassified",
            "quantity_current": str(current), "quantity_free": str(free),
            "quantity_frozen": str(frozen), "quantity_pledge_setup": str(pledge_setup),
            "quantity_pledged": str(pledged), "quantity_lockin": str(lockin),
            "quantity_earmarked": str(earmark), "quantity_pending_demat": str(pending_demat),
            "quantity_pending_remat": str(pending_remat), "closing_price_inr": str(closing_price),
            "market_value_inr": str(market_value),
        })
    if candidate_count == 0:
        exceptions.append({"code": "unexpected_statement_format"})
    if serials and sorted(set(serials)) != list(range(1, max(serials) + 1)):
        exceptions.append({"code": "missing_source_rows"})
    seen: set[str] = set()
    duplicate_isins: set[str] = set()
    for position in positions:
        if position["isin"] in seen:
            exceptions.append({"code": "duplicate_isin", "isin": position["isin"]})
            duplicate_isins.add(position["isin"])
        seen.add(position["isin"])
    if duplicate_isins:
        positions = [p for p in positions if p["isin"] not in duplicate_isins]
    calculated_total = sum((Decimal(p["market_value_inr"]) for p in positions), Decimal("0"))
    difference = calculated_total - reported_total
    if abs(difference) > Decimal("0.01"):
        exceptions.append({"code": "reported_total_mismatch", "difference_inr": str(difference)})
    return {
        "schema_version": "1.0.0", "source_format": "hdfc_sky_demat_holding_statement_pdf",
        "valuation_date": report_date.isoformat(), "import_status": "unreconciled",
        "reconciliation_status": "matched_to_statement" if not exceptions else "requires_review",
        "currency": "INR", "positions": positions,
        "summary": {"position_count": len(positions), "reported_total_value_inr": str(reported_total),
                    "calculated_total_value_inr": str(calculated_total), "difference_inr": str(difference)},
        "exceptions": exceptions,
        "source": {"provider": "HDFC Securities / HDFC SKY", "document_type": "Demat Holding Statement",
                   "source_sha256": source_sha256, "parser_version": "1.0.0"},
    }

def parse_hdfc_holding_statement_pdf(pdf_bytes: bytes) -> dict[str, Any]:
    """Extract PDF text and parse it. Requires optional pdfplumber dependency."""
    if not isinstance(pdf_bytes, bytes) or not pdf_bytes:
        raise HoldingStatementError("Provide non-empty PDF bytes.")
    digest = hashlib.sha256(pdf_bytes).hexdigest()
    try:
        import pdfplumber
    except ImportError as exc:
        raise HoldingStatementError("PDF support requires pdfplumber.") from exc
    try:
        with pdfplumber.open(BytesIO(pdf_bytes)) as pdf:
            text = "\n".join(page.extract_text(layout=False) or "" for page in pdf.pages)
    except Exception as exc:
        raise HoldingStatementError("Could not read the PDF; it may be encrypted or damaged.") from exc
    return parse_holding_statement_text(text, source_sha256=digest)
