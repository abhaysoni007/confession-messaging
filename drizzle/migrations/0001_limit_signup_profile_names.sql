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
      NULLIF(LEFT(BTRIM(NEW.raw_user_meta_data ->> 'display_name'), 40), ''),
      NULLIF(LEFT(BTRIM(NEW.raw_user_meta_data ->> 'full_name'), 40), ''),
      NULLIF(LEFT(BTRIM(NEW.raw_user_meta_data ->> 'name'), 40), ''),
      NULLIF(LEFT(BTRIM(SPLIT_PART(COALESCE(NEW.email, ''), '@', 1)), 40), ''),
      'New friend'
    )
  )
  ON CONFLICT (id) DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.create_chat_profile_for_new_user() FROM PUBLIC, anon, authenticated;