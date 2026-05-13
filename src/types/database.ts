/**
 * Database types — replace with Supabase generated types:
 *   npx supabase gen types typescript --project-id <id> > src/types/database.ts
 */

export interface Database {
  public: {
    Tables: {
      profiles: {
        Row: {
          id: string;
          email: string;
          full_name: string | null;
          avatar_url: string | null;
          role: 'user' | 'admin' | 'accountant';
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['profiles']['Row'], 'created_at' | 'updated_at'>;
        Update: Partial<Database['public']['Tables']['profiles']['Insert']>;
      };
      tax_returns: {
        Row: {
          id: string;
          user_id: string;
          tax_year: number;
          filing_status: string;
          status: 'draft' | 'in_progress' | 'submitted' | 'accepted' | 'rejected';
          total_income: number;
          total_deductions: number;
          total_tax: number;
          refund_amount: number;
          created_at: string;
          updated_at: string;
        };
        Insert: Omit<Database['public']['Tables']['tax_returns']['Row'], 'id' | 'created_at' | 'updated_at'>;
        Update: Partial<Database['public']['Tables']['tax_returns']['Insert']>;
      };
      documents: {
        Row: {
          id: string;
          user_id: string;
          tax_return_id: string | null;
          name: string;
          type: string;
          storage_path: string;
          size_bytes: number;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['documents']['Row'], 'id' | 'created_at'>;
        Update: Partial<Database['public']['Tables']['documents']['Insert']>;
      };
      payments: {
        Row: {
          id: string;
          user_id: string;
          amount: number;
          currency: string;
          status: 'pending' | 'completed' | 'failed' | 'refunded';
          provider: string;
          provider_id: string | null;
          created_at: string;
        };
        Insert: Omit<Database['public']['Tables']['payments']['Row'], 'id' | 'created_at'>;
        Update: Partial<Database['public']['Tables']['payments']['Insert']>;
      };
    };
  };
}

/** Convenience aliases */
export type Profile = Database['public']['Tables']['profiles']['Row'];
export type TaxReturn = Database['public']['Tables']['tax_returns']['Row'];
export type Document = Database['public']['Tables']['documents']['Row'];
export type Payment = Database['public']['Tables']['payments']['Row'];
