-- Cairn (Alumnx AI Assistant) Postgres Schema
-- Human Provided feedback and AI Evaluated sentiment are stored in separate columns and never overwritten.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE IF NOT EXISTS conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT NOT NULL,
  title TEXT NOT NULL DEFAULT 'New conversation',
  question_category TEXT,
  -- Human Provided sentiment (explicitly submitted by user: happy | neutral | not_happy)
  user_sentiment TEXT CHECK (user_sentiment IN ('happy', 'neutral', 'not_happy')),
  user_sentiment_at TIMESTAMPTZ,
  -- AI Evaluated sentiment (batched evaluation after finished conversation)
  ai_sentiment TEXT CHECK (ai_sentiment IN ('happy', 'neutral', 'not_happy')),
  ai_sentiment_confidence REAL,
  ai_sentiment_reason TEXT,
  ai_evaluated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_conversations_session_id
  ON conversations (session_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'answered' CHECK (status IN ('sending', 'sent', 'processing', 'answered', 'error')),
  route_taken TEXT,
  sources_json JSONB,
  jobs_json JSONB,
  attachment_json JSONB,
  verifier_status TEXT CHECK (verifier_status IN ('pass', 'fail', 'skipped')),
  verifier_notes TEXT,
  -- Message-level explicit human feedback (never overwritten by AI evaluation)
  feedback_value TEXT CHECK (feedback_value IN ('happy', 'neutral', 'not_happy')),
  feedback_thumb TEXT CHECK (feedback_thumb IN ('up', 'down')),
  feedback_rating SMALLINT CHECK (feedback_rating BETWEEN 1 AND 5),
  feedback_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_messages_conversation_created
  ON messages (conversation_id, created_at ASC);

CREATE TABLE IF NOT EXISTS llm_traces (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
  stage TEXT NOT NULL,
  model TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  thoughts_tokens INTEGER NOT NULL DEFAULT 0,
  total_tokens INTEGER NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(12, 8) NOT NULL DEFAULT 0,
  latency_ms INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'ok' CHECK (status IN ('ok', 'error')),
  error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_llm_traces_created_at
  ON llm_traces (created_at DESC);

CREATE INDEX IF NOT EXISTS idx_llm_traces_conversation_id
  ON llm_traces (conversation_id);

CREATE TABLE IF NOT EXISTS kb_gaps (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  message_id UUID REFERENCES messages(id) ON DELETE SET NULL,
  question TEXT NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved', 'dismissed')),
  approved_answer TEXT,
  approved_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_kb_gaps_status
  ON kb_gaps (status, created_at DESC);

CREATE TABLE IF NOT EXISTS analytics_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  metadata JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_analytics_events_type_created
  ON analytics_events (event_type, created_at DESC);

ALTER TABLE messages ADD COLUMN IF NOT EXISTS jobs_json JSONB;

CREATE TABLE IF NOT EXISTS session_profiles (
  session_id TEXT PRIMARY KEY,
  profile_json JSONB NOT NULL,
  redacted_count INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS kb_addenda (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  chunk_id TEXT NOT NULL,
  label TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE messages ADD COLUMN IF NOT EXISTS attachment_json JSONB;
