-- Phase 2: persist the source facts needed to calculate the 2025 Form 4137.
-- A completed line 10 is not a substitute for employer/month receipts,
-- reports to the employer, allocated-tip reconciliation, and recipient wages.

CREATE OR REPLACE FUNCTION public.tax_is_safe_form4137_month_array(p_values jsonb)
RETURNS boolean
LANGUAGE sql
IMMUTABLE
PARALLEL SAFE
SET search_path = pg_catalog, public
AS $$
  SELECT CASE
    WHEN p_values IS NULL OR jsonb_typeof(p_values) IS DISTINCT FROM 'array' THEN false
    WHEN jsonb_array_length(p_values) <> 12 THEN false
    ELSE NOT EXISTS (
      SELECT 1
      FROM jsonb_array_elements(p_values) AS month_value(value)
      WHERE CASE
        WHEN jsonb_typeof(month_value.value) IS DISTINCT FROM 'number' THEN true
        WHEN (month_value.value #>> '{}') !~ '^(0|[1-9][0-9]*)$' THEN true
        ELSE (month_value.value #>> '{}')::numeric > 9007199254740991
      END
    )
  END;
$$;

REVOKE ALL ON FUNCTION public.tax_is_safe_form4137_month_array(jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.tax_is_safe_form4137_month_array(jsonb) FROM anon, authenticated;

CREATE TABLE IF NOT EXISTS public.tax_form_4137_recipient_facts (
  tax_profile_id uuid NOT NULL REFERENCES public.tax_profiles(id) ON DELETE CASCADE,
  recipient text NOT NULL CHECK (recipient IN ('primary', 'spouse')),
  rrta_compensation_cents bigint NOT NULL CHECK (rrta_compensation_cents BETWEEN 0 AND 9007199254740991),
  employers jsonb NOT NULL CHECK (jsonb_typeof(employers) = 'array'),
  data_source text NOT NULL CHECK (data_source IN ('user_entered', 'document_extracted', 'estimated', 'imported')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tax_profile_id, recipient)
);

DROP TRIGGER IF EXISTS tr_tax_form_4137_recipient_facts_updated_at
  ON public.tax_form_4137_recipient_facts;
CREATE TRIGGER tr_tax_form_4137_recipient_facts_updated_at
  BEFORE UPDATE ON public.tax_form_4137_recipient_facts
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

ALTER TABLE public.tax_form_4137_recipient_facts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_form_4137_recipient_facts FROM anon;
REVOKE INSERT, UPDATE, DELETE ON TABLE public.tax_form_4137_recipient_facts FROM authenticated;
GRANT SELECT ON TABLE public.tax_form_4137_recipient_facts TO authenticated;

DROP POLICY IF EXISTS tax_form_4137_recipient_facts_select
  ON public.tax_form_4137_recipient_facts;
CREATE POLICY tax_form_4137_recipient_facts_select
  ON public.tax_form_4137_recipient_facts
  FOR SELECT
  TO authenticated
  USING ((SELECT public.can_access_tax_profile(tax_profile_id)));

COMMENT ON TABLE public.tax_form_4137_recipient_facts IS
  'Owner-scoped 2025 Form 4137 month-level reported and unreported tip facts. This table stores input claims; it does not certify supporting evidence or release the Phase 2 package.';
COMMENT ON COLUMN public.tax_form_4137_recipient_facts.employers IS
  'JSON array of one record per W-2 employer, retaining raw monthly receipts, 2025 Form 4137 reported amounts, the December timely-report rollover to 2026, and explicit qualified-tip, Medicare-only, source, and allocated-tip findings.';

CREATE OR REPLACE FUNCTION public.save_tax_form_4137_recipient_facts(
  p_tax_profile_id uuid,
  p_records jsonb
)
RETURNS SETOF public.tax_form_4137_recipient_facts
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, auth, pg_temp
AS $$
DECLARE
  v_tax_year integer;
  v_item jsonb;
  v_employer jsonb;
  v_recipient text;
  v_employer_id text;
  v_data_source text;
  v_received numeric;
  v_reported numeric;
  v_next_year_timely numeric;
  v_line2 numeric;
  v_line4 numeric;
  v_under_twenty numeric;
  v_line6 numeric;
  v_month_received numeric;
  v_month_reported numeric;
  v_qualified numeric;
  v_medicare_only numeric;
  v_allocated numeric;
  v_rrta numeric;
  v_seen_recipients text[] := ARRAY[]::text[];
  v_seen_employers text[];
  v_month integer;
  v_record public.tax_form_4137_recipient_facts;
BEGIN
  IF (SELECT auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'You do not have access to this tax profile.' USING ERRCODE = '42501';
  END IF;
  IF p_tax_profile_id IS NULL OR NOT COALESCE(public.can_access_tax_profile(p_tax_profile_id), false) THEN
    RAISE EXCEPTION 'You do not have access to this tax profile.' USING ERRCODE = '42501';
  END IF;

  SELECT tax_year INTO v_tax_year
  FROM public.tax_profiles
  WHERE id = p_tax_profile_id;
  IF v_tax_year IS DISTINCT FROM 2025 THEN
    RAISE EXCEPTION 'This Form 4137 fact contract is limited to tax year 2025.';
  END IF;
  IF p_records IS NULL OR jsonb_typeof(p_records) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'One or two Form 4137 recipient records are required.';
  END IF;
  IF jsonb_array_length(p_records) < 1 OR jsonb_array_length(p_records) > 2 THEN
    RAISE EXCEPTION 'One or two Form 4137 recipient records are required.';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_records) AS record(value)
  LOOP
    IF jsonb_typeof(v_item) IS DISTINCT FROM 'object' THEN
      RAISE EXCEPTION 'Form 4137 recipient records must be JSON objects.';
    END IF;
    v_recipient := v_item->>'recipient';
    IF v_recipient IS NULL OR v_recipient NOT IN ('primary', 'spouse')
       OR v_recipient = ANY(v_seen_recipients) THEN
      RAISE EXCEPTION 'Form 4137 recipient is invalid or duplicated.';
    END IF;
    v_seen_recipients := array_append(v_seen_recipients, v_recipient);

    IF jsonb_typeof(v_item->'rrtaCompensationCents') IS DISTINCT FROM 'number' THEN
      RAISE EXCEPTION 'Form 4137 RRTA compensation must be non-negative safe integer cents.';
    END IF;
    IF (v_item->>'rrtaCompensationCents') !~ '^(0|[1-9][0-9]*)$'
       OR (v_item->>'rrtaCompensationCents')::numeric > 9007199254740991 THEN
      RAISE EXCEPTION 'Form 4137 RRTA compensation must be non-negative safe integer cents.';
    END IF;
    v_rrta := (v_item->>'rrtaCompensationCents')::numeric;

    IF jsonb_typeof(v_item->'employers') IS DISTINCT FROM 'array' THEN
      RAISE EXCEPTION 'Form 4137 employer facts or data source are invalid.';
    END IF;
    IF jsonb_array_length(v_item->'employers') > 100 THEN
      RAISE EXCEPTION 'Form 4137 employer facts or data source are invalid.';
    END IF;
    v_data_source := v_item->>'dataSource';
    IF v_data_source IS NULL OR v_data_source NOT IN ('user_entered', 'document_extracted', 'estimated', 'imported') THEN
      RAISE EXCEPTION 'Form 4137 employer facts or data source are invalid.';
    END IF;

    v_seen_employers := ARRAY[]::text[];
    FOR v_employer IN SELECT value FROM jsonb_array_elements(v_item->'employers') AS employer(value)
    LOOP
      IF jsonb_typeof(v_employer) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Form 4137 employer records must be JSON objects.';
      END IF;
      IF jsonb_typeof(v_employer->'employerId') IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION 'Form 4137 employer key is missing or duplicated.';
      END IF;
      v_employer_id := v_employer->>'employerId';
      IF v_employer_id IS NULL OR char_length(btrim(v_employer_id)) NOT BETWEEN 1 AND 180
         OR v_employer_id = ANY(v_seen_employers) THEN
        RAISE EXCEPTION 'Form 4137 employer key is missing or duplicated.';
      END IF;
      v_seen_employers := array_append(v_seen_employers, v_employer_id);

      IF NOT public.tax_is_safe_form4137_month_array(v_employer->'tipsReceivedByMonthCents')
         OR NOT public.tax_is_safe_form4137_month_array(v_employer->'tipsReportedByMonthCents') THEN
        RAISE EXCEPTION 'Form 4137 requires twelve non-negative safe-cent amounts for both monthly tip arrays.';
      END IF;
      IF jsonb_typeof(v_employer->'tipsReportedTimelyByFollowingTaxYearDeadlineCents') IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'Form 4137 following-year timely-reported tips must be explicit safe integer cents.';
      END IF;
      IF (v_employer->>'tipsReportedTimelyByFollowingTaxYearDeadlineCents') !~ '^(0|[1-9][0-9]*)$'
         OR (v_employer->>'tipsReportedTimelyByFollowingTaxYearDeadlineCents')::numeric > 9007199254740991 THEN
        RAISE EXCEPTION 'Form 4137 following-year timely-reported tips must be explicit safe integer cents.';
      END IF;
      v_next_year_timely := (v_employer->>'tipsReportedTimelyByFollowingTaxYearDeadlineCents')::numeric;
      IF jsonb_typeof(v_employer->'qualifiedUnreportedTipsCents') IS DISTINCT FROM 'number'
         OR jsonb_typeof(v_employer->'medicareOnlyGovernmentTipsCents') IS DISTINCT FROM 'number' THEN
        RAISE EXCEPTION 'Form 4137 qualified-tip or Medicare-only amount is invalid.';
      END IF;
      IF (v_employer->>'qualifiedUnreportedTipsCents') !~ '^(0|[1-9][0-9]*)$'
         OR (v_employer->>'qualifiedUnreportedTipsCents')::numeric > 9007199254740991
         OR (v_employer->>'medicareOnlyGovernmentTipsCents') !~ '^(0|[1-9][0-9]*)$'
         OR (v_employer->>'medicareOnlyGovernmentTipsCents')::numeric > 9007199254740991 THEN
        RAISE EXCEPTION 'Form 4137 qualified-tip or Medicare-only amount is invalid.';
      END IF;
      IF jsonb_typeof(v_employer->'tippedOccupationIsListed') IS DISTINCT FROM 'boolean'
         OR jsonb_typeof(v_employer->'tradeOrBusinessIsNotSpecifiedServiceBusiness') IS DISTINCT FROM 'boolean'
         OR jsonb_typeof(v_employer->'supportingStatementAvailable') IS DISTINCT FROM 'boolean'
         OR jsonb_typeof(v_employer->'adequateRecordsSupportAllocatedTipsBelowBox8') IS DISTINCT FROM 'boolean' THEN
        RAISE EXCEPTION 'Form 4137 occupation, evidence, and allocated-tip findings must be explicit booleans.';
      END IF;
      IF v_employer ? 'sourceDocumentReference' AND v_employer->'sourceDocumentReference' <> 'null'::jsonb THEN
        IF jsonb_typeof(v_employer->'sourceDocumentReference') IS DISTINCT FROM 'string'
           OR char_length(btrim(v_employer->>'sourceDocumentReference')) NOT BETWEEN 1 AND 240 THEN
          RAISE EXCEPTION 'Form 4137 source-document reference is invalid.';
        END IF;
      END IF;
      IF NOT EXISTS (
        SELECT 1 FROM public.tax_w2_records w
        WHERE w.tax_profile_id = p_tax_profile_id
          AND w.recipient = v_recipient
          AND w.employer_id = v_employer_id
      ) THEN
        RAISE EXCEPTION 'Form 4137 employer must match a Form W-2 in the same tax profile and recipient.';
      END IF;

      v_under_twenty := 0;
      FOR v_month IN 0..11 LOOP
        v_month_received := (v_employer->'tipsReceivedByMonthCents'->>v_month)::numeric;
        v_month_reported := (v_employer->'tipsReportedByMonthCents'->>v_month)::numeric;
        IF v_month_reported > v_month_received
           OR (v_month = 11 AND v_month_reported + v_next_year_timely > v_month_received) THEN
          RAISE EXCEPTION 'Monthly reported tips and following-year timely reports cannot exceed monthly tips received.';
        END IF;
        IF v_month_received < 2000 THEN
          v_under_twenty := v_under_twenty + v_month_received - v_month_reported
            - CASE WHEN v_month = 11 THEN v_next_year_timely ELSE 0 END;
        END IF;
      END LOOP;

      SELECT COALESCE(SUM(value::numeric), 0) INTO v_received
      FROM jsonb_array_elements_text(v_employer->'tipsReceivedByMonthCents') AS amount(value);
      SELECT COALESCE(SUM(value::numeric), 0) INTO v_reported
      FROM jsonb_array_elements_text(v_employer->'tipsReportedByMonthCents') AS amount(value);
      IF v_received > 9007199254740991 OR v_reported > 9007199254740991 THEN
        RAISE EXCEPTION 'Form 4137 monthly totals exceed safe integer cents.';
      END IF;
      IF v_reported > v_received THEN
        RAISE EXCEPTION 'Form 4137 reported tips cannot exceed tips received.';
      END IF;
      v_line2 := v_received - v_next_year_timely;
      IF v_reported > v_line2 THEN
        RAISE EXCEPTION 'Form 4137 2025 reported tips cannot exceed 2025 tips after timely following-year reports.';
      END IF;
      v_line4 := v_line2 - v_reported;
      IF v_under_twenty > 9007199254740991 THEN
        RAISE EXCEPTION 'Form 4137 under-$20 monthly tips exceed safe integer cents.';
      END IF;
      v_line6 := v_line4 - v_under_twenty;
      v_qualified := (v_employer->>'qualifiedUnreportedTipsCents')::numeric;
      v_medicare_only := (v_employer->>'medicareOnlyGovernmentTipsCents')::numeric;
      IF v_qualified > v_line4 THEN
        RAISE EXCEPTION 'Qualified Form 4137 tips cannot exceed that employer unreported tips.';
      END IF;
      IF v_qualified > 0 AND (
        v_employer->'tippedOccupationIsListed' IS DISTINCT FROM 'true'::jsonb
        OR v_employer->'tradeOrBusinessIsNotSpecifiedServiceBusiness' IS DISTINCT FROM 'true'::jsonb
        OR v_employer->'supportingStatementAvailable' IS DISTINCT FROM 'true'::jsonb
        OR NULLIF(btrim(v_employer->>'sourceDocumentReference'), '') IS NULL
      ) THEN
        RAISE EXCEPTION 'Qualified Form 4137 tips require eligible occupation and supporting source facts.';
      END IF;
      IF v_medicare_only > v_line6 THEN
        RAISE EXCEPTION 'Medicare-only government tips cannot exceed that employer unreported tips.';
      END IF;

      IF EXISTS (
        SELECT 1
        FROM public.tax_w2_records w
        WHERE w.tax_profile_id = p_tax_profile_id
          AND w.recipient = v_recipient
          AND w.employer_id = v_employer_id
          AND w.box8_allocated_tips_cents IS NULL
          AND NOT EXISTS (
            SELECT 1 FROM public.tax_w2_records replacement
            WHERE replacement.corrects_w2_id = w.id
          )
      ) THEN
        RAISE EXCEPTION 'Form W-2 box 8 allocated tips must be explicitly resolved before Form 4137 facts can be saved.';
      END IF;

      SELECT COALESCE(SUM(w.box8_allocated_tips_cents), 0) INTO v_allocated
      FROM public.tax_w2_records w
      WHERE w.tax_profile_id = p_tax_profile_id
        AND w.recipient = v_recipient
        AND w.employer_id = v_employer_id
        AND NOT EXISTS (
          SELECT 1 FROM public.tax_w2_records replacement
          WHERE replacement.corrects_w2_id = w.id
        );
      IF v_allocated > 9007199254740991 THEN
        RAISE EXCEPTION 'Combined Form W-2 box 8 allocated tips exceed safe integer cents.';
      END IF;
      IF v_line4 < v_allocated AND (
        v_employer->'adequateRecordsSupportAllocatedTipsBelowBox8' IS DISTINCT FROM 'true'::jsonb
        OR v_employer->'supportingStatementAvailable' IS DISTINCT FROM 'true'::jsonb
        OR NULLIF(btrim(v_employer->>'sourceDocumentReference'), '') IS NULL
      ) THEN
        RAISE EXCEPTION 'Tips below W-2 box 8 require adequate records and a source-document reference.';
      END IF;
      IF v_employer->'adequateRecordsSupportAllocatedTipsBelowBox8' = 'true'::jsonb AND (
        v_employer->'supportingStatementAvailable' IS DISTINCT FROM 'true'::jsonb
        OR NULLIF(btrim(v_employer->>'sourceDocumentReference'), '') IS NULL
      ) THEN
        RAISE EXCEPTION 'A lower allocated-tip claim requires supporting records and a source-document reference.';
      END IF;

    END LOOP;

    IF EXISTS (
      SELECT 1
      FROM public.tax_w2_records w
      WHERE w.tax_profile_id = p_tax_profile_id
        AND w.recipient = v_recipient
        AND NOT EXISTS (
          SELECT 1 FROM public.tax_w2_records replacement
          WHERE replacement.corrects_w2_id = w.id
        )
        AND NOT EXISTS (
          SELECT 1
          FROM jsonb_array_elements(v_item->'employers') AS supplied(value)
          WHERE supplied.value->>'employerId' = w.employer_id
        )
    ) THEN
      RAISE EXCEPTION 'Form 4137 facts must cover every active Form W-2 employer for that recipient.';
    END IF;

    INSERT INTO public.tax_form_4137_recipient_facts (
      tax_profile_id, recipient, rrta_compensation_cents, employers, data_source
    ) VALUES (
      p_tax_profile_id, v_recipient, v_rrta::bigint, v_item->'employers', v_item->>'dataSource'
    )
    ON CONFLICT (tax_profile_id, recipient) DO UPDATE SET
      rrta_compensation_cents = EXCLUDED.rrta_compensation_cents,
      employers = EXCLUDED.employers,
      data_source = EXCLUDED.data_source
    RETURNING * INTO v_record;

    RETURN NEXT v_record;
  END LOOP;

  IF EXISTS (
    SELECT 1
    FROM public.tax_w2_records w
    WHERE w.tax_profile_id = p_tax_profile_id
      AND NOT EXISTS (
        SELECT 1 FROM public.tax_w2_records replacement
        WHERE replacement.corrects_w2_id = w.id
      )
      AND NOT EXISTS (
        SELECT 1
        FROM jsonb_array_elements(p_records) AS recipient_record(value)
        WHERE recipient_record.value->>'recipient' = w.recipient
          AND EXISTS (
            SELECT 1
            FROM jsonb_array_elements(recipient_record.value->'employers') AS supplied(value)
            WHERE supplied.value->>'employerId' = w.employer_id
          )
      )
  ) THEN
    RAISE EXCEPTION 'Form 4137 recipient facts must cover every active Form W-2 employer.';
  END IF;
  RETURN;
END;
$$;

REVOKE ALL ON FUNCTION public.save_tax_form_4137_recipient_facts(uuid, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.save_tax_form_4137_recipient_facts(uuid, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.save_tax_form_4137_recipient_facts(uuid, jsonb) TO authenticated;
