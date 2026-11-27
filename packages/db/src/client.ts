import fs from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { drizzle as drizzlePglite, type PgliteDatabase } from 'drizzle-orm/pglite';
import { drizzle as drizzlePg, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import pg from 'pg';
import * as schema from './schema.js';

export type SignalDb = PgliteDatabase<typeof schema> | NodePgDatabase<typeof schema>;

export interface DatabaseHandle {
  db: SignalDb;
  driver: 'pglite' | 'postgres';
  execRaw: (sqlText: string) => Promise<void>;
  close: () => Promise<void>;
}

export const SCHEMA_DDL = `
CREATE TABLE IF NOT EXISTS tenants (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  license_key TEXT NOT NULL,
  license_tier TEXT NOT NULL DEFAULT 'perpetual_agency',
  white_label_brand JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  disabled_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
-- v1.1 migration: identity no longer carries tenant/role (moved to memberships).
ALTER TABLE users DROP COLUMN IF EXISTS tenant_id;
ALTER TABLE users DROP COLUMN IF EXISTS role;
ALTER TABLE users DROP COLUMN IF EXISTS api_token_hash;
ALTER TABLE users ADD COLUMN IF NOT EXISTS disabled_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS memberships (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('owner','admin','editor','analyst','viewer')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, user_id)
);

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TIMESTAMPTZ NOT NULL,
  last_seen_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  user_agent TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS sessions_user_idx ON sessions(user_id);

CREATE TABLE IF NOT EXISTS api_tokens (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  role TEXT NOT NULL CHECK (role IN ('owner','admin','editor','analyst','viewer')),
  expires_at TIMESTAMPTZ,
  last_used_at TIMESTAMPTZ,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS projects (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  slug TEXT NOT NULL,
  name TEXT NOT NULL,
  primary_domain TEXT NOT NULL,
  additional_domains JSONB NOT NULL DEFAULT '[]'::jsonb,
  brand_aliases JSONB NOT NULL DEFAULT '[]'::jsonb,
  competitors JSONB NOT NULL DEFAULT '[]'::jsonb,
  market TEXT NOT NULL DEFAULT 'UK',
  language TEXT NOT NULL DEFAULT 'en-GB',
  currency TEXT NOT NULL DEFAULT 'GBP',
  monthly_budget_cents INTEGER NOT NULL DEFAULT 50000,
  monthly_spend_cents DOUBLE PRECISION NOT NULL DEFAULT 0,
  benchmark_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
  data_origin TEXT NOT NULL DEFAULT 'live_observed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, slug)
);

CREATE TABLE IF NOT EXISTS encrypted_secrets (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  key_name TEXT NOT NULL,
  ciphertext TEXT NOT NULL,
  iv TEXT NOT NULL,
  auth_tag TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, provider, key_name)
);

CREATE TABLE IF NOT EXISTS page_audits (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  url TEXT NOT NULL,
  final_url TEXT NOT NULL,
  status_code INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  response_time_ms INTEGER NOT NULL,
  title TEXT,
  meta_description TEXT,
  canonical_url TEXT,
  meta_robots TEXT,
  word_count INTEGER NOT NULL DEFAULT 0,
  readiness_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  structured_data_types JSONB NOT NULL DEFAULT '[]'::jsonb,
  defects JSONB NOT NULL DEFAULT '[]'::jsonb,
  data_origin TEXT NOT NULL DEFAULT 'live_observed',
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS page_audits_tenant_project_idx ON page_audits(tenant_id, project_id);

CREATE TABLE IF NOT EXISTS visibility_observations (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  query TEXT NOT NULL,
  engine TEXT NOT NULL,
  collection_method TEXT NOT NULL,
  provider_version TEXT NOT NULL,
  market TEXT NOT NULL,
  language TEXT NOT NULL,
  data_origin TEXT NOT NULL,
  raw_response_text TEXT NOT NULL,
  mentioned BOOLEAN NOT NULL DEFAULT FALSE,
  recommended BOOLEAN NOT NULL DEFAULT FALSE,
  cited BOOLEAN NOT NULL DEFAULT FALSE,
  sentiment TEXT NOT NULL DEFAULT 'neutral',
  sentiment_score DOUBLE PRECISION NOT NULL DEFAULT 0,
  position_rank INTEGER,
  brand_detection JSONB NOT NULL,
  citations JSONB NOT NULL DEFAULT '[]'::jsonb,
  cost_cents DOUBLE PRECISION NOT NULL DEFAULT 0,
  tokens_in INTEGER NOT NULL DEFAULT 0,
  tokens_out INTEGER NOT NULL DEFAULT 0,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS vis_obs_tenant_project_idx ON visibility_observations(tenant_id, project_id);

CREATE TABLE IF NOT EXISTS keywords (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  term TEXT NOT NULL,
  cluster TEXT NOT NULL,
  intent TEXT NOT NULL,
  market TEXT NOT NULL DEFAULT 'UK',
  monthly_volume INTEGER NOT NULL DEFAULT 0,
  difficulty INTEGER NOT NULL DEFAULT 50,
  current_rank INTEGER,
  previous_rank INTEGER,
  cpc_pence INTEGER NOT NULL DEFAULT 0,
  target_url TEXT,
  ai_overview_present BOOLEAN NOT NULL DEFAULT FALSE,
  data_origin TEXT NOT NULL DEFAULT 'live_observed',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS opportunities (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  category TEXT NOT NULL,
  priority_score DOUBLE PRECISION NOT NULL,
  estimated_monthly_value_cents INTEGER NOT NULL DEFAULT 0,
  evidence_strength DOUBLE PRECISION NOT NULL DEFAULT 0.5,
  confidence DOUBLE PRECISION NOT NULL DEFAULT 0.5,
  estimated_cost_cents DOUBLE PRECISION NOT NULL DEFAULT 0,
  effort_level TEXT NOT NULL DEFAULT 'medium',
  risk_level TEXT NOT NULL DEFAULT 'low',
  target_url TEXT,
  target_query TEXT,
  linked_diagnosis_stage TEXT,
  status TEXT NOT NULL DEFAULT 'open',
  data_origin TEXT NOT NULL DEFAULT 'live_observed',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS content_documents (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  target_url TEXT NOT NULL,
  target_query TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'draft',
  body_markdown TEXT NOT NULL,
  previous_body_markdown TEXT,
  brief_json JSONB,
  factual_gate_report JSONB,
  cms_target TEXT DEFAULT 'git_pr',
  published_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS experiments (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  hypothesis TEXT NOT NULL,
  strategy_key TEXT NOT NULL,
  target_engine TEXT NOT NULL,
  target_url TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'simulated',
  control_queries JSONB NOT NULL DEFAULT '[]'::jsonb,
  treatment_queries JSONB NOT NULL DEFAULT '[]'::jsonb,
  holdout_queries JSONB NOT NULL DEFAULT '[]'::jsonb,
  baseline_metric DOUBLE PRECISION NOT NULL DEFAULT 0,
  simulated_metric DOUBLE PRECISION NOT NULL DEFAULT 0,
  observed_live_metric DOUBLE PRECISION,
  confidence_interval JSONB,
  rollback_snapshot JSONB,
  data_origin TEXT NOT NULL DEFAULT 'simulated',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS strategy_memory (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  strategy_key TEXT NOT NULL,
  version INTEGER NOT NULL DEFAULT 1,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  applicable_engines JSONB NOT NULL DEFAULT '[]'::jsonb,
  applicable_intents JSONB NOT NULL DEFAULT '[]'::jsonb,
  successes INTEGER NOT NULL DEFAULT 0,
  failures INTEGER NOT NULL DEFAULT 0,
  avg_lift DOUBLE PRECISION NOT NULL DEFAULT 0,
  avg_cost_cents DOUBLE PRECISION NOT NULL DEFAULT 0,
  confidence DOUBLE PRECISION NOT NULL DEFAULT 0.5,
  limitations TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS approvals (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  before_snapshot JSONB,
  after_snapshot JSONB,
  status TEXT NOT NULL DEFAULT 'pending_approval',
  requested_by TEXT NOT NULL,
  decided_by TEXT,
  decision_notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  decided_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS jobs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'queued',
  payload JSONB NOT NULL,
  result JSONB,
  error_message TEXT,
  attempts INTEGER NOT NULL DEFAULT 0,
  max_attempts INTEGER NOT NULL DEFAULT 3,
  estimated_cost_cents DOUBLE PRECISION NOT NULL DEFAULT 0,
  actual_cost_cents DOUBLE PRECISION NOT NULL DEFAULT 0,
  lease_owner TEXT,
  lease_expires_at TIMESTAMPTZ,
  run_after TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(tenant_id, idempotency_key)
);
CREATE INDEX IF NOT EXISTS jobs_status_run_after_idx ON jobs(status, run_after);

CREATE TABLE IF NOT EXISTS revenue_events (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  source_channel TEXT NOT NULL,
  crm_adapter TEXT NOT NULL DEFAULT 'ovelio',
  external_ref TEXT,
  landing_url TEXT NOT NULL,
  event_type TEXT NOT NULL,
  value_cents INTEGER NOT NULL DEFAULT 0,
  data_origin TEXT NOT NULL DEFAULT 'live_observed',
  occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  tenant_id TEXT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  actor_id TEXT NOT NULL,
  action TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  resource_id TEXT NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

export async function createDatabase(options?: {
  databaseUrl?: string;
  pglitePath?: string;
}): Promise<DatabaseHandle> {
  const url = options?.databaseUrl ?? process.env.DATABASE_URL;
  if (url && (url.startsWith('postgres://') || url.startsWith('postgresql://'))) {
    const pool = new pg.Pool({ connectionString: url });
    const db = drizzlePg(pool, { schema });
    await pool.query(SCHEMA_DDL);
    return {
      db,
      driver: 'postgres',
      execRaw: async (s) => {
        await pool.query(s);
      },
      close: async () => {
        await pool.end();
      },
    };
  }

  const dataDir = options?.pglitePath ?? process.env.SIGNAL_PGLITE_PATH ?? 'memory://';
  if (dataDir !== 'memory://') {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  const client = dataDir === 'memory://' ? new PGlite() : new PGlite(dataDir);
  await client.waitReady;
  await client.exec(SCHEMA_DDL);
  const db = drizzlePglite(client, { schema });
  return {
    db,
    driver: 'pglite',
    execRaw: async (s) => {
      await client.exec(s);
    },
    close: async () => {
      await client.close();
    },
  };
}
