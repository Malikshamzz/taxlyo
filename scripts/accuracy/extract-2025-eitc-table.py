"""Extract the published 2025 EIC table from the retained IRS instructions PDF.

Requires pypdf. The tool validates the source snapshot hash, row sequence, all
eight filing-status/qualifying-child columns, and the IRS footnote markers
before replacing the engine's normalized table data file.
"""

from __future__ import annotations

import hashlib
import json
import re
from pathlib import Path

from pypdf import PdfReader


ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / "docs/accuracy-samples/source-snapshots/2025/i1040gi--2025.pdf"
OUTPUT = ROOT / "src/engines/tax/accuracy/data/eitc-table-2025.json"
EXPECTED_SOURCE_SHA256 = "482e9c487c608f1bbeaceef35bc3c0933e8b35443cfff447e4279d590468364a"
TABLE_PAGES = range(48, 60)  # PDF pages 49–60.
EXPECTED_ROWS = 1_374

# Column order: other filing statuses, child counts 0–3, then MFJ child counts 0–3.
# Each amount is the exact whole-dollar value stated in that cell's footnote.
SPECIAL_CELLS = {
    (19_100, 0): 0,
    (26_200, 4): 1,
    (50_400, 1): 3,
    (57_300, 2): 1,
    (57_550, 5): 0,
    (61_550, 3): 1,
    (64_400, 6): 3,
    (68_650, 7): 3,
}


def parse_table_rows(reader: PdfReader) -> list[tuple[int, int, list[int | str]]]:
    rows: list[tuple[int, int, list[int | str]]] = []
    for page_index in TABLE_PAGES:
        page_text = reader.pages[page_index].extract_text() or ""
        for line in page_text.splitlines():
            tokens = re.findall(r"\*+|[\d,]+", line.strip())
            if len(tokens) != 10:
                continue
            if not re.match(r"^[\d,]+\s+[\d,]+\s+", line.strip()):
                continue
            values: list[int | str] = [
                token if token.startswith("*") else int(token.replace(",", ""))
                for token in tokens
            ]
            lower, upper = values[:2]
            if not isinstance(lower, int) or not isinstance(upper, int):
                continue
            if upper - lower not in (49, 50):
                continue
            rows.append((lower, upper, values[2:]))
    return rows


def main() -> None:
    source_bytes = SOURCE.read_bytes()
    source_sha256 = hashlib.sha256(source_bytes).hexdigest()
    if source_sha256 != EXPECTED_SOURCE_SHA256:
        raise SystemExit(f"IRS source snapshot hash mismatch: {source_sha256}")

    rows = parse_table_rows(PdfReader(str(SOURCE)))
    if len(rows) != EXPECTED_ROWS:
        raise SystemExit(f"Expected {EXPECTED_ROWS} EIC rows; parsed {len(rows)}")

    normalized_rows: list[list[int]] = []
    observed_special_cells: set[tuple[int, int]] = set()
    for index, (lower, upper, credits) in enumerate(rows):
        expected_lower = 1 if index == 0 else index * 50
        expected_upper = 50 if index == 0 else expected_lower + 50
        if (lower, upper) != (expected_lower, expected_upper):
            raise SystemExit(
                f"Unexpected EIC income band at row {index}: "
                f"{lower}–{upper}, expected {expected_lower}–{expected_upper}"
            )
        if len(credits) != 8:
            raise SystemExit(f"EIC row {lower}–{upper} does not have eight credit columns")

        normalized: list[int] = []
        for column, amount in enumerate(credits):
            if isinstance(amount, int):
                normalized.append(amount)
                continue
            cell = (lower, column)
            if cell not in SPECIAL_CELLS:
                raise SystemExit(f"Unexpected IRS EIC table marker {amount!r} at {cell}")
            normalized.append(SPECIAL_CELLS[cell])
            observed_special_cells.add(cell)
        normalized_rows.append(normalized)

    if observed_special_cells != set(SPECIAL_CELLS):
        missing = sorted(set(SPECIAL_CELLS) - observed_special_cells)
        raise SystemExit(f"IRS EIC table footnote markers missing from source parse: {missing}")

    payload = {
        "taxYear": 2025,
        "sourceAuthorityId": "irs.form-1040-instructions.eic.2025",
        "sourceSha256": source_sha256,
        "pdfPages": [49, 60],
        "incomeBandWidthDollars": 50,
        "firstBandDollars": [1, 50],
        "columns": [
            "other_0_children",
            "other_1_child",
            "other_2_children",
            "other_3_or_more_children",
            "married_jointly_0_children",
            "married_jointly_1_child",
            "married_jointly_2_children",
            "married_jointly_3_or_more_children",
        ],
        "specialCellFootnotesResolved": 8,
        "creditsDollars": normalized_rows,
    }
    OUTPUT.parent.mkdir(parents=True, exist_ok=True)
    OUTPUT.write_text(json.dumps(payload, separators=(",", ":")) + "\n", encoding="utf-8")
    print(f"Wrote {OUTPUT.relative_to(ROOT)} ({len(normalized_rows)} rows)")
    print(f"Source SHA-256: {source_sha256}")
    print(f"Table SHA-256: {hashlib.sha256(OUTPUT.read_bytes()).hexdigest()}")


if __name__ == "__main__":
    main()
