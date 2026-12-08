CREATE TABLE public.profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username text,
  display_name text NOT NULL DEFAULT 'New friend',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT profiles_username_format CHECK (username IS NULL OR username ~ '^[a-z0-9_]{3,24}$'),
  CONSTRAINT profiles_display_name_length CHECK (char_length(display_name) BETWEEN 1 AND 40)
);
GRANT SELECT, UPDATE ON TABLE public.profiles TO authenticated;
GRANT ALL ON TABLE public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Signed-in users can search public handles" ON public.profiles FOR SELECT TO authenticated USING (true);
CREATE POLICY "Users can update their own profile" ON public.profiles FOR UPDATE TO authenticated USING (id = auth.uid()) WITH CHECK (id = auth.uid());
CREATE UNIQUE INDEX profiles_username_unique_idx ON public.profiles (username) WHERE username IS NOT NULL;

CREATE TABLE public.conversations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_one_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  user_two_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_by uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT conversations_distinct_users CHECK (user_one_id < user_two_id),
  CONSTRAINT conversations_creator_is_member CHECK (created_by = user_one_id OR created_by = user_two_id),
  CONSTRAINT conversations_unique_pair UNIQUE (user_one_id, user_two_id)
);
GRANT SELECT, INSERT ON TABLE public.conversations TO authenticated;
GRANT ALL ON TABLE public.conversations TO service_role;
ALTER TABLE public.conversations ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Members can view their conversations" ON public.conversations FOR SELECT TO authenticated USING (auth.uid() = user_one_id OR auth.uid() = user_two_id);
CREATE POLICY "Users can start conversations they belong to" ON public.conversations FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid() AND (auth.uid() = user_one_id OR auth.uid() = user_two_id));

CREATE TABLE public.messages (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id uuid NOT NULL REFERENCES public.conversations(id) ON DELETE CASCADE,
  sender_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  body text NOT NULL DEFAULT '',
  attachment_path text,
  attachment_type text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT messages_body_length CHECK (char_length(body) <= 4000),
  CONSTRAINT messages_text_or_image CHECK (btrim(body) <> '' OR attachment_path IS NOT NULL),
  CONSTRAINT messages_attachment_type CHECK (
    (attachment_path IS NULL AND attachment_type IS NULL)
    OR (attachment_path IS NOT NULL AND attachment_type IN ('image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'))
  ),
  CONSTRAINT messages_attachment_path CHECK (
    attachment_path IS NULL OR attachment_path LIKE conversation_id::text || '/' || sender_id::text || '/%'
  )
);
GRANT SELECT, INSERT ON TABLE public.messages TO authenticated;
GRANT ALL ON TABLE public.messages TO service_role;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;

CREATE INDEX messages_conversation_created_idx ON public.messages (conversation_id, created_at);

CREATE OR REPLACE FUNCTION public.is_conversation_participant(_conversation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.conversations AS c
    WHERE c.id = _conversation_id
      AND (c.user_one_id = auth.uid() OR c.user_two_id = auth.uid())
  );
$$;
REVOKE EXECUTE ON FUNCTION public.is_conversation_participant(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_conversation_participant(uuid) TO authenticated, service_role;

CREATE POLICY "Conversation members can read messages" ON public.messages FOR SELECT TO authenticated USING (public.is_conversation_participant(conversation_id));
CREATE POLICY "Conversation members can send messages as themselves" ON public.messages FOR INSERT TO authenticated WITH CHECK (
  sender_id = auth.uid()
  AND public.is_conversation_participant(conversation_id)
  AND (attachment_path IS NULL OR attachment_path LIKE conversation_id::text || '/' || auth.uid()::text || '/%')
);

CREATE OR REPLACE FUNCTION public.create_chat_profile_for_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
  INSERT INTO public.profiles (id, username, display_name)
  VALUES (
    NEW.id,
    NULL,
    COALESCE(
      NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'display_name'), ''),
      NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'full_name'), ''),
      NULLIF(BTRIM(NEW.raw_user_meta_data ->> 'name'), ''),
      NULLIF(SPLIT_PART(COALESCE(NEW.email, ''), '@', 1), ''),
      'New friend'
    )
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.create_chat_profile_for_new_user() FROM PUBLIC, anon, authenticated;
CREATE TRIGGER create_chat_profile_after_signup
AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.create_chat_profile_for_new_user();

CREATE POLICY "Conversation members can view chat images" ON storage.objects FOR SELECT TO authenticated USING (
  bucket_id = 'chat-attachments'
  AND public.is_conversation_participant(((storage.foldername(name))[1])::uuid)
);
CREATE POLICY "Members can upload their own chat images" ON storage.objects FOR INSERT TO authenticated WITH CHECK (
  bucket_id = 'chat-attachments'
  AND (storage.foldername(name))[2] = auth.uid()::text
  AND public.is_conversation_participant(((storage.foldername(name))[1])::uuid)
);

ALTER PUBLICATION supabase_realtime ADD TABLE public.conversations, public.messages;