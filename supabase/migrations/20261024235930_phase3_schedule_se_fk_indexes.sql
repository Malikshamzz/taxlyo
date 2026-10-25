BEGIN;

CREATE INDEX tax_phase3_schedule_se_facts_created_by_idx
  ON public.tax_phase3_schedule_se_reported_facts (created_by);
CREATE INDEX tax_phase3_schedule_se_facts_source_document_idx
  ON public.tax_phase3_schedule_se_reported_facts (source_document_id);
CREATE INDEX tax_phase3_schedule_se_reviews_reviewed_by_idx
  ON public.tax_phase3_schedule_se_independent_reviews (reviewed_by);

COMMIT;
