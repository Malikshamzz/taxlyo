BEGIN;

-- One facts row can be tied to one current private document. This keeps the
-- employer-level comparisons from becoming ambiguous and avoids an unrecoverable
-- duplicate-link state for append-only evidence.
CREATE UNIQUE INDEX tax_form4137_qualified_tip_single_source_per_fact_idx
  ON public.tax_return_source_artifacts (tax_year, source_record_id)
  WHERE source_record_table = 'tax_form_4137_recipient_facts'
    AND source_kind = 'form_4137_qualified_tip';

COMMENT ON INDEX public.tax_form4137_qualified_tip_single_source_per_fact_idx IS
  'At most one owner/year-bound Form 4137 qualified-tip source artifact may be linked to each recipient fact row.';

COMMIT;
