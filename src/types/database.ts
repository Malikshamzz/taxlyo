export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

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
          created_at: string
          updated_at: string
        }
        Insert: Omit<Database['public']['Tables']['profiles']['Row'], 'created_at' | 'updated_at'>
        Update: Partial<Database['public']['Tables']['profiles']['Insert']>
      }
      onboarding_progress: {
        Row: {
          user_id: string
          current_step: string
          metadata: Json
          completed_at: string | null
          updated_at: string
          version: number
        }
        Insert: Database['public']['Tables']['onboarding_progress']['Row']
        Update: Partial<Database['public']['Tables']['onboarding_progress']['Insert']>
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
        }
        Insert: Omit<Database['public']['Tables']['reports']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['reports']['Insert']>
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
          created_at: string
        }
        Insert: Omit<Database['public']['Tables']['audit_logs']['Row'], 'id' | 'created_at'>
        Update: Partial<Database['public']['Tables']['audit_logs']['Insert']>
      }
    }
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
    }
  }
}

export type Tables<T extends keyof Database['public']['Tables']> =
  Database['public']['Tables'][T]['Row']

export type Profile = Tables<'profiles'>
export type TaxReturn = Tables<'tax_returns'>
export type Document = Tables<'documents'>
export type Payment = Tables<'payments'>
