-- Create helper function for checking simulation ownership if it doesn't exist
CREATE OR REPLACE FUNCTION public.is_simulation_owner(sim_id UUID)
RETURNS BOOLEAN
SECURITY DEFINER
AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.simulations 
        WHERE id = sim_id AND user_id = auth.uid()
    );
END;
$$ LANGUAGE plpgsql;

-- 1. Profiles Table Policies
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "profiles_owner_access" ON public.profiles;
DROP POLICY IF EXISTS "profiles_select" ON public.profiles;
DROP POLICY IF EXISTS "profiles_insert" ON public.profiles;
DROP POLICY IF EXISTS "profiles_update" ON public.profiles;

CREATE POLICY "profiles_select" ON public.profiles
    FOR SELECT TO authenticated USING (auth.uid() = id);

CREATE POLICY "profiles_insert" ON public.profiles
    FOR INSERT TO authenticated WITH CHECK (auth.uid() = id);

CREATE POLICY "profiles_update" ON public.profiles
    FOR UPDATE TO authenticated USING (auth.uid() = id) WITH CHECK (auth.uid() = id);

-- 2. Onboarding Progress Table Policies
ALTER TABLE public.onboarding_progress ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "onboarding_owner_access" ON public.onboarding_progress;
DROP POLICY IF EXISTS "onboarding_select" ON public.onboarding_progress;
DROP POLICY IF EXISTS "onboarding_insert" ON public.onboarding_progress;
DROP POLICY IF EXISTS "onboarding_update" ON public.onboarding_progress;

CREATE POLICY "onboarding_select" ON public.onboarding_progress
    FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "onboarding_insert" ON public.onboarding_progress
    FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

CREATE POLICY "onboarding_update" ON public.onboarding_progress
    FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 3. Simulations Table Policies
ALTER TABLE public.simulations ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "simulations_owner_access" ON public.simulations;
DROP POLICY IF EXISTS "simulations_select" ON public.simulations;
DROP POLICY IF EXISTS "simulations_insert" ON public.simulations;
DROP POLICY IF EXISTS "simulations_update" ON public.simulations;
DROP POLICY IF EXISTS "simulations_delete" ON public.simulations;

CREATE POLICY "simulations_select" ON public.simulations
    FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "simulations_insert" ON public.simulations
    FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

CREATE POLICY "simulations_update" ON public.simulations
    FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

CREATE POLICY "simulations_delete" ON public.simulations
    FOR DELETE TO authenticated USING (auth.uid() = user_id);

-- 4. Simulation Deductions Table Policies
ALTER TABLE public.simulation_deductions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "deductions_owner_access" ON public.simulation_deductions;
DROP POLICY IF EXISTS "deductions_select" ON public.simulation_deductions;
DROP POLICY IF EXISTS "deductions_insert" ON public.simulation_deductions;
DROP POLICY IF EXISTS "deductions_update" ON public.simulation_deductions;
DROP POLICY IF EXISTS "deductions_delete" ON public.simulation_deductions;

CREATE POLICY "deductions_select" ON public.simulation_deductions
    FOR SELECT TO authenticated USING (public.is_simulation_owner(simulation_id));

CREATE POLICY "deductions_insert" ON public.simulation_deductions
    FOR INSERT TO authenticated WITH CHECK (public.is_simulation_owner(simulation_id));

CREATE POLICY "deductions_update" ON public.simulation_deductions
    FOR UPDATE TO authenticated USING (public.is_simulation_owner(simulation_id)) WITH CHECK (public.is_simulation_owner(simulation_id));

CREATE POLICY "deductions_delete" ON public.simulation_deductions
    FOR DELETE TO authenticated USING (public.is_simulation_owner(simulation_id));

-- 5. Simulation Income Table Policies
ALTER TABLE public.simulation_income ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "income_owner_access" ON public.simulation_income;
DROP POLICY IF EXISTS "income_select" ON public.simulation_income;
DROP POLICY IF EXISTS "income_insert" ON public.simulation_income;
DROP POLICY IF EXISTS "income_update" ON public.simulation_income;
DROP POLICY IF EXISTS "income_delete" ON public.simulation_income;

CREATE POLICY "income_select" ON public.simulation_income
    FOR SELECT TO authenticated USING (public.is_simulation_owner(simulation_id));

CREATE POLICY "income_insert" ON public.simulation_income
    FOR INSERT TO authenticated WITH CHECK (public.is_simulation_owner(simulation_id));

CREATE POLICY "income_update" ON public.simulation_income
    FOR UPDATE TO authenticated USING (public.is_simulation_owner(simulation_id)) WITH CHECK (public.is_simulation_owner(simulation_id));

CREATE POLICY "income_delete" ON public.simulation_income
    FOR DELETE TO authenticated USING (public.is_simulation_owner(simulation_id));

-- 6. Reports Table Policies
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "reports_owner_access" ON public.reports;
DROP POLICY IF EXISTS "reports_select" ON public.reports;
DROP POLICY IF EXISTS "reports_insert" ON public.reports;
DROP POLICY IF EXISTS "reports_update" ON public.reports;
DROP POLICY IF EXISTS "reports_delete" ON public.reports;

CREATE POLICY "reports_select" ON public.reports
    FOR SELECT TO authenticated USING (public.is_simulation_owner(simulation_id));

CREATE POLICY "reports_insert" ON public.reports
    FOR INSERT TO authenticated WITH CHECK (public.is_simulation_owner(simulation_id));

CREATE POLICY "reports_update" ON public.reports
    FOR UPDATE TO authenticated USING (public.is_simulation_owner(simulation_id)) WITH CHECK (public.is_simulation_owner(simulation_id));

CREATE POLICY "reports_delete" ON public.reports
    FOR DELETE TO authenticated USING (public.is_simulation_owner(simulation_id));

-- 7. User Settings Table Policies
ALTER TABLE public.user_settings ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "settings_owner_access" ON public.user_settings;
DROP POLICY IF EXISTS "settings_select" ON public.user_settings;
DROP POLICY IF EXISTS "settings_insert" ON public.user_settings;
DROP POLICY IF EXISTS "settings_update" ON public.user_settings;

CREATE POLICY "settings_select" ON public.user_settings
    FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "settings_insert" ON public.user_settings
    FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

CREATE POLICY "settings_update" ON public.user_settings
    FOR UPDATE TO authenticated USING (auth.uid() = user_id) WITH CHECK (auth.uid() = user_id);

-- 8. Onboarding Events Table Policies
ALTER TABLE public.onboarding_events ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "events_owner_access" ON public.onboarding_events;
DROP POLICY IF EXISTS "events_select" ON public.onboarding_events;
DROP POLICY IF EXISTS "events_insert" ON public.onboarding_events;

CREATE POLICY "events_select" ON public.onboarding_events
    FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "events_insert" ON public.onboarding_events
    FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);

-- 9. Audit Logs Table Policies
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "audit_logs_owner_access" ON public.audit_logs;
DROP POLICY IF EXISTS "audit_logs_select" ON public.audit_logs;
DROP POLICY IF EXISTS "audit_logs_insert" ON public.audit_logs;

CREATE POLICY "audit_logs_select" ON public.audit_logs
    FOR SELECT TO authenticated USING (auth.uid() = user_id);

CREATE POLICY "audit_logs_insert" ON public.audit_logs
    FOR INSERT TO authenticated WITH CHECK (auth.uid() = user_id);
