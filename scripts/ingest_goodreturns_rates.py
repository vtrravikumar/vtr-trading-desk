#!/usr/bin/env python3
"""Parse Goodreturns Chennai public daily rates into a validated JSON payload."""
import json, re, sys
from datetime import datetime
from html import unescape
from pathlib import Path

def page_text(path):
    raw=Path(path).read_text(encoding="utf-8")
    raw=re.sub(r"<script\b[^>]*>.*?</script>|<style\b[^>]*>.*?</style>", " ", raw, flags=re.I|re.S)
    raw=re.sub(r"<[^>]+>", " ", raw)
    return re.sub(r"\s+", " ", unescape(raw)).strip()

def rate_date(text):
    match=re.search(r"\b(\d{1,2})\s+(January|February|March|April|May|June|July|August|September|October|November|December)\s+(20\d{2})\b",text,re.I)
    if not match:
        raise ValueError("Could not identify the rate date on Goodreturns page")
    return datetime.strptime(" ".join(match.groups()),"%d %B %Y").date().isoformat()

def amount(text, pattern, label):
    match=re.search(pattern,text,re.I)
    if not match:
        raise ValueError(f"Could not identify {label} on Goodreturns page")
    value=float(match.group(1).replace(",",""))
    if not 100 <= value <= 1000000:
        raise ValueError(f"Implausible {label}: {value}")
    return value

def main():
    if len(sys.argv)!=4:
        raise SystemExit("usage: ingest_goodreturns_rates.py GOLD_HTML SILVER_HTML OUTPUT_JSON")
    gold=page_text(sys.argv[1]); silver=page_text(sys.argv[2])
    date=rate_date(gold)
    if rate_date(silver)!=date:
        raise ValueError("Gold and silver pages do not show the same rate date")
    gold24=amount(gold,r"24K\s*Gold\s*/g\s*₹\s*([\d,]+(?:\.\d+)?)","24K gold")
    gold22=amount(gold,r"22K\s*Gold\s*/g\s*₹\s*([\d,]+(?:\.\d+)?)","22K gold")
    silver_rate=amount(silver,r"Silver\s*/g\s*₹\s*([\d,]+(?:\.\d+)?)","silver")
    payload={"rateDate":date,"rates":[
      {"metalCode":"gold_24k","ratePerGram":gold24,"sourceReference":"https://www.goodreturns.in/gold-rates/chennai/html"},
      {"metalCode":"gold_22k","ratePerGram":gold22,"sourceReference":"https://www.goodreturns.in/gold-rates/chennai/html"},
      {"metalCode":"silver_999","ratePerGram":silver_rate,"sourceReference":"https://www.goodreturns.in/silver-rates/chennai.html"}]}
    Path(sys.argv[3]).write_text(json.dumps(payload,indent=2)+"\n",encoding="utf-8")
    print(json.dumps({"rateDate":date,"rateCount":3,"source":"Goodreturns Chennai"}))

if __name__=="__main__": main()
