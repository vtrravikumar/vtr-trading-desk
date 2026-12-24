from datetime import date
import io
import zipfile

import pytest

from vtr_trading_desk.nse_udiff import (
    NSEBhavcopyError, parse_nse_udiff_csv, parse_nse_udiff_final_zip,
)

FILENAME = "BhavCopy_NSE_CM_0_0_0_20261221_F_0000.csv.zip"
HEADER = (
    "TradDt,BizDt,Sgmt,Src,FinInstrmId,ISIN,TckrSymb,SctySrs,"
    "ClsPric,PrvsClsgPric,TtlTradgVol"
)


def row(isin="INE263A01024", symbol="BEL", series="EQ", close="430.50",
        volume="1000", trade_date="2026-12-21", segment="CM", source="NSE"):
    return f"{trade_date},{trade_date},{segment},{source},123,{isin},{symbol},{series},{close},425.00,{volume}"


def test_parses_nse_cm_close_by_isin_and_provenance():
    payload = (HEADER + "\n" + row()).encode()
    result = parse_nse_udiff_csv(
        payload, source_filename=FILENAME, expected_date=date(2026, 12, 21)
    )
    assert len(result) == 1
    assert result[0].isin == "INE263A01024"
    assert result[0].symbol == "BEL"
    assert result[0].close_price.as_tuple().exponent == -2
    assert str(result[0].close_price) == "430.50"
    assert result[0].previous_close == 425
    assert result[0].volume == 1000
    assert result[0].trade_date == date(2026, 12, 21)
    assert result[0].source_filename == FILENAME


def test_ignores_non_cm_and_non_nse_rows():
    payload = (HEADER + "\n" + row(segment="FO") + "\n" +
               row(isin="INE263A01025", symbol="OTHER", source="BSE")).encode()
    with pytest.raises(NSEBhavcopyError, match="No ISIN"):
        parse_nse_udiff_csv(payload, source_filename=FILENAME)


def test_rejects_duplicate_isin_even_when_symbol_differs():
    payload = (HEADER + "\n" + row() + "\n" +
               row(symbol="BEL2")).encode()
    with pytest.raises(NSEBhavcopyError, match="Duplicate ISIN"):
        parse_nse_udiff_csv(payload, source_filename=FILENAME)


@pytest.mark.parametrize("bad_row", [
    row(close="0"), row(close="-1"), row(volume="-1"),
    row(trade_date="2026-12-18"), row(isin="BADISIN"),
])
def test_rejects_invalid_price_volume_date_or_isin(bad_row):
    with pytest.raises(NSEBhavcopyError):
        parse_nse_udiff_csv((HEADER + "\n" + bad_row).encode(), source_filename=FILENAME)


def test_rejects_wrong_filename_and_requested_date():
    payload = (HEADER + "\n" + row()).encode()
    with pytest.raises(NSEBhavcopyError, match="filename"):
        parse_nse_udiff_csv(payload, source_filename="wrong.zip")
    with pytest.raises(NSEBhavcopyError, match="requested session"):
        parse_nse_udiff_csv(
            payload, source_filename=FILENAME, expected_date=date(2026, 12, 18)
        )


def test_requires_udiff_columns_and_valid_zip_container():
    with pytest.raises(NSEBhavcopyError, match="missing required"):
        parse_nse_udiff_csv(b"a,b\n1,2", source_filename=FILENAME)
    with pytest.raises(NSEBhavcopyError, match="ZIP"):
        parse_nse_udiff_final_zip(b"not a zip", source_filename=FILENAME)


def test_parses_single_csv_inside_final_zip():
    payload = (HEADER + "\n" + row()).encode()
    buffer = io.BytesIO()
    with zipfile.ZipFile(buffer, "w") as archive:
        archive.writestr("BhavCopy.csv", payload)
    result = parse_nse_udiff_final_zip(
        buffer.getvalue(), source_filename=FILENAME,
        expected_date=date(2026, 12, 21)
    )
    assert len(result) == 1
    assert result[0].symbol == "BEL"
