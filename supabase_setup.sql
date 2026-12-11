-- ============================================================================
-- K-Go 전역 서버 URL 동기화 Supabase 테이블, RLS 정책 및 RPC 함수 설정
-- Supabase Dashboard -> SQL Editor 에 붙여넣고 Run 을 클릭하세요.
-- ============================================================================

-- 1. 전역 서버 URL 설정 테이블 (모든 방문자 읽기 전용)
CREATE TABLE IF NOT EXISTS public.kgo_settings (
  id text PRIMARY KEY DEFAULT 'default',
  server_url text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.kgo_settings (id, server_url)
VALUES ('default', '')
ON CONFLICT (id) DO NOTHING;

-- 2. 관리자 비밀번호 검증 전용 비공개 테이블 (anon 직접 접근 차단)
CREATE TABLE IF NOT EXISTS public.kgo_admin_auth (
  id text PRIMARY KEY DEFAULT 'default',
  passcode text NOT NULL
);

INSERT INTO public.kgo_admin_auth (id, passcode)
VALUES ('default', 'admin1234')
ON CONFLICT (id) DO UPDATE
  SET passcode = EXCLUDED.passcode;

-- 3. Row Level Security (RLS) 설정
ALTER TABLE public.kgo_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.kgo_admin_auth ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read kgo_settings" ON public.kgo_settings;
CREATE POLICY "Allow public read kgo_settings"
  ON public.kgo_settings FOR SELECT
  TO anon, authenticated
  USING (true);

-- 4. 관리자 비밀번호 검증 후 서버 URL을 갱신하는 RPC 함수
CREATE OR REPLACE FUNCTION public.update_kgo_server_url(p_passcode text, p_new_url text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_passcode text;
  v_updated timestamptz;
BEGIN
  SELECT passcode INTO v_passcode FROM public.kgo_admin_auth WHERE id = 'default';
  IF v_passcode IS NULL OR v_passcode <> p_passcode THEN
    RAISE EXCEPTION 'Invalid admin passcode' USING ERRCODE = '28000';
  END IF;

  INSERT INTO public.kgo_settings (id, server_url, updated_at)
  VALUES ('default', p_new_url, now())
  ON CONFLICT (id) DO UPDATE
    SET server_url = EXCLUDED.server_url,
        updated_at = now()
  RETURNING updated_at INTO v_updated;

  RETURN jsonb_build_object('ok', true, 'server_url', p_new_url, 'updated_at', v_updated);
END;
$$;

-- 5. 관리자 비밀번호 변경 동기화 RPC 함수
CREATE OR REPLACE FUNCTION public.update_kgo_passcode(p_old_passcode text, p_new_passcode text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_passcode text;
BEGIN
  SELECT passcode INTO v_passcode FROM public.kgo_admin_auth WHERE id = 'default';
  IF v_passcode IS NULL OR v_passcode <> p_old_passcode THEN
    RAISE EXCEPTION 'Invalid admin passcode' USING ERRCODE = '28000';
  END IF;
  IF length(trim(p_new_passcode)) < 4 THEN
    RAISE EXCEPTION 'Passcode must be at least 4 characters';
  END IF;

  UPDATE public.kgo_admin_auth SET passcode = p_new_passcode WHERE id = 'default';
  RETURN jsonb_build_object('ok', true);
END;
$$;

-- 6. anon / authenticated 실행 권한 부여 및 스키마 캐시 리로드
GRANT SELECT ON public.kgo_settings TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_kgo_server_url(text, text) TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_kgo_passcode(text, text) TO anon, authenticated;

-- ============================================================================
-- 7. Gmail(Google OAuth) 로그인 사용자 프로필 테이블 및 자동 생성 트리거
-- ============================================================================
CREATE TABLE IF NOT EXISTS public.kgo_profiles (
  id uuid PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email text NOT NULL,
  player_name text NOT NULL,
  avatar_url text,
  rank_label text DEFAULT '입문',
  updated_at timestamptz DEFAULT now()
);

ALTER TABLE public.kgo_profiles ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Allow public read kgo_profiles" ON public.kgo_profiles;
CREATE POLICY "Allow public read kgo_profiles"
  ON public.kgo_profiles FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Allow self insert kgo_profiles" ON public.kgo_profiles;
CREATE POLICY "Allow self insert kgo_profiles"
  ON public.kgo_profiles FOR INSERT
  TO authenticated
  WITH CHECK (auth.uid() = id);

DROP POLICY IF EXISTS "Allow self update kgo_profiles" ON public.kgo_profiles;
CREATE POLICY "Allow self update kgo_profiles"
  ON public.kgo_profiles FOR UPDATE
  TO authenticated
  USING (auth.uid() = id)
  WITH CHECK (auth.uid() = id);

CREATE OR REPLACE FUNCTION public.handle_new_kgo_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_name text;
  v_avatar text;
BEGIN
  v_name := COALESCE(
    NULLIF(trim(new.raw_user_meta_data->>'full_name'), ''),
    NULLIF(trim(new.raw_user_meta_data->>'name'), ''),
    NULLIF(split_part(COALESCE(new.email, ''), '@', 1), ''),
    '대국자'
  );
  v_avatar := new.raw_user_meta_data->>'avatar_url';

  INSERT INTO public.kgo_profiles (id, email, player_name, avatar_url, updated_at)
  VALUES (new.id, COALESCE(new.email, ''), v_name, v_avatar, now())
  ON CONFLICT (id) DO NOTHING;

  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_kgo ON auth.users;
CREATE TRIGGER on_auth_user_created_kgo
  AFTER INSERT ON auth.users
  FOR EACH ROW
  EXECUTE FUNCTION public.handle_new_kgo_user();

GRANT SELECT ON public.kgo_profiles TO anon, authenticated;
GRANT INSERT, UPDATE ON public.kgo_profiles TO authenticated;

NOTIFY pgrst, 'reload schema';
