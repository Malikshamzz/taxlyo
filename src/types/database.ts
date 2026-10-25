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
          first_name: string | null
          last_name: string | null
          phone: string | null
          country: string
          timezone: string
          language: string
          tax_residency: string
          business_location: string | null
          state: string | null
          business_type: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp' | 'partnership' | 'other' | null
          income_range: string | null
          filing_status: 'single' | 'married_jointly' | 'married_separately' | 'head_of_household' | 'qualifying_surviving_spouse' | null
          onboarding_status: 'pending' | 'in_progress' | 'completed'
          onboarding_completed: boolean
          onboarding_completed_at: string | null
          profile_completion: number
          profile_data: Json
          preferences: Json
          last_active_at: string
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['profiles']['Row'],
          | 'first_name'
          | 'last_name'
          | 'phone'
          | 'country'
          | 'timezone'
          | 'language'
          | 'tax_residency'
          | 'business_location'
          | 'state'
          | 'business_type'
          | 'income_range'
          | 'filing_status'
          | 'onboarding_status'
          | 'onboarding_completed'
          | 'onboarding_completed_at'
          | 'profile_completion'
          | 'profile_data'
          | 'preferences'
          | 'last_active_at'
          | 'created_at'
          | 'updated_at'
        >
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
          completed_steps: string[]
          completion_percentage: number
          last_saved_at: string
          draft_data: Json
          is_completed: boolean
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['onboarding_progress']['Row'],
          | 'current_step'
          | 'metadata'
          | 'created_at'
          | 'completed_at'
          | 'updated_at'
          | 'version'
          | 'completed_steps'
          | 'completion_percentage'
          | 'last_saved_at'
          | 'draft_data'
          | 'is_completed'
        >
        Update: Partial<Database['public']['Tables']['onboarding_progress']['Insert']>
        Relationships: []
      }
      onboarding_events: {
        Row: {
          id: string
          user_id: string
          event_type:
            | 'STEP_STARTED'
            | 'STEP_COMPLETED'
            | 'STEP_SKIPPED'
            | 'FIELD_UPDATED'
            | 'ONBOARDING_RESUMED'
            | 'ONBOARDING_FINISHED'
            | 'AUTO_SAVE'
            | 'VALIDATION_FAILED'
            | 'STATE_TRANSITION_BLOCKED'
            | 'ERROR'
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
          checksum_sha256: string | null
          status: 'uploaded' | 'processing' | 'processed' | 'failed'
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['documents']['Row'],
          'id' | 'created_at' | 'updated_at' | 'checksum_sha256'
        >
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
          profile_module:
            | 'personal'
            | 'filing'
            | 'household'
            | 'income'
            | 'business'
            | 'assets'
            | 'investments'
            | 'rentals'
            | 'state_residency'
            | 'deductions'
            | 'special_situations'
            | null
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['audit_logs']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['audit_logs']['Insert']>
        Relationships: []
      }
      admin_feature_flags: {
        Row: {
          id: string
          key: string
          label: string
          enabled: boolean
          rollout_pct: number
          description: string | null
          is_kill_switch: boolean
          updated_by: string | null
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['admin_feature_flags']['Row'],
          | 'id'
          | 'enabled'
          | 'rollout_pct'
          | 'description'
          | 'is_kill_switch'
          | 'updated_by'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['admin_feature_flags']['Insert']>
        Relationships: []
      }
      admin_notifications: {
        Row: {
          id: string
          title: string
          body: string
          type: 'announcement' | 'maintenance' | 'security' | 'billing' | 'product'
          audience: 'all' | 'users' | 'admins'
          status: 'draft' | 'published' | 'archived'
          created_by: string | null
          published_at: string | null
          expires_at: string | null
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['admin_notifications']['Row'],
          | 'id'
          | 'type'
          | 'audience'
          | 'status'
          | 'created_by'
          | 'published_at'
          | 'expires_at'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['admin_notifications']['Insert']>
        Relationships: []
      }
      admin_action_rate_limits: {
        Row: {
          actor_user_id: string
          action: string
          window_started_at: string
          attempts: number
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['admin_action_rate_limits']['Row'],
          'attempts'
        >
        Update: Partial<Database['public']['Tables']['admin_action_rate_limits']['Insert']>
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
          filing_status: 'single' | 'married_jointly' | 'married_separately' | 'head_of_household' | 'qualifying_surviving_spouse'
          primary_state_code: string
          primary_locality: string | null
          residency_type: 'resident' | 'part_year_resident' | 'nonresident'
          status: 'draft' | 'active' | 'archived' | 'locked'
          currency: string
          household_metadata: Json
          preferences: Json
          profile_status: 'draft' | 'complete' | 'needs_review'
          completeness_score: number
          confidence_score: number
          readiness_score: number
          last_reviewed_at: string | null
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
          | 'profile_status'
          | 'completeness_score'
          | 'confidence_score'
          | 'readiness_score'
          | 'last_reviewed_at'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_profiles']['Insert']>
        Relationships: []
      }
      personal_profiles: {
        Row: {
          id: string
          tax_profile_id: string
          first_name: string
          middle_name: string | null
          last_name: string
          suffix: 'Jr' | 'Sr' | 'II' | 'III' | 'IV' | null
          date_of_birth: string | null
          ssn_last4: string | null
          tax_citizenship_status: 'us_citizen' | 'us_national' | 'resident_alien' | 'nonresident_alien' | 'unknown' | null
          tax_is_blind: boolean | null
          phone: string | null
          email: string | null
          is_blind: boolean
          is_disabled: boolean
          is_us_citizen: boolean
          is_resident_alien: boolean
          has_itin: boolean
          itin_last4: string | null
          can_be_claimed_as_dependent: boolean | null
          has_valid_taxpayer_identification: boolean | null
          has_valid_social_security_number: boolean | null
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['personal_profiles']['Row'],
          | 'id'
          | 'middle_name'
          | 'suffix'
          | 'date_of_birth'
          | 'ssn_last4'
          | 'tax_citizenship_status'
          | 'tax_is_blind'
          | 'phone'
          | 'email'
          | 'is_blind'
          | 'is_disabled'
          | 'is_us_citizen'
          | 'is_resident_alien'
          | 'has_itin'
          | 'itin_last4'
          | 'can_be_claimed_as_dependent'
          | 'has_valid_taxpayer_identification'
          | 'has_valid_social_security_number'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['personal_profiles']['Insert']>
        Relationships: []
      }
      filing_profiles: {
        Row: {
          id: string
          tax_profile_id: string
          filing_status: 'single' | 'married_jointly' | 'married_separately' | 'head_of_household' | 'qualifying_surviving_spouse' | null
          efile_consent: boolean
          prior_year_agi_cents: number | null
          prior_year_pin: string | null
          identity_protection_pin: string | null
          direct_deposit_routing: string | null
          direct_deposit_account: string | null
          direct_deposit_type: 'checking' | 'savings' | null
          marital_status_at_year_end: 'unmarried' | 'married' | 'divorced' | 'legally_separated' | 'widowed' | 'unknown' | null
          spouse_death_date: string | null
          remarriage_date: string | null
          files_joint_return: boolean | null
          lived_apart_from_spouse_last_six_months: boolean | null
          spouse_was_nonresident_alien: boolean | null
          elected_to_treat_nonresident_spouse_as_resident: boolean | null
          spouse_itemizes_deductions: boolean | null
          eligible_to_file_joint_in_year_of_spouse_death: boolean | null
          taxpayer_paid_home_costs_cents: number | null
          total_home_costs_cents: number | null
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['filing_profiles']['Row'],
          | 'id'
          | 'filing_status'
          | 'efile_consent'
          | 'prior_year_agi_cents'
          | 'prior_year_pin'
          | 'identity_protection_pin'
          | 'direct_deposit_routing'
          | 'direct_deposit_account'
          | 'direct_deposit_type'
          | 'marital_status_at_year_end'
          | 'spouse_death_date'
          | 'remarriage_date'
          | 'files_joint_return'
          | 'lived_apart_from_spouse_last_six_months'
          | 'spouse_was_nonresident_alien'
          | 'elected_to_treat_nonresident_spouse_as_resident'
          | 'spouse_itemizes_deductions'
          | 'eligible_to_file_joint_in_year_of_spouse_death'
          | 'taxpayer_paid_home_costs_cents'
          | 'total_home_costs_cents'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['filing_profiles']['Insert']>
        Relationships: []
      }
      household_members: {
        Row: {
          id: string
          tax_profile_id: string
          relationship:
            | 'spouse' | 'son' | 'daughter' | 'stepson' | 'stepdaughter'
            | 'foster_child' | 'sibling' | 'parent' | 'grandparent'
            | 'grandchild' | 'niece' | 'nephew' | 'uncle' | 'aunt'
            | 'other_relative' | 'none_of_above'
          first_name: string
          middle_name: string | null
          last_name: string
          suffix: 'Jr' | 'Sr' | 'II' | 'III' | 'IV' | null
          date_of_birth: string | null
          tax_citizenship_status: 'us_citizen' | 'us_national' | 'resident_alien' | 'nonresident_alien' | 'unknown' | null
          tax_is_blind: boolean | null
          date_of_death: string | null
          was_alive_at_tax_year_end: boolean | null
          qualifying_child_residency_exception: 'none' | 'adoption_or_foster_placement' | 'required_birth_hospital_stay' | 'temporary_absence' | 'kidnapping' | 'divorced_or_separated_parents' | null
          qualifying_child_placement_type: 'lawful_adoption' | 'eligible_foster' | null
          qualifying_child_placement_date: string | null
          residency_nights_since_placement: number | null
          qualifying_child_required_hospital_stay: boolean | null
          qualifying_child_hospital_first_night: string | null
          qualifying_child_first_night_home_after_hospital: string | null
          qualifying_child_hospital_nights_with_taxpayer: number | null
          qualifying_child_would_have_resided_but_for_hospitalization: boolean | null
          qualifying_child_temporary_absence_periods: Json | null
          qualifying_child_kidnapping_facts: Json | null
          qualifying_child_tiebreaker_nights_with_taxpayer: number | null
          qualifying_child_other_claimants_inventory_complete: boolean | null
          qualifying_child_other_claimants: Json | null
          qualifying_child_section152e_facts: Json | null
          is_taxpayer_biological_or_adoptive_parent: boolean | null
          is_spouse_biological_or_adoptive_parent: boolean | null
          ssn_last4: string | null
          is_dependent: boolean
          is_qualifying_child: boolean
          is_qualifying_relative: boolean
          is_disabled: boolean
          is_blind: boolean
          is_student: boolean
          months_lived_in_home: number | null
          gross_income_cents: number | null
          lives_with_taxpayer: boolean
          citizenship: 'us_citizen' | 'us_national' | 'resident_alien' | 'nonresident_alien'
          residency_nights_with_taxpayer: number | null
          full_time_student_months: number | null
          is_permanently_and_totally_disabled: boolean | null
          total_support_cents: number | null
          support_provided_by_taxpayer_cents: number | null
          support_provided_by_member_cents: number | null
          filed_joint_return: boolean | null
          joint_return_only_for_refund: boolean | null
          has_valid_taxpayer_identification: boolean | null
          has_valid_social_security_number: boolean | null
          relationship_valid_under_local_law: boolean | null
          is_qualifying_child_of_another_taxpayer: boolean | null
          is_designated_claimant_under_multiple_support_agreement: boolean | null
          sort_order: number
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['household_members']['Row'],
          | 'id'
          | 'middle_name'
          | 'suffix'
          | 'date_of_birth'
          | 'tax_citizenship_status'
          | 'tax_is_blind'
          | 'date_of_death'
          | 'was_alive_at_tax_year_end'
          | 'qualifying_child_residency_exception'
          | 'qualifying_child_placement_type'
          | 'qualifying_child_placement_date'
          | 'residency_nights_since_placement'
          | 'qualifying_child_required_hospital_stay'
          | 'qualifying_child_hospital_first_night'
          | 'qualifying_child_first_night_home_after_hospital'
          | 'qualifying_child_hospital_nights_with_taxpayer'
          | 'qualifying_child_would_have_resided_but_for_hospitalization'
          | 'qualifying_child_temporary_absence_periods'
          | 'qualifying_child_kidnapping_facts'
          | 'qualifying_child_tiebreaker_nights_with_taxpayer'
          | 'qualifying_child_other_claimants_inventory_complete'
          | 'qualifying_child_other_claimants'
          | 'qualifying_child_section152e_facts'
          | 'is_taxpayer_biological_or_adoptive_parent'
          | 'is_spouse_biological_or_adoptive_parent'
          | 'ssn_last4'
          | 'is_dependent'
          | 'is_qualifying_child'
          | 'is_qualifying_relative'
          | 'is_disabled'
          | 'is_blind'
          | 'is_student'
          | 'months_lived_in_home'
          | 'gross_income_cents'
          | 'lives_with_taxpayer'
          | 'citizenship'
          | 'residency_nights_with_taxpayer'
          | 'full_time_student_months'
          | 'is_permanently_and_totally_disabled'
          | 'total_support_cents'
          | 'support_provided_by_taxpayer_cents'
          | 'support_provided_by_member_cents'
          | 'filed_joint_return'
          | 'joint_return_only_for_refund'
          | 'has_valid_taxpayer_identification'
          | 'has_valid_social_security_number'
          | 'relationship_valid_under_local_law'
          | 'is_qualifying_child_of_another_taxpayer'
          | 'is_designated_claimant_under_multiple_support_agreement'
          | 'sort_order'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['household_members']['Insert']>
        Relationships: []
      }
      tax_w2_records: {
        Row: {
          id: string
          tax_profile_id: string
          income_source_id: string
          employer_id: string
          employer_name: string | null
          employer_ein: string | null
          employment_relationship_id: string
          recipient: 'primary' | 'spouse'
          reporting_status: 'original' | 'corrected_replacement'
          corrects_w2_id: string | null
          box1_federal_taxable_wages_cents: number
          box2_federal_income_tax_withheld_cents: number
          box3_social_security_wages_cents: number
          box4_social_security_tax_withheld_cents: number
          box5_medicare_wages_cents: number
          box6_medicare_tax_withheld_cents: number
          box7_social_security_tips_cents: number
          box8_allocated_tips_cents: number | null
          box12_code_tp_tips_cents: number | null
          box14b_tipped_occupation_codes: Json | null
          box14_rrta_compensation_cents: number | null
          box14_additional_medicare_tax_withheld_cents: number | null
          compensation_lines: Json
          supplemental_withholding_method: 'aggregate' | 'flat_rate' | 'other' | null
          data_source: 'user_entered' | 'document_extracted' | 'estimated' | 'imported'
          source_document_reference: string | null
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_w2_records']['Row'],
          | 'id'
          | 'employer_name'
          | 'employer_ein'
          | 'corrects_w2_id'
          | 'box1_federal_taxable_wages_cents'
          | 'box2_federal_income_tax_withheld_cents'
          | 'box3_social_security_wages_cents'
          | 'box4_social_security_tax_withheld_cents'
          | 'box5_medicare_wages_cents'
          | 'box6_medicare_tax_withheld_cents'
          | 'box7_social_security_tips_cents'
          | 'box8_allocated_tips_cents'
          | 'box12_code_tp_tips_cents'
          | 'box14b_tipped_occupation_codes'
          | 'box14_rrta_compensation_cents'
          | 'box14_additional_medicare_tax_withheld_cents'
          | 'compensation_lines'
          | 'supplemental_withholding_method'
          | 'data_source'
          | 'source_document_reference'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_w2_records']['Insert']>
        Relationships: []
      }
      tax_form_4137_recipient_facts: {
        Row: {
          id: string
          tax_profile_id: string
          tax_year: number
          recipient: 'primary' | 'spouse'
          rrta_compensation_cents: number
          employers: Json
          data_source: 'user_entered' | 'document_extracted' | 'estimated' | 'imported'
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_form_4137_recipient_facts']['Row'],
          'id' | 'tax_year' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_form_4137_recipient_facts']['Insert']>
        Relationships: []
      }
      tax_form_8919_recipient_facts: {
        Row: {
          id: string
          tax_profile_id: string
          tax_year: number
          recipient: 'primary' | 'spouse'
          filing_status: 'filed' | 'not_filed'
          employers: Json
          data_source: 'user_entered' | 'document_extracted' | 'estimated' | 'imported'
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_form_8919_recipient_facts']['Row'],
          'id' | 'tax_year' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_form_8919_recipient_facts']['Insert']>
        Relationships: []
      }
      tax_phase2_schedule1a_magi_facts: {
        Row: {
          id: string
          tax_profile_id: string
          tax_year: number
          puerto_rico_excluded_income_cents: number | null
          form2555_line45_cents: number | null
          form2555_line50_cents: number | null
          form4563_line15_cents: number | null
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase2_schedule1a_magi_facts']['Row'],
          'id' | 'tax_year' | 'puerto_rico_excluded_income_cents' | 'form2555_line45_cents'
          | 'form2555_line50_cents' | 'form4563_line15_cents' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase2_schedule1a_magi_facts']['Insert']>
        Relationships: []
      }
      tax_phase2_schedule1a_2026_magi_facts: {
        Row: {
          id: string
          tax_profile_id: string
          tax_year: number
          puerto_rico_excluded_income_cents: number | null
          form2555_line45_cents: number | null
          form2555_line50_cents: number | null
          form4563_line15_cents: number | null
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase2_schedule1a_2026_magi_facts']['Row'],
          'id' | 'tax_year' | 'puerto_rico_excluded_income_cents' | 'form2555_line45_cents'
          | 'form2555_line50_cents' | 'form4563_line15_cents' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase2_schedule1a_2026_magi_facts']['Insert']>
        Relationships: []
      }
      tax_phase2_schedule1a_magi_independent_reviews: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          source_record_table: 'tax_phase2_schedule1a_magi_facts' | 'tax_phase2_schedule1a_2026_magi_facts'
          source_record_id: string
          source_artifact_id: string
          source_field: 'puerto_rico_excluded_income_cents' | 'form2555_line45_cents' | 'form2555_line50_cents' | 'form4563_line15_cents'
          reported_value_sha256: string
          observed_value_sha256: string | null
          source_document_sha256: string
          source_page: number
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: string
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase2_schedule1a_magi_independent_reviews']['Row'],
          'id' | 'review_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase2_schedule1a_magi_independent_reviews']['Insert']>
        Relationships: []
      }
      tax_phase2_schedule1a_business_tip_independent_reviews: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          source_record_table: 'tax_businesses' | 'tax_1099_forms'
          source_record_id: string
          source_artifact_id: string
          recipient: 'primary' | 'spouse'
          source_field: string
          reported_value_sha256: string
          observed_value_sha256: string | null
          source_document_sha256: string
          source_page: number
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase2_schedule1a_business_tip_independent_reviews']['Row'],
          'id' | 'review_sequence' | 'observed_value_sha256' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase2_schedule1a_business_tip_independent_reviews']['Insert']>
        Relationships: []
      }
      tax_phase2_schedule1a_business_tip_eligibility_adjudications: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          business_id: string
          inventory_attestation_id: string
          source_artifact_id: string
          recipient: 'primary' | 'spouse'
          business_tip_fact_sha256: string
          inventory_sha256: string
          source_document_sha256: string
          source_page: number
          occupation_code: string | null
          criteria: Json
          net_income_limit_cents: number | null
          adjudication_status: 'eligible_candidate' | 'ineligible' | 'needs_review' | 'draft_only'
          rule_package_version: '2025-section224-business-tip-review-v1' | '2026-draft-section224-business-tip-review-v1'
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase2_schedule1a_business_tip_eligibility_adjudications']['Row'],
          'id' | 'review_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase2_schedule1a_business_tip_eligibility_adjudications']['Insert']>
        Relationships: []
      }
      tax_phase2_schedule1a_business_tip_inventory_attestations: {
        Row: {
          id: string
          inventory_sequence: number
          tax_profile_id: string
          tax_year: number
          activity_inventory: Json
          inventory_sha256: string
          source_document_id: string
          source_document_sha256: string
          attests_complete_inventory: boolean
          created_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase2_schedule1a_business_tip_inventory_attestations']['Row'],
          'id' | 'inventory_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase2_schedule1a_business_tip_inventory_attestations']['Insert']>
        Relationships: []
      }
      tax_phase2_schedule1a_business_tip_inventory_reviews: {
        Row: {
          id: string
          review_sequence: number
          inventory_attestation_id: string
          tax_profile_id: string
          tax_year: number
          inventory_sha256: string
          observed_inventory_sha256: string | null
          source_document_sha256: string
          source_page_start: number
          source_page_end: number
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase2_schedule1a_business_tip_inventory_reviews']['Row'],
          'id' | 'review_sequence' | 'observed_inventory_sha256' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase2_schedule1a_business_tip_inventory_reviews']['Insert']>
        Relationships: []
      }
      tax_phase3_schedule_f_reported_facts: {
        Row: {
          id: string
          statement_sequence: number
          tax_profile_id: string
          tax_year: number
          farm_activity_id: string
          source_document_id: string
          source_document_sha256: string
          source_page_start: number
          source_page_end: number
          inventory_attestation_id: string | null
          inventory_sha256: string | null
          reported_facts: Json
          reported_facts_sha256: string
          created_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase3_schedule_f_reported_facts']['Row'],
          'id' | 'statement_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase3_schedule_f_reported_facts']['Insert']>
        Relationships: []
      }
      tax_phase3_schedule_f_independent_reviews: {
        Row: {
          id: string
          review_sequence: number
          schedule_f_statement_id: string
          tax_profile_id: string
          tax_year: number
          farm_activity_id: string
          reported_facts_sha256: string
          observed_facts_sha256: string | null
          source_document_sha256: string
          inventory_attestation_id: string | null
          inventory_sha256: string | null
          source_page_start: number
          source_page_end: number
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase3_schedule_f_independent_reviews']['Row'],
          'id' | 'review_sequence' | 'observed_facts_sha256' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase3_schedule_f_independent_reviews']['Insert']>
        Relationships: []
      }
      tax_phase3_farm_k1_inventory_statements: {
        Row: {
          id: string
          statement_sequence: number
          tax_profile_id: string
          tax_year: number
          inventory_facts: Json
          inventory_facts_sha256: string
          coverage_document_sha256: string
          created_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase3_farm_k1_inventory_statements']['Row'],
          'id' | 'statement_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase3_farm_k1_inventory_statements']['Insert']>
        Relationships: []
      }
      tax_phase3_farm_k1_inventory_reviews: {
        Row: {
          id: string
          review_sequence: number
          inventory_statement_id: string
          tax_profile_id: string
          tax_year: number
          inventory_facts_sha256: string
          observed_inventory_facts_sha256: string | null
          coverage_document_sha256: string
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase3_farm_k1_inventory_reviews']['Row'],
          'id' | 'review_sequence' | 'observed_inventory_facts_sha256' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase3_farm_k1_inventory_reviews']['Insert']>
        Relationships: []
      }
      tax_phase3_crp_payment_timing_statements: {
        Row: {
          id: string
          statement_sequence: number
          tax_profile_id: string
          tax_year: number
          payment_facts: Json
          payment_facts_sha256: string
          coverage_document_sha256: string
          created_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase3_crp_payment_timing_statements']['Row'],
          'id' | 'statement_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase3_crp_payment_timing_statements']['Insert']>
        Relationships: []
      }
      tax_phase3_crp_payment_timing_reviews: {
        Row: {
          id: string
          review_sequence: number
          payment_timing_statement_id: string
          tax_profile_id: string
          tax_year: number
          payment_facts_sha256: string
          observed_payment_facts_sha256: string | null
          coverage_document_sha256: string
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase3_crp_payment_timing_reviews']['Row'],
          'id' | 'review_sequence' | 'observed_payment_facts_sha256' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase3_crp_payment_timing_reviews']['Insert']>
        Relationships: []
      }
      tax_phase3_schedule_se_reported_facts: {
        Row: {
          id: string
          statement_sequence: number
          tax_profile_id: string
          tax_year: number
          recipient: 'primary' | 'spouse' | 'unresolved'
          source_document_id: string
          source_document_sha256: string
          source_page_start: number
          source_page_end: number
          reported_facts: Json
          reported_facts_sha256: string
          created_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase3_schedule_se_reported_facts']['Row'],
          'id' | 'statement_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase3_schedule_se_reported_facts']['Insert']>
        Relationships: []
      }
      tax_phase3_schedule_se_independent_reviews: {
        Row: {
          id: string
          review_sequence: number
          schedule_se_statement_id: string
          tax_profile_id: string
          tax_year: number
          recipient: 'primary' | 'spouse' | 'unresolved'
          reported_facts_sha256: string
          observed_facts_sha256: string | null
          source_document_sha256: string
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase3_schedule_se_independent_reviews']['Row'],
          'id' | 'review_sequence' | 'observed_facts_sha256' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase3_schedule_se_independent_reviews']['Insert']>
        Relationships: []
      }
      tax_phase3_schedule_se_optional_method_history: {
        Row: {
          id: string
          statement_sequence: number
          tax_profile_id: string
          tax_year: number
          history_tax_year: number
          recipient: 'primary' | 'spouse' | 'unresolved'
          source_document_id: string
          source_document_sha256: string
          source_page_start: number
          source_page_end: number
          reported_facts: Json
          reported_facts_sha256: string
          created_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase3_schedule_se_optional_method_history']['Row'],
          'id' | 'statement_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase3_schedule_se_optional_method_history']['Insert']>
        Relationships: []
      }
      tax_phase3_schedule_se_history_form_authorities: {
        Row: {
          tax_year: number
          authority_id: string
          form_url: string
          form_sha256: string
          source_state: 'final'
          form_section_layout: 'short_and_long' | 'single_long'
          locator: string
          retrieved_at: string
        }
        Insert: Database['public']['Tables']['tax_phase3_schedule_se_history_form_authorities']['Row']
        Update: Partial<Database['public']['Tables']['tax_phase3_schedule_se_history_form_authorities']['Insert']>
        Relationships: []
      }
      tax_phase3_schedule_se_optional_method_history_reviews: {
        Row: {
          id: string
          review_sequence: number
          history_statement_id: string
          tax_profile_id: string
          tax_year: number
          history_tax_year: number
          recipient: 'primary' | 'spouse' | 'unresolved'
          reported_facts_sha256: string
          observed_facts_sha256: string | null
          source_document_sha256: string
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase3_schedule_se_optional_method_history_reviews']['Row'],
          'id' | 'review_sequence' | 'observed_facts_sha256' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase3_schedule_se_optional_method_history_reviews']['Insert']>
        Relationships: []
      }
      tax_phase3_schedule1_part_i_reported_facts: {
        Row: {
          id: string
          statement_sequence: number
          tax_profile_id: string
          tax_year: number
          recipient: 'primary' | 'spouse' | 'unresolved'
          source_document_id: string
          source_document_sha256: string
          source_page_start: number
          source_page_end: number
          reported_facts: Json
          reported_facts_sha256: string
          created_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase3_schedule1_part_i_reported_facts']['Row'],
          'id' | 'statement_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase3_schedule1_part_i_reported_facts']['Insert']>
        Relationships: []
      }
      tax_phase3_schedule1_part_i_independent_reviews: {
        Row: {
          id: string
          review_sequence: number
          schedule1_statement_id: string
          tax_profile_id: string
          tax_year: number
          recipient: 'primary' | 'spouse' | 'unresolved'
          reported_facts_sha256: string
          observed_facts_sha256: string | null
          source_document_sha256: string
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase3_schedule1_part_i_independent_reviews']['Row'],
          'id' | 'review_sequence' | 'observed_facts_sha256' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase3_schedule1_part_i_independent_reviews']['Insert']>
        Relationships: []
      }
      tax_phase2_form4137_qualified_tip_independent_reviews: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          recipient_fact_id: string
          source_artifact_id: string
          recipient: 'primary' | 'spouse'
          employer_id: string
          reported_value_sha256: string
          observed_value_sha256: string | null
          source_document_sha256: string
          source_page: number
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: string
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase2_form4137_qualified_tip_independent_reviews']['Row'],
          'id' | 'review_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase2_form4137_qualified_tip_independent_reviews']['Insert']>
        Relationships: []
      }
      tax_phase2_form4137_tip_eligibility_adjudications: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          recipient_fact_id: string
          source_artifact_id: string
          recipient: 'primary' | 'spouse'
          employer_id: string
          tip_fact_sha256: string
          source_document_sha256: string
          source_page: number
          occupation_code: string | null
          criteria: Json
          adjudication_status: 'eligible_candidate' | 'ineligible' | 'needs_review'
          rule_package_version: '2025-section224-final-v1' | '2026-section224-draft-v1'
          reviewer_role: string
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase2_form4137_tip_eligibility_adjudications']['Row'],
          'id' | 'review_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase2_form4137_tip_eligibility_adjudications']['Insert']>
        Relationships: []
      }
      tax_phase2_form4137_employer_identity_reviews: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          recipient_fact_id: string
          w2_record_id: string
          form4137_source_artifact_id: string
          w2_source_artifact_id: string
          recipient: 'primary' | 'spouse'
          employer_id: string
          reported_w2_ein_sha256: string
          observed_w2_ein_sha256: string | null
          observed_form4137_ein_sha256: string | null
          form4137_source_document_sha256: string
          w2_source_document_sha256: string
          form4137_source_page: number
          w2_source_page: number
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: string
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase2_form4137_employer_identity_reviews']['Row'],
          'id' | 'review_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase2_form4137_employer_identity_reviews']['Insert']>
        Relationships: []
      }
      tax_phase2_form4137_line1c_independent_reviews: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          recipient_fact_id: string
          source_artifact_id: string
          recipient: 'primary' | 'spouse'
          employer_id: string
          reported_value_sha256: string
          observed_value_sha256: string | null
          source_document_sha256: string
          source_page: number
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: string
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase2_form4137_line1c_independent_reviews']['Row'],
          'id' | 'review_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase2_form4137_line1c_independent_reviews']['Insert']>
        Relationships: []
      }
      tax_federal_credit_claim_inventory: {
        Row: {
          id: string
          claim_key: string
          supersedes_id: string | null
          tax_profile_id: string
          tax_year: number
          credit_family: 'dependent_credits' | 'earned_income_credit' | 'dependent_care' | 'education' | 'savers' | 'premium_tax_credit' | 'energy' | 'other'
          reported_facts: Json
          source_document_reference: string | null
          fact_status: 'reported_needs_review'
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_federal_credit_claim_inventory']['Row'],
          'id' | 'supersedes_id' | 'source_document_reference' | 'fact_status' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_federal_credit_claim_inventory']['Insert']>
        Relationships: []
      }
      tax_medical_expenses: {
        Row: {
          id: string
          tax_profile_id: string
          recipient: 'primary' | 'spouse' | 'dependent'
          tax_year: number
          qualified_expenses_cents: number
          reimbursements_cents: number
          amount_already_deducted_or_excluded_cents: number
          is_qualified_expense: boolean
          recipient_eligibility_verified: boolean
          payment_and_reimbursement_timing_verified: boolean
          description: string | null
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_medical_expenses']['Row'],
          'id' | 'description' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_medical_expenses']['Insert']>
        Relationships: []
      }
      tax_salt_facts: {
        Row: {
          id: string
          tax_profile_id: string
          tax_year: number
          state_income_tax_cents: number
          local_income_tax_cents: number
          real_property_tax_cents: number
          personal_property_tax_cents: number
          itemized_eligibility_verified: boolean
          using_sales_tax_election: boolean
          state_and_local_sales_tax_cents: number
          modified_adjusted_gross_income_cents: number | null
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_salt_facts']['Row'],
          'id' | 'modified_adjusted_gross_income_cents' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_salt_facts']['Insert']>
        Relationships: []
      }
      tax_mortgage_interest: {
        Row: {
          id: string
          tax_profile_id: string
          tax_year: number
          debt_outstanding_average_cents: number
          annual_interest_paid_cents: number
          debt_classification:
            | 'acquisition_post_tcja'
            | 'acquisition_pre_tcja'
            | 'grandfathered_requires_worksheet'
            | 'refinance_requires_worksheet'
            | 'home_equity_non_qualifying'
          is_qualified_home: boolean
          lender_name: string | null
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_mortgage_interest']['Row'],
          'id' | 'lender_name' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_mortgage_interest']['Insert']>
        Relationships: []
      }
      tax_charitable_contributions: {
        Row: {
          id: string
          tax_profile_id: string
          tax_year: number
          amount_cents: number
          contribution_type: 'cash' | 'ordinary_income_property' | 'capital_gain_property' | 'non_cash_other'
          recipient_type: 'qualified_50pct_org' | 'qualified_30pct_org' | 'non_qualifying'
          recipient_name: string | null
          has_written_acknowledgment: boolean
          has_required_substantiation: boolean
          non_cash_valuation_and_condition_verified: boolean
          recipient_eligibility_verified: boolean
          contribution_timing_verified: boolean
          reported_prior_year_carryover_cents: number
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_charitable_contributions']['Row'],
          'id' | 'recipient_name' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_charitable_contributions']['Insert']>
        Relationships: []
      }
      tax_casualty_losses: {
        Row: {
          id: string
          tax_profile_id: string
          tax_year: number
          gross_loss_cents: number
          insurance_reimbursement_cents: number
          loss_computation_verified: boolean
          reimbursement_recovery_facts_verified: boolean
          is_federally_declared_disaster_area: boolean
          is_state_declared_disaster_area: boolean
          is_qualified_disaster: boolean
          disaster_declaration_number: string | null
          event_description: string | null
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_casualty_losses']['Row'],
          'id' | 'disaster_declaration_number' | 'event_description' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_casualty_losses']['Insert']>
        Relationships: []
      }
      tax_investment_interest: {
        Row: {
          id: string
          tax_profile_id: string
          tax_year: number
          interest_paid_cents: number
          net_investment_income_cents: number
          form_4952_computation_verified: boolean
          prior_year_carryforward_cents: number
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_investment_interest']['Row'],
          'id' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_investment_interest']['Insert']>
        Relationships: []
      }
      tax_other_itemized_deductions: {
        Row: {
          id: string
          tax_profile_id: string
          tax_year: number
          amount_cents: number
          category:
            | 'unreimbursed_employee_expense'
            | 'tax_preparation_fee'
            | 'miscellaneous_2_percent'
            | 'gambling_loss_requires_winnings_worksheet'
            | 'net_qualified_disaster_loss_requires_form_4684'
            | 'income_producing_property_casualty_or_theft_loss_requires_form_4684_or_4797'
            | 'federal_estate_tax_on_income_in_respect_of_decedent'
            | 'amortizable_bond_premium'
            | 'ordinary_loss_contingent_or_inflation_indexed_debt'
            | 'claim_of_right_repayment_over_3000'
            | 'unrecovered_investment_in_pension'
            | 'impairment_related_work_expense_disabled_person'
            | 'other_unclassified'
          documentation_verified: boolean
          description: string | null
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_other_itemized_deductions']['Row'],
          'id' | 'description' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_other_itemized_deductions']['Insert']>
        Relationships: []
      }
      tax_itemized_return_facts: {
        Row: {
          id: string
          tax_profile_id: string
          tax_year: number
          noncash_form_8283_verification_status: 'not_required' | 'required_not_verified' | 'verified'
          noncash_form_8283_verification_reference: string | null
          standard_deduction_eligibility_status: 'needs_review' | 'verified'
          standard_deduction_eligibility_reference: string | null
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_itemized_return_facts']['Row'],
          | 'id'
          | 'noncash_form_8283_verification_reference'
          | 'standard_deduction_eligibility_reference'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_itemized_return_facts']['Insert']>
        Relationships: []
      }
      income_sources: {
        Row: {
          id: string
          tax_profile_id: string
          business_profile_id: string | null
          income_type:
            | 'w2' | '1099_nec' | '1099_k' | '1099_misc'
            | 'self_employment' | 'rental' | 'royalties'
            | 'dividends_ordinary' | 'dividends_qualified'
            | 'interest' | 'crypto' | 'stock_gains' | 'stock_losses'
            | 'foreign_income' | 'unemployment' | 'retirement_distribution'
            | 'social_security' | 'alimony' | 'gambling'
            | 'partnership_k1' | 's_corp_k1' | 'trust_k1'
            | 'other'
          payer_name: string | null
          amount_cents: number
          federal_tax_withheld_cents: number
          state_tax_withheld_cents: number
          currency: string
          state_code: string | null
          locality: string | null
          is_recurring: boolean
          recurring_frequency: 'weekly' | 'biweekly' | 'monthly' | 'quarterly' | 'annual' | null
          tax_year_earned: number | null
          description: string | null
          data_source: 'user_entered' | 'document_extracted' | 'estimated' | 'imported'
          confidence_score: number | null
          sort_order: number
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['income_sources']['Row'],
          | 'id'
          | 'business_profile_id'
          | 'payer_name'
          | 'amount_cents'
          | 'federal_tax_withheld_cents'
          | 'state_tax_withheld_cents'
          | 'currency'
          | 'state_code'
          | 'locality'
          | 'is_recurring'
          | 'recurring_frequency'
          | 'tax_year_earned'
          | 'description'
          | 'data_source'
          | 'confidence_score'
          | 'sort_order'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['income_sources']['Insert']>
        Relationships: []
      }
      business_profiles: {
        Row: {
          id: string
          tax_profile_id: string
          business_entity_id: string | null
          business_name: string | null
          entity_type: 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp' | 'partnership' | 'other'
          tax_classification: 'disregarded_entity' | 'partnership' | 's_corp' | 'c_corp' | 'sole_proprietorship' | 'other'
          industry: string | null
          occupation: string | null
          naics_code: string | null
          business_activity: string | null
          is_creator: boolean
          is_agency: boolean
          is_realtor: boolean
          is_trucker: boolean
          is_farmer: boolean
          is_fisherman: boolean
          is_airbnb_host: boolean
          ein_last4: string | null
          state_of_formation: string | null
          start_date: string | null
          end_date: string | null
          uses_home_office: boolean
          home_office_sqft: number | null
          home_total_sqft: number | null
          accounting_method: 'cash' | 'accrual' | 'other'
          has_employees: boolean
          has_1099_contractors: boolean
          sort_order: number
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['business_profiles']['Row'],
          | 'id'
          | 'business_entity_id'
          | 'business_name'
          | 'entity_type'
          | 'tax_classification'
          | 'industry'
          | 'occupation'
          | 'naics_code'
          | 'business_activity'
          | 'is_creator'
          | 'is_agency'
          | 'is_realtor'
          | 'is_trucker'
          | 'is_farmer'
          | 'is_fisherman'
          | 'is_airbnb_host'
          | 'ein_last4'
          | 'state_of_formation'
          | 'start_date'
          | 'end_date'
          | 'uses_home_office'
          | 'home_office_sqft'
          | 'home_total_sqft'
          | 'accounting_method'
          | 'has_employees'
          | 'has_1099_contractors'
          | 'sort_order'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['business_profiles']['Insert']>
        Relationships: []
      }
      asset_records: {
        Row: {
          id: string
          tax_profile_id: string
          asset_type: 'primary_home' | 'second_home' | 'rental_property' | 'vehicle' | 'equipment' | 'land' | 'other'
          description: string
          acquisition_date: string | null
          acquisition_cost_cents: number | null
          current_value_cents: number | null
          address_line1: string | null
          address_line2: string | null
          city: string | null
          state_code: string | null
          zip_code: string | null
          vehicle_year: number | null
          vehicle_make: string | null
          vehicle_model: string | null
          business_use_percentage: number | null
          total_miles_driven: number | null
          business_miles_driven: number | null
          is_depreciable: boolean
          depreciation_method: 'straight_line' | 'macrs' | 'section_179' | 'bonus' | 'none' | null
          useful_life_years: number | null
          accumulated_depreciation_cents: number | null
          sort_order: number
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['asset_records']['Row'],
          | 'id'
          | 'acquisition_date'
          | 'acquisition_cost_cents'
          | 'current_value_cents'
          | 'address_line1'
          | 'address_line2'
          | 'city'
          | 'state_code'
          | 'zip_code'
          | 'vehicle_year'
          | 'vehicle_make'
          | 'vehicle_model'
          | 'business_use_percentage'
          | 'total_miles_driven'
          | 'business_miles_driven'
          | 'is_depreciable'
          | 'depreciation_method'
          | 'useful_life_years'
          | 'accumulated_depreciation_cents'
          | 'sort_order'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['asset_records']['Insert']>
        Relationships: []
      }
      investment_accounts: {
        Row: {
          id: string
          tax_profile_id: string
          account_type:
            | 'brokerage' | 'crypto_wallet' | 'crypto_exchange'
            | 'mutual_fund' | 'bond' | 'options'
            | 'traditional_ira' | 'roth_ira' | 'sep_ira'
            | 'solo_401k' | 'employer_401k' | 'simple_ira'
            | '403b' | '457b' | 'hsa' | 'esa'
            | 'other'
          institution_name: string | null
          account_nickname: string | null
          account_last4: string | null
          balance_cents: number | null
          cost_basis_cents: number | null
          annual_contribution_cents: number
          employer_match_cents: number
          catch_up_contribution_cents: number
          contribution_type: 'employee' | 'employer' | 'owner' | 'rollover' | 'other' | null
          distribution_amount_cents: number
          is_early_distribution: boolean
          is_roth_conversion: boolean
          realized_gains_cents: number
          realized_losses_cents: number
          has_wash_sales: boolean
          currency: string
          sort_order: number
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['investment_accounts']['Row'],
          | 'id'
          | 'institution_name'
          | 'account_nickname'
          | 'account_last4'
          | 'balance_cents'
          | 'cost_basis_cents'
          | 'annual_contribution_cents'
          | 'employer_match_cents'
          | 'catch_up_contribution_cents'
          | 'contribution_type'
          | 'distribution_amount_cents'
          | 'is_early_distribution'
          | 'is_roth_conversion'
          | 'realized_gains_cents'
          | 'realized_losses_cents'
          | 'has_wash_sales'
          | 'currency'
          | 'sort_order'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['investment_accounts']['Insert']>
        Relationships: []
      }
      rental_properties: {
        Row: {
          id: string
          tax_profile_id: string
          asset_record_id: string | null
          property_type: 'residential' | 'commercial' | 'vacation' | 'airbnb' | 'other'
          address_line1: string | null
          address_line2: string | null
          city: string | null
          state_code: string | null
          zip_code: string | null
          gross_rental_income_cents: number
          mortgage_interest_cents: number
          property_tax_cents: number
          insurance_cents: number
          repairs_maintenance_cents: number
          hoa_fees_cents: number
          management_fees_cents: number
          utilities_cents: number
          other_expenses_cents: number
          acquisition_date: string | null
          acquisition_cost_cents: number | null
          land_value_cents: number | null
          depreciation_start_date: string | null
          accumulated_depreciation_cents: number
          personal_use_days: number
          rental_days: number
          is_active: boolean
          sort_order: number
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['rental_properties']['Row'],
          | 'id'
          | 'asset_record_id'
          | 'property_type'
          | 'address_line1'
          | 'address_line2'
          | 'city'
          | 'state_code'
          | 'zip_code'
          | 'gross_rental_income_cents'
          | 'mortgage_interest_cents'
          | 'property_tax_cents'
          | 'insurance_cents'
          | 'repairs_maintenance_cents'
          | 'hoa_fees_cents'
          | 'management_fees_cents'
          | 'utilities_cents'
          | 'other_expenses_cents'
          | 'acquisition_date'
          | 'acquisition_cost_cents'
          | 'land_value_cents'
          | 'depreciation_start_date'
          | 'accumulated_depreciation_cents'
          | 'personal_use_days'
          | 'rental_days'
          | 'is_active'
          | 'sort_order'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['rental_properties']['Insert']>
        Relationships: []
      }
      state_residency_periods: {
        Row: {
          id: string
          tax_profile_id: string
          state_code: string
          locality: string | null
          residency_type: 'resident' | 'part_year_resident' | 'nonresident'
          start_date: string
          end_date: string | null
          is_domicile: boolean
          is_primary: boolean
          worked_in_state: boolean
          income_earned_in_state_cents: number | null
          has_local_income_tax: boolean
          local_tax_jurisdiction: string | null
          has_reciprocity_agreement: boolean
          reciprocity_with_state: string | null
          allocation_percent: number
          sort_order: number
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['state_residency_periods']['Row'],
          | 'id'
          | 'locality'
          | 'end_date'
          | 'is_domicile'
          | 'is_primary'
          | 'worked_in_state'
          | 'income_earned_in_state_cents'
          | 'has_local_income_tax'
          | 'local_tax_jurisdiction'
          | 'has_reciprocity_agreement'
          | 'reciprocity_with_state'
          | 'allocation_percent'
          | 'sort_order'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['state_residency_periods']['Insert']>
        Relationships: []
      }
      deduction_preferences: {
        Row: {
          id: string
          tax_profile_id: string
          deduction_method_preference: 'standard' | 'itemized' | 'undecided'
          mortgage_interest_cents: number
          state_local_taxes_cents: number
          property_taxes_cents: number
          charitable_cash_cents: number
          charitable_noncash_cents: number
          medical_expenses_cents: number
          student_loan_interest_cents: number
          educator_expenses_cents: number
          home_office_deduction_cents: number
          vehicle_deduction_cents: number
          travel_deduction_cents: number
          equipment_deduction_cents: number
          other_business_deduction_cents: number
          expense_categories: string[]
          has_hsa: boolean
          hsa_contribution_cents: number
          has_fsa: boolean
          fsa_contribution_cents: number
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['deduction_preferences']['Row'],
          | 'id'
          | 'deduction_method_preference'
          | 'mortgage_interest_cents'
          | 'state_local_taxes_cents'
          | 'property_taxes_cents'
          | 'charitable_cash_cents'
          | 'charitable_noncash_cents'
          | 'medical_expenses_cents'
          | 'student_loan_interest_cents'
          | 'educator_expenses_cents'
          | 'home_office_deduction_cents'
          | 'vehicle_deduction_cents'
          | 'travel_deduction_cents'
          | 'equipment_deduction_cents'
          | 'other_business_deduction_cents'
          | 'expense_categories'
          | 'has_hsa'
          | 'hsa_contribution_cents'
          | 'has_fsa'
          | 'fsa_contribution_cents'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['deduction_preferences']['Insert']>
        Relationships: []
      }
      special_tax_situations: {
        Row: {
          id: string
          tax_profile_id: string
          has_foreign_accounts: boolean
          foreign_account_max_value_cents: number | null
          has_fbar_requirement: boolean
          has_fatca_requirement: boolean
          foreign_country_codes: string[]
          is_clergy: boolean
          is_military: boolean
          is_active_duty: boolean
          military_combat_zone: boolean
          is_educator: boolean
          is_first_responder: boolean
          had_health_coverage_gap: boolean
          received_advance_ptc: boolean
          had_student_loans: boolean
          had_education_expenses: boolean
          adopted_child: boolean
          received_eip: boolean
          is_amt_likely: boolean
          exercised_iso: boolean
          has_net_operating_loss: boolean
          nol_carryforward_cents: number | null
          has_estimated_tax_penalty_risk: boolean
          has_hobby_income: boolean
          has_gambling_income: boolean
          has_alimony: boolean
          alimony_paid_cents: number
          alimony_received_cents: number
          divorce_date_before_2019: boolean
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['special_tax_situations']['Row'],
          | 'id'
          | 'has_foreign_accounts'
          | 'foreign_account_max_value_cents'
          | 'has_fbar_requirement'
          | 'has_fatca_requirement'
          | 'foreign_country_codes'
          | 'is_clergy'
          | 'is_military'
          | 'is_active_duty'
          | 'military_combat_zone'
          | 'is_educator'
          | 'is_first_responder'
          | 'had_health_coverage_gap'
          | 'received_advance_ptc'
          | 'had_student_loans'
          | 'had_education_expenses'
          | 'adopted_child'
          | 'received_eip'
          | 'is_amt_likely'
          | 'exercised_iso'
          | 'has_net_operating_loss'
          | 'nol_carryforward_cents'
          | 'has_estimated_tax_penalty_risk'
          | 'has_hobby_income'
          | 'has_gambling_income'
          | 'has_alimony'
          | 'alimony_paid_cents'
          | 'alimony_received_cents'
          | 'divorce_date_before_2019'
          | 'metadata'
          | 'created_at'
          | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['special_tax_situations']['Insert']>
        Relationships: []
      }
      profile_versions: {
        Row: {
          id: string
          tax_profile_id: string
          version_number: number
          snapshot: Json
          change_summary: string | null
          created_by: string | null
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['profile_versions']['Row'],
          | 'id'
          | 'version_number'
          | 'change_summary'
          | 'created_by'
          | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['profile_versions']['Insert']>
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
          login_time: string
          last_activity: string
          browser: string | null
          device: string | null
          ip_address: string | null
          completed: boolean
          duration_seconds: number | null
          resume_token: string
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
          | 'login_time'
          | 'last_activity'
          | 'browser'
          | 'device'
          | 'ip_address'
          | 'completed'
          | 'duration_seconds'
          | 'resume_token'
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
      tax_return_source_artifacts: {
        Row: {
          id: string
          tax_profile_id: string
          tax_year: number
          document_id: string
          source_record_table:
            | 'personal_profiles'
            | 'filing_profiles'
            | 'household_members'
            | 'income_sources'
            | 'business_profiles'
            | 'asset_records'
            | 'investment_accounts'
            | 'rental_properties'
            | 'deduction_preferences'
            | 'special_tax_situations'
            | 'tax_w2_records'
            | 'tax_businesses'
            | 'tax_1099_forms'
            | 'tax_business_receipts'
            | 'tax_business_expenses'
            | 'tax_business_vehicles'
            | 'tax_business_home_offices'
            | 'tax_business_assets'
            | 'tax_ira_contributions'
            | 'tax_hsa_contributions'
            | 'tax_student_loan_interest'
            | 'tax_self_employed_insurance'
            | 'tax_self_employed_retirement'
            | 'tax_educator_expenses'
            | 'tax_other_adjustments'
            | 'tax_medical_expenses'
            | 'tax_salt_facts'
            | 'tax_mortgage_interest'
            | 'tax_charitable_contributions'
            | 'tax_casualty_losses'
            | 'tax_investment_interest'
            | 'tax_other_itemized_deductions'
            | 'tax_itemized_return_facts'
            | 'tax_federal_credit_claim_inventory'
            | 'tax_form_8919_recipient_facts'
            | 'tax_form_4137_recipient_facts'
            | 'tax_phase2_schedule1a_magi_facts'
            | 'tax_phase2_schedule1a_2026_magi_facts'
            | 'tax_phase3_schedule_f_reported_facts'
            | 'tax_phase3_schedule_se_reported_facts'
            | 'tax_phase3_schedule1_part_i_reported_facts'
            | 'tax_phase3_schedule_se_optional_method_history'
          source_record_id: string
          source_kind: 'taxpayer_identity' | 'w2' | 'w2_qualified_tip' | '1099' | 'schedule_c' | 'adjustment' | 'itemized_deduction' | 'federal_credit' | 'form_8919' | 'form_4137_qualified_tip' | 'form_4137_employer_identity' | 'schedule1a_magi' | 'schedule1a_business_tips' | 'schedule_f' | 'schedule_se' | 'schedule1_part_i' | 'schedule_se_optional_method_history' | 'other'
          page_locator: string | null
          sha256_at_link: string
          evidence_status: 'uploaded_needs_review'
          created_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_return_source_artifacts']['Row'],
          'id' | 'page_locator' | 'evidence_status' | 'created_by' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_return_source_artifacts']['Insert']>
        Relationships: []
      }
      tax_phase3_fact_source_reviews: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          source_record_table:
            | 'tax_businesses'
            | 'tax_1099_forms'
            | 'tax_business_receipts'
            | 'tax_business_expenses'
            | 'tax_business_vehicles'
            | 'tax_business_home_offices'
            | 'tax_business_assets'
          source_record_id: string
          source_artifact_id: string
          source_field: string
          fact_value_sha256: string
          review_outcome:
            | 'taxpayer_matches_source'
            | 'taxpayer_conflicts_with_source'
            | 'taxpayer_unable_to_reconcile'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase3_fact_source_reviews']['Row'],
          'id' | 'review_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase3_fact_source_reviews']['Insert']>
        Relationships: []
      }
      tax_phase6_claim_source_reviews: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          claim_id: string
          source_artifact_id: string
          statement_record_key: string
          source_field: string
          month: number | null
          reported_value_sha256: string
          review_outcome: 'taxpayer_matches_source' | 'taxpayer_conflicts_with_source' | 'taxpayer_unable_to_reconcile'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase6_claim_source_reviews']['Row'],
          'id' | 'review_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase6_claim_source_reviews']['Insert']>
        Relationships: []
      }
      tax_phase6_claim_independent_reviews: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          claim_id: string
          source_artifact_id: string
          statement_record_key: string
          source_field: string
          month: number | null
          reported_value_sha256: string
          observed_value_sha256: string | null
          source_document_sha256: string
          source_page: number | null
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: 'tax-reviewer' | 'super-admin'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase6_claim_independent_reviews']['Row'],
          'id' | 'review_sequence' | 'observed_value_sha256' | 'source_page' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase6_claim_independent_reviews']['Insert']>
        Relationships: []
      }
      tax_phase6_ptc_reviewer_adjudications: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          source_review_digest: string
          adjudicated_facts: Json
          adjudicated_facts_sha256: string
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase6_ptc_reviewer_adjudications']['Row'],
          'id' | 'review_sequence' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase6_ptc_reviewer_adjudications']['Insert']>
        Relationships: []
      }
      tax_phase1_household_independent_reviews: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          household_member_id: string
          source_artifact_id: string
          source_field: string
          reported_value_sha256: string
          observed_value_sha256: string | null
          source_document_sha256: string
          source_page: number | null
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase1_household_independent_reviews']['Row'],
          'id' | 'review_sequence' | 'observed_value_sha256' | 'source_page' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase1_household_independent_reviews']['Insert']>
        Relationships: []
      }
      tax_phase1_kidnapping_status_reviews: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          household_member_id: string
          source_artifact_id: string
          status_kind: 'head_of_household' | 'qualifying_surviving_spouse'
          finding: 'would_have_qualified' | 'would_not_have_qualified' | 'unable_to_determine'
          kidnapping_facts_evidence_reviewed: boolean
          facts_sha256: string
          source_document_sha256: string
          source_page: number | null
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase1_kidnapping_status_reviews']['Row'],
          'id' | 'review_sequence' | 'source_page' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase1_kidnapping_status_reviews']['Insert']>
        Relationships: []
      }
      tax_phase2_w2_independent_reviews: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          w2_record_id: string
          source_artifact_id: string
          source_field:
            | 'box1_federal_taxable_wages_cents'
            | 'box2_federal_income_tax_withheld_cents'
            | 'box3_social_security_wages_cents'
            | 'box4_social_security_tax_withheld_cents'
            | 'box5_medicare_wages_cents'
            | 'box6_medicare_tax_withheld_cents'
            | 'box7_social_security_tips_cents'
            | 'box8_allocated_tips_cents'
            | 'box12_code_tp_tips_cents'
            | 'box14b_tipped_occupation_codes'
          | 'employer_name'
          | 'employer_ein'
            | 'box14_rrta_compensation_cents'
            | 'box14_additional_medicare_tax_withheld_cents'
          reported_value_sha256: string
          observed_value_sha256: string | null
          source_document_sha256: string
          source_page: number | null
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase2_w2_independent_reviews']['Row'],
          'id' | 'review_sequence' | 'observed_value_sha256' | 'source_page' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase2_w2_independent_reviews']['Insert']>
        Relationships: []
      }
      tax_phase2_w2_tip_eligibility_adjudications: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          w2_record_id: string
          source_artifact_id: string
          tip_fact_sha256: string
          reported_amount_sha256: string
          observed_amount_sha256: string | null
          source_document_sha256: string
          source_page: number
          occupation_code: string | null
          criteria: Json
          amount_review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          adjudication_status: 'eligible_candidate' | 'ineligible' | 'needs_review'
          rule_package_version: '2025-section224-final-v1' | '2026-section224-draft-v1'
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase2_w2_tip_eligibility_adjudications']['Row'],
          'id' | 'review_sequence' | 'observed_amount_sha256' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase2_w2_tip_eligibility_adjudications']['Insert']>
        Relationships: []
      }
      tax_phase2_form8919_independent_reviews: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          recipient_fact_id: string
          source_artifact_id: string
          employer_page: number
          employer_line: number
          source_field:
            | 'firm_name'
            | 'federal_identification_number'
            | 'reason_code'
            | 'irs_correspondence_date'
            | 'received_1099_misc_or_nec'
            | 'form_ss8_filed_by_return_date'
            | 'wages_without_fica_withholding_cents'
          reported_value_sha256: string
          observed_value_sha256: string | null
          source_document_sha256: string
          source_page: number | null
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase2_form8919_independent_reviews']['Row'],
          'id' | 'review_sequence' | 'observed_value_sha256' | 'source_page' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase2_form8919_independent_reviews']['Insert']>
        Relationships: []
      }
      tax_businesses: {
        Row: {
          id: string
          tax_profile_id: string
          business_name: string
          recipient: 'primary' | 'spouse' | null
          entity_type: 'sole_proprietorship' | 'single_member_llc' | 'partnership_activity' | 'statutory_employee'
          activity_type: 'freelance' | 'creator' | 'gig_economy' | 'contractor' | 'consulting' | 'retail' | 'service' | 'other'
          principal_activity_code: string | null
          accounting_method: 'cash' | 'accrual' | 'other'
          tax_year: number
          is_specified_service_trade_or_business: boolean
          uses_agricultural_or_horticultural_cooperative: boolean
          phase2_schedule1a_schedule_c_line31_net_profit_cents: number | null
          phase2_schedule1a_deductible_self_employment_tax_cents: number | null
          phase2_schedule1a_self_employed_retirement_plan_deduction_cents: number | null
          phase2_schedule1a_se_health_insurance_deduction_cents: number | null
          phase2_schedule1a_other_allocable_excluding_named_cents: number | null
          phase2_schedule1a_other_allocable_deductions_cents: number | null
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_businesses']['Row'],
          | 'id' | 'metadata' | 'phase2_schedule1a_schedule_c_line31_net_profit_cents'
          | 'phase2_schedule1a_deductible_self_employment_tax_cents'
          | 'phase2_schedule1a_self_employed_retirement_plan_deduction_cents'
          | 'phase2_schedule1a_se_health_insurance_deduction_cents'
          | 'phase2_schedule1a_other_allocable_excluding_named_cents'
          | 'phase2_schedule1a_other_allocable_deductions_cents' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_businesses']['Insert']>
        Relationships: []
      }
      tax_1099_forms: {
        Row: {
          id: string
          business_id: string
          tax_profile_id: string
          form_type: '1099_nec' | '1099_k' | '1099_misc'
          payer_name: string
          payer_tin: string | null
          recipient: 'primary' | 'spouse'
          reporting_status: 'original' | 'corrected_replacement' | 'duplicate_disputed'
          corrects_form_id: string | null
          nec_box1_nonemployee_compensation_cents: number
          nec_box4_federal_income_tax_withheld_cents: number
          k_box1a_gross_amount_cents: number
          k_box4_federal_income_tax_withheld_cents: number
          misc_box1_rents_cents: number
          misc_box2_royalties_cents: number
          misc_box3_other_income_cents: number
          misc_box4_federal_income_tax_withheld_cents: number
          payment_processor_fees_cents: number
          nominee_amount_cents: number
          phase2_schedule1a_qualified_tips_cents: number | null
          nec_box1b_qualified_tips_cents: number | null
          misc_box13a_qualified_tips_cents: number | null
          k_box1c_qualified_tips_cents: number | null
          metadata: Json
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_1099_forms']['Row'],
          | 'id' | 'payer_tin' | 'recipient' | 'reporting_status' | 'corrects_form_id'
          | 'nec_box1_nonemployee_compensation_cents' | 'nec_box4_federal_income_tax_withheld_cents'
          | 'k_box1a_gross_amount_cents' | 'k_box4_federal_income_tax_withheld_cents'
          | 'misc_box1_rents_cents' | 'misc_box2_royalties_cents' | 'misc_box3_other_income_cents'
          | 'misc_box4_federal_income_tax_withheld_cents' | 'payment_processor_fees_cents' | 'nominee_amount_cents'
          | 'phase2_schedule1a_qualified_tips_cents' | 'nec_box1b_qualified_tips_cents'
          | 'misc_box13a_qualified_tips_cents' | 'k_box1c_qualified_tips_cents'
          | 'metadata' | 'created_at' | 'updated_at'
        >
        Update: Partial<Database['public']['Tables']['tax_1099_forms']['Insert']>
        Relationships: []
      }
      tax_business_receipts: {
        Row: {
          id: string
          business_id: string
          tax_profile_id: string
          gross_sales_or_receipts_cents: number
          returns_and_allowances_cents: number
          chargebacks_cents: number
          unreported_cash_receipts_cents: number
          payment_platform_gross_cents: number
          payment_platform_fees_deducted_cents: number
          nominee_distributions_cents: number
          cost_of_goods_sold_cents: number
          other_business_income_cents: number
          cogs_workpaper_reported: boolean
          inventory_valuation_method: 'cost' | 'lower_of_cost_or_market' | 'other' | null
          other_inventory_valuation_method_explanation: string | null
          quantities_costs_or_valuations_changed: boolean | null
          quantities_costs_or_valuations_change_explanation: string | null
          inventory_accounting_method_changed: boolean | null
          beginning_inventory_cents: number | null
          prior_year_ending_inventory_cents: number | null
          prior_year_ending_inventory_not_applicable_reason: string | null
          beginning_inventory_difference_explanation: string | null
          purchases_cents: number | null
          personal_use_withdrawals_cents: number | null
          cost_of_labor_cents: number | null
          labor_includes_taxpayer_services: boolean | null
          materials_and_supplies_cents: number | null
          other_costs_cents: number | null
          ending_inventory_cents: number | null
          created_at: string
          updated_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_business_receipts']['Row'],
          | 'id'
          | 'created_at'
          | 'updated_at'
          | 'cogs_workpaper_reported'
          | 'inventory_valuation_method'
          | 'other_inventory_valuation_method_explanation'
          | 'quantities_costs_or_valuations_changed'
          | 'quantities_costs_or_valuations_change_explanation'
          | 'inventory_accounting_method_changed'
          | 'beginning_inventory_cents'
          | 'prior_year_ending_inventory_cents'
          | 'prior_year_ending_inventory_not_applicable_reason'
          | 'beginning_inventory_difference_explanation'
          | 'purchases_cents'
          | 'personal_use_withdrawals_cents'
          | 'cost_of_labor_cents'
          | 'labor_includes_taxpayer_services'
          | 'materials_and_supplies_cents'
          | 'other_costs_cents'
          | 'ending_inventory_cents'
        >
        Update: Partial<Database['public']['Tables']['tax_business_receipts']['Insert']>
        Relationships: []
      }
      tax_phase3_receipts_independent_reviews: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          receipt_record_id: string
          source_artifact_id: string
          source_field:
            | 'gross_sales_or_receipts_cents'
            | 'returns_and_allowances_cents'
            | 'chargebacks_cents'
            | 'unreported_cash_receipts_cents'
            | 'payment_platform_gross_cents'
            | 'payment_platform_fees_deducted_cents'
            | 'nominee_distributions_cents'
            | 'cost_of_goods_sold_cents'
            | 'other_business_income_cents'
            | 'inventory_valuation_method'
            | 'other_inventory_valuation_method_explanation'
            | 'quantities_costs_or_valuations_changed'
            | 'quantities_costs_or_valuations_change_explanation'
            | 'inventory_accounting_method_changed'
            | 'beginning_inventory_cents'
            | 'prior_year_ending_inventory_cents'
            | 'prior_year_ending_inventory_not_applicable_reason'
            | 'beginning_inventory_difference_explanation'
            | 'purchases_cents'
            | 'personal_use_withdrawals_cents'
            | 'cost_of_labor_cents'
            | 'labor_includes_taxpayer_services'
            | 'materials_and_supplies_cents'
            | 'other_costs_cents'
            | 'ending_inventory_cents'
          reported_value_sha256: string
          observed_value_sha256: string | null
          source_document_sha256: string
          source_page: number | null
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase3_receipts_independent_reviews']['Row'],
          'id' | 'review_sequence' | 'observed_value_sha256' | 'source_page' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase3_receipts_independent_reviews']['Insert']>
        Relationships: []
      }
      tax_phase45_independent_reviews: {
        Row: {
          id: string
          review_sequence: number
          tax_profile_id: string
          tax_year: number
          source_record_table:
            | 'tax_businesses'
            | 'tax_ira_contributions'
            | 'tax_hsa_contributions'
            | 'tax_student_loan_interest'
            | 'tax_self_employed_insurance'
            | 'tax_self_employed_retirement'
            | 'tax_educator_expenses'
            | 'tax_other_adjustments'
            | 'tax_medical_expenses'
            | 'tax_salt_facts'
            | 'tax_mortgage_interest'
            | 'tax_charitable_contributions'
            | 'tax_casualty_losses'
            | 'tax_investment_interest'
            | 'tax_other_itemized_deductions'
            | 'tax_itemized_return_facts'
          source_record_id: string
          source_artifact_id: string
          source_field: string
          reported_value_sha256: string
          observed_value_sha256: string | null
          source_document_sha256: string
          source_page: number | null
          review_outcome: 'reviewer_matches_source' | 'reviewer_conflicts_with_source' | 'reviewer_unable_to_reconcile'
          reviewer_role: 'tax-reviewer'
          reviewed_by: string
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase45_independent_reviews']['Row'],
          'id' | 'review_sequence' | 'observed_value_sha256' | 'source_page' | 'created_at'
        >
        Update: Partial<Database['public']['Tables']['tax_phase45_independent_reviews']['Insert']>
        Relationships: []
      }
      tax_phase3_fact_intake_events: {
        Row: {
          id: string
          tax_profile_id: string
          tax_year: number
          source_record_table:
            | 'tax_businesses'
            | 'tax_1099_forms'
            | 'tax_business_receipts'
            | 'tax_business_expenses'
            | 'tax_business_vehicles'
            | 'tax_business_home_offices'
            | 'tax_business_assets'
          source_record_id: string
          supersedes_source_record_table:
            | 'tax_businesses'
            | 'tax_business_receipts'
            | 'tax_business_expenses'
            | 'tax_business_vehicles'
            | 'tax_business_home_offices'
            | 'tax_business_assets'
            | null
          supersedes_source_record_id: string | null
          submitted_by: string
          fact_status: 'reported_needs_review'
          created_at: string
        }
        Insert: InsertWithDefaults<
          Database['public']['Tables']['tax_phase3_fact_intake_events']['Row'],
          | 'id'
          | 'fact_status'
          | 'created_at'
          | 'supersedes_source_record_table'
          | 'supersedes_source_record_id'
        >
        Update: Partial<Database['public']['Tables']['tax_phase3_fact_intake_events']['Insert']>
        Relationships: []
      }
    }
    Views: Record<string, never>
    Functions: {
      save_onboarding_checkpoint: {
        Args: {
          p_step: string
          p_completed_steps: string[]
          p_completion_percentage: number
          p_draft_data: Json
          p_profile_patch: Json
          p_event_type:
            | 'STEP_STARTED'
            | 'STEP_COMPLETED'
            | 'STEP_SKIPPED'
            | 'FIELD_UPDATED'
            | 'ONBOARDING_RESUMED'
            | 'ONBOARDING_FINISHED'
            | 'AUTO_SAVE'
            | 'VALIDATION_FAILED'
            | 'STATE_TRANSITION_BLOCKED'
            | 'ERROR'
          p_event_metadata: Json
          p_session_id?: string | null
          p_is_completed?: boolean
        }
        Returns: Json
      }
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
      insert_reported_phase3_fact: {
        Args: {
          p_source_record_table:
            | 'tax_businesses'
            | 'tax_1099_forms'
            | 'tax_business_receipts'
            | 'tax_business_expenses'
            | 'tax_business_vehicles'
            | 'tax_business_home_offices'
            | 'tax_business_assets'
          p_tax_profile_id: string
          p_tax_year: number
          p_submitted_by: string
          p_fact: Json
        }
        Returns: string
      }
      insert_reported_phase3_receipt_fact: {
        Args: {
          p_tax_profile_id: string
          p_tax_year: number
          p_submitted_by: string
          p_supersedes_source_record_id: string | null
          p_fact: Json
        }
        Returns: string
      }
      insert_amended_reported_phase3_fact: {
        Args: {
          p_source_record_table:
            | 'tax_businesses'
            | 'tax_business_receipts'
            | 'tax_business_expenses'
            | 'tax_business_vehicles'
            | 'tax_business_home_offices'
            | 'tax_business_assets'
          p_tax_profile_id: string
          p_tax_year: number
          p_submitted_by: string
          p_supersedes_source_record_id: string
          p_fact: Json
        }
        Returns: string
      }
      save_planning_scenario_draft: {
        Args: {
          p_tax_profile_id: string
          p_input: Json
        }
        Returns: {
          id: string
          updated_at: string
        }[]
      }
      save_tax_w2_record: {
        Args: {
          p_tax_profile_id: string
          p_record_id: string | null
          p_employer_id: string
          p_employment_relationship_id: string
          p_recipient: 'primary' | 'spouse'
          p_reporting_status: 'original' | 'corrected_replacement'
          p_corrects_w2_id: string | null
          p_box1_federal_taxable_wages_cents: number
          p_box2_federal_income_tax_withheld_cents: number
          p_box3_social_security_wages_cents: number
          p_box4_social_security_tax_withheld_cents: number
          p_box5_medicare_wages_cents: number
          p_box6_medicare_tax_withheld_cents: number
          p_box7_social_security_tips_cents: number
          p_compensation_lines: Json
          p_supplemental_withholding_method: 'aggregate' | 'flat_rate' | 'other' | null
          p_data_source: 'user_entered' | 'document_extracted' | 'estimated' | 'imported'
          p_source_document_reference: string | null
          p_metadata?: Json
        }
        Returns: Database['public']['Tables']['tax_w2_records']['Row']
      }
      save_tax_w2_record_with_box8: {
        Args: {
          p_tax_profile_id: string
          p_record_id: string | null
          p_employer_id: string
          p_employment_relationship_id: string
          p_recipient: 'primary' | 'spouse'
          p_reporting_status: 'original' | 'corrected_replacement'
          p_corrects_w2_id: string | null
          p_box1_federal_taxable_wages_cents: number
          p_box2_federal_income_tax_withheld_cents: number
          p_box3_social_security_wages_cents: number
          p_box4_social_security_tax_withheld_cents: number
          p_box5_medicare_wages_cents: number
          p_box6_medicare_tax_withheld_cents: number
          p_box7_social_security_tips_cents: number
          p_box8_allocated_tips_cents: number | null
          p_compensation_lines: Json
          p_supplemental_withholding_method: 'aggregate' | 'flat_rate' | 'other' | null
          p_data_source: 'user_entered' | 'document_extracted' | 'estimated' | 'imported'
          p_source_document_reference: string | null
          p_metadata?: Json
        }
        Returns: Database['public']['Tables']['tax_w2_records']['Row']
      }
      save_tax_w2_record_with_box8_and_rrta: {
        Args: {
          p_tax_profile_id: string
          p_record_id: string | null
          p_employer_id: string
          p_employment_relationship_id: string
          p_recipient: string
          p_reporting_status: string
          p_corrects_w2_id: string | null
          p_box1_federal_taxable_wages_cents: number
          p_box2_federal_income_tax_withheld_cents: number
          p_box3_social_security_wages_cents: number
          p_box4_social_security_tax_withheld_cents: number
          p_box5_medicare_wages_cents: number
          p_box6_medicare_tax_withheld_cents: number
          p_box7_social_security_tips_cents: number
          p_box8_allocated_tips_cents: number | null
          p_box14_rrta_compensation_cents: number | null
          p_box14_additional_medicare_tax_withheld_cents: number | null
          p_compensation_lines: Json
          p_supplemental_withholding_method: string | null
          p_data_source: string
          p_source_document_reference: string | null
          p_metadata?: Json
        }
        Returns: Database['public']['Tables']['tax_w2_records']['Row']
      }
      save_tax_w2_record_with_2026_tip_reporting: {
        Args: {
          p_tax_profile_id: string
          p_record_id: string | null
          p_employer_id: string
          p_employment_relationship_id: string
          p_recipient: string
          p_reporting_status: string
          p_corrects_w2_id: string | null
          p_box1_federal_taxable_wages_cents: number
          p_box2_federal_income_tax_withheld_cents: number
          p_box3_social_security_wages_cents: number
          p_box4_social_security_tax_withheld_cents: number
          p_box5_medicare_wages_cents: number
          p_box6_medicare_tax_withheld_cents: number
          p_box7_social_security_tips_cents: number
          p_box8_allocated_tips_cents: number | null
          p_box14_rrta_compensation_cents: number | null
          p_box14_additional_medicare_tax_withheld_cents: number | null
          p_box12_code_tp_tips_cents: number | null
          p_box14b_tipped_occupation_codes: Json | null
          p_compensation_lines: Json
          p_supplemental_withholding_method: string | null
          p_data_source: string
          p_source_document_reference: string | null
          p_metadata?: Json
        }
        Returns: Database['public']['Tables']['tax_w2_records']['Row']
      }
      save_tax_w2_record_with_employer_identity: {
        Args: {
          p_tax_profile_id: string
          p_record_id: string | null
          p_employer_id: string
          p_employment_relationship_id: string
          p_recipient: string
          p_reporting_status: string
          p_corrects_w2_id: string | null
          p_box1_federal_taxable_wages_cents: number
          p_box2_federal_income_tax_withheld_cents: number
          p_box3_social_security_wages_cents: number
          p_box4_social_security_tax_withheld_cents: number
          p_box5_medicare_wages_cents: number
          p_box6_medicare_tax_withheld_cents: number
          p_box7_social_security_tips_cents: number
          p_box8_allocated_tips_cents: number | null
          p_box14_rrta_compensation_cents: number | null
          p_box14_additional_medicare_tax_withheld_cents: number | null
          p_box12_code_tp_tips_cents: number | null
          p_box14b_tipped_occupation_codes: Json | null
          p_compensation_lines: Json
          p_supplemental_withholding_method: string | null
          p_data_source: string
          p_source_document_reference: string | null
          p_metadata: Json
          p_employer_name: string | null
          p_employer_ein: string | null
        }
        Returns: Database['public']['Tables']['tax_w2_records']['Row']
      }
      save_tax_form_4137_recipient_facts: {
        Args: {
          p_tax_profile_id: string
          p_records: Json
        }
        Returns: Database['public']['Tables']['tax_form_4137_recipient_facts']['Row'][]
      }
      save_tax_form_8919_recipient_facts: {
        Args: {
          p_tax_profile_id: string
          p_records: Json
        }
        Returns: Database['public']['Tables']['tax_form_8919_recipient_facts']['Row'][]
      }
      can_access_business_entity: {
        Args: { entity_id: string }
        Returns: boolean
      }
      consume_admin_action_rate_limit: {
        Args: { p_actor_user_id: string; p_action: string; p_limit: number }
        Returns: undefined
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
