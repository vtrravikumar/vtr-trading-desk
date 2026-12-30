import importlib.util
from pathlib import Path

spec=importlib.util.spec_from_file_location("goodreturns",Path(__file__).parents[1]/"scripts"/"ingest_goodreturns_rates.py")
module=importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

def test_extracts_chennai_daily_rates(tmp_path):
    gold=tmp_path/"gold.html"; silver=tmp_path/"silver.html"; output=tmp_path/"rates.json"
    gold.write_text("<h1>Gold Rate in Chennai</h1><p>30 December 2026</p><div>24K Gold /g ₹12,529</div><div>22K Gold /g ₹11,485</div>")
    silver.write_text("<h1>Silver Rate in Chennai</h1><p>30 December 2026</p><div>Silver /g ₹160</div>")
    import sys
    old=sys.argv
    try:
        sys.argv=["parser",str(gold),str(silver),str(output)]
        module.main()
    finally:
        sys.argv=old
    import json
    data=json.loads(output.read_text())
    assert data["rateDate"]=="2026-12-30"
    assert [x["ratePerGram"] for x in data["rates"]]==[12529,11485,160]
