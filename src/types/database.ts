export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

type InsertWithDefaults<T, K extends keyof T> = Omit<T, K> & Partial<Pick<T, K>>

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string
          email: string
          full_name: string | null
          avatar_url: string | null
          state: string | null
          business_type: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp' | 'partnership' | 'other' | null
          income_range: string | null
          onboarding_status: 'pending' | 'in_progress' | 'completed'
          preferences: Json
          last_active_at: string
          created_at: string
          updated_at: string
        }
        Insert: Omit<Database['public']['Tables']['profiles']['Row'], 'created_at' | 'updated_at' | 'last_active_at'>
        Update: Partial<Database['public']['Tables']['profiles']['Insert']>
        Relationships: []
      }
      onboarding_progress: {
        Row: {
          user_id: string
          current_step: string
          metadata: Json
          created_at: string
          completed_at: string | null
          updated_at: string
          version: number
        }
        Insert: Omit<Database['public']['Tables']['onboarding_progress']['Row'], 'created_at'> &
          Partial<Pick<Database['public']['Tables']['onboarding_progress']['Row'], 'created_at'>>
        Update: Partial<Database['public']['Tables']['onboarding_progress']['Insert']>
        Relationships: []
      }
      onboarding_events: {
        Row: {
          id: string
          user_id: string
          event_type: 'STEP_COMPLETED' | 'STEP_SKIPPED' | 'VALIDATION_FAILED' | 'STATE_TRANSITION_BLOCKED'
          step: string
          metadata: Json
          idempotency_key: string | null
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['onboarding_events']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['onboarding_events']['Insert']>
        Relationships: []
      }
      user_settings: {
        Row: {
          user_id: string
          theme: string
          notifications: Json
          preferred_state: string | null
          currency: string
          updated_at: string
        }
        Insert: Database['public']['Tables']['user_settings']['Row']
        Update: Partial<Database['public']['Tables']['user_settings']['Insert']>
        Relationships: []
      }
      simulations: {
        Row: {
          id: string
          user_id: string
          name: string
          tax_year: number
          status: 'draft' | 'active' | 'archived'
          filing_status: 'single' | 'married_jointly' | 'married_separately' | 'head_of_household' | 'qualifying_widow'
          is_primary: boolean
          calculation_snapshot: Json
          ai_context: Json
          created_at: string
          updated_at: string
        }
        Insert: Omit<Database['public']['Tables']['simulations']['Row'], 'id' | 'created_at' | 'updated_at'>
        Update: Partial<Database['public']['Tables']['simulations']['Insert']>
        Relationships: []
      }
      simulation_deductions: {
        Row: {
          id: string
          simulation_id: string
          category: 'business' | 'medical' | 'education' | 'charity' | 'home_office' | 'travel' | 'equipment' | 'other'
          amount: number
          description: string | null
          evidence_url: string | null
          is_ai_generated: boolean
          ai_confidence: number | null
          created_at: string
          updated_at: string
        }
        Insert: Omit<Database['public']['Tables']['simulation_deductions']['Row'], 'id' | 'created_at' | 'updated_at'>
        Update: Partial<Database['public']['Tables']['simulation_deductions']['Insert']>
        Relationships: []
      }
      simulation_income: {
        Row: {
          id: string
          simulation_id: string
          income_type: 'w2' | '1099_misc' | '1099_nec' | 'dividend' | 'interest' | 'capital_gains' | 'rental' | 'other'
          amount: number
          description: string | null
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: Omit<Database['public']['Tables']['simulation_income']['Row'], 'id' | 'created_at' | 'updated_at'>
        Update: Partial<Database['public']['Tables']['simulation_income']['Insert']>
        Relationships: []
      }
      reports: {
        Row: {
          id: string
          simulation_id: string
          report_type: 'annual_summary' | 'projection' | 'comparison' | 'audit_risk'
          payload: Json
          is_archived: boolean
          version: number | null
          created_at: string
          updated_at: string
        }
        Insert: Omit<Database['public']['Tables']['reports']['Row'], 'id' | 'created_at' | 'updated_at'>
        Update: Partial<Database['public']['Tables']['reports']['Insert']>
        Relationships: []
      }
      tax_returns: {
        Row: {
          id: string
          user_id: string
          tax_year: number
          filing_status: 'single' | 'married-jointly' | 'married-separately' | 'head-of-household' | 'qualifying-surviving-spouse'
          status: 'draft' | 'submitted' | 'accepted' | 'rejected'
          total_income: number
          total_deductions: number
          created_at: string
          updated_at: string
        }
        Insert: Omit<Database['public']['Tables']['tax_returns']['Row'], 'id' | 'created_at' | 'updated_at'> &
          Partial<Pick<Database['public']['Tables']['tax_returns']['Row'], 'id' | 'created_at' | 'updated_at'>>
        Update: Partial<Database['public']['Tables']['tax_returns']['Insert']>
        Relationships: []
      }
      documents: {
        Row: {
          id: string
          user_id: string
          file_name: string
          file_type: string
          file_size: number
          storage_path: string
          status: 'uploaded' | 'processing' | 'processed' | 'failed'
          created_at: string
          updated_at: string
        }
        Insert: Omit<Database['public']['Tables']['documents']['Row'], 'id' | 'created_at' | 'updated_at'> &
          Partial<Pick<Database['public']['Tables']['documents']['Row'], 'id' | 'created_at' | 'updated_at'>>
        Update: Partial<Database['public']['Tables']['documents']['Insert']>
        Relationships: []
      }
      payments: {
        Row: {
          id: string
          user_id: string
          amount: number
          currency: string
          status: 'pending' | 'paid' | 'failed' | 'refunded'
          provider: string | null
          provider_payment_id: string | null
          created_at: string
          updated_at: string
        }
        Insert: Omit<Database['public']['Tables']['payments']['Row'], 'id' | 'created_at' | 'updated_at'> &
          Partial<Pick<Database['public']['Tables']['payments']['Row'], 'id' | 'created_at' | 'updated_at'>>
        Update: Partial<Database['public']['Tables']['payments']['Insert']>
        Relationships: []
      }
      audit_logs: {
        Row: {
          id: string
          user_id: string | null
          action: string
          entity_type: string
          entity_id: string
          old_data: Json
          new_data: Json
          ip_address: string | null
          user_agent: string | null
          organization_id: string | null
          tax_profile_id: string | null
          actor_user_id: string | null
          calculation_run_id: string | null
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['audit_logs']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['audit_logs']['Insert']>
        Relationships: []
      }
      organizations: {
        Row: {
          id: string
          name: string
          slug: string | null
          account_type: 'individual' | 'team' | 'enterprise'
          billing_status: 'trialing' | 'active' | 'past_due' | 'canceled' | 'internal'
          created_by: string | null
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['organizations']['Row'],
          'id' | 'slug' | 'account_type' | 'billing_status' | 'metadata' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['organizations']['Insert']>
        Relationships: []
      }
      organization_members: {
        Row: {
          id: string
          organization_id: string
          user_id: string
          role: 'owner' | 'admin' | 'member' | 'viewer' | 'advisor'
          status: 'active' | 'invited' | 'disabled'
          invited_by: string | null
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['organization_members']['Row'],
          'id' | 'role' | 'status' | 'invited_by' | 'metadata' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['organization_members']['Insert']>
        Relationships: []
      }
      tax_years: {
        Row: {
          tax_year: number
          status: 'planning' | 'open' | 'locked' | 'archived'
          federal_rule_status: 'not_loaded' | 'partial' | 'loaded' | 'verified'
          state_rule_status: 'not_loaded' | 'partial' | 'loaded' | 'verified'
          default_currency: string
          filing_opens_on: string | null
          filing_closes_on: string | null
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_years']['Row'],
          | 'status'
          | 'federal_rule_status'
          | 'state_rule_status'
          | 'default_currency'
          | 'filing_opens_on'
          | 'filing_closes_on'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_years']['Insert']>
        Relationships: []
      }
      tax_rule_sets: {
        Row: {
          id: string
          tax_year: number
          jurisdiction_level: 'federal' | 'state' | 'local'
          state_code: string | null
          locality: string | null
          rule_domain:
            | 'income'
            | 'payroll'
            | 'self_employment'
            | 'capital_gains'
            | 'retirement'
            | 'deductions'
            | 'credits'
            | 'reciprocity'
            | 'local'
            | 'business'
          status: 'draft' | 'loaded' | 'verified' | 'deprecated'
          source_authority: string | null
          source_url: string | null
          effective_from: string | null
          effective_to: string | null
          checksum: string | null
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_rule_sets']['Row'],
          | 'id'
          | 'state_code'
          | 'locality'
          | 'status'
          | 'source_authority'
          | 'source_url'
          | 'effective_from'
          | 'effective_to'
          | 'checksum'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_rule_sets']['Insert']>
        Relationships: []
      }
      business_entities: {
        Row: {
          id: string
          organization_id: string | null
          owner_user_id: string
          legal_name: string
          entity_type: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp' | 'partnership' | 'other'
          tax_classification: 'disregarded_entity' | 'partnership' | 's_corp' | 'c_corp' | 'sole_proprietorship' | 'other'
          state_of_formation: string | null
          ein_last4: string | null
          start_date: string | null
          end_date: string | null
          payroll_enabled: boolean
          accounting_method: 'cash' | 'accrual' | 'other'
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['business_entities']['Row'],
          | 'id'
          | 'organization_id'
          | 'tax_classification'
          | 'state_of_formation'
          | 'ein_last4'
          | 'start_date'
          | 'end_date'
          | 'payroll_enabled'
          | 'accounting_method'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['business_entities']['Insert']>
        Relationships: []
      }
      tax_profiles: {
        Row: {
          id: string
          user_id: string
          organization_id: string | null
          tax_year: number
          filing_status: 'single' | 'married_jointly' | 'married_separately' | 'head_of_household'
          primary_state_code: string
          primary_locality: string | null
          residency_type: 'resident' | 'part_year_resident' | 'nonresident'
          status: 'draft' | 'active' | 'archived' | 'locked'
          currency: string
          household_metadata: Json
          preferences: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_profiles']['Row'],
          | 'id'
          | 'organization_id'
          | 'primary_locality'
          | 'residency_type'
          | 'status'
          | 'currency'
          | 'household_metadata'
          | 'preferences'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_profiles']['Insert']>
        Relationships: []
      }
      onboarding_sessions: {
        Row: {
          id: string
          tax_profile_id: string | null
          user_id: string
          organization_id: string | null
          current_step: string
          status: 'not_started' | 'in_progress' | 'completed' | 'abandoned'
          version: number
          payload: Json
          started_at: string
          completed_at: string | null
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['onboarding_sessions']['Row'],
          | 'id'
          | 'tax_profile_id'
          | 'organization_id'
          | 'current_step'
          | 'status'
          | 'version'
          | 'payload'
          | 'started_at'
          | 'completed_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['onboarding_sessions']['Insert']>
        Relationships: []
      }
      tax_profile_residencies: {
        Row: {
          id: string
          tax_profile_id: string
          state_code: string
          locality: string | null
          residency_type: 'resident' | 'part_year_resident' | 'nonresident'
          start_date: string
          end_date: string | null
          allocation_percent: number
          is_domicile: boolean
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_profile_residencies']['Row'],
          'id' | 'locality' | 'end_date' | 'is_domicile' | 'metadata' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_profile_residencies']['Insert']>
        Relationships: []
      }
      income_records: {
        Row: {
          id: string
          tax_profile_id: string
          business_entity_id: string | null
          source_type: 'w2' | '1099_misc' | '1099_nec' | 'dividend' | 'interest' | 'capital_gains' | 'rental' | 'other'
          payer_name: string | null
          amount_cents: number
          currency: string
          state_code: string | null
          locality: string | null
          earned_from: string | null
          earned_to: string | null
          recurring_frequency: 'once' | 'weekly' | 'monthly' | 'quarterly' | 'annual' | 'variable'
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['income_records']['Row'],
          | 'id'
          | 'business_entity_id'
          | 'payer_name'
          | 'currency'
          | 'state_code'
          | 'locality'
          | 'earned_from'
          | 'earned_to'
          | 'recurring_frequency'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['income_records']['Insert']>
        Relationships: []
      }
      tax_profile_state_allocations: {
        Row: {
          id: string
          tax_profile_id: string
          income_record_id: string | null
          state_code: string
          locality: string | null
          allocation_type: 'residency' | 'work_location' | 'source' | 'payroll' | 'reciprocity' | 'manual'
          allocation_percent: number | null
          allocation_amount_cents: number | null
          metadata: Json
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_profile_state_allocations']['Row'],
          'id' | 'income_record_id' | 'locality' | 'allocation_percent' | 'allocation_amount_cents' | 'metadata' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_profile_state_allocations']['Insert']>
        Relationships: []
      }
      deduction_records: {
        Row: {
          id: string
          tax_profile_id: string
          business_entity_id: string | null
          category: 'business' | 'medical' | 'education' | 'charity' | 'home_office' | 'travel' | 'equipment' | 'other'
          deduction_method: 'actual' | 'simplified' | 'standard' | 'itemized' | 'other'
          amount_cents: number
          currency: string
          state_code: string | null
          evidence_document_id: string | null
          description: string | null
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['deduction_records']['Row'],
          | 'id'
          | 'business_entity_id'
          | 'deduction_method'
          | 'currency'
          | 'state_code'
          | 'evidence_document_id'
          | 'description'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['deduction_records']['Insert']>
        Relationships: []
      }
      retirement_accounts: {
        Row: {
          id: string
          tax_profile_id: string
          business_entity_id: string | null
          account_type: 'traditional_ira' | 'roth_ira' | 'sep_ira' | 'solo_401k' | 'employer_401k' | 'simple_ira' | 'other'
          contribution_type: 'employee' | 'employer' | 'owner' | 'other'
          annual_contribution_cents: number
          employer_match_cents: number
          catch_up_contribution_cents: number
          currency: string
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['retirement_accounts']['Row'],
          | 'id'
          | 'business_entity_id'
          | 'contribution_type'
          | 'annual_contribution_cents'
          | 'employer_match_cents'
          | 'catch_up_contribution_cents'
          | 'currency'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['retirement_accounts']['Insert']>
        Relationships: []
      }
      quarterly_tax_payments: {
        Row: {
          id: string
          tax_profile_id: string
          jurisdiction_level: 'federal' | 'state' | 'local'
          state_code: string | null
          locality: string | null
          quarter: number
          due_date: string
          paid_date: string | null
          amount_cents: number
          currency: string
          payment_method: string | null
          confirmation_ref: string | null
          status: 'planned' | 'paid' | 'missed' | 'canceled'
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['quarterly_tax_payments']['Row'],
          | 'id'
          | 'state_code'
          | 'locality'
          | 'paid_date'
          | 'currency'
          | 'payment_method'
          | 'confirmation_ref'
          | 'status'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['quarterly_tax_payments']['Insert']>
        Relationships: []
      }
      simulation_scenarios: {
        Row: {
          id: string
          tax_profile_id: string
          created_by: string
          name: string
          scenario_type:
            | 'baseline'
            | 'forecast'
            | 'relocation'
            | 'entity_comparison'
            | 'deduction_optimization'
            | 'retirement'
            | 'quarterly'
            | 'business_structure'
            | 'custom'
          status: 'draft' | 'running' | 'completed' | 'archived'
          input_snapshot: Json
          result_snapshot: Json | null
          is_shareable: boolean
          share_token: string
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['simulation_scenarios']['Row'],
          'id' | 'status' | 'input_snapshot' | 'result_snapshot' | 'is_shareable' | 'share_token' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['simulation_scenarios']['Insert']>
        Relationships: []
      }
      calculation_runs: {
        Row: {
          id: string
          tax_profile_id: string
          simulation_scenario_id: string | null
          created_by: string | null
          tax_year: number
          engine_version: string
          rule_manifest: Json
          input_hash: string
          input_snapshot: Json
          result_snapshot: Json
          trace: Json
          warnings: Json
          duration_ms: number | null
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['calculation_runs']['Row'],
          'id' | 'simulation_scenario_id' | 'created_by' | 'rule_manifest' | 'trace' | 'warnings' | 'duration_ms' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['calculation_runs']['Insert']>
        Relationships: []
      }
      ai_recommendations: {
        Row: {
          id: string
          tax_profile_id: string
          simulation_scenario_id: string | null
          calculation_run_id: string | null
          recommendation_type: 'deduction' | 'optimization' | 'audit_risk' | 'quarterly' | 'state' | 'business' | 'retirement'
          severity: 'info' | 'opportunity' | 'warning' | 'critical'
          status: 'open' | 'accepted' | 'dismissed' | 'applied' | 'expired'
          confidence: number | null
          title: string
          rationale: string
          evidence: Json
          action_payload: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['ai_recommendations']['Row'],
          | 'id'
          | 'simulation_scenario_id'
          | 'calculation_run_id'
          | 'severity'
          | 'status'
          | 'confidence'
          | 'evidence'
          | 'action_payload'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['ai_recommendations']['Insert']>
        Relationships: []
      }
      report_exports: {
        Row: {
          id: string
          tax_profile_id: string
          simulation_scenario_id: string | null
          calculation_run_id: string | null
          created_by: string | null
          report_type: 'annual_summary' | 'projection' | 'comparison' | 'audit_risk' | 'deduction' | 'quarterly' | 'business_health'
          format: 'pdf' | 'json' | 'csv' | 'html'
          status: 'queued' | 'processing' | 'ready' | 'failed' | 'expired'
          storage_path: string | null
          share_token: string
          expires_at: string | null
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['report_exports']['Row'],
          | 'id'
          | 'simulation_scenario_id'
          | 'calculation_run_id'
          | 'created_by'
          | 'format'
          | 'status'
          | 'storage_path'
          | 'share_token'
          | 'expires_at'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['report_exports']['Insert']>
        Relationships: []
      }
      tax_document_links: {
        Row: {
          id: string
          document_id: string
          tax_profile_id: string
          income_record_id: string | null
          deduction_record_id: string | null
          business_entity_id: string | null
          link_type: 'source_document' | 'receipt' | 'return' | 'transcript' | 'statement' | 'evidence'
          metadata: Json
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_document_links']['Row'],
          'id' | 'income_record_id' | 'deduction_record_id' | 'business_entity_id' | 'metadata' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_document_links']['Insert']>
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: {
      upsert_onboarding_progress: {
        Args: {
          p_step: string
          p_metadata: Json
          p_expected_version: number
          p_idempotency_key: string
        }
        Returns: Json
      }
      is_org_member: {
        Args: { org_id: string }
        Returns: boolean
      }
      is_org_admin: {
        Args: { org_id: string }
        Returns: boolean
      }
      is_org_owner: {
        Args: { org_id: string }
        Returns: boolean
      }
      can_access_tax_profile: {
        Args: { profile_id: string }
        Returns: boolean
      }
      can_access_business_entity: {
        Args: { entity_id: string }
        Returns: boolean
      }
    }
  }
}

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row']

export type Profile = Tables<'profiles'>
export type TaxReturn = Tables<'tax_returns'>
export type Document = Tables<'documents'>
export type Payment = Tables<'payments'>
export type Organization = Tables<'organizations'>
export type OrganizationMember = Tables<'organization_members'>
export type BusinessEntity = Tables<'business_entities'>
export type TaxYear = Tables<'tax_years'>
export type TaxProfile = Tables<'tax_profiles'>
export type IncomeRecord = Tables<'income_records'>
export type DeductionRecord = Tables<'deduction_records'>
export type CalculationRun = Tables<'calculation_runs'>
export type AiRecommendation = Tables<'ai_recommendations'>
