# Shared IRS primary source snapshots

These retained PDFs support tax-year-specific rule packages where the underlying federal regulation applies across multiple years. The SHA-256 digest is over the exact checked-in PDF bytes. Retention and hash verification preserve source provenance; they do not by themselves establish a reviewed interpretation or release approval.

The annual Schedule SE history forms for 1990–2025 are retained in their matching year directories as `f1040sse--{year}.pdf`. Their individual SHA-256 hashes and line-layout mappings are pinned in `src/engines/tax/accuracy/phase3-schedule-se-optional-method-history-contract.ts` and the local authority table. This retained range supports a documented-use lower bound only: IRS limits the nonfarm optional method to five years over a lifetime, and these sources do not establish whether it was used before 1990. The lifetime use count therefore remains unresolved.

| Snapshot | Canonical IRS URL | SHA-256 | Relevant locator |
| --- | --- | --- | --- |
| `irb17-07.pdf` | <https://www.irs.gov/pub/irs-irbs/irb17-07.pdf> | `7094bd700def46df652a9cd95b0750f6723e0434fbc7c92d41ac649fc98aea50` | IRS Internal Revenue Bulletin 2017-7, REG-137604-07, Definition of Dependent (proposed regulations), 82 FR 6370; §§ 1.152-2(c), 1.152-4(c)–(e). The preamble permits taxpayers to choose the proposal in any open taxable year while final regulations are pending. |
| `f8332--2018.pdf` | <https://www.irs.gov/pub/irs-prior/f8332--2018.pdf> | `61a06e5e6482c816fdd3f20736c3d48fc56aa981652b498b24d244c0758a81e2` | Form 8332, Rev. October 2018: release years, custodial-parent signature, noncustodial attachment, legacy decree alternatives, and revocation timing; applicable retained form revision for 2024 |
| `f8332--2025.pdf` | <https://www.irs.gov/pub/irs-prior/f8332--2025.pdf> | `527e99ce5812bfcb61cde80dcac3858f7dde5cfcbd74f894f6deb1a7472089f7` | Form 8332, Rev. December 2025: release years, custodial-parent signature, noncustodial attachment, revocation effective year, § 152(e) conditions and benefit scope |
