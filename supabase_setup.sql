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

NOTIFY pgrst, 'reload schema';
