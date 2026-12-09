-- FindIt AI — Migration 0001: Core Schema + pgvector + HNSW Similarity Search RPC
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

CREATE OR REPLACE FUNCTION public.handle_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

-- 1. PROFILES
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  full_name TEXT,
  avatar_url TEXT,
  role TEXT NOT NULL DEFAULT 'user' CHECK (role IN ('user', 'admin')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_profiles_updated_at ON public.profiles;
CREATE TRIGGER trg_profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (id, email, full_name, avatar_url)
  VALUES (
    NEW.id,
    COALESCE(NEW.email, ''),
    COALESCE(NEW.raw_user_meta_data ->> 'full_name', NEW.raw_user_meta_data ->> 'name', split_part(COALESCE(NEW.email, ''), '@', 1)),
    COALESCE(NEW.raw_user_meta_data ->> 'avatar_url', NEW.raw_user_meta_data ->> 'picture')
  )
  ON CONFLICT (id) DO UPDATE SET
    email = EXCLUDED.email,
    full_name = COALESCE(public.profiles.full_name, EXCLUDED.full_name),
    avatar_url = COALESCE(public.profiles.avatar_url, EXCLUDED.avatar_url);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- 2. ITEMS (lost & found unified table with pgvector embedding)
CREATE TABLE IF NOT EXISTS public.items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  report_code TEXT UNIQUE NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('lost', 'found')),
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN (
    'open', 'match_found', 'verifying', 'verified', 'handover_scheduled', 'returned', 'closed'
  )),
  category TEXT NOT NULL CHECK (category IN (
    'Electronics', 'ID Cards', 'Wallets', 'Bags', 'Books', 'Keys', 'Accessories', 'Clothing', 'Other'
  )),
  title TEXT NOT NULL CHECK (char_length(title) >= 2),
  description TEXT NOT NULL CHECK (char_length(description) >= 8),
  image_url TEXT,
  image_path TEXT,
  location_text TEXT NOT NULL,
  kept_location TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  event_time TIMESTAMPTZ NOT NULL,
  vision_json JSONB,
  keywords TEXT[] DEFAULT '{}',
  distinguishing_features TEXT[] DEFAULT '{}',
  canonical_description TEXT,
  embedding vector(768),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_items_type_status ON public.items(type, status);
CREATE INDEX IF NOT EXISTS idx_items_owner_id ON public.items(owner_id);
CREATE INDEX IF NOT EXISTS idx_items_event_time ON public.items(event_time DESC);
CREATE INDEX IF NOT EXISTS idx_items_embedding_hnsw
  ON public.items USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);

DROP TRIGGER IF EXISTS trg_items_updated_at ON public.items;
CREATE TRIGGER trg_items_updated_at
  BEFORE UPDATE ON public.items
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- Vector similarity search RPC
CREATE OR REPLACE FUNCTION public.match_items_by_embedding(
  query_embedding vector(768),
  target_type TEXT,
  exclude_owner_id UUID DEFAULT NULL,
  match_threshold FLOAT DEFAULT 0.35,
  match_count INT DEFAULT 10
)
RETURNS TABLE (
  id UUID,
  report_code TEXT,
  type TEXT,
  status TEXT,
  category TEXT,
  title TEXT,
  description TEXT,
  image_url TEXT,
  location_text TEXT,
  kept_location TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  event_time TIMESTAMPTZ,
  vision_json JSONB,
  keywords TEXT[],
  distinguishing_features TEXT[],
  canonical_description TEXT,
  owner_id UUID,
  similarity FLOAT
)
LANGUAGE sql
STABLE
AS $$
  SELECT
    i.id,
    i.report_code,
    i.type,
    i.status,
    i.category,
    i.title,
    i.description,
    i.image_url,
    i.location_text,
    i.kept_location,
    i.lat,
    i.lng,
    i.event_time,
    i.vision_json,
    i.keywords,
    i.distinguishing_features,
    i.canonical_description,
    i.owner_id,
    1 - (i.embedding <=> query_embedding) AS similarity
  FROM public.items i
  WHERE i.type = target_type
    AND i.embedding IS NOT NULL
    AND i.status IN ('open', 'match_found', 'verifying')
    AND (exclude_owner_id IS NULL OR i.owner_id <> exclude_owner_id)
    AND (1 - (i.embedding <=> query_embedding)) >= match_threshold
  ORDER BY i.embedding <=> query_embedding
  LIMIT match_count;
$$;

-- 3. ITEM PRIVATE DETAILS (strictly isolated from finders and non-owners)
CREATE TABLE IF NOT EXISTS public.item_private_details (
  item_id UUID PRIMARY KEY REFERENCES public.items(id) ON DELETE CASCADE,
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  details TEXT NOT NULL CHECK (char_length(details) >= 5),
  expected_answers JSONB DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_item_private_updated_at ON public.item_private_details;
CREATE TRIGGER trg_item_private_updated_at
  BEFORE UPDATE ON public.item_private_details
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 4. MATCHES
CREATE TABLE IF NOT EXISTS public.matches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lost_item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  found_item_id UUID NOT NULL REFERENCES public.items(id) ON DELETE CASCADE,
  score NUMERIC(5,2) NOT NULL CHECK (score >= 0 AND score <= 100),
  breakdown_json JSONB NOT NULL,
  explanation TEXT NOT NULL,
  mismatches JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'candidate' CHECK (status IN (
    'candidate', 'verifying', 'verified', 'rejected', 'handover_scheduled', 'returned', 'closed'
  )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (lost_item_id, found_item_id)
);

CREATE INDEX IF NOT EXISTS idx_matches_score ON public.matches(score DESC);

DROP TRIGGER IF EXISTS trg_matches_updated_at ON public.matches;
CREATE TRIGGER trg_matches_updated_at
  BEFORE UPDATE ON public.matches
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 5. VERIFICATIONS (max 3 attempts; expected answers stay server-side)
CREATE TABLE IF NOT EXISTS public.verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID UNIQUE NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  claimant_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  questions JSONB NOT NULL DEFAULT '[]'::jsonb,
  attempts INT NOT NULL DEFAULT 0,
  max_attempts INT NOT NULL DEFAULT 3,
  locked BOOLEAN NOT NULL DEFAULT false,
  last_result JSONB,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'passed', 'failed', 'locked')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_verifications_updated_at ON public.verifications;
CREATE TRIGGER trg_verifications_updated_at
  BEFORE UPDATE ON public.verifications
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 6. HANDOVERS
CREATE TABLE IF NOT EXISTS public.handovers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  match_id UUID UNIQUE NOT NULL REFERENCES public.matches(id) ON DELETE CASCADE,
  method TEXT NOT NULL DEFAULT 'pickup' CHECK (method IN ('pickup', 'chat')),
  location TEXT NOT NULL,
  scheduled_at TIMESTAMPTZ,
  suggested_slots JSONB NOT NULL DEFAULT '[]'::jsonb,
  chat_messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  lost_side_confirmed BOOLEAN NOT NULL DEFAULT false,
  found_side_confirmed BOOLEAN NOT NULL DEFAULT false,
  contact_shared BOOLEAN NOT NULL DEFAULT false,
  status TEXT NOT NULL DEFAULT 'proposed' CHECK (status IN (
    'proposed', 'scheduled', 'returned', 'closed'
  )),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_handovers_updated_at ON public.handovers;
CREATE TRIGGER trg_handovers_updated_at
  BEFORE UPDATE ON public.handovers
  FOR EACH ROW EXECUTE FUNCTION public.handle_updated_at();

-- 7. NOTIFICATIONS
CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL CHECK (type IN ('match_found', 'verification_passed', 'verification_failed', 'handover_update', 'system')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  link TEXT,
  email_sent BOOLEAN NOT NULL DEFAULT false,
  is_read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON public.notifications(user_id, created_at DESC);

-- 8. AGENT RUNS (live timeline via Supabase Realtime)
CREATE TABLE IF NOT EXISTS public.agent_runs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  item_id UUID REFERENCES public.items(id) ON DELETE CASCADE,
  match_id UUID REFERENCES public.matches(id) ON DELETE CASCADE,
  agent_name TEXT NOT NULL CHECK (agent_name IN (
    'Vision Agent',
    'Item Analysis Agent',
    'Matching Agent',
    'Verification Agent',
    'Notification Agent',
    'Recovery Coordinator Agent'
  )),
  input_summary JSONB NOT NULL DEFAULT '{}'::jsonb,
  output JSONB,
  status TEXT NOT NULL DEFAULT 'running' CHECK (status IN ('running', 'completed', 'failed')),
  error_message TEXT,
  duration_ms INT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_agent_runs_item_created ON public.agent_runs(item_id, created_at ASC);
