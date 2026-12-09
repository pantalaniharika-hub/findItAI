-- FindIt AI — Migration 0002: Strict RLS, Storage Bucket & Supabase Realtime Publication

CREATE OR REPLACE FUNCTION public.is_admin(uid UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = uid AND role = 'admin'
  );
$$;

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.item_private_details ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.handovers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.agent_runs ENABLE ROW LEVEL SECURITY;

-- PROFILES
CREATE POLICY "profiles_select_own_or_admin" ON public.profiles
  FOR SELECT TO authenticated
  USING (auth.uid() = id OR public.is_admin(auth.uid()));

CREATE POLICY "profiles_update_own" ON public.profiles
  FOR UPDATE TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (
    auth.uid() = id
    AND role = (SELECT p.role FROM public.profiles p WHERE p.id = auth.uid())
  );

CREATE POLICY "profiles_admin_all" ON public.profiles
  FOR ALL TO authenticated
  USING (public.is_admin(auth.uid()))
  WITH CHECK (public.is_admin(auth.uid()));

-- ITEMS
CREATE POLICY "items_select_authenticated" ON public.items
  FOR SELECT TO authenticated
  USING (true);

CREATE POLICY "items_insert_own" ON public.items
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = owner_id);

CREATE POLICY "items_update_own_or_admin" ON public.items
  FOR UPDATE TO authenticated
  USING (auth.uid() = owner_id OR public.is_admin(auth.uid()))
  WITH CHECK (auth.uid() = owner_id OR public.is_admin(auth.uid()));

CREATE POLICY "items_delete_own_or_admin" ON public.items
  FOR DELETE TO authenticated
  USING (auth.uid() = owner_id OR public.is_admin(auth.uid()));

-- ITEM PRIVATE DETAILS (strict: ONLY owner or service_role! Not even public finders.)
CREATE POLICY "private_details_select_owner_only" ON public.item_private_details
  FOR SELECT TO authenticated
  USING (auth.uid() = owner_id);

CREATE POLICY "private_details_insert_owner_only" ON public.item_private_details
  FOR INSERT TO authenticated
  WITH CHECK (
    auth.uid() = owner_id
    AND EXISTS (SELECT 1 FROM public.items i WHERE i.id = item_id AND i.owner_id = auth.uid())
  );

CREATE POLICY "private_details_update_owner_only" ON public.item_private_details
  FOR UPDATE TO authenticated
  USING (auth.uid() = owner_id)
  WITH CHECK (auth.uid() = owner_id);

-- MATCHES
CREATE POLICY "matches_select_participant_or_admin" ON public.matches
  FOR SELECT TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR EXISTS (SELECT 1 FROM public.items l WHERE l.id = lost_item_id AND l.owner_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.items f WHERE f.id = found_item_id AND f.owner_id = auth.uid())
  );

-- VERIFICATIONS (strict: ONLY claimant or admin; never finder)
CREATE POLICY "verifications_select_claimant_or_admin" ON public.verifications
  FOR SELECT TO authenticated
  USING (auth.uid() = claimant_id OR public.is_admin(auth.uid()));

-- HANDOVERS
CREATE POLICY "handovers_select_participant_or_admin" ON public.handovers
  FOR SELECT TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.matches m
      JOIN public.items l ON l.id = m.lost_item_id
      JOIN public.items f ON f.id = m.found_item_id
      WHERE m.id = match_id AND (l.owner_id = auth.uid() OR f.owner_id = auth.uid())
    )
  );

-- NOTIFICATIONS
CREATE POLICY "notifications_select_own" ON public.notifications
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id OR public.is_admin(auth.uid()));

CREATE POLICY "notifications_update_own" ON public.notifications
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

-- AGENT RUNS
CREATE POLICY "agent_runs_select_owner_or_admin" ON public.agent_runs
  FOR SELECT TO authenticated
  USING (
    public.is_admin(auth.uid())
    OR EXISTS (SELECT 1 FROM public.items i WHERE i.id = item_id AND i.owner_id = auth.uid())
  );

-- STORAGE BUCKET FOR ITEM IMAGES
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('item-images', 'item-images', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE POLICY "item_images_read_authenticated" ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'item-images');

CREATE POLICY "item_images_public_read" ON storage.objects
  FOR SELECT TO anon
  USING (bucket_id = 'item-images');

CREATE POLICY "item_images_insert_own_folder" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'item-images'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );

CREATE POLICY "item_images_delete_own_folder" ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'item-images'
    AND ((storage.foldername(name))[1] = auth.uid()::text OR public.is_admin(auth.uid()))
  );

-- SUPABASE REALTIME PUBLICATION
ALTER PUBLICATION supabase_realtime ADD TABLE public.agent_runs;
ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;
ALTER PUBLICATION supabase_realtime ADD TABLE public.matches;
ALTER PUBLICATION supabase_realtime ADD TABLE public.handovers;
ALTER PUBLICATION supabase_realtime ADD TABLE public.items;
