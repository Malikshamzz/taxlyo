-- tax_profiles contains filing, state, and financial planning facts. RLS
-- already denies anonymous rows, but remove the underlying legacy grant as a
-- defense-in-depth control so an accidental anonymous policy cannot expose it.
ALTER TABLE public.tax_profiles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.tax_profiles FROM anon;
