-- Keep tax-year citizenship and blindness facts separate from legacy profile
-- defaults. NULL means the taxpayer has not supplied a value.
ALTER TABLE public.personal_profiles
  ADD COLUMN IF NOT EXISTS tax_citizenship_status text
    CHECK (tax_citizenship_status IS NULL OR tax_citizenship_status IN (
      'us_citizen', 'us_national', 'resident_alien', 'nonresident_alien', 'unknown'
    )),
  ADD COLUMN IF NOT EXISTS tax_is_blind boolean;

ALTER TABLE public.household_members
  ADD COLUMN IF NOT EXISTS tax_citizenship_status text
    CHECK (tax_citizenship_status IS NULL OR tax_citizenship_status IN (
      'us_citizen', 'us_national', 'resident_alien', 'nonresident_alien', 'unknown'
    )),
  ADD COLUMN IF NOT EXISTS tax_is_blind boolean;

-- A tax-fact intake is not a filing-status election or an electronic-filing
-- consent. New fact-only rows therefore carry neither implied selection.
ALTER TABLE public.filing_profiles
  ALTER COLUMN filing_status DROP NOT NULL,
  ALTER COLUMN filing_status DROP DEFAULT,
  ALTER COLUMN efile_consent SET DEFAULT false;

COMMENT ON COLUMN public.personal_profiles.tax_citizenship_status IS
  'Tax-year citizenship classification reported by the taxpayer; NULL means not provided and is never inferred from legacy booleans.';
COMMENT ON COLUMN public.personal_profiles.tax_is_blind IS
  'Tax-year blindness fact reported by the taxpayer; NULL means not provided and is never inferred from legacy default values.';
COMMENT ON COLUMN public.household_members.tax_citizenship_status IS
  'Tax-year citizenship classification reported for this household member; NULL means not provided and is never inferred from the legacy citizenship default.';
COMMENT ON COLUMN public.household_members.tax_is_blind IS
  'Tax-year blindness fact reported for this household member; NULL means not provided and is never inferred from the legacy default.';
COMMENT ON COLUMN public.filing_profiles.filing_status IS
  'Optional taxpayer-requested filing status. Tax-fact intake leaves it NULL; the family resolver determines eligibility from facts.';
COMMENT ON COLUMN public.filing_profiles.efile_consent IS
  'Explicit electronic-filing consent; a tax-fact intake does not grant consent.';
