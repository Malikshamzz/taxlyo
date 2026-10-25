BEGIN;

CREATE TABLE public.tax_phase3_schedule_se_history_form_authorities (
  tax_year smallint PRIMARY KEY CHECK (tax_year BETWEEN 1990 AND 2025),
  authority_id text NOT NULL UNIQUE,
  form_url text NOT NULL,
  form_sha256 text NOT NULL CHECK (form_sha256 ~ '^[0-9a-f]{64}$'),
  source_state text NOT NULL CHECK (source_state = 'final'),
  form_section_layout text NOT NULL CHECK (form_section_layout IN ('short_and_long','single_long')),
  locator text NOT NULL,
  retrieved_at date NOT NULL
);

INSERT INTO public.tax_phase3_schedule_se_history_form_authorities
  (tax_year,authority_id,form_url,form_sha256,source_state,form_section_layout,locator,retrieved_at)
VALUES
  (1990,'irs.schedule-se-form.1990','https://www.irs.gov/pub/irs-prior/f1040sse--1990.pdf','d175fcd4c7dc58a199a29a7c5816aaebbd7aa1eea40c0e52bd554eae8bde5cdc','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (1991,'irs.schedule-se-form.1991','https://www.irs.gov/pub/irs-prior/f1040sse--1991.pdf','b2b7b1ee8bae286fdd57b4a6a4340cd70ce755f8b4602be8c2496e1d2aa9e9b6','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (1992,'irs.schedule-se-form.1992','https://www.irs.gov/pub/irs-prior/f1040sse--1992.pdf','9250f40e8747a75ce9f6d8b29bae5e98b7a00d874f5e9792c4c8faf496278fdf','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (1993,'irs.schedule-se-form.1993','https://www.irs.gov/pub/irs-prior/f1040sse--1993.pdf','3ed2998eeb78b8755c739a4cfd2631f5a6074b3c3b8a68ed3db874f18bacfb64','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (1994,'irs.schedule-se-form.1994','https://www.irs.gov/pub/irs-prior/f1040sse--1994.pdf','dc778a20c634db2a7be46a292bc4aabd3107d3a1ddc9ba3df5339cd23b8be6cd','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (1995,'irs.schedule-se-form.1995','https://www.irs.gov/pub/irs-prior/f1040sse--1995.pdf','51f191e9c5deb2abff966c3b01e343152db124e8b3e61edee2bb5b4b83c8211a','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (1996,'irs.schedule-se-form.1996','https://www.irs.gov/pub/irs-prior/f1040sse--1996.pdf','2bd22c5c9d0fcd98c77b08678bf9fe6866804921acfb469359049fb30f307c51','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (1997,'irs.schedule-se-form.1997','https://www.irs.gov/pub/irs-prior/f1040sse--1997.pdf','1d81fb59737b80910f63a9b1cf70fc631bd8154ff65e20b6dec6f9f3009acc51','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (1998,'irs.schedule-se-form.1998','https://www.irs.gov/pub/irs-prior/f1040sse--1998.pdf','cb78a92bb0274ce4ef5404efd5af66a747025ad1970425fdd65518e2d709e3d5','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (1999,'irs.schedule-se-form.1999','https://www.irs.gov/pub/irs-prior/f1040sse--1999.pdf','e4a0dcff146292b6454742041dda18485209898ce26681db79f6c43efa6ecfda','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2000,'irs.schedule-se-form.2000','https://www.irs.gov/pub/irs-prior/f1040sse--2000.pdf','2ff6122f94b68a558fb610c2ee2ab32fdfc5031d8e485120aa0db9f5fc869b9d','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2001,'irs.schedule-se-form.2001','https://www.irs.gov/pub/irs-prior/f1040sse--2001.pdf','f902de4ad13a7c6c6b414b2d9634f0b246e32e879666b35da79d720d8e56868c','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2002,'irs.schedule-se-form.2002','https://www.irs.gov/pub/irs-prior/f1040sse--2002.pdf','077b57858097688577efdc09179cb7c38f2463b9217b3538a58a1a53b549bcfc','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2003,'irs.schedule-se-form.2003','https://www.irs.gov/pub/irs-prior/f1040sse--2003.pdf','fabce0c6e2e0df45fb96a8a91a94c9b068a1271554773ebf23cc8782ed2c65a8','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2004,'irs.schedule-se-form.2004','https://www.irs.gov/pub/irs-prior/f1040sse--2004.pdf','0a87940182000301dfedd79e371fc911e725ac977152c533492263bf008fbab9','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2005,'irs.schedule-se-form.2005','https://www.irs.gov/pub/irs-prior/f1040sse--2005.pdf','b64f0d15930ac1af1a7525900652f10377d05d918a1cd1baa063e6ce2149ae95','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2006,'irs.schedule-se-form.2006','https://www.irs.gov/pub/irs-prior/f1040sse--2006.pdf','266072d5cfddd2e9e199a1bd61b6f1227891fdf2affb7c13a69694c852dab277','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2007,'irs.schedule-se-form.2007','https://www.irs.gov/pub/irs-prior/f1040sse--2007.pdf','20aa499803e9444a7f85ed82a7b13d311dff1b4d1eabb289e50a7d1f234e051d','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2008,'irs.schedule-se-form.2008','https://www.irs.gov/pub/irs-prior/f1040sse--2008.pdf','94ed7b76529ed8270fc7132aa2c68119c9977b29a76049e8c258c02ebea8a9ed','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2009,'irs.schedule-se-form.2009','https://www.irs.gov/pub/irs-prior/f1040sse--2009.pdf','6644ed97cb30866b052ecb11b55701f33736130bc6826ebd32a95230b967edf9','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2010,'irs.schedule-se-form.2010','https://www.irs.gov/pub/irs-prior/f1040sse--2010.pdf','e9984e568e0ade3b2ea4ecd93d01db85c5a0c14ffb3915f8f749d1cd45114a36','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2011,'irs.schedule-se-form.2011','https://www.irs.gov/pub/irs-prior/f1040sse--2011.pdf','f639b7a6b81ea22d386130dac53d5a7cccba84fbf54ae6442568cd17eaa9a16d','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2012,'irs.schedule-se-form.2012','https://www.irs.gov/pub/irs-prior/f1040sse--2012.pdf','99ea6d8a7252dd83b070a61fc1668f5b2db3a269bd740437443fab0c1731553f','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2013,'irs.schedule-se-form.2013','https://www.irs.gov/pub/irs-prior/f1040sse--2013.pdf','4b412967e1b73d4ff7e0dcd779a4ee577b87eb0f1468e14772d13f8107a97882','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2014,'irs.schedule-se-form.2014','https://www.irs.gov/pub/irs-prior/f1040sse--2014.pdf','763f68df5cec68e44742ee693207fd241c335b571f57f87b3096dcc817204d85','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2015,'irs.schedule-se-form.2015','https://www.irs.gov/pub/irs-prior/f1040sse--2015.pdf','18d156b748768daa20917a5c8916f704319084c32200c386d95febcbaeb655ce','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2016,'irs.schedule-se-form.2016','https://www.irs.gov/pub/irs-prior/f1040sse--2016.pdf','a37053ca569e98cb2647a836844949bf06171018f797d68e4e60aca5143b4bed','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2017,'irs.schedule-se-form.2017','https://www.irs.gov/pub/irs-prior/f1040sse--2017.pdf','aefe3565f69e47ccea2beaca0822a0c3cbd3b83bc9c48f326c4c54369fe24180','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2018,'irs.schedule-se-form.2018','https://www.irs.gov/pub/irs-prior/f1040sse--2018.pdf','d9252d7f7d8202a341204f79c19a3238cbbf2e917173d1c72133f47f987d7eb7','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2019,'irs.schedule-se-form.2019','https://www.irs.gov/pub/irs-prior/f1040sse--2019.pdf','79cf20b576733e8e994e37300b81c217e49f600452bebda989d60ad34ce95b38','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2020,'irs.schedule-se-form.2020','https://www.irs.gov/pub/irs-prior/f1040sse--2020.pdf','60a44d23087c4631d27f8114f65297ce11994446fe1e4d97e717554bc5c51186','final','short_and_long','Long Schedule SE line 4a is actual earnings; line 2 is skipped for the nonfarm optional method. The short form uses line 4 and cannot use optional methods.','2026-10-25'),
  (2021,'irs.schedule-se-form.2021','https://www.irs.gov/pub/irs-prior/f1040sse--2021.pdf','474ef0024350fcc7aa2d2c879b28f362e6fdc11e41ef9ea3fba9e6f51ee01e51','final','single_long','Schedule SE line 4a is actual earnings before optional-method amounts; line 2 is skipped for the nonfarm optional method.','2026-10-25'),
  (2022,'irs.schedule-se-form.2022','https://www.irs.gov/pub/irs-prior/f1040sse--2022.pdf','60900671b35f6076b3dd6b24ede232d7e40da1c4dc4eaac49f84257d3a4dc269','final','single_long','Schedule SE line 4a is actual earnings before optional-method amounts; line 2 is skipped for the nonfarm optional method.','2026-10-25'),
  (2023,'irs.schedule-se-form.2023','https://www.irs.gov/pub/irs-prior/f1040sse--2023.pdf','ae11beaaedd525f47155e1692c7f7e5386c912c334912978f5f87507dcdc0b30','final','single_long','Schedule SE line 4a is actual earnings before optional-method amounts; line 2 is skipped for the nonfarm optional method.','2026-10-25'),
  (2024,'irs.schedule-se-form.2024','https://www.irs.gov/pub/irs-prior/f1040sse--2024.pdf','ac8ba97e554b67275d0e888d709e0ecadc9b45634c52cd934fa9bdcfd15179b0','final','single_long','Schedule SE line 4a is actual earnings before optional-method amounts; line 2 is skipped for the nonfarm optional method.','2026-10-25'),
  (2025,'irs.schedule-se-form.2025','https://www.irs.gov/pub/irs-prior/f1040sse--2025.pdf','05bc2b3e1dfca65d8c6fc6d652af4fa3736e953c6575d6e9f82590484677d347','final','single_long','Schedule SE line 4a is actual earnings before optional-method amounts; line 2 is skipped for the nonfarm optional method.','2026-10-25');

ALTER TABLE public.tax_phase3_schedule_se_optional_method_history
  ALTER COLUMN history_tax_year TYPE smallint USING history_tax_year::smallint;

CREATE OR REPLACE FUNCTION public.validate_tax_phase3_schedule_se_optional_method_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = pg_catalog, public, auth, pg_temp
AS $$
DECLARE
  profile_owner_id uuid;
  profile_year smallint;
  source_owner_id uuid;
  source_checksum text;
  authority_id text;
  authority_sha text;
  authority_layout text;
  facts_section text;
  actual_line text;
  actual_amount jsonb;
  line2_status text;
  filed_status text;
  coverage_status text;
  expected_keys text[] := ARRAY[
    'schemaVersion','taxYear','recipient','historyTaxYear','historyCoverageStartTaxYear',
    'formAuthorityId','formAuthoritySha256','scheduleSEFiled','sourceCoverage',
    'scheduleSESection','actualNetEarningsLine','actualNetEarningsDollars','line2Status'
  ];
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended(NEW.tax_profile_id::text, 0));
  SELECT user_id, tax_year INTO profile_owner_id, profile_year FROM public.tax_profiles WHERE id = NEW.tax_profile_id;
  IF profile_owner_id IS NULL OR profile_owner_id <> NEW.created_by OR profile_year <> NEW.tax_year THEN
    RAISE EXCEPTION 'Schedule SE optional-method history must belong to the exact owner and target tax-year profile.';
  END IF;
  IF NEW.history_tax_year >= NEW.tax_year THEN
    RAISE EXCEPTION 'Schedule SE optional-method history must refer to a year before the target tax year.';
  END IF;
  SELECT user_id, checksum_sha256 INTO source_owner_id, source_checksum FROM public.documents WHERE id = NEW.source_document_id;
  IF source_owner_id IS DISTINCT FROM profile_owner_id OR source_checksum IS DISTINCT FROM NEW.source_document_sha256 THEN
    RAISE EXCEPTION 'Schedule SE optional-method history must use the exact owner document and checksum.';
  END IF;
  IF NEW.source_page_end < NEW.source_page_start OR NEW.source_page_start NOT BETWEEN 1 AND 300 OR NEW.source_page_end > 300 THEN
    RAISE EXCEPTION 'Schedule SE optional-method history source page range is invalid.';
  END IF;
  IF (SELECT count(*) FROM jsonb_object_keys(NEW.reported_facts)) <> cardinality(expected_keys)
     OR EXISTS (SELECT 1 FROM jsonb_object_keys(NEW.reported_facts) key_name WHERE key_name <> ALL(expected_keys))
     OR NOT (NEW.reported_facts ?& expected_keys)
     OR NEW.reported_facts->>'schemaVersion' IS DISTINCT FROM 'schedule-se-optional-method-history-v2'
     OR NEW.reported_facts->>'taxYear' IS DISTINCT FROM NEW.tax_year::text
     OR NEW.reported_facts->>'historyTaxYear' IS DISTINCT FROM NEW.history_tax_year::text
     OR NEW.reported_facts->>'historyCoverageStartTaxYear' IS DISTINCT FROM '1990'
     OR jsonb_typeof(NEW.reported_facts->'actualNetEarningsDollars') NOT IN ('number','null') THEN
    RAISE EXCEPTION 'Schedule SE history must use the strict v2 annual-layout contract and the retained evidence range beginning in 1990.';
  END IF;
  SELECT a.authority_id,a.form_sha256,a.form_section_layout INTO authority_id,authority_sha,authority_layout
  FROM public.tax_phase3_schedule_se_history_form_authorities a WHERE a.tax_year = NEW.history_tax_year;
  IF authority_id IS NULL OR authority_id IS DISTINCT FROM NEW.reported_facts->>'formAuthorityId'
     OR authority_sha IS DISTINCT FROM NEW.reported_facts->>'formAuthoritySha256' THEN
    RAISE EXCEPTION 'Schedule SE history row must bind to the exact retained annual IRS form authority.';
  END IF;
  IF NEW.recipient NOT IN ('primary','spouse') OR NEW.reported_facts->>'recipient' IS DISTINCT FROM NEW.recipient::text
     OR (NEW.reported_facts->>'historyCoverageStartTaxYear')::integer > NEW.history_tax_year THEN
    RAISE EXCEPTION 'Schedule SE history recipient or coverage range is invalid.';
  END IF;

  filed_status := NEW.reported_facts->>'scheduleSEFiled';
  coverage_status := NEW.reported_facts->>'sourceCoverage';
  facts_section := NEW.reported_facts->>'scheduleSESection';
  actual_line := NEW.reported_facts->>'actualNetEarningsLine';
  actual_amount := NEW.reported_facts->'actualNetEarningsDollars';
  line2_status := NEW.reported_facts->>'line2Status';
  IF filed_status = 'filed' THEN
    IF coverage_status NOT IN ('schedule_se','complete_return')
       OR (authority_layout = 'short_and_long' AND facts_section NOT IN ('short','long'))
       OR (authority_layout = 'single_long' AND facts_section <> 'single')
       OR (facts_section = 'short' AND actual_line <> '4')
       OR (facts_section IN ('long','single') AND actual_line <> '4a')
       OR line2_status NOT IN ('reported','blank','skipped') THEN
      RAISE EXCEPTION 'Filed Schedule SE history must use the correct annual section, line 4/4a, source coverage, and line 2 status.';
    END IF;
    IF facts_section = 'short' AND line2_status = 'skipped' THEN
      RAISE EXCEPTION 'The short Schedule SE cannot show line 2 skipped for a nonfarm optional-method election.';
    END IF;
    IF jsonb_typeof(actual_amount) <> 'number' OR (actual_amount #>> '{}') !~ '^-?(0|[1-9][0-9]*)$'
       OR (actual_amount #>> '{}')::numeric NOT BETWEEN -90071992547409 AND 90071992547409 THEN
      RAISE EXCEPTION 'Reported actual earnings must be a safe signed whole-dollar line 4 or line 4a amount whose cents conversion remains exact.';
    END IF;
  ELSIF filed_status = 'not_filed' THEN
    IF coverage_status <> 'complete_return' OR facts_section <> 'not_applicable' OR actual_line <> 'not_applicable'
       OR jsonb_typeof(actual_amount) <> 'null' OR line2_status <> 'not_applicable' THEN
      RAISE EXCEPTION 'No Schedule SE can be recorded only from a complete filed return; earnings remain unknown for that year.';
    END IF;
  ELSE
    RAISE EXCEPTION 'Only source-complete filed or nonfiled Schedule SE history can be stored.';
  END IF;
  RETURN NEW;
END;
$$;

REVOKE ALL ON TABLE public.tax_phase3_schedule_se_history_form_authorities FROM PUBLIC, anon, authenticated, service_role;
ALTER TABLE public.tax_phase3_schedule_se_history_form_authorities ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON TABLE public.tax_phase3_schedule_se_history_form_authorities TO service_role;
REVOKE ALL ON FUNCTION public.validate_tax_phase3_schedule_se_optional_method_history() FROM PUBLIC, anon, authenticated, service_role;

COMMIT;
