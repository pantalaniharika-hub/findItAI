-- FindIt AI — Migration 0003: Performance Indexes for Filtered & Joined Columns

CREATE INDEX IF NOT EXISTS idx_items_category ON public.items(category);
CREATE INDEX IF NOT EXISTS idx_items_status ON public.items(status);
CREATE INDEX IF NOT EXISTS idx_items_type ON public.items(type);

CREATE INDEX IF NOT EXISTS idx_matches_lost_item ON public.matches(lost_item_id);
CREATE INDEX IF NOT EXISTS idx_matches_found_item ON public.matches(found_item_id);
CREATE INDEX IF NOT EXISTS idx_matches_status ON public.matches(status);

CREATE INDEX IF NOT EXISTS idx_verifications_claimant ON public.verifications(claimant_id);
CREATE INDEX IF NOT EXISTS idx_handovers_status ON public.handovers(status);
CREATE INDEX IF NOT EXISTS idx_agent_runs_match_id ON public.agent_runs(match_id);

-- Ensure HNSW vector cosine similarity index exists on embedding column
CREATE INDEX IF NOT EXISTS idx_items_embedding_hnsw
  ON public.items USING hnsw (embedding vector_cosine_ops)
  WITH (m = 16, ef_construction = 64);
