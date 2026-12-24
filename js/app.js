(() => {
  const DEFAULT_SERVER_URL = 'http://127.0.0.1:5059/';
  const STORAGE_KEYS = {
    THEME: 'kgo_theme',
    SERVER_URL: 'kgo_server_url',
    ADMIN_PW: 'kgo_admin_pw',
    PROFILE_RANK_CACHE: 'kgo_profile_rank_cache',
  };

  // 공통 12단계 기력 체계 (Baduk baduk/ai_difficulty.py DIFFICULTIES와 단일 기준)
  const KGO_RANK_LEVELS = [
    { level: 1, title: '입문', target_rank: '20~18급', label: '1단계 · 입문 (20~18급)', badge: '1단계 입문' },
    { level: 2, title: '초급 Ⅰ', target_rank: '14~11급', label: '2단계 · 초급 Ⅰ (14~11급)', badge: '2단계 초급 Ⅰ' },
    { level: 3, title: '초급 Ⅱ', target_rank: '10~7급', label: '3단계 · 초급 Ⅱ (10~7급)', badge: '3단계 초급 Ⅱ' },
    { level: 4, title: '중급 Ⅰ', target_rank: '6~4급', label: '4단계 · 중급 Ⅰ (6~4급)', badge: '4단계 중급 Ⅰ' },
    { level: 5, title: '중급 Ⅱ', target_rank: '3~1급', label: '5단계 · 중급 Ⅱ (3~1급)', badge: '5단계 중급 Ⅱ' },
    { level: 6, title: '상급 Ⅰ', target_rank: '초단', label: '6단계 · 상급 Ⅰ (초단)', badge: '6단계 초단' },
    { level: 7, title: '상급 Ⅱ', target_rank: '2단', label: '7단계 · 상급 Ⅱ (2단)', badge: '7단계 2단' },
    { level: 8, title: '상급 Ⅲ', target_rank: '3단', label: '8단계 · 상급 Ⅲ (3단)', badge: '8단계 3단' },
    { level: 9, title: '최상급 Ⅰ', target_rank: '4단', label: '9단계 · 최상급 Ⅰ (4단)', badge: '9단계 4단' },
    { level: 10, title: '최상급 Ⅱ', target_rank: '5단', label: '10단계 · 최상급 Ⅱ (5단)', badge: '10단계 5단' },
    { level: 11, title: '명인급 Ⅰ', target_rank: '온라인 6~7단', label: '11단계 · 명인급 Ⅰ (온라인 6~7단)', badge: '11단계 6~7단' },
    { level: 12, title: '명인급 Ⅱ', target_rank: '온라인 8~9단', label: '12단계 · 명인급 Ⅱ (온라인 8~9단)', badge: '12단계 8~9단' },
  ];

  function resolveRankLevel(raw) {
    if (raw === null || raw === undefined) return null;
    if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1 && raw <= 12) return raw;
    const s = String(raw).trim();
    if (!s || s === '미입력' || s.toUpperCase() === 'AI') return null;
    if (/^\d+$/.test(s)) {
      const n = parseInt(s, 10);
      return (n >= 1 && n <= 12) ? n : null;
    }
    const mStage = s.match(/(\d{1,2})\s*단계/);
    if (mStage) {
      const n = parseInt(mStage[1], 10);
      if (n >= 1 && n <= 12) return n;
    }
    const mDan = s.match(/(\d{1,2})\s*단/);
    if (mDan) {
      const d = parseInt(mDan[1], 10);
      if (d >= 8) return 12;
      if (d >= 6) return 11;
      if (d === 5) return 10;
      if (d === 4) return 9;
      if (d === 3) return 8;
      if (d === 2) return 7;
      if (d === 1) return 6;
    }
    if (s.includes('초단')) return 6;
    const mKyu = s.match(/(\d{1,2})\s*급/);
    if (mKyu) {
      const k = parseInt(mKyu[1], 10);
      if (k >= 15) return 1;
      if (k >= 11) return 2;
      if (k >= 7) return 3;
      if (k >= 4) return 4;
      if (k >= 1) return 5;
    }
    const low = s.toLowerCase();
    if (s.includes('입문') || low === 'beginner') return 1;
    if (s.includes('초급') || low === 'elementary') return 2;
    if (s.includes('중급') || low === 'intermediate') return 4;
    if (s.includes('최상급')) return 9;
    if (s.includes('명인') || s.includes('프로') || low === 'pro') return 12;
    if (s.includes('고급') || s.includes('상급') || s.includes('유단자') || low === 'high') return 6;
    return null;
  }

  function getRankPreset(levelOrRaw) {
    const lv = resolveRankLevel(levelOrRaw) || 1;
    return KGO_RANK_LEVELS[lv - 1] || KGO_RANK_LEVELS[0];
  }

  function getSupabaseConfig() {
    const cfg = window.KGO_CONFIG || {};
    return {
      url: normalizeServerUrl(cfg.SUPABASE_URL || ''),
      anonKey: (cfg.SUPABASE_ANON_KEY || '').trim(),
    };
  }

  function isMobileDevice() {
    return window.innerWidth <= 768 || /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent);
  }

  function isLocalHostEnv() {
    return location.hostname === '127.0.0.1' || location.hostname === 'localhost' || location.protocol === 'file:';
  }

  function isLoopbackUrl(url) {
    return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(url || '');
  }

  function isNgrokUrl(url) {
    return /ngrok/i.test(url || '');
  }

  function buildServerHeaders(url, extra = {}) {
    const headers = { ...extra };
    if (isNgrokUrl(url)) {
      headers['ngrok-skip-browser-warning'] = 'true';
    }
    return headers;
  }

  function isUsableServerUrl(url) {
    if (!url || !/^https?:\/\//i.test(url)) return false;
    if (isLoopbackUrl(url) && (isMobileDevice() || !isLocalHostEnv())) return false;
    return true;
  }

  function navigateToGameRoom(url, forceSameTab = false) {
    if (forceSameTab || isMobileDevice()) {
      window.location.href = url;
      return;
    }
    const win = window.open(url, '_blank', 'noopener');
    if (!win) {
      window.location.href = url;
    }
  }

  // =========================================================================
  // 1. 유틸리티 & 토스트
  // =========================================================================
  function showToast(message) {
    const container = document.getElementById('toast-container');
    if (!container) return;
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = message;
    container.appendChild(toast);
    setTimeout(() => {
      toast.remove();
    }, 3500);
  }

  function normalizeServerUrl(raw) {
    const trimmed = (raw || '').trim();
    if (!trimmed) return '';
    return trimmed.endsWith('/') ? trimmed : `${trimmed}/`;
  }

  function getServerUrl() {
    const saved = localStorage.getItem(STORAGE_KEYS.SERVER_URL);
    if (saved && /^https?:\/\//i.test(saved.trim())) {
      return normalizeServerUrl(saved);
    }
    return isLocalHostEnv() ? DEFAULT_SERVER_URL : '';
  }

  function getAdminPassword() {
    return localStorage.getItem(STORAGE_KEYS.ADMIN_PW) || 'admin1234';
  }

  function formatCoord(x, y, size) {
    const cols = 'ABCDEFGHJKLMNOPQRST'; // 바둑 좌표는 I 제외
    const col = cols[x] || 'A';
    const row = size - y;
    return `${col}${row}`;
  }

  // URL 쿼리 파라미터(?server=https://xxxx.trycloudflare.com) 자동 저장 및 동기화
  (function syncServerFromQueryParam() {
    const params = new URLSearchParams(window.location.search);
    const serverParam = params.get('server');
    if (serverParam && /^https?:\/\//i.test(serverParam.trim())) {
      const normalized = normalizeServerUrl(serverParam);
      localStorage.setItem(STORAGE_KEYS.SERVER_URL, normalized);
      window.addEventListener('DOMContentLoaded', () => {
        showToast(`서버 주소가 자동 동기화되었습니다: ${normalized}`);
      });
    }
  })();

  // =========================================================================
  // 2. 테마 & 사운드 & 모바일 내비게이션
  // =========================================================================
  const rootEl = document.documentElement;
  const savedTheme = localStorage.getItem(STORAGE_KEYS.THEME) || 'light';
  rootEl.setAttribute('data-theme', savedTheme);

  document.getElementById('theme-toggle')?.addEventListener('click', () => {
    const next = rootEl.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
    rootEl.setAttribute('data-theme', next);
    localStorage.setItem(STORAGE_KEYS.THEME, next);
  });

  const soundBtn = document.getElementById('sound-toggle');
  if (soundBtn && window.kgoAudio) {
    soundBtn.setAttribute('aria-pressed', String(window.kgoAudio.isEnabled()));
    soundBtn.addEventListener('click', () => {
      const next = !window.kgoAudio.isEnabled();
      window.kgoAudio.setEnabled(next);
      soundBtn.setAttribute('aria-pressed', String(next));
      showToast(next ? '착수음이 켜졌습니다.' : '착수음이 음소거되었습니다.');
    });
  }

  // 좌측 상단 브랜드 로고 클릭 시 최상단(0, 0)으로 부드럽게 스크롤 및 해시 정리
  document.getElementById('brand-home-link')?.addEventListener('click', (e) => {
    e.preventDefault();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    if (window.location.hash) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search);
    }
  });

  // =========================================================================
  // 3. 주요 기능 안내 탭 UI
  // =========================================================================
  const TAB_CONTENT = {
    ai: {
      badge: 'AI 대국 모드',
      sub: 'DualHeadResNet + PUCT MCTS',
      desc: '입문, 초급, 중급, 고급, 최강(프로급) 5단계 기력 설정을 통해 내 실력에 꼭 맞는 AI와 대국할 수 있습니다.',
      rows: [
        { left: '입문 ~ 초급 (9×9 권장)', right: '탐색 100회 · 빠른 응답', tag: '입문 추천' },
        { left: '중급 ~ 고급 (19×19 정식)', right: '탐색 800회 · 균형 포석', tag: '인기 모드' },
        { left: '최강 · 프로급', right: 'PUCT 배치 심층 수읽기', tag: '고수 도전' },
      ],
    },
    online: {
      badge: '실시간 온라인 대국',
      sub: '최대 10명 동시 접속 지원',
      desc: '링크 공유만으로 친구 또는 동호회 회원과 즉시 대국방을 개설하고, 다른 대국을 실시간으로 관전할 수 있습니다.',
      rows: [
        { left: '친선 대국방 개설', right: '19×19 / 9×9 자유 설정', tag: '즉시 입장' },
        { left: '실시간 관전 모드', right: '대국 중 채팅·수순 동기화', tag: '최대 10명' },
        { left: 'cloudflared 터널 연동', right: '방화벽 제약 없는 외부 접속', tag: '무중단' },
      ],
    },
    analysis: {
      badge: '실시간 형세분석 & 패스',
      sub: 'Value Head + 반투명 영역 시각화',
      desc: '국면별 승률 변화 그래프와 반투명 흑·백 집 예상 영역을 확인하고, 종국 시 패스(Pass) 및 계가를 진행합니다.',
      rows: [
        { left: '현재 형세 판단', right: '흑 승률 58.2% (흑 +3.5집)', tag: '실시간' },
        { left: '반투명 집 시각화', right: '사활 및 확정집 색상 오버레이', tag: '직관적' },
        { left: '자동 계가 & 패스', right: '덤 6.5집 기준 정밀 계산', tag: '종국 지원' },
      ],
    },
    sgf: {
      badge: '기보 저장 및 복기',
      sub: '표준 SGF 포맷 100% 호환',
      desc: '대국이 끝나면 SGF 파일로 기보를 다운로드하거나, 원하는 수순으로 즉시 이동해 AI 추천 수와 비교 복기할 수 있습니다.',
      rows: [
        { left: 'SGF 기보 내보내기', right: 'K-Go_20261211_19x19.sgf', tag: '표준 포맷' },
        { left: '수순별 타임라인 복기', right: '1수 ~ 종국까지 자유 이동', tag: '복기 지원' },
        { left: 'AI 참고도 비교', right: '승률 급변 구간 자동 표시', tag: '학습 최적화' },
      ],
    },
  };

  function renderFeatureTab(key) {
    const data = TAB_CONTENT[key];
    const badgeEl = document.getElementById('preview-badge');
    const subEl = document.getElementById('preview-sub');
    const descEl = document.getElementById('preview-desc');
    const stage = document.getElementById('preview-stage');
    if (!data || !badgeEl || !subEl || !descEl || !stage) return;

    badgeEl.textContent = data.badge;
    subEl.textContent = data.sub;
    descEl.textContent = data.desc;
    stage.innerHTML = data.rows
      .map(
        (r) => `
      <div class="mockup-row">
        <div>
          <strong>${r.left}</strong>
          <div style="font-size:0.8rem;color:var(--text-muted);">${r.right}</div>
        </div>
        <span class="mockup-tag">${r.tag}</span>
      </div>
    `
      )
      .join('');
  }

  document.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.tab-btn').forEach((b) => {
        b.classList.remove('active');
        b.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('active');
      btn.setAttribute('aria-selected', 'true');
      renderFeatureTab(btn.dataset.tab);
    });
  });
  renderFeatureTab('ai');

  // =========================================================================
  // 5. 대국 모드 런처 (Play Mode Gateway) & 내장 연습 대국실
  // =========================================================================
  const launcherState = {
    mode: 'ai',
    size: '19',
    level: 'high',
    color: 'black',
  };

  // =========================================================================
  // 4-1. Gmail(Google OAuth) 소셜 로그인 & kgo_profiles 동기화
  // =========================================================================
  let currentKgoUser = null; // { uid, email, player_name, avatar_url, rank_level, rank_label }
  const sbCfg = getSupabaseConfig();
  const supabaseClient =
    window.supabase && sbCfg.url && sbCfg.anonKey
      ? window.supabase.createClient(sbCfg.url.replace(/\/$/, ''), sbCfg.anonKey)
      : null;

  const authLoginBtn = document.getElementById('auth-login-btn');
  const authProfileWrap = document.getElementById('auth-profile-wrap');
  const authProfileBtn = document.getElementById('auth-profile-btn');
  const authDropdown = document.getElementById('auth-dropdown');
  const authAvatar = document.getElementById('auth-avatar');
  const authPlayerLabel = document.getElementById('auth-player-label');
  const authEmailText = document.getElementById('auth-email-text');
  const authNameInput = document.getElementById('auth-name-input');
  const authRankSelect = document.getElementById('auth-rank-select');

  function deriveDefaultPlayerName(user) {
    const meta = user?.user_metadata || {};
    const raw = (meta.full_name || meta.name || '').trim();
    if (raw) return raw;
    if (user?.email) return user.email.split('@')[0];
    return '대국자';
  }

  function renderAuthUI() {
    if (!authLoginBtn || !authProfileWrap) return;
    if (!currentKgoUser) {
      authLoginBtn.removeAttribute('hidden');
      authProfileWrap.setAttribute('hidden', '');
      authDropdown?.setAttribute('hidden', '');
      return;
    }
    authLoginBtn.setAttribute('hidden', '');
    authProfileWrap.removeAttribute('hidden');
    if (authPlayerLabel) authPlayerLabel.textContent = `${currentKgoUser.player_name}님`;
    if (authEmailText) authEmailText.textContent = currentKgoUser.email || '';
    if (authNameInput) authNameInput.value = currentKgoUser.player_name || '';
    if (authRankSelect) {
      const preset = getRankPreset(currentKgoUser.rank_level || currentKgoUser.rank_label);
      authRankSelect.value = String(preset.level);
    }
    if (authAvatar) {
      if (currentKgoUser.avatar_url) {
        authAvatar.src = currentKgoUser.avatar_url;
        authAvatar.removeAttribute('hidden');
      } else {
        authAvatar.setAttribute('hidden', '');
      }
    }
  }

  async function loadOrSyncKgoProfile(user) {
    if (!user) {
      currentKgoUser = null;
      renderAuthUI();
      return;
    }
    const fallbackName = deriveDefaultPlayerName(user);
    const fallbackAvatar = user.user_metadata?.avatar_url || '';
    const fallbackPreset = getRankPreset(1);
    let profile = {
      uid: user.id,
      email: user.email || '',
      player_name: fallbackName,
      avatar_url: fallbackAvatar,
      rank_level: fallbackPreset.level,
      rank_label: fallbackPreset.label,
    };

    try {
      const cachedRankRaw = localStorage.getItem(STORAGE_KEYS.PROFILE_RANK_CACHE);
      if (cachedRankRaw) {
        const cachedRank = JSON.parse(cachedRankRaw);
        if (cachedRank && cachedRank.uid === user.id) {
          const cp = getRankPreset(cachedRank.rank_level || cachedRank.rank_label);
          profile.rank_level = cp.level;
          profile.rank_label = cp.label;
        }
      }
    } catch {}

    if (supabaseClient) {
      try {
        const { data, error } = await supabaseClient
          .from('kgo_profiles')
          .select('id, email, player_name, avatar_url, rank_label')
          .eq('id', user.id)
          .maybeSingle();

        if (!error && data) {
          const preset = getRankPreset(data.rank_label || profile.rank_level || 1);
          profile = {
            uid: user.id,
            email: data.email || user.email || '',
            player_name: data.player_name || fallbackName,
            avatar_url: data.avatar_url || fallbackAvatar,
            rank_level: preset.level,
            rank_label: preset.label,
          };
          try {
            localStorage.setItem(STORAGE_KEYS.PROFILE_RANK_CACHE, JSON.stringify({
              uid: user.id,
              rank_level: preset.level,
              rank_label: preset.label,
            }));
          } catch {}
        } else if (!error && !data) {
          await supabaseClient.from('kgo_profiles').upsert({
            id: user.id,
            email: user.email || '',
            player_name: fallbackName,
            avatar_url: fallbackAvatar,
            rank_label: profile.rank_label,
          });
        }
      } catch {
        // Fallback to metadata if table not yet created
      }
    }

    currentKgoUser = profile;
    renderAuthUI();
    syncLauncherUI();
  }

  authLoginBtn?.addEventListener('click', async () => {
    if (!supabaseClient) {
      showToast('Supabase 클라이언트 설정을 찾을 수 없습니다.');
      return;
    }
    const { error } = await supabaseClient.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo: window.location.origin + window.location.pathname,
      },
    });
    if (error) {
      showToast(`로그인 실패: ${error.message}`);
    }
  });

  authProfileBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!authDropdown) return;
    const isHidden = authDropdown.hasAttribute('hidden');
    if (isHidden) {
      authDropdown.removeAttribute('hidden');
      authProfileBtn.setAttribute('aria-expanded', 'true');
    } else {
      authDropdown.setAttribute('hidden', '');
      authProfileBtn.setAttribute('aria-expanded', 'false');
    }
  });

  document.addEventListener('click', (e) => {
    if (authProfileWrap && !authProfileWrap.contains(e.target)) {
      authDropdown?.setAttribute('hidden', '');
      authProfileBtn?.setAttribute('aria-expanded', 'false');
    }
  });

  document.getElementById('auth-save-profile-btn')?.addEventListener('click', async () => {
    if (!currentKgoUser) return;
    const newName = (authNameInput?.value || '').trim();
    const selectedLevel = resolveRankLevel(authRankSelect?.value) || 1;
    const preset = getRankPreset(selectedLevel);
    if (!newName) {
      showToast('대국명을 입력해 주세요.');
      return;
    }
    if (supabaseClient) {
      const { error } = await supabaseClient
        .from('kgo_profiles')
        .upsert({
          id: currentKgoUser.uid,
          email: currentKgoUser.email,
          player_name: newName,
          avatar_url: currentKgoUser.avatar_url,
          rank_label: preset.label,
          updated_at: new Date().toISOString(),
        });
      if (error) {
        showToast(`프로필 저장 실패: ${error.message}`);
        return;
      }
    }
    currentKgoUser.player_name = newName;
    currentKgoUser.rank_level = preset.level;
    currentKgoUser.rank_label = preset.label;
    try {
      localStorage.setItem(STORAGE_KEYS.PROFILE_RANK_CACHE, JSON.stringify({
        uid: currentKgoUser.uid,
        rank_level: preset.level,
        rank_label: preset.label,
      }));
    } catch {}
    renderAuthUI();
    syncLauncherUI();
    authDropdown?.setAttribute('hidden', '');
    showToast(`대국명 '${newName}' · ${preset.label}(으)로 저장되었습니다.`);
  });

  document.getElementById('auth-logout-btn')?.addEventListener('click', async () => {
    if (supabaseClient) {
      await supabaseClient.auth.signOut();
    }
    currentKgoUser = null;
    renderAuthUI();
    syncLauncherUI();
    showToast('로그아웃되었습니다.');
  });

  // K-Go 문제장 OAuth Return Bridge (정확한 운영 HTTPS /situation + 브라우저 연결 일회용 코드)
  const KGO_AUTH_RETURN_CTX_KEY = 'kgo_auth_return_ctx';
  const KGO_AUTH_RETURN_CTX_LS_KEY = 'kgo_auth_return_ctx_ls';
  const KGO_AUTH_RETURN_LEGACY_KEYS = ['kgo_auth_return_url', 'kgo_auth_return_url_ls'];
  const KGO_AUTH_RETURN_TTL_MS = 10 * 60 * 1000;
  const KGO_FLOW_ID_RE = /^[A-Za-z0-9_-]{16,128}$/;

  let authoritativeRemoteServerUrl = '';
  let authoritativeServerUrlPromise = null;

  function setAuthoritativeRemoteServerUrl(raw) {
    try {
      const u = new URL((raw || '').trim());
      if (u.protocol === 'https:' && !u.username && !u.password && u.hostname) {
        authoritativeRemoteServerUrl = u.origin;
        return authoritativeRemoteServerUrl;
      }
    } catch {}
    return '';
  }

  function resolveAuthoritativeServerUrl() {
    if (authoritativeRemoteServerUrl) {
      return Promise.resolve(authoritativeRemoteServerUrl);
    }
    if (authoritativeServerUrlPromise) {
      return authoritativeServerUrlPromise;
    }
    const sb = getSupabaseConfig();
    if (!sb.url || !sb.anonKey) {
      return Promise.resolve('');
    }
    authoritativeServerUrlPromise = fetch(
      `${sb.url}rest/v1/kgo_settings?id=eq.default&select=server_url`,
      {
        headers: {
          apikey: sb.anonKey,
          Authorization: `Bearer ${sb.anonKey}`,
        },
        cache: 'no-store',
      }
    )
      .then((res) => (res.ok ? res.json() : []))
      .then((rows) => {
        const row = Array.isArray(rows) ? rows[0] : null;
        return row && row.server_url ? setAuthoritativeRemoteServerUrl(row.server_url) : '';
      })
      .catch(() => '')
      .finally(() => {
        authoritativeServerUrlPromise = null;
      });
    return authoritativeServerUrlPromise;
  }

  function clearAuthReturnContext() {
    try {
      sessionStorage.removeItem(KGO_AUTH_RETURN_CTX_KEY);
      for (const k of KGO_AUTH_RETURN_LEGACY_KEYS) sessionStorage.removeItem(k);
    } catch {}
    try {
      localStorage.removeItem(KGO_AUTH_RETURN_CTX_LS_KEY);
      for (const k of KGO_AUTH_RETURN_LEGACY_KEYS) localStorage.removeItem(k);
    } catch {}
  }

  function saveAuthReturnContext(ctx) {
    const payload = JSON.stringify({ url: ctx.url, flowId: ctx.flowId, ts: Date.now() });
    try {
      sessionStorage.setItem(KGO_AUTH_RETURN_CTX_KEY, payload);
    } catch {}
    try {
      localStorage.setItem(KGO_AUTH_RETURN_CTX_LS_KEY, payload);
    } catch {}
  }

  function readAuthReturnContext() {
    const parseValid = (raw) => {
      if (!raw) return null;
      try {
        const obj = JSON.parse(raw);
        if (
          obj &&
          typeof obj.url === 'string' &&
          typeof obj.flowId === 'string' &&
          KGO_FLOW_ID_RE.test(obj.flowId) &&
          typeof obj.ts === 'number' &&
          Date.now() - obj.ts <= KGO_AUTH_RETURN_TTL_MS
        ) {
          return { url: obj.url, flowId: obj.flowId };
        }
      } catch {}
      return null;
    };
    try {
      const sCtx = parseValid(sessionStorage.getItem(KGO_AUTH_RETURN_CTX_KEY));
      if (sCtx) return sCtx;
    } catch {}
    try {
      const lCtx = parseValid(localStorage.getItem(KGO_AUTH_RETURN_CTX_LS_KEY));
      if (lCtx) return lCtx;
    } catch {}
    clearAuthReturnContext();
    return null;
  }

  function isAllowedAuthReturnUrl(raw, authoritativeUrl) {
    if (!raw || typeof raw !== 'string' || !authoritativeUrl || typeof authoritativeUrl !== 'string') {
      return false;
    }
    try {
      const allowed = new URL(authoritativeUrl.trim());
      if (allowed.protocol !== 'https:' || allowed.username || allowed.password || !allowed.hostname) {
        return false;
      }
      const u = new URL(raw.trim());
      if (u.protocol !== 'https:' || u.username || u.password) return false;
      if (u.origin !== allowed.origin) return false;
      if (u.pathname !== '/situation') return false;
      return true;
    } catch {
      return false;
    }
  }

  const _initParams = new URLSearchParams(window.location.search);
  const _authReturnParam = _initParams.get('kgo_auth_return');
  const _flowIdParam = (_initParams.get('kgo_flow') || '').trim();
  const _reauthParam = _initParams.get('kgo_reauth') === '1';
  if (_authReturnParam || _flowIdParam || _reauthParam) {
    // Strip bridge parameters immediately from address bar
    try {
      const cleaned = new URL(window.location.href);
      cleaned.searchParams.delete('kgo_auth_return');
      cleaned.searchParams.delete('kgo_flow');
      cleaned.searchParams.delete('kgo_reauth');
      window.history.replaceState(null, '', cleaned.pathname + cleaned.search + cleaned.hash);
    } catch {}
  }

  let _shouldAutoLaunchOAuth = false;
  let _reauthInProgress = Boolean(_authReturnParam && _flowIdParam && _reauthParam);
  let _authCodeExchangeInFlight = false;

  const _authBridgeReadyPromise = (async () => {
    const authUrl = await resolveAuthoritativeServerUrl();
    if (_authReturnParam) {
      if (isAllowedAuthReturnUrl(_authReturnParam, authUrl) && KGO_FLOW_ID_RE.test(_flowIdParam)) {
        const canonical = new URL(_authReturnParam.trim());
        saveAuthReturnContext({ url: `${canonical.origin}/situation`, flowId: _flowIdParam });
        _shouldAutoLaunchOAuth = true;
      } else {
        clearAuthReturnContext();
        _reauthInProgress = false;
        _shouldAutoLaunchOAuth = false;
        showToast('허용되지 않은 복귀 주소이거나 유효하지 않은 로그인 요청입니다.');
      }
    }
    return authUrl;
  })();

  async function tryCompleteAuthReturn(session) {
    const authUrl = await _authBridgeReadyPromise;
    if (_reauthInProgress || _authCodeExchangeInFlight) return false;
    if (!session || !session.access_token) return false;
    const ctx = readAuthReturnContext();
    if (!ctx) return false;
    if (!isAllowedAuthReturnUrl(ctx.url, authUrl)) {
      clearAuthReturnContext();
      return false;
    }

    _authCodeExchangeInFlight = true;
    try {
      const targetOrigin = new URL(ctx.url).origin;
      const res = await fetch(`${targetOrigin}/api/auth/code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ access_token: session.access_token, flow_id: ctx.flowId }),
        cache: 'no-store',
      });
      const data = await res.json().catch(() => ({ ok: false }));
      if (!res.ok || !data.ok || !data.code) {
        clearAuthReturnContext();
        _authCodeExchangeInFlight = false;
        showToast(data.error || '일회용 로그인 코드 발급에 실패했습니다. 대국실에서 다시 로그인해 주세요.');
        return false;
      }
      clearAuthReturnContext();
      const dest = new URL(`${targetOrigin}/situation`);
      dest.searchParams.set('kgo_code', data.code);
      window.location.replace(dest.toString());
      return true;
    } catch {
      clearAuthReturnContext();
      _authCodeExchangeInFlight = false;
      showToast('로그인 코드 발급 연결에 실패했습니다. 대국실에서 다시 로그인해 주세요.');
      return false;
    }
  }

  if (supabaseClient) {
    supabaseClient.auth.getSession().then(async ({ data }) => {
      await _authBridgeReadyPromise;
      const session = data?.session || null;
      if (_reauthInProgress) {
        showToast('다른 Google 계정 선택 화면으로 이동합니다...');
        try {
          await supabaseClient.auth.signOut();
        } catch {}
        _reauthInProgress = false;
        const { error } = await supabaseClient.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: window.location.origin + window.location.pathname,
            queryParams: { prompt: 'select_account' },
          },
        });
        if (error) {
          showToast(`로그인 버튼을 눌러 계속해 주세요: ${error.message}`);
        }
        return;
      }
      let activeSession = session;
      if (activeSession && activeSession.expires_at && activeSession.expires_at * 1000 - Date.now() < 30000) {
        try {
          const refreshed = await supabaseClient.auth.refreshSession();
          activeSession = refreshed?.data?.session || activeSession;
        } catch {}
      }
      if (await tryCompleteAuthReturn(activeSession)) return;
      loadOrSyncKgoProfile(activeSession?.user || null);
      if (_shouldAutoLaunchOAuth && !activeSession) {
        showToast('개인 문제장 사용을 위해 Google 로그인으로 이동합니다...');
        const { error } = await supabaseClient.auth.signInWithOAuth({
          provider: 'google',
          options: {
            redirectTo: window.location.origin + window.location.pathname,
          },
        });
        if (error) {
          showToast(`로그인 버튼을 눌러 계속해 주세요: ${error.message}`);
        }
      }
    });
    supabaseClient.auth.onAuthStateChange(async (_event, session) => {
      await _authBridgeReadyPromise;
      if (await tryCompleteAuthReturn(session)) return;
      loadOrSyncKgoProfile(session?.user || null);
    });
  }

  const levelGroup = document.getElementById('launcher-level-group');
  const levelSelect = document.getElementById('launcher-level');
  const launcherServerUrlEl = document.getElementById('launcher-server-url');
  const launcherTargetUrlEl = document.getElementById('launcher-target-url');
  const launcherServerBadge = document.getElementById('launcher-server-badge');

  function buildTargetPlayUrl() {
    const base = getServerUrl();
    if (!base) return '관리자 모드에서 서버 URL을 등록해 주세요';
    const params = new URLSearchParams({
      mode: launcherState.mode,
      size: launcherState.size,
      color: launcherState.color,
    });
    if (launcherState.mode === 'ai') {
      params.set('level', launcherState.level);
    }
    if (currentKgoUser) {
      const loginId = currentKgoUser.player_name || (currentKgoUser.email ? currentKgoUser.email.split('@')[0] : '');
      const preset = getRankPreset(currentKgoUser.rank_level || currentKgoUser.rank_label);
      if (loginId) {
        params.set('player', loginId);
        params.set('player_id', loginId);
        params.set('login_id', loginId);
      }
      params.set('rank_level', String(preset.level));
      params.set('rank', preset.label);
      params.set('ai_level', String(preset.level));
      if (launcherState.mode === 'ai') {
        params.set('level', String(preset.level));
      }
      if (currentKgoUser.email) params.set('email', currentKgoUser.email);
      if (currentKgoUser.uid) params.set('uid', currentKgoUser.uid);
    }
    return `${base}?${params.toString()}`;
  }

  function syncLauncherUI() {
    const serverUrl = getServerUrl();
    if (launcherServerUrlEl) {
      launcherServerUrlEl.textContent = serverUrl || '관리자 모드에서 서버 URL을 등록해 주세요';
    }
    if (launcherTargetUrlEl) {
      launcherTargetUrlEl.textContent = buildTargetPlayUrl();
    }
    if (levelGroup) {
      levelGroup.style.display = launcherState.mode === 'ai' ? 'flex' : 'none';
    }
  }

  document.querySelectorAll('[data-option-group]').forEach((group) => {
    const key = group.dataset.optionGroup;
    group.querySelectorAll('.seg-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        group.querySelectorAll('.seg-btn').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        launcherState[key] = btn.dataset.value;
        syncLauncherUI();
      });
    });
  });

  levelSelect?.addEventListener('change', () => {
    launcherState.level = levelSelect.value;
    syncLauncherUI();
  });

  async function checkServerPing(url) {
    const start = performance.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const normalized = normalizeServerUrl(url);
      const target = `${normalized}api/status`;
      const headers = buildServerHeaders(normalized);
      const fetchOpts = {
        signal: controller.signal,
        cache: 'no-store',
      };
      if (Object.keys(headers).length > 0) {
        fetchOpts.headers = headers;
      }
      const res = await fetch(target, fetchOpts);
      clearTimeout(timer);
      const latency = Math.round(performance.now() - start);
      if (!res.ok) return { ok: false, latency, data: null };
      const data = await res.json();
      return { ok: data?.status === 'ok', latency, data };
    } catch {
      clearTimeout(timer);
      return { ok: false, latency: null, data: null };
    }
  }

  const heroServerStatusBadge = document.getElementById('hero-server-status-badge');
  let lastServerPingOk = null;
  let serverPingSeq = 0;
  let isLaunchingMatch = false;

  function applyOnlineServerBadges(active, maxU, latency = null) {
    if (launcherServerBadge) {
      launcherServerBadge.className = 'status-pill online';
      launcherServerBadge.textContent = latency != null
        ? `Online (${latency}ms · ${active}/${maxU}명)`
        : `Online (${active}/${maxU}명)`;
    }
    if (heroServerStatusBadge) {
      heroServerStatusBadge.className = 'status-pill online';
      heroServerStatusBadge.textContent = `● K-Go 서버 온라인 · 즉시 입장 가능 (${active}/${maxU}명)`;
    }
  }

  async function refreshLauncherServerStatus(overrideUrl = '') {
    const seq = ++serverPingSeq;
    const url = overrideUrl ? normalizeServerUrl(overrideUrl) : getServerUrl();
    if (!url || (isLoopbackUrl(url) && (isMobileDevice() || !isLocalHostEnv()))) {
      if (seq === serverPingSeq) {
        lastServerPingOk = false;
        if (launcherServerBadge) {
          launcherServerBadge.className = 'status-pill standby';
          launcherServerBadge.textContent = 'URL 미등록';
        }
        if (heroServerStatusBadge) {
          heroServerStatusBadge.className = 'status-pill standby';
          heroServerStatusBadge.textContent = '● K-Go 서버 대기 중 · 주소 미등록';
        }
      }
      return { ok: false, latency: null, data: null, url };
    }
    const { ok, latency, data } = await checkServerPing(url);
    if (seq !== serverPingSeq) {
      return { ok: lastServerPingOk === true, stale: true, latency, data, url };
    }
    lastServerPingOk = ok;
    if (ok) {
      const active = data?.active_users ?? 0;
      const maxU = data?.max_users ?? 10;
      applyOnlineServerBadges(active, maxU, latency);
    } else {
      if (launcherServerBadge) {
        launcherServerBadge.className = 'status-pill standby';
        launcherServerBadge.textContent = 'Standby (대기)';
      }
      if (heroServerStatusBadge) {
        heroServerStatusBadge.className = 'status-pill standby';
        heroServerStatusBadge.textContent = '● K-Go 서버 대기 중 · 하단 런처에서 확인';
      }
    }
    return { ok, latency, data, url };
  }

  async function launchKGoMatch() {
    if (isLaunchingMatch) return;
    let base = getServerUrl();

    // Fast path: known usable URL and online status -> navigate synchronously in click gesture
    if (isUsableServerUrl(base) && lastServerPingOk === true) {
      const url = buildTargetPlayUrl();
      navigateToGameRoom(url);
      showToast('K-Go 대국실로 즉시 입장합니다.');
      return;
    }

    // Recovery path: re-sync authoritative Supabase URL and re-ping before declaring server standby
    isLaunchingMatch = true;
    showToast('서버 상태를 확인한 뒤 대국실로 이동합니다...');
    try {
      await syncRemoteServerUrl(false);
      base = getServerUrl();
      if (isUsableServerUrl(base) && lastServerPingOk !== true) {
        await refreshLauncherServerStatus(base);
      }
      if (!isUsableServerUrl(base) || lastServerPingOk !== true) {
        showToast('현재 K-Go 서버가 대기 중입니다. 관리자 모드에서 서버 상태를 확인해 주세요.');
        return;
      }
      const url = buildTargetPlayUrl();
      navigateToGameRoom(url, true);
      showToast('K-Go 대국실로 즉시 입장합니다.');
    } finally {
      isLaunchingMatch = false;
    }
  }

  document.querySelectorAll('.js-quick-play-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      e.preventDefault();
      launchKGoMatch();
    });
  });

  document.getElementById('launch-match-btn')?.addEventListener('click', async () => {
    await launchKGoMatch();
  });

  // 페이지 로드 시 Supabase kgo_settings에서 최신 전역 서버 URL 동기화 (기존 localStorage 및 만료된 ?server= 파라미터보다 최우선 덮어쓰기)
  async function syncRemoteServerUrl(manual = false) {
    const cloudStatusEl = document.getElementById('admin-cloud-status');
    const sb = getSupabaseConfig();

    if (sb.url && sb.anonKey) {
      try {
        const res = await fetch(`${sb.url}rest/v1/kgo_settings?id=eq.default&select=server_url,updated_at`, {
          headers: {
            apikey: sb.anonKey,
            Authorization: `Bearer ${sb.anonKey}`,
          },
          cache: 'no-store',
        });
        if (!res.ok) {
          const errBody = await res.json().catch(() => ({}));
          throw new Error(`HTTP ${res.status}: ${errBody?.message || res.statusText}`);
        }
        const rows = await res.json();
        const row = Array.isArray(rows) ? rows[0] : null;
        if (row && row.server_url && /^https?:\/\//i.test(row.server_url)) {
          const normalized = normalizeServerUrl(row.server_url);
          setAuthoritativeRemoteServerUrl(normalized);
          localStorage.setItem(STORAGE_KEYS.SERVER_URL, normalized);

          // 만료된 ?server= 파라미터가 주소창에 남아 있으면 정리
          const urlObj = new URL(window.location.href);
          if (urlObj.searchParams.has('server')) {
            urlObj.searchParams.delete('server');
            window.history.replaceState({}, '', urlObj.toString());
          }

          syncLauncherUI();
          const pingPromise = refreshLauncherServerStatus(normalized);
          fetchAndRenderRooms();
          const updatedStr = row.updated_at ? new Date(row.updated_at).toLocaleString('ko-KR') : '';
          if (cloudStatusEl) {
            cloudStatusEl.style.color = 'var(--success)';
            cloudStatusEl.style.fontWeight = '600';
            cloudStatusEl.textContent = `Supabase 전역 동기화 완료 (모든 PC/모바일 즉시 반영)${updatedStr ? ` · ${updatedStr}` : ''}`;
          }
          if (manual) {
            showToast(`최신 서버 주소를 불러왔습니다: ${normalized}`);
          }
          await pingPromise;
          return normalized;
        }
        if (cloudStatusEl) {
          cloudStatusEl.style.color = 'var(--text-muted)';
          cloudStatusEl.textContent = 'Supabase 연결됨 · 등록된 외부 터널 URL 없음';
        }
        if (manual) {
          showToast('등록된 외부 터널 URL이 없습니다.');
        }
      } catch (err) {
        if (cloudStatusEl) {
          cloudStatusEl.style.color = 'var(--danger)';
          cloudStatusEl.textContent = `Supabase 조회 오류: ${err.message}`;
        }
        if (manual) {
          showToast(`서버 주소 조회 실패: ${err.message}`);
        }
      }
    }

    const fallbackUrl = getServerUrl();
    if (isUsableServerUrl(fallbackUrl)) {
      await refreshLauncherServerStatus(fallbackUrl);
    } else if (isMobileDevice() || !isLocalHostEnv()) {
      await refreshLauncherServerStatus('');
    }
    fetchAndRenderRooms();
    return fallbackUrl;
  }

  document.getElementById('launcher-refresh-url-btn')?.addEventListener('click', () => {
    syncRemoteServerUrl(true);
  });

  // 내장 연습 대국실 모달
  const practiceModal = document.getElementById('practice-modal');
  const practiceCanvas = document.getElementById('practice-goban');
  let practiceBoard = null;

  function updatePracticeInfo(nextTurn = 1, moveCount = 0) {
    const modeText = launcherState.mode === 'ai' ? `AI 대국 (${launcherState.level})` : '온라인 연습';
    document.getElementById('practice-meta-text').textContent = `${modeText} · ${launcherState.size}×${launcherState.size}`;
    document.getElementById('practice-turn-text').textContent = nextTurn === 1 ? '흑번' : '백번';
    document.getElementById('practice-moves-count').textContent = `${moveCount}수`;
  }

  document.getElementById('launch-practice-btn')?.addEventListener('click', () => {
    const size = Number(launcherState.size);
    if (!practiceBoard && practiceCanvas) {
      practiceBoard = new window.GobanBoard(practiceCanvas, {
        size,
        onMove: ({ nextTurn, moveCount }) => updatePracticeInfo(nextTurn, moveCount),
      });
    } else if (practiceBoard) {
      practiceBoard.reset(size);
    }
    updatePracticeInfo(1, 0);
    practiceModal.removeAttribute('hidden');
  });

  document.getElementById('practice-undo-btn')?.addEventListener('click', () => practiceBoard?.undo());
  document.getElementById('practice-reset-btn')?.addEventListener('click', () => {
    practiceBoard?.reset(Number(launcherState.size));
    updatePracticeInfo(1, 0);
  });

  syncLauncherUI();
  syncRemoteServerUrl(false);

  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && !useDemoFallback) {
      refreshLauncherServerStatus();
      fetchAndRenderRooms();
    }
  });
  window.addEventListener('pageshow', (e) => {
    if (e.persisted && !useDemoFallback) {
      refreshLauncherServerStatus();
      fetchAndRenderRooms();
    }
  });
  window.addEventListener('online', () => {
    if (!useDemoFallback) {
      syncRemoteServerUrl(false);
    }
  });

  // =========================================================================
  // 6. 관리자 모드 인증 & 실시간 대국 모니터링 콘솔
  // =========================================================================
  const adminAuthModal = document.getElementById('admin-auth-modal');
  const adminConsoleModal = document.getElementById('admin-console-modal');
  const adminAuthForm = document.getElementById('admin-auth-form');
  const adminPwInput = document.getElementById('admin-password-input');
  const adminAuthError = document.getElementById('admin-auth-error');

  let adminAuthenticated = false;
  let monitorBoard = null;
  let selectedRoomId = null;
  let streamPaused = false;
  let pollingTimer = null;
  let isLiveServerConnected = false;
  let useDemoFallback = false;

  // 시뮬레이션(Demo) 데이터 (서버 미연결 또는 방 0개일 때 사용자 선택 시 표시)
  const mockRooms = [
    {
      room_id: 'RM-101',
      mode: 'AI 대국',
      black_player: '김바둑',
      white_player: 'K-Go Pro',
      board_size: 19,
      move_count: 142,
      status: '대국중',
      winrate_black: 56.8,
      score_lead: '흑 +2.5집',
      stones: [
        { x: 3, y: 3, color: 1 }, { x: 15, y: 3, color: 2 },
        { x: 15, y: 15, color: 1 }, { x: 3, y: 15, color: 2 },
        { x: 16, y: 5, color: 1 }, { x: 14, y: 3, color: 2 },
        { x: 5, y: 2, color: 1 }, { x: 2, y: 13, color: 2 },
        { x: 9, y: 3, color: 1 }, { x: 15, y: 11, color: 2 },
      ],
      last_move: { x: 15, y: 11, color: 2, notation: 'Q8' },
      recent_logs: [
        '139수: 흑 D16',
        '140수: 백 Q14',
        '141수: 흑 K16',
        '142수: 백 Q16',
      ],
    },
    {
      room_id: 'RM-102',
      mode: '온라인 대국',
      black_player: '이수담',
      white_player: '박명인',
      board_size: 19,
      move_count: 218,
      status: '종료임박',
      winrate_black: 38.4,
      score_lead: '백 +4.5집',
      stones: [
        { x: 3, y: 2, color: 1 }, { x: 15, y: 3, color: 2 },
        { x: 16, y: 15, color: 1 }, { x: 3, y: 15, color: 2 },
        { x: 10, y: 10, color: 1 }, { x: 9, y: 9, color: 2 },
        { x: 4, y: 4, color: 1 }, { x: 14, y: 14, color: 2 },
      ],
      last_move: { x: 14, y: 14, color: 2, notation: 'P5' },
      recent_logs: [
        '215수: 흑 P10',
        '216수: 백 K10',
        '217수: 흑 E15',
        '218수: 백 P5',
      ],
    },
    {
      room_id: 'RM-103',
      mode: 'AI 대국',
      black_player: '게스트_09',
      white_player: 'K-Go 초급',
      board_size: 9,
      move_count: 34,
      status: '대국중',
      winrate_black: 64.2,
      score_lead: '흑 +5.5집',
      stones: [
        { x: 2, y: 2, color: 1 }, { x: 6, y: 6, color: 2 },
        { x: 6, y: 2, color: 1 }, { x: 2, y: 6, color: 2 },
        { x: 4, y: 4, color: 1 }, { x: 4, y: 2, color: 2 },
      ],
      last_move: { x: 4, y: 2, color: 2, notation: 'E7' },
      recent_logs: [
        '31수: 흑 E5',
        '32수: 백 E7',
        '33수: 흑 C7',
        '34수: 백 G3',
      ],
    },
  ];

  let activeRooms = [];

  function openAdminConsole() {
    adminConsoleModal.removeAttribute('hidden');
    document.getElementById('admin-server-url-input').value = getServerUrl();
    useDemoFallback = false;
    runAdminPing();
    fetchAndRenderRooms();
    startRealtimePolling();
  }

  function closeModal(modalEl) {
    modalEl?.setAttribute('hidden', '');
    if (modalEl === adminConsoleModal && pollingTimer) {
      clearInterval(pollingTimer);
      pollingTimer = null;
    }
  }

  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = document.getElementById(btn.dataset.closeModal);
      closeModal(target);
    });
  });

  document.getElementById('admin-open-btn')?.addEventListener('click', () => {
    if (adminAuthenticated) {
      openAdminConsole();
    } else {
      adminAuthError.setAttribute('hidden', '');
      adminPwInput.value = '';
      adminAuthModal.removeAttribute('hidden');
      setTimeout(() => adminPwInput.focus(), 50);
    }
  });

  adminAuthForm?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (adminPwInput.value === getAdminPassword()) {
      adminAuthenticated = true;
      closeModal(adminAuthModal);
      openAdminConsole();
      showToast('관리자 모드로 로그인되었습니다.');
    } else {
      adminAuthError.removeAttribute('hidden');
    }
  });

  document.getElementById('admin-logout-btn')?.addEventListener('click', () => {
    adminAuthenticated = false;
    closeModal(adminConsoleModal);
    showToast('관리자 콘솔이 잠금 처리되었습니다.');
  });

  async function pushRemoteServerUrl(normalizedUrl) {
    const cloudStatusEl = document.getElementById('admin-cloud-status');
    const sb = getSupabaseConfig();
    if (!sb.url || !sb.anonKey) {
      if (cloudStatusEl) {
        cloudStatusEl.style.color = 'var(--danger)';
        cloudStatusEl.style.fontWeight = '600';
        cloudStatusEl.textContent = 'DB 저장 실패: Supabase 설정(KGO_CONFIG)이 없습니다.';
      }
      showToast('DB 저장 실패: Supabase 설정이 없습니다.');
      return false;
    }

    try {
      if (cloudStatusEl) {
        cloudStatusEl.style.color = 'var(--text-muted)';
        cloudStatusEl.style.fontWeight = '400';
        cloudStatusEl.textContent = 'Supabase 전역 DB 반영 및 검증 중...';
      }
      const res = await fetch(`${sb.url}rest/v1/rpc/update_kgo_server_url`, {
        method: 'POST',
        headers: {
          apikey: sb.anonKey,
          Authorization: `Bearer ${sb.anonKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          p_passcode: getAdminPassword(),
          p_new_url: normalizedUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        const msg = data?.message || data?.hint || res.statusText || 'Unknown error';
        throw new Error(`HTTP ${res.status} - ${msg}`);
      }

      // 실제 DB에 저장되었는지 즉시 재조회하여 대조 검증
      const verifyRes = await fetch(`${sb.url}rest/v1/kgo_settings?id=eq.default&select=server_url,updated_at`, {
        headers: {
          apikey: sb.anonKey,
          Authorization: `Bearer ${sb.anonKey}`,
        },
        cache: 'no-store',
      });
      if (!verifyRes.ok) {
        throw new Error(`DB 검증 조회 실패 (HTTP ${verifyRes.status})`);
      }
      const verifyRows = await verifyRes.json();
      const verifiedRow = Array.isArray(verifyRows) ? verifyRows[0] : null;
      if (!verifiedRow || normalizeServerUrl(verifiedRow.server_url) !== normalizedUrl) {
        throw new Error('DB 저장 값 불일치 (관리자 비밀번호 불일치 또는 RPC 권한 오류)');
      }

      const updatedStr = verifiedRow.updated_at
        ? new Date(verifiedRow.updated_at).toLocaleString('ko-KR')
        : new Date().toLocaleString('ko-KR');
      if (cloudStatusEl) {
        cloudStatusEl.style.color = 'var(--success)';
        cloudStatusEl.style.fontWeight = '600';
        cloudStatusEl.textContent = `Supabase DB 반영 완료 (모든 PC/모바일 즉시 반영) · ${updatedStr}`;
      }
      showToast('Supabase DB 반영 완료! 모든 PC/모바일에 즉시 반영됩니다.');
      return true;
    } catch (err) {
      if (cloudStatusEl) {
        cloudStatusEl.style.color = 'var(--danger)';
        cloudStatusEl.style.fontWeight = '600';
        cloudStatusEl.textContent = `DB 저장 실패: 관리자 비밀번호 불일치 또는 RPC 권한 오류 (${err.message})`;
      }
      showToast(`DB 저장 실패: ${err.message}`);
      return false;
    }
  }

  // 모바일 공유 링크 복사 (?server=...)
  document.getElementById('admin-copy-share-btn')?.addEventListener('click', async () => {
    const serverUrl = normalizeServerUrl(document.getElementById('admin-server-url-input')?.value || getServerUrl());
    if (!serverUrl) {
      showToast('먼저 서버 URL을 입력해 주세요.');
      return;
    }
    const baseHome = isLocalHostEnv() ? `https://aromia115-bhjeon.github.io/k-go-home/` : `${location.origin}${location.pathname}`;
    const shareUrl = `${baseHome}?server=${encodeURIComponent(serverUrl)}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      showToast('모바일 공유 링크가 복사되었습니다!');
    } catch {
      window.prompt('아래 모바일 공유 링크를 복사해 주세요:', shareUrl);
    }
  });

  // 서버 URL 저장 및 전역 반영
  document.getElementById('admin-save-url-btn')?.addEventListener('click', async () => {
    const raw = document.getElementById('admin-server-url-input').value;
    const normalized = normalizeServerUrl(raw);
    if (!normalized || !/^https?:\/\//i.test(normalized)) {
      showToast('올바른 http:// 또는 https:// 서버 주소를 입력해 주세요.');
      return;
    }
    document.getElementById('admin-server-url-input').value = normalized;
    const synced = await pushRemoteServerUrl(normalized);
    if (synced) {
      localStorage.setItem(STORAGE_KEYS.SERVER_URL, normalized);
      useDemoFallback = false;
      syncLauncherUI();
      refreshLauncherServerStatus();
      runAdminPing();
      fetchAndRenderRooms();
    }
  });

  async function runAdminPing() {
    const badge = document.getElementById('admin-ping-badge');
    const meta = document.getElementById('admin-ping-meta');
    const url = document.getElementById('admin-server-url-input').value || getServerUrl();
    badge.className = 'status-pill standby';
    badge.textContent = '점검 중...';

    const { ok, latency, data } = await checkServerPing(url);
    if (ok) {
      const activeUsers = data?.active_users ?? 0;
      const maxUsers = data?.max_users ?? 10;
      badge.className = 'status-pill online';
      badge.textContent = 'Online';
      meta.textContent = `응답 상태: 정상 연결 (200 OK) · 지연 시간: ${latency} ms · 동시 접속: ${activeUsers}/${maxUsers}명`;
      document.getElementById('admin-capacity-text').textContent = `${activeUsers} / ${maxUsers}명`;
      document.getElementById('admin-capacity-fill').style.width = `${Math.min(100, (activeUsers / maxUsers) * 100)}%`;
    } else {
      badge.className = 'status-pill standby';
      badge.textContent = 'Standby';
      meta.textContent = '응답 상태: 서버 응답 없음 · 지연 시간: -- ms';
    }
  }

  document.getElementById('admin-ping-btn')?.addEventListener('click', () => {
    runAdminPing();
    fetchAndRenderRooms();
  });

  // 클립보드 붙여넣기 버튼 (모바일 터널 URL 입력 편의)
  document.getElementById('admin-paste-url-btn')?.addEventListener('click', async () => {
    const inputEl = document.getElementById('admin-server-url-input');
    if (!inputEl) return;
    try {
      if (navigator.clipboard && navigator.clipboard.readText) {
        const text = (await navigator.clipboard.readText()).trim();
        if (text) {
          inputEl.value = text;
          showToast('클립보드에서 서버 주소를 붙여넣었습니다.');
        } else {
          showToast('클립보드가 비어 있습니다.');
        }
      } else {
        inputEl.focus();
        showToast('입력창을 길게 눌러 붙여넣어 주세요.');
      }
    } catch {
      inputEl.focus();
      showToast('클립보드 접근 권한이 없어 입력창에 직접 붙여넣어 주세요.');
    }
  });

  // 모바일 하단 고정 플로팅 바의 [관전/관리자] 버튼 연동
  document.getElementById('mobile-sticky-admin')?.addEventListener('click', () => {
    document.getElementById('admin-open-btn')?.click();
  });

  // 비밀번호 변경 (로컬 및 Supabase RPC 동기화)
  document.getElementById('admin-change-pw-btn')?.addEventListener('click', async () => {
    const newPw = document.getElementById('admin-new-pw-input').value.trim();
    if (newPw.length < 4) {
      showToast('새 비밀번호는 4자 이상 입력해 주세요.');
      return;
    }
    const oldPw = getAdminPassword();
    const sb = getSupabaseConfig();
    if (sb.url && sb.anonKey) {
      try {
        await fetch(`${sb.url}rest/v1/rpc/update_kgo_passcode`, {
          method: 'POST',
          headers: {
            apikey: sb.anonKey,
            Authorization: `Bearer ${sb.anonKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({ p_old_passcode: oldPw, p_new_passcode: newPw }),
        });
      } catch {
        // Ignore if RPC not yet provisioned
      }
    }
    localStorage.setItem(STORAGE_KEYS.ADMIN_PW, newPw);
    document.getElementById('admin-new-pw-input').value = '';
    showToast('관리자 비밀번호가 변경되었습니다.');
  });

  // 활성 대국방 조회 (실제 백엔드 /api/rooms 호출 + ETag/304 & 중복 요청 방지)
  let isRoomsFetchInFlight = false;
  let lastRoomsEtag = null;
  let lastRoomsTargetUrl = '';
  let lobbyFilter = 'playing';
  let lastActiveUsers = 0;
  let lastMaxUsers = 10;
  let publicLobbyTimer = null;

  function escapeHtml(raw) {
    return String(raw ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  async function fetchAndRenderRooms() {
    const sourceBadge = document.getElementById('admin-data-source');
    const demoToggleBtn = document.getElementById('admin-demo-toggle-btn');
    const capTextEl = document.getElementById('admin-capacity-text');
    const capFillEl = document.getElementById('admin-capacity-fill');

    if (useDemoFallback) {
      activeRooms = mockRooms;
      if (sourceBadge) {
        sourceBadge.className = 'status-pill standby';
        sourceBadge.textContent = '시뮬레이션(Demo) 모드';
      }
      if (demoToggleBtn) {
        demoToggleBtn.hidden = false;
        demoToggleBtn.textContent = '실시간 서버로 복귀';
      }
      if (capTextEl) capTextEl.textContent = '3 / 10명 (Demo)';
      if (capFillEl) capFillEl.style.width = '30%';
      renderRoomsTable();
      if (!selectedRoomId && activeRooms.length > 0) {
        selectRoomForMonitoring(activeRooms[0].room_id);
      } else if (selectedRoomId) {
        renderMonitoringViewer();
      }
      return;
    }

    if (isRoomsFetchInFlight) return;

    const inputRaw = document.getElementById('admin-server-url-input')?.value?.trim();
    const isAdminOpen = adminConsoleModal && !adminConsoleModal.hasAttribute('hidden');
    const targetBaseUrl = (isAdminOpen && inputRaw && /^https?:\/\//i.test(inputRaw))
      ? normalizeServerUrl(inputRaw)
      : getServerUrl();

    if (!targetBaseUrl) {
      isLiveServerConnected = false;
      activeRooms = [];
      lastActiveUsers = 0;
      if (sourceBadge) {
        sourceBadge.className = 'status-pill standby';
        sourceBadge.textContent = '서버 미등록';
      }
      renderRoomsTable();
      renderPublicLobbyTable();
      resetMonitoringViewer();
      return;
    }

    if (lastRoomsTargetUrl !== targetBaseUrl) {
      lastRoomsEtag = null;
      lastRoomsTargetUrl = targetBaseUrl;
    }

    isRoomsFetchInFlight = true;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 6000);
    try {
      const reqHeaders = buildServerHeaders(
        targetBaseUrl,
        lastRoomsEtag ? { 'If-None-Match': lastRoomsEtag } : {},
      );
      const fetchOpts = { signal: controller.signal, cache: 'no-store' };
      if (Object.keys(reqHeaders).length > 0) {
        fetchOpts.headers = reqHeaders;
      }
      const res = await fetch(`${targetBaseUrl}api/rooms`, fetchOpts);
      clearTimeout(timer);
      if (res.status === 304) {
        isLiveServerConnected = true;
        if (targetBaseUrl === getServerUrl()) {
          lastServerPingOk = true;
          applyOnlineServerBadges(lastActiveUsers, lastMaxUsers);
        }
        if (sourceBadge) {
          sourceBadge.className = 'status-pill online';
          sourceBadge.textContent = '[실시간 서버 연동중]';
        }
        if (demoToggleBtn) {
          demoToggleBtn.hidden = activeRooms.length > 0;
          demoToggleBtn.textContent = '시뮬레이션(Demo) 데이터 전환';
        }
        renderPublicLobbyTable();
        return;
      }
      if (!res.ok) throw new Error('non-ok');
      const etag = res.headers.get('ETag');
      if (etag) lastRoomsEtag = etag;
      const data = await res.json();
      isLiveServerConnected = true;
      activeRooms = Array.isArray(data.rooms) ? data.rooms : [];

      const activeUsers = data.active_users ?? activeRooms.length;
      const maxUsers = data.max_users ?? 10;
      lastActiveUsers = activeUsers;
      lastMaxUsers = maxUsers;
      if (targetBaseUrl === getServerUrl()) {
        lastServerPingOk = true;
        applyOnlineServerBadges(activeUsers, maxUsers);
      }
      if (capTextEl) capTextEl.textContent = `${activeUsers} / ${maxUsers}명`;
      if (capFillEl) capFillEl.style.width = `${Math.min(100, (activeUsers / maxUsers) * 100)}%`;

      if (sourceBadge) {
        sourceBadge.className = 'status-pill online';
        sourceBadge.textContent = '[실시간 서버 연동중]';
      }

      if (demoToggleBtn) {
        demoToggleBtn.hidden = activeRooms.length > 0;
        demoToggleBtn.textContent = '시뮬레이션(Demo) 데이터 전환';
      }
    } catch {
      clearTimeout(timer);
      lastRoomsEtag = null;
      isLiveServerConnected = false;
      activeRooms = [];
      lastActiveUsers = 0;
      if (sourceBadge) {
        sourceBadge.className = 'status-pill standby';
        sourceBadge.textContent = '서버 미연결';
      }
      if (demoToggleBtn) {
        demoToggleBtn.hidden = false;
        demoToggleBtn.textContent = '시뮬레이션(Demo) 데이터 전환';
      }
      if (capTextEl) capTextEl.textContent = '0 / 10명';
      if (capFillEl) capFillEl.style.width = '0%';
    } finally {
      isRoomsFetchInFlight = false;
    }

    renderRoomsTable();
    renderPublicLobbyTable();
    if (activeRooms.length > 0) {
      const stillExists = activeRooms.some((r) => r.room_id === selectedRoomId);
      if (!selectedRoomId || !stillExists) {
        selectRoomForMonitoring(activeRooms[0].room_id);
      } else {
        renderMonitoringViewer();
      }
    } else {
      resetMonitoringViewer();
    }
  }

  function resetMonitoringViewer() {
    selectedRoomId = null;
    document.getElementById('monitor-room-subtitle').textContent = isLiveServerConnected
      ? '현재 진행 중인 대국방이 없습니다. K-Go 서버에서 대국을 시작하면 자동으로 표시됩니다.'
      : '서버와 연결되지 않았습니다. 서버를 실행하거나 시뮬레이션(Demo) 데이터를 전환해 주세요.';
    document.getElementById('monitor-direct-open-btn').disabled = true;
    document.getElementById('monitor-black-rate').textContent = '흑 50.0%';
    document.getElementById('monitor-white-rate').textContent = '백 50.0%';
    document.getElementById('monitor-score-diff').textContent = '접전';
    document.getElementById('monitor-winrate-fill').style.width = '50%';
    document.getElementById('monitor-move-log').innerHTML = '<li class="empty-log">표시할 실시간 수순이 없습니다.</li>';
    if (monitorBoard) {
      monitorBoard.reset(19);
    }
  }

  function formatDateTimeDisplay(isoOrStr) {
    if (!isoOrStr) return '';
    const d = new Date(isoOrStr);
    if (Number.isNaN(d.getTime())) return String(isoOrStr);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
  }

  function formatRoomDateTimeHtml(room) {
    const connDisp = room.connected_at_display || formatDateTimeDisplay(room.connected_at) || '-';
    const lastDisp = room.last_active_at_display || formatDateTimeDisplay(room.last_active_at) || '';
    const finDisp = room.finished_at_display || formatDateTimeDisplay(room.finished_at) || '';
    const tooltipParts = [`시작: ${connDisp}`];
    if (lastDisp) tooltipParts.push(`최근 활동: ${lastDisp}`);
    if (finDisp) tooltipParts.push(`종료: ${finDisp}`);
    let subLine = '';
    if (finDisp && room.is_archived) {
      subLine = `<span class="room-time-sub">종료 ${finDisp.slice(11)}</span>`;
    } else if (lastDisp && lastDisp !== connDisp) {
      subLine = `<span class="room-time-sub">최근 ${lastDisp.slice(11)}</span>`;
    }
    return `<td class="room-time-cell" title="${tooltipParts.join(' / ')}">${connDisp}${subLine}</td>`;
  }

  function buildRoomEnterUrl(roomId) {
    const base = getServerUrl();
    if (!base || useDemoFallback) return '';
    const params = new URLSearchParams({ room: roomId });
    if (currentKgoUser) {
      const loginId = currentKgoUser.player_name || (currentKgoUser.email ? currentKgoUser.email.split('@')[0] : '');
      const preset = getRankPreset(currentKgoUser.rank_level || currentKgoUser.rank_label);
      if (loginId) {
        params.set('player', loginId);
        params.set('player_id', loginId);
        params.set('login_id', loginId);
      }
      params.set('rank_level', String(preset.level));
      params.set('rank', preset.label);
      params.set('ai_level', String(preset.level));
      if (currentKgoUser.email) params.set('email', currentKgoUser.email);
      if (currentKgoUser.uid) params.set('uid', currentKgoUser.uid);
    }
    return `${base}?${params.toString()}`;
  }

  function buildRoomSpectateUrl(roomId) {
    const base = getServerUrl();
    if (!base) return '';
    return `${base}?room=${encodeURIComponent(roomId)}&mode=spectate`;
  }

  function formatShortTimeMM_DD(room) {
    const full = room.last_active_at_display || room.connected_at_display || formatDateTimeDisplay(room.last_active_at || room.connected_at);
    if (!full || full.length < 16) return full || '-';
    return full.slice(5, 16);
  }

  function getGameStageLabel(room, isFinished) {
    if (isFinished) return '종국';
    const cnt = Number(room.move_count || 0);
    if (cnt === 0) return '대기';
    if (cnt <= 50) return '초반';
    if (cnt <= 150) return '중반';
    return '종반';
  }

  function cleanPlayerLabel(raw) {
    return String(raw || '익명 대국자').replace(/\((흑|백)\)$/, '').trim() || '익명 대국자';
  }

  function renderLobbyPlayerHtml(colorClass, rawName, rawRank) {
    const name = cleanPlayerLabel(rawName);
    const rank = String(rawRank || '').trim();
    const isAi = rank === 'AI' || name.includes('K-Go');
    let rankDisplay = rank;
    if (!isAi && rank) {
      const lv = resolveRankLevel(rank);
      if (lv) rankDisplay = getRankPreset(lv).badge;
    }
    const rankHtml = rankDisplay
      ? `<span class="lobby-rank-tag${isAi ? ' is-ai' : ''}" title="${escapeHtml(rank)}">${escapeHtml(rankDisplay)}</span>`
      : '';
    return `<span class="lobby-player-cell"><span class="lobby-stone ${colorClass}" aria-hidden="true"></span><span class="lobby-player-name">${escapeHtml(name)}</span>${rankHtml}</span>`;
  }

  function renderPublicLobbyTable() {
    const tbody = document.getElementById('lobby-rooms-tbody');
    const summaryEl = document.getElementById('lobby-summary-text');
    if (!tbody) return;

    const list = useDemoFallback ? [] : activeRooms;
    const isRoomFinished = (r) => Boolean(r.is_archived || String(r.status || '').startsWith('종료'));
    const playingRooms = list.filter((r) => !isRoomFinished(r));
    const finishedRooms = list.filter((r) => isRoomFinished(r));

    if (summaryEl) {
      const waitSuffix = (!isLiveServerConnected && !getServerUrl()) ? ' · 서버 연결 대기' : '';
      summaryEl.textContent = `대국중 ${playingRooms.length}개 · 동시 접속 ${lastActiveUsers}/${lastMaxUsers}명${waitSuffix}`;
    }

    let filtered = list;
    if (lobbyFilter === 'playing') filtered = playingRooms;
    else if (lobbyFilter === 'finished') filtered = finishedRooms;

    if (filtered.length === 0) {
      const emptyMsg = lobbyFilter === 'finished'
        ? '최근 24시간 이내 종료된 대국이 없습니다.'
        : '현재 진행 중인 대국이 없습니다. <a href="#status-entry-bar" class="lobby-empty-cta" id="lobby-empty-play-link">[대국실 바로 접속]</a>으로 새 대국을 시작해 보세요.';
      tbody.innerHTML = `<tr><td colspan="7" class="lobby-empty-cell">${emptyMsg}</td></tr>`;
      const playLink = document.getElementById('lobby-empty-play-link');
      if (playLink) {
        playLink.addEventListener('click', (e) => {
          e.preventDefault();
          launchKGoMatch();
        });
      }
      return;
    }

    tbody.innerHTML = filtered
      .map((room) => {
        const isFinished = isRoomFinished(room);
        const stText = String(room.status || (isFinished ? '종료' : '대국중'));
        const pillCls = stText === '대국중' ? 'online' : (isFinished ? 'finished' : 'standby');
        const enterUrl = buildRoomEnterUrl(room.room_id);
        const spectateUrl = buildRoomSpectateUrl(room.room_id);
        const roomCell = enterUrl
          ? `<a href="${escapeHtml(enterUrl)}" target="_blank" rel="noopener" class="room-id-link" title="대국방 입장">${escapeHtml(room.room_id)}</a>`
          : `<strong>${escapeHtml(room.room_id)}</strong>`;
        const playerCount = Number.isFinite(Number(room.player_count)) ? Number(room.player_count) : (isFinished ? 0 : 1);
        const boardSize = Number(room.board_size || 19);
        const moveCount = Number(room.move_count || 0);
        const stage = getGameStageLabel(room, isFinished);
        const shortTime = formatShortTimeMM_DD(room);
        const spectateBtn = spectateUrl
          ? `<a href="${escapeHtml(spectateUrl)}" target="_blank" rel="noopener" class="btn-lobby-spectate" title="실시간 읽기 전용 관전">관전</a>`
          : '';

        return `
      <tr class="${isFinished ? 'is-finished' : ''}">
        <td>${roomCell}</td>
        <td><span class="status-pill ${pillCls}">${escapeHtml(stText)}</span></td>
        <td class="col-count">${playerCount}명</td>
        <td>${renderLobbyPlayerHtml('black', room.black_player, room.black_rank)}</td>
        <td>${renderLobbyPlayerHtml('white', room.white_player, room.white_rank)}</td>
        <td class="lobby-info-cell">${boardSize}×${boardSize} · ${moveCount}수 · ${stage}</td>
        <td>
          <div class="lobby-time-action">
            <span class="lobby-time">${escapeHtml(shortTime)}</span>
            ${spectateBtn}
          </div>
        </td>
      </tr>
    `;
      })
      .join('');
  }

  function renderRoomsTable() {
    const tbody = document.getElementById('admin-rooms-tbody');
    if (activeRooms.length === 0) {
      const msg = isLiveServerConnected
        ? '현재 K-Go 서버에서 진행 중인 대국이 없습니다 (0개 방). 위 [시뮬레이션(Demo) 데이터 전환] 버튼으로 체험 데이터를 확인할 수 있습니다.'
        : 'K-Go 서버에 연결할 수 없습니다. 서버 주소를 확인하거나 [시뮬레이션(Demo) 데이터 전환] 버튼을 이용해 주세요.';
      tbody.innerHTML = `<tr><td colspan="8" style="text-align:center; padding:1.25rem; color:var(--text-muted); white-space:normal;">${msg}</td></tr>`;
      return;
    }

    tbody.innerHTML = activeRooms
      .map(
        (room) => {
          const stText = String(room.status || '');
          const isFinished = Boolean(room.is_archived || stText.startsWith('종료'));
          const pillCls = stText === '대국중' ? 'online' : (isFinished ? 'finished' : 'standby');
          const rowClasses = [];
          if (room.room_id === selectedRoomId) rowClasses.push('selected-row');
          if (isFinished) rowClasses.push('archived-row');
          const enterUrl = buildRoomEnterUrl(room.room_id);
          const roomIdCell = enterUrl
            ? `<a href="${enterUrl}" target="_blank" rel="noopener" class="room-id-link" title="새 탭에서 대국방 입장">${room.room_id}</a>`
            : `<strong>${room.room_id}</strong>`;
          return `
      <tr class="${rowClasses.join(' ')}">
        <td>${roomIdCell}</td>
        <td>${room.mode}</td>
        <td>${room.black_player}(흑) vs ${room.white_player}(백)</td>
        ${formatRoomDateTimeHtml(room)}
        <td>${room.board_size}×${room.board_size}</td>
        <td>${room.move_count}수</td>
        <td><span class="status-pill ${pillCls}">${stText}</span></td>
        <td>
          <button type="button" class="btn btn-outline btn-xs monitor-select-btn" data-room-id="${room.room_id}">
            모니터링
          </button>
        </td>
      </tr>
    `;
        }
      )
      .join('');

    tbody.querySelectorAll('.monitor-select-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectRoomForMonitoring(btn.dataset.roomId);
      });
    });
  }

  function selectRoomForMonitoring(roomId) {
    selectedRoomId = roomId;
    renderRoomsTable();
    renderMonitoringViewer();
  }

  function renderMonitoringViewer() {
    const room = activeRooms.find((r) => r.room_id === selectedRoomId);
    if (!room) return;

    const connTimeLbl = room.connected_at_display || formatDateTimeDisplay(room.connected_at);
    const timeSuffix = connTimeLbl ? ` · 접속 ${connTimeLbl}` : '';
    const statusSuffix = room.status ? ` · ${room.status}` : '';
    document.getElementById('monitor-room-subtitle').textContent =
      `${room.room_id} · ${room.black_player}(흑) vs ${room.white_player}(백) (${room.board_size}×${room.board_size}, ${room.move_count}수)${statusSuffix}${timeSuffix}`;

    const directBtn = document.getElementById('monitor-direct-open-btn');
    directBtn.disabled = false;
    directBtn.onclick = () => {
      const target = `${getServerUrl()}?room=${encodeURIComponent(room.room_id)}&mode=spectate`;
      window.open(target, '_blank', 'noopener');
    };

    // 승률 바 업데이트
    const wrBlack = Number(room.winrate_black ?? 50);
    const blackRate = wrBlack.toFixed(1);
    const whiteRate = (100 - wrBlack).toFixed(1);
    document.getElementById('monitor-black-rate').textContent = `흑 ${blackRate}%`;
    document.getElementById('monitor-white-rate').textContent = `백 ${whiteRate}%`;
    document.getElementById('monitor-score-diff').textContent = room.score_lead || '접전';
    document.getElementById('monitor-winrate-fill').style.width = `${blackRate}%`;

    // 바둑판 캔버스 렌더링 (백엔드 2차원 board 배열 또는 Demo stones 배열)
    const monitorCanvas = document.getElementById('monitor-goban');
    if (monitorCanvas && window.GobanBoard) {
      if (!monitorBoard) {
        monitorBoard = new window.GobanBoard(monitorCanvas, {
          size: room.board_size,
          interactive: false,
          playSound: false,
        });
      }
      const boardData = room.board || room.stones || [];
      monitorBoard.setState(room.board_size, boardData, room.last_move || null);
    }

    // 수순 로그 렌더링
    const logList = document.getElementById('monitor-move-log');
    const logs = room.recent_logs || [];
    if (logs.length === 0) {
      logList.innerHTML = '<li class="empty-log">아직 착수된 수순이 없습니다.</li>';
    } else {
      logList.innerHTML = [...logs]
        .reverse()
        .map((entry) => `<li>${entry}</li>`)
        .join('');
    }
  }

  function startRealtimePolling() {
    if (pollingTimer) clearInterval(pollingTimer);
    pollingTimer = setInterval(() => {
      if (streamPaused || document.hidden || adminConsoleModal.hasAttribute('hidden')) return;
      if (useDemoFallback) {
        const room = activeRooms.find((r) => r.room_id === selectedRoomId);
        if (!room) return;
        const nextMove = room.move_count + 1;
        const nextColor = nextMove % 2 === 1 ? 1 : 2;
        let rx = Math.floor(Math.random() * room.board_size);
        let ry = Math.floor(Math.random() * room.board_size);
        if (room.stones.some((s) => s.x === rx && s.y === ry)) {
          rx = (rx + 1) % room.board_size;
        }
        room.move_count = nextMove;
        room.stones.push({ x: rx, y: ry, color: nextColor });
        const coord = formatCoord(rx, ry, room.board_size);
        room.last_move = { x: rx, y: ry, color: nextColor, notation: coord };
        room.recent_logs.push(`${nextMove}수: ${nextColor === 1 ? '흑' : '백'} ${coord}`);
        if (room.recent_logs.length > 20) room.recent_logs.shift();
        const delta = (Math.random() - 0.48) * 1.8;
        room.winrate_black = Math.max(15, Math.min(85, room.winrate_black + delta));
        const leadDiff = ((room.winrate_black - 50) * 0.25).toFixed(1);
        room.score_lead = Number(leadDiff) >= 0 ? `흑 +${leadDiff}집` : `백 +${Math.abs(leadDiff)}집`;
        renderRoomsTable();
        renderMonitoringViewer();
      } else {
        fetchAndRenderRooms();
      }
    }, 5000);
  }

  document.getElementById('admin-demo-toggle-btn')?.addEventListener('click', () => {
    useDemoFallback = !useDemoFallback;
    selectedRoomId = null;
    fetchAndRenderRooms();
  });

  document.getElementById('admin-refresh-rooms-btn')?.addEventListener('click', fetchAndRenderRooms);

  const streamToggleBtn = document.getElementById('monitor-stream-toggle');
  streamToggleBtn?.addEventListener('click', () => {
    streamPaused = !streamPaused;
    streamToggleBtn.textContent = streamPaused ? '재개' : '일시정지';
  });

  // 메인 화면 실시간 대국실 필터 탭 & 새로고침 & 8초 자동 갱신
  document.querySelectorAll('[data-lobby-filter]').forEach((btn) => {
    btn.addEventListener('click', () => {
      lobbyFilter = btn.dataset.lobbyFilter || 'playing';
      document.querySelectorAll('[data-lobby-filter]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      renderPublicLobbyTable();
    });
  });

  document.getElementById('lobby-refresh-btn')?.addEventListener('click', () => {
    lastRoomsEtag = null;
    fetchAndRenderRooms();
  });

  if (publicLobbyTimer) clearInterval(publicLobbyTimer);
  publicLobbyTimer = setInterval(() => {
    if (document.hidden || useDemoFallback) return;
    if (adminConsoleModal && !adminConsoleModal.hasAttribute('hidden')) return;
    fetchAndRenderRooms();
  }, 8000);
})();
