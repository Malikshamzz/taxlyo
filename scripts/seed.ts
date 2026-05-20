import fs from 'fs';
import path from 'path';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '../src/types/database';

type ProfileInsert = Database['public']['Tables']['profiles']['Insert'];
type UserSettingsInsert = Database['public']['Tables']['user_settings']['Insert'];
type OnboardingProgressInsert = Database['public']['Tables']['onboarding_progress']['Insert'];
type SimulationInsert = Database['public']['Tables']['simulations']['Insert'];
type SimulationDeductionInsert = Database['public']['Tables']['simulation_deductions']['Insert'];
type SimulationIncomeInsert = Database['public']['Tables']['simulation_income']['Insert'];
type ReportInsert = Database['public']['Tables']['reports']['Insert'];

// =========================================================================
// 1. ENVIRONMENT LOADERS
// =========================================================================
try {
  const envPath = path.resolve(process.cwd(), '.env.local');
  if (fs.existsSync(envPath)) {
    const envConfig = fs.readFileSync(envPath, 'utf8');
    for (const line of envConfig.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const match = trimmed.match(/^\s*([\w.-]+)\s*=\s*(.*)?\s*$/);
      if (match) {
        const key = match[1];
        let val = match[2] || '';
        // Remove surrounding quotes if any
        if (val.startsWith('"') && val.endsWith('"')) {
          val = val.substring(1, val.length - 1);
        } else if (val.startsWith("'") && val.endsWith("'")) {
          val = val.substring(1, val.length - 1);
        }
        process.env[key] = val;
      }
    }
    console.log('Loaded configurations from .env.local');
  } else {
    console.warn('.env.local file not found. Relying on default process.env variables.');
  }
} catch (e) {
  console.warn('Failed to parse .env.local file', e);
}

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl) {
  console.error('CRITICAL ERROR: NEXT_PUBLIC_SUPABASE_URL environment variable is required.');
  process.exit(1);
}

// Determine running mode
const isServiceRoleMode = !!supabaseServiceKey;
console.log(`Running in ${isServiceRoleMode ? 'Service Role Admin' : 'Public Client Auth'} mode.`);

// =========================================================================
// 2. DEMO USERS DEFINITION
// =========================================================================
type BusinessType = 'sole_proprietorship' | 'llc' | 's_corp' | 'c_corp' | 'partnership' | 'other';
type DeductionCategory = 'business' | 'medical' | 'education' | 'charity' | 'home_office' | 'travel' | 'equipment' | 'other';

const DEMO_USERS = [
  {
    email: 'freelancer@example.com',
    password: 'demo-password-123',
    fullName: 'Dave Freelancer',
    state: 'CA',
    businessType: 'sole_proprietorship' as BusinessType,
    incomeRange: '50k-100k',
    theme: 'light',
    currency: 'USD',
    notifications: { email: true, push: true },
    simulation: {
      name: "Dave's CA Freelance Simulation",
      gross_income: 85000,
      state: 'CA',
      business_type: 'sole_proprietorship' as BusinessType,
      estimated_tax: 18700,
      deductions: [
        { category: 'business' as DeductionCategory, amount: 1200, description: 'Coworking space membership' },
        { category: 'other' as DeductionCategory, amount: 800, description: 'Broadband & mobile lines' },
        { category: 'home_office' as DeductionCategory, amount: 2400, description: 'Simplified home office deduction' }
      ],
      income_sources: [
        { source_type: '1099', amount: 85000, description: 'Contract development contracts' }
      ],
      report: {
        title: 'Dave Freelancer Q3 Tax Summary',
        type: 'quarterly_tax',
        tax_year: 2026,
        content: { total_income: 85000, total_deductions: 4400, net_taxable: 80600, estimated_tax: 18700 }
      }
    }
  },
  {
    email: 'agency@example.com',
    password: 'demo-password-123',
    fullName: 'Alice Agency',
    state: 'NY',
    businessType: 's_corp' as BusinessType,
    incomeRange: '200k+',
    theme: 'system',
    currency: 'USD',
    notifications: { email: true, push: false },
    simulation: {
      name: 'Alice Agency S-Corp Optimization',
      gross_income: 240000,
      state: 'NY',
      business_type: 's_corp' as BusinessType,
      estimated_tax: 58000,
      deductions: [
        { category: 'travel' as DeductionCategory, amount: 15000, description: 'Ad campaigns & client dinners' },
        { category: 'business' as DeductionCategory, amount: 18000, description: 'Manhattan office lease' },
        { category: 'equipment' as DeductionCategory, amount: 6000, description: 'Slack, Adobe Creative, AWS' }
      ],
      income_sources: [
        { source_type: '1099', amount: 240000, description: 'Client retainer agreements' }
      ],
      report: {
        title: 'Alice Agency Annual Optimization Report',
        type: 'annual_tax',
        tax_year: 2026,
        content: { total_income: 240000, total_deductions: 39000, net_taxable: 201000, estimated_tax: 58000 }
      }
    }
  },
  {
    email: 'creator@example.com',
    password: 'demo-password-123',
    fullName: 'Charlie Creator',
    state: 'TX',
    businessType: 'llc' as BusinessType,
    incomeRange: '50k-100k',
    theme: 'dark',
    currency: 'USD',
    notifications: { email: false, push: true },
    simulation: {
      name: "Charlie's TX Creator LLC Flow",
      gross_income: 98000,
      state: 'TX',
      business_type: 'llc' as BusinessType,
      estimated_tax: 14700,
      deductions: [
        { category: 'equipment' as DeductionCategory, amount: 8500, description: 'Sony camera body & prime lenses' },
        { category: 'business' as DeductionCategory, amount: 2400, description: 'Figma & Premiere Pro licenses' }
      ],
      income_sources: [
        { source_type: '1099', amount: 68000, description: 'Brand sponsorships' },
        { source_type: 'w2', amount: 30000, description: 'Part-time design consultant' }
      ],
      report: {
        title: 'Charlie Creator Tax Summary',
        type: 'annual_tax',
        tax_year: 2026,
        content: { total_income: 98000, total_deductions: 10900, net_taxable: 87100, estimated_tax: 14700 }
      }
    }
  },
  {
    email: 'contractor@example.com',
    password: 'demo-password-123',
    fullName: 'Henry Contractor',
    state: 'WA',
    businessType: 'llc' as BusinessType,
    incomeRange: '200k+',
    theme: 'dark',
    currency: 'USD',
    notifications: { email: true, push: true },
    simulation: {
      name: 'Henry WA High-Income Contractor Tax',
      gross_income: 480000,
      state: 'WA',
      business_type: 'llc' as BusinessType,
      estimated_tax: 92000,
      deductions: [
        { category: 'business' as DeductionCategory, amount: 62000, description: 'Outsourced engineering helpers' },
        { category: 'travel' as DeductionCategory, amount: 12000, description: 'Onsite consulting travel' }
      ],
      income_sources: [
        { source_type: '1099', amount: 480000, description: 'Enterprise advisory retainers' }
      ],
      report: {
        title: 'Henry Contractor WA Tax Review',
        type: 'annual_tax',
        tax_year: 2026,
        content: { total_income: 480000, total_deductions: 74000, net_taxable: 406000, estimated_tax: 92000 }
      }
    }
  }
];

// =========================================================================
// 3. EXECUTION PIPELINE
// =========================================================================
async function runSeed() {
  console.log('Starting Supabase Dev Database Seeding...');

  if (isServiceRoleMode) {
    const supabase = createClient(supabaseUrl!, supabaseServiceKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: usersList, error: listError } = await supabase.auth.admin.listUsers();
    if (listError) {
      console.error('Failed to list users from auth.admin:', listError);
      process.exit(1);
    }

    for (const demoUser of DEMO_USERS) {
      console.log(`\n----------------------------------------------`);
      console.log(`[Admin Mode] Processing demo user: ${demoUser.email}`);

      const existing = usersList?.users.find((u) => u.email === demoUser.email);
      if (existing) {
        console.log(`Wiping existing record data for user: ${existing.id}`);

        const { data: sims } = await supabase
          .from('simulations')
          .select('id')
          .eq('user_id', existing.id);

        if (sims && sims.length > 0) {
          const simIds = sims.map((s) => s.id);
          await supabase.from('reports').delete().in('simulation_id', simIds);
          await supabase.from('simulation_deductions').delete().in('simulation_id', simIds);
          await supabase.from('simulation_income').delete().in('simulation_id', simIds);
        }

        await supabase.from('simulations').delete().eq('user_id', existing.id);
        await supabase.from('onboarding_progress').delete().eq('user_id', existing.id);
        await supabase.from('onboarding_events').delete().eq('user_id', existing.id);
        await supabase.from('user_settings').delete().eq('user_id', existing.id);
        await supabase.from('profiles').delete().eq('id', existing.id);
        
        await supabase.auth.admin.deleteUser(existing.id);
      }

      const { data: authResult, error: createError } = await supabase.auth.admin.createUser({
        email: demoUser.email,
        password: demoUser.password,
        email_confirm: true,
        user_metadata: { full_name: demoUser.fullName },
      });

      if (createError || !authResult.user) {
        console.error(`Failed to create user ${demoUser.email}:`, createError);
        continue;
      }

      const userId = authResult.user.id;

      await supabase.from('profiles').insert({
        id: userId,
        email: demoUser.email,
        full_name: demoUser.fullName,
        avatar_url: null,
        state: demoUser.state,
        business_type: demoUser.businessType,
        income_range: demoUser.incomeRange,
        onboarding_status: 'completed',
        preferences: {},
      } satisfies ProfileInsert);

      await supabase.from('user_settings').insert({
        user_id: userId,
        theme: demoUser.theme,
        currency: demoUser.currency,
        notifications: demoUser.notifications,
        preferred_state: demoUser.state,
        updated_at: new Date().toISOString(),
      } satisfies UserSettingsInsert);

      await supabase.from('onboarding_progress').insert({
        user_id: userId,
        current_step: 'completion',
        metadata: { completed: true },
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        version: 1,
      } satisfies OnboardingProgressInsert);

      const { data: simResult } = await supabase
        .from('simulations')
        .insert({
          user_id: userId,
          name: demoUser.simulation.name,
          tax_year: 2026,
          status: 'active',
          filing_status: 'single',
          is_primary: true,
          calculation_snapshot: {
            gross_income: demoUser.simulation.gross_income,
            estimated_tax: demoUser.simulation.estimated_tax,
          },
          ai_context: { model: 'gpt-4' },
        } satisfies SimulationInsert)
        .select()
        .single();

      if (simResult) {
        const simId = simResult.id;
        for (const ded of demoUser.simulation.deductions) {
          await supabase.from('simulation_deductions').insert({
            simulation_id: simId,
            category: ded.category,
            amount: ded.amount,
            description: ded.description,
            evidence_url: null,
            is_ai_generated: false,
            ai_confidence: null,
          } satisfies SimulationDeductionInsert);
        }
        for (const inc of demoUser.simulation.income_sources) {
          await supabase.from('simulation_income').insert({
            simulation_id: simId,
            income_type: inc.source_type === '1099' ? '1099_nec' : 'w2',
            amount: inc.amount,
            description: inc.description,
            metadata: {},
          } satisfies SimulationIncomeInsert);
        }
        await supabase.from('reports').insert({
          simulation_id: simId,
          report_type: demoUser.simulation.report.type === 'quarterly_tax' ? 'projection' : 'annual_summary',
          payload: demoUser.simulation.report.content,
          is_archived: false,
          version: 1,
        } satisfies ReportInsert);
      }
      console.log(`Seeded user ${demoUser.email} successfully.`);
    }
  } else {
    // PUBLIC CLIENT AUTH MODE (Sign up or sign in & override)
    if (!supabaseAnonKey) {
      console.error('CRITICAL ERROR: NEXT_PUBLIC_SUPABASE_ANON_KEY is required for public client seed mode.');
      process.exit(1);
    }

    const client = createClient(supabaseUrl!, supabaseAnonKey!, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    for (const demoUser of DEMO_USERS) {
      console.log(`\n----------------------------------------------`);
      console.log(`[Client Mode] Seeding user: ${demoUser.email}`);

      // Try to sign in first
      const { data: initialAuthData, error: signInError } = await client.auth.signInWithPassword({
        email: demoUser.email,
        password: demoUser.password,
      });
      let authData = initialAuthData;

      if (signInError) {
        console.log(`Sign in failed: ${signInError.message}. Attempting to register user: ${demoUser.email}`);
        const { data: signUpData, error: signUpError } = await client.auth.signUp({
          email: demoUser.email,
          password: demoUser.password,
          options: {
            data: {
              full_name: demoUser.fullName,
            },
          },
        });

        if (signUpError || !signUpData.user) {
          console.error(`Sign up failed:`, signUpError?.message);
          continue;
        }

        console.log(`Registered user successfully: ${signUpData.user.id}`);
        // Now sign in to get active session
        const { data: retryAuth, error: retryError } = await client.auth.signInWithPassword({
          email: demoUser.email,
          password: demoUser.password,
        });

        if (retryError || !retryAuth.user) {
          console.error(`Sign in retry failed:`, retryError?.message);
          continue;
        }
        authData = retryAuth;
      }

      const userId = authData.user!.id;
      console.log(`Signed in as user: ${userId}. Overwriting existing data...`);

      // Clean existing records using user's authenticated client (enforces RLS validation)
      const { data: sims } = await client
        .from('simulations')
        .select('id')
        .eq('user_id', userId);

      if (sims && sims.length > 0) {
        const simIds = sims.map((s) => s.id);
        await client.from('reports').delete().in('simulation_id', simIds);
        await client.from('simulation_deductions').delete().in('simulation_id', simIds);
        await client.from('simulation_income').delete().in('simulation_id', simIds);
      }

      await client.from('simulations').delete().eq('user_id', userId);
      await client.from('onboarding_progress').delete().eq('user_id', userId);
      await client.from('user_settings').delete().eq('user_id', userId);

      // Update profile
      await client.from('profiles').update({
        full_name: demoUser.fullName,
        state: demoUser.state,
        business_type: demoUser.businessType,
        income_range: demoUser.incomeRange,
        onboarding_status: 'completed',
      }).eq('id', userId);

      // Insert Settings
      await client.from('user_settings').insert({
        user_id: userId,
        theme: demoUser.theme,
        currency: demoUser.currency,
        notifications: demoUser.notifications,
        preferred_state: demoUser.state,
        updated_at: new Date().toISOString(),
      } satisfies UserSettingsInsert);

      // Insert Onboarding Progress
      await client.from('onboarding_progress').insert({
        user_id: userId,
        current_step: 'completion',
        metadata: { completed: true },
        completed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        version: 1,
      } satisfies OnboardingProgressInsert);

      // Insert Simulation
      const { data: simResult, error: simError } = await client
        .from('simulations')
        .insert({
          user_id: userId,
          name: demoUser.simulation.name,
          tax_year: 2026,
          status: 'active',
          filing_status: 'single',
          is_primary: true,
          calculation_snapshot: {
            gross_income: demoUser.simulation.gross_income,
            estimated_tax: demoUser.simulation.estimated_tax,
          },
          ai_context: { model: 'gpt-4' },
        } satisfies SimulationInsert)
        .select()
        .single();

      if (simResult) {
        const simId = simResult.id;
        for (const ded of demoUser.simulation.deductions) {
          await client.from('simulation_deductions').insert({
            simulation_id: simId,
            category: ded.category,
            amount: ded.amount,
            description: ded.description,
            evidence_url: null,
            is_ai_generated: false,
            ai_confidence: null,
          } satisfies SimulationDeductionInsert);
        }
        for (const inc of demoUser.simulation.income_sources) {
          await client.from('simulation_income').insert({
            simulation_id: simId,
            income_type: inc.source_type === '1099' ? '1099_nec' : 'w2',
            amount: inc.amount,
            description: inc.description,
            metadata: {},
          } satisfies SimulationIncomeInsert);
        }
        await client.from('reports').insert({
          simulation_id: simId,
          report_type: demoUser.simulation.report.type === 'quarterly_tax' ? 'projection' : 'annual_summary',
          payload: demoUser.simulation.report.content,
          is_archived: false,
          version: 1,
        } satisfies ReportInsert);
      } else {
        console.error(`Failed to create simulation:`, simError);
      }

      console.log(`Seeded user ${demoUser.email} successfully.`);
      // Sign out current user to clean state
      await client.auth.signOut();
    }
  }

  console.log('\n==============================================');
  console.log('Database Seeding Completed!');
  if (!isServiceRoleMode) {
    console.log('Note: Seeding in Public Client mode is subject to SMTP domain checks and rate limits.');
    console.log('To run a full admin-bypass seed, add SUPABASE_SERVICE_ROLE_KEY to your .env.local file.');
  }
  console.log('==============================================');
  process.exit(0);
}

runSeed().catch((err) => {
  console.error('Unhandled Seeding Exception:', err);
  process.exit(1);
});
