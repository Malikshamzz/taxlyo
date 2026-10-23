"""Extract the 2025 Form 8962 Table 2 applicable figures from IRS instructions.

Requires pypdf. The script verifies the immutable IRS source, then validates
that every percentage from 150 through 399 appears exactly once before
writing the normalized data used by the Phase 6 PTC calculator.
"""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

from pypdf import PdfReader


ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "docs/accuracy-samples/source-snapshots/2025/i8962--2025.pdf"
OUTPUT = ROOT / "src/engines/tax/accuracy/data/ptc-applicable-figure-2025.json"
EXPECTED_SOURCE_SHA256 = "f4ac86ada178e8aaaf98124b3450cad0cd5d84f7b16bcadd2dd47910e07bf9a2"
TABLE_PAGE_INDEX = 10  # PDF page 11.


def parse_applicable_figures(reader: PdfReader) -> dict[int, int]:
    page_text = reader.pages[TABLE_PAGE_INDEX].extract_text() or ""
    figures: dict[int, int] = {}
    for line in page_text.splitlines():
        matches = re.findall(r"(?<![\d<])(\d{3})\s+(0\.\d{4})", line)
        if "less than 150" in line:
            matches = matches[1:]
        for income_percent, decimal in matches:
            percentage = int(income_percent)
            if 150 <= percentage <= 399:
                if percentage in figures:
                    raise SystemExit(f"Duplicate Form 8962 Table 2 income percentage: {percentage}")
                figures[percentage] = int(decimal.replace("0.", ""))

    expected_percentages = set(range(150, 400))
    if set(figures) != expected_percentages:
        missing = sorted(expected_percentages - set(figures))
        extra = sorted(set(figures) - expected_percentages)
        raise SystemExit(f"Unexpected Form 8962 Table 2 rows; missing={missing}, extra={extra}")
    return figures


def main() -> None:
    source_sha256 = hashlib.sha256(SOURCE.read_bytes()).hexdigest()
    if source_sha256 != EXPECTED_SOURCE_SHA256:
        raise SystemExit(f"IRS source snapshot hash mismatch: {source_sha256}")

    figures = parse_applicable_figures(PdfReader(str(SOURCE)))
    payload = {
        "taxYear": 2025,
        "sourceAuthorityId": "irs.form-8962-instructions.2025",
        "sourceSha256": source_sha256,
        "pdfPage": 11,
        "percentageRange": [150, 399],
        "percentageScale": 10_000,
        "below150Figure": 0,
        "atLeast400Figure": 850,
        "applicableFiguresTenThousandths": [figures[value] for value in range(150, 400)],
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Wrote {OUTPUT.relative_to(ROOT)} ({len(figures)} source rows)")
    print(f"Source SHA-256: {source_sha256}")
    print(f"Table SHA-256: {hashlib.sha256(OUTPUT.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    main()
