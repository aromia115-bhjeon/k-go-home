(() => {
  const DEFAULT_SERVER_URL = 'http://127.0.0.1:5059/';
  const GITHUB_REPO = 'aromia115-bhjeon/k-go-home';
  const STORAGE_KEYS = {
    THEME: 'kgo_theme',
    SERVER_URL: 'kgo_server_url',
    ADMIN_PW: 'kgo_admin_pw',
    GH_TOKEN: 'kgo_gh_token',
    SB_URL: 'kgo_sb_url',
    SB_KEY: 'kgo_sb_key',
  };

  function isLocalHostEnv() {
    return location.hostname === '127.0.0.1' || location.hostname === 'localhost' || location.protocol === 'file:';
  }

  function isLoopbackUrl(url) {
    return /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?/i.test(url || '');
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

  const mobileMenuBtn = document.getElementById('mobile-menu-btn');
  const mobileNav = document.getElementById('mobile-nav');
  mobileMenuBtn?.addEventListener('click', () => {
    const isHidden = mobileNav.hasAttribute('hidden');
    if (isHidden) {
      mobileNav.removeAttribute('hidden');
      mobileMenuBtn.setAttribute('aria-expanded', 'true');
    } else {
      mobileNav.setAttribute('hidden', '');
      mobileMenuBtn.setAttribute('aria-expanded', 'false');
    }
  });

  mobileNav?.querySelectorAll('a').forEach((link) => {
    link.addEventListener('click', () => {
      mobileNav.setAttribute('hidden', '');
      mobileMenuBtn.setAttribute('aria-expanded', 'false');
    });
  });

  // =========================================================================
  // 3. 히어로 인터랙티브 미리보기 바둑판
  // =========================================================================
  const heroCanvas = document.getElementById('hero-goban');
  const heroTurnStatus = document.getElementById('hero-turn-status');
  let heroBoard = null;

  function updateHeroTurnStatus(nextTurn, moveCount) {
    if (!heroTurnStatus) return;
    const isBlack = nextTurn === 1;
    heroTurnStatus.innerHTML = `
      <span class="stone-dot ${isBlack ? 'black' : 'white'}"></span>
      <span>${isBlack ? '흑번' : '백번'} 차례 · ${moveCount > 0 ? `${moveCount}수 진행 중` : '판 위를 클릭해 착수해 보세요'}</span>
    `;
  }

  if (heroCanvas && window.GobanBoard) {
    heroBoard = new window.GobanBoard(heroCanvas, {
      size: 9,
      onMove: ({ nextTurn, moveCount }) => updateHeroTurnStatus(nextTurn, moveCount),
      onPreview: ({ x, y, color }) => {
        if (!heroTurnStatus) return;
        const coord = formatCoord(x, y, heroBoard.size);
        heroTurnStatus.innerHTML = `
          <span class="stone-dot ${color === 1 ? 'black' : 'white'}"></span>
          <span>예비 착수 (${coord}) · 한 번 더 터치하면 착수됩니다</span>
        `;
      },
    });

    // 초기 데모 포석 4수 배치
    heroBoard.placeStone(2, 2, 1, true);
    heroBoard.placeStone(6, 6, 2, true);
    heroBoard.placeStone(6, 2, 1, true);
    heroBoard.placeStone(2, 6, 2, true);
    updateHeroTurnStatus(1, 4);

    document.querySelectorAll('[data-hero-size]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-hero-size]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        const newSize = Number(btn.dataset.heroSize);
        heroBoard.reset(newSize);
        updateHeroTurnStatus(1, 0);
      });
    });

    document.getElementById('hero-undo-btn')?.addEventListener('click', () => {
      heroBoard.undo();
    });

    document.getElementById('hero-reset-btn')?.addEventListener('click', () => {
      heroBoard.reset(heroBoard.size);
      updateHeroTurnStatus(1, 0);
    });
  }

  // =========================================================================
  // 4. 주요 기능 안내 탭 UI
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
    if (!data) return;
    document.getElementById('preview-badge').textContent = data.badge;
    document.getElementById('preview-sub').textContent = data.sub;
    document.getElementById('preview-desc').textContent = data.desc;

    const stage = document.getElementById('preview-stage');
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
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const target = `${normalizeServerUrl(url)}api/status`;
      const res = await fetch(target, { signal: controller.signal });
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

  async function refreshLauncherServerStatus() {
    const url = getServerUrl();
    if (!launcherServerBadge) return;
    if (!url) {
      launcherServerBadge.className = 'status-pill standby';
      launcherServerBadge.textContent = 'URL 미등록';
      return;
    }
    const { ok, latency, data } = await checkServerPing(url);
    if (ok) {
      const active = data?.active_users ?? 0;
      const maxU = data?.max_users ?? 10;
      launcherServerBadge.className = 'status-pill online';
      launcherServerBadge.textContent = `Online (${latency}ms · ${active}/${maxU}명)`;
    } else {
      launcherServerBadge.className = 'status-pill standby';
      launcherServerBadge.textContent = 'Standby (대기)';
    }
  }

  document.getElementById('launch-match-btn')?.addEventListener('click', () => {
    const base = getServerUrl();
    if (!base) {
      showToast('아직 K-Go 서버 URL이 등록되지 않았습니다. 관리자 모드에서 터널 주소를 등록해 주세요.');
      return;
    }
    if (isLoopbackUrl(base) && !isLocalHostEnv()) {
      showToast('현재 로컬 주소(127.0.0.1)로 설정되어 있어 외부/모바일 기기에서는 연결할 수 없습니다.');
    }
    const url = buildTargetPlayUrl();
    window.open(url, '_blank', 'noopener');
    showToast('K-Go 대국실 연결 창을 열었습니다.');
  });

  // 페이지 로드 시 원격 설정(Supabase / config.json)에서 최신 서버 URL 동기화
  async function syncRemoteServerUrl() {
    const params = new URLSearchParams(window.location.search);
    if (params.get('server')) return; // 명시적 ?server= 파라미터 우선

    const cloudStatusEl = document.getElementById('admin-cloud-status');
    const sbUrl = localStorage.getItem(STORAGE_KEYS.SB_URL);
    const sbKey = localStorage.getItem(STORAGE_KEYS.SB_KEY);

    // 1. Supabase 설정이 있는 경우
    if (sbUrl && sbKey) {
      try {
        const res = await fetch(`${normalizeServerUrl(sbUrl)}rest/v1/app_config?key=eq.kgo_server_url&select=value`, {
          headers: { apikey: sbKey, Authorization: `Bearer ${sbKey}` },
        });
        if (res.ok) {
          const rows = await res.json();
          if (Array.isArray(rows) && rows[0]?.value && /^https?:\/\//i.test(rows[0].value)) {
            const normalized = normalizeServerUrl(rows[0].value);
            localStorage.setItem(STORAGE_KEYS.SERVER_URL, normalized);
            syncLauncherUI();
            refreshLauncherServerStatus();
            if (cloudStatusEl) cloudStatusEl.textContent = `원격 동기화: Supabase 연동 완료 (${normalized})`;
            return;
          }
        }
      } catch {
        // Fallback to config.json
      }
    }

    // 2. config.json (로컬 경로 및 GitHub Raw 캐시 우회 경로) 조회
    const candidates = [`config.json?t=${Date.now()}`];
    if (location.hostname.endsWith('github.io')) {
      candidates.unshift(`https://raw.githubusercontent.com/${GITHUB_REPO}/main/config.json?t=${Date.now()}`);
    }

    for (const endpoint of candidates) {
      try {
        const res = await fetch(endpoint, { cache: 'no-store' });
        if (!res.ok) continue;
        const cfg = await res.json();
        if (cfg && cfg.kgo_server_url && /^https?:\/\//i.test(cfg.kgo_server_url)) {
          const normalized = normalizeServerUrl(cfg.kgo_server_url);
          localStorage.setItem(STORAGE_KEYS.SERVER_URL, normalized);
          syncLauncherUI();
          refreshLauncherServerStatus();
          if (cloudStatusEl) cloudStatusEl.textContent = `원격 동기화: config.json 반영 완료 (${normalized})`;
          return;
        }
      } catch {
        // Try next candidate
      }
    }

    if (cloudStatusEl) {
      cloudStatusEl.textContent = '원격 동기화: 등록된 공용 터널 URL 없음 (로컬 저장값 사용)';
    }
    if (!isLocalHostEnv() && (!getServerUrl() || isLoopbackUrl(getServerUrl()))) {
      showToast('외부/모바일 접속 안내: PC 관리자 모드에서 cloudflared 주소를 전역 반영해 주세요.');
    }
  }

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
  refreshLauncherServerStatus();
  syncRemoteServerUrl();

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
    const ghInput = document.getElementById('admin-gh-token-input');
    const sbUrlInput = document.getElementById('admin-sb-url-input');
    const sbKeyInput = document.getElementById('admin-sb-key-input');
    if (ghInput) ghInput.value = localStorage.getItem(STORAGE_KEYS.GH_TOKEN) || '';
    if (sbUrlInput) sbUrlInput.value = localStorage.getItem(STORAGE_KEYS.SB_URL) || '';
    if (sbKeyInput) sbKeyInput.value = localStorage.getItem(STORAGE_KEYS.SB_KEY) || '';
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
    const sbUrl = localStorage.getItem(STORAGE_KEYS.SB_URL);
    const sbKey = localStorage.getItem(STORAGE_KEYS.SB_KEY);
    const ghToken = localStorage.getItem(STORAGE_KEYS.GH_TOKEN);

    if (sbUrl && sbKey) {
      try {
        if (cloudStatusEl) cloudStatusEl.textContent = '원격 동기화: Supabase 반영 중...';
        const res = await fetch(`${normalizeServerUrl(sbUrl)}rest/v1/app_config`, {
          method: 'POST',
          headers: {
            apikey: sbKey,
            Authorization: `Bearer ${sbKey}`,
            'Content-Type': 'application/json',
            Prefer: 'resolution=merge-duplicates',
          },
          body: JSON.stringify({
            key: 'kgo_server_url',
            value: normalizedUrl,
            updated_at: new Date().toISOString(),
          }),
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        if (cloudStatusEl) cloudStatusEl.textContent = `원격 동기화: Supabase 전역 반영 완료 (${normalizedUrl})`;
        showToast('Supabase에 전역 서버 URL이 반영되었습니다.');
        return true;
      } catch (err) {
        if (cloudStatusEl) cloudStatusEl.textContent = `원격 동기화 실패 (Supabase: ${err.message})`;
      }
    }

    if (ghToken) {
      try {
        if (cloudStatusEl) cloudStatusEl.textContent = '원격 동기화: GitHub config.json 커밋 중...';
        const apiUrl = `https://api.github.com/repos/${GITHUB_REPO}/contents/config.json`;
        const getRes = await fetch(apiUrl, {
          headers: { Authorization: `Bearer ${ghToken}`, Accept: 'application/vnd.github+json' },
        });
        let sha = undefined;
        if (getRes.ok) {
          const meta = await getRes.json();
          sha = meta.sha;
        }
        const payloadObj = {
          kgo_server_url: normalizedUrl,
          updated_at: new Date().toISOString(),
          note: 'K-Go 전역 서버 URL 설정 파일',
        };
        const contentB64 = btoa(unescape(encodeURIComponent(JSON.stringify(payloadObj, null, 2) + '\n')));
        const putRes = await fetch(apiUrl, {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${ghToken}`,
            Accept: 'application/vnd.github+json',
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            message: `chore: update kgo_server_url to ${normalizedUrl}`,
            content: contentB64,
            branch: 'main',
            ...(sha ? { sha } : {}),
          }),
        });
        if (!putRes.ok) throw new Error(`HTTP ${putRes.status}`);
        if (cloudStatusEl) cloudStatusEl.textContent = `원격 동기화: GitHub config.json 전역 반영 완료`;
        showToast('GitHub config.json에 전역 반영되었습니다. (모든 기기에 즉시 적용)');
        return true;
      } catch (err) {
        if (cloudStatusEl) cloudStatusEl.textContent = `원격 동기화 실패 (GitHub: ${err.message})`;
        showToast('GitHub 원격 반영에 실패했습니다. 토큰 권한을 확인해 주세요.');
        return false;
      }
    }

    if (cloudStatusEl) {
      cloudStatusEl.textContent = '로컬 저장 완료 (전역 자동 반영을 위해 하단 클라우드 인증키 설정 또는 공유 링크를 사용하세요)';
    }
    return false;
  }

  // 클라우드 인증키 저장 (이 PC 브라우저 전용)
  document.getElementById('admin-save-cloud-creds-btn')?.addEventListener('click', () => {
    const ghToken = document.getElementById('admin-gh-token-input')?.value.trim() || '';
    const sbUrl = document.getElementById('admin-sb-url-input')?.value.trim() || '';
    const sbKey = document.getElementById('admin-sb-key-input')?.value.trim() || '';
    if (ghToken) localStorage.setItem(STORAGE_KEYS.GH_TOKEN, ghToken);
    else localStorage.removeItem(STORAGE_KEYS.GH_TOKEN);
    if (sbUrl) localStorage.setItem(STORAGE_KEYS.SB_URL, sbUrl);
    else localStorage.removeItem(STORAGE_KEYS.SB_URL);
    if (sbKey) localStorage.setItem(STORAGE_KEYS.SB_KEY, sbKey);
    else localStorage.removeItem(STORAGE_KEYS.SB_KEY);
    showToast('클라우드 인증키가 이 PC 브라우저에 저장되었습니다.');
  });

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
    localStorage.setItem(STORAGE_KEYS.SERVER_URL, normalized);
    document.getElementById('admin-server-url-input').value = normalized;
    useDemoFallback = false;
    syncLauncherUI();
    refreshLauncherServerStatus();
    runAdminPing();
    fetchAndRenderRooms();
    const synced = await pushRemoteServerUrl(normalized);
    if (!synced) {
      showToast('이 브라우저의 대국 런처에 반영되었습니다.');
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

  // 비밀번호 변경
  document.getElementById('admin-change-pw-btn')?.addEventListener('click', () => {
    const newPw = document.getElementById('admin-new-pw-input').value.trim();
    if (newPw.length < 4) {
      showToast('새 비밀번호는 4자 이상 입력해 주세요.');
      return;
    }
    localStorage.setItem(STORAGE_KEYS.ADMIN_PW, newPw);
    document.getElementById('admin-new-pw-input').value = '';
    showToast('관리자 비밀번호가 변경되었습니다.');
  });

  // 활성 대국방 조회 (실제 백엔드 /api/rooms 호출)
  async function fetchAndRenderRooms() {
    const sourceBadge = document.getElementById('admin-data-source');
    const demoToggleBtn = document.getElementById('admin-demo-toggle-btn');

    if (useDemoFallback) {
      activeRooms = mockRooms;
      sourceBadge.className = 'status-pill standby';
      sourceBadge.textContent = '시뮬레이션(Demo) 모드';
      if (demoToggleBtn) {
        demoToggleBtn.hidden = false;
        demoToggleBtn.textContent = '실시간 서버로 복귀';
      }
      document.getElementById('admin-capacity-text').textContent = '3 / 10명 (Demo)';
      document.getElementById('admin-capacity-fill').style.width = '30%';
      renderRoomsTable();
      if (!selectedRoomId && activeRooms.length > 0) {
        selectRoomForMonitoring(activeRooms[0].room_id);
      } else if (selectedRoomId) {
        renderMonitoringViewer();
      }
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(`${getServerUrl()}api/rooms`, { signal: controller.signal });
      clearTimeout(timer);
      if (!res.ok) throw new Error('non-ok');
      const data = await res.json();
      isLiveServerConnected = true;
      activeRooms = Array.isArray(data.rooms) ? data.rooms : [];

      const activeUsers = data.active_users ?? activeRooms.length;
      const maxUsers = data.max_users ?? 10;
      document.getElementById('admin-capacity-text').textContent = `${activeUsers} / ${maxUsers}명`;
      document.getElementById('admin-capacity-fill').style.width = `${Math.min(100, (activeUsers / maxUsers) * 100)}%`;

      sourceBadge.className = 'status-pill online';
      sourceBadge.textContent = '[실시간 서버 연동중]';

      if (demoToggleBtn) {
        demoToggleBtn.hidden = activeRooms.length > 0;
        demoToggleBtn.textContent = '시뮬레이션(Demo) 데이터 전환';
      }
    } catch {
      clearTimeout(timer);
      isLiveServerConnected = false;
      activeRooms = [];
      sourceBadge.className = 'status-pill standby';
      sourceBadge.textContent = '서버 미연결';
      if (demoToggleBtn) {
        demoToggleBtn.hidden = false;
        demoToggleBtn.textContent = '시뮬레이션(Demo) 데이터 전환';
      }
      document.getElementById('admin-capacity-text').textContent = '0 / 10명';
      document.getElementById('admin-capacity-fill').style.width = '0%';
    }

    renderRoomsTable();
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

  function renderRoomsTable() {
    const tbody = document.getElementById('admin-rooms-tbody');
    if (activeRooms.length === 0) {
      const msg = isLiveServerConnected
        ? '현재 K-Go 서버에서 진행 중인 대국이 없습니다 (0개 방). 위 [시뮬레이션(Demo) 데이터 전환] 버튼으로 체험 데이터를 확인할 수 있습니다.'
        : 'K-Go 서버에 연결할 수 없습니다. 서버 주소를 확인하거나 [시뮬레이션(Demo) 데이터 전환] 버튼을 이용해 주세요.';
      tbody.innerHTML = `<tr><td colspan="7" style="text-align:center; padding:1.25rem; color:var(--text-muted); white-space:normal;">${msg}</td></tr>`;
      return;
    }

    tbody.innerHTML = activeRooms
      .map(
        (room) => `
      <tr class="${room.room_id === selectedRoomId ? 'selected-row' : ''}">
        <td><strong>${room.room_id}</strong></td>
        <td>${room.mode}</td>
        <td>${room.black_player}(흑) vs ${room.white_player}(백)</td>
        <td>${room.board_size}×${room.board_size}</td>
        <td>${room.move_count}수</td>
        <td><span class="status-pill ${room.status === '대국중' ? 'online' : 'standby'}">${room.status}</span></td>
        <td>
          <button type="button" class="btn btn-outline btn-xs monitor-select-btn" data-room-id="${room.room_id}">
            모니터링
          </button>
        </td>
      </tr>
    `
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

    document.getElementById('monitor-room-subtitle').textContent =
      `${room.room_id} · ${room.black_player}(흑) vs ${room.white_player}(백) (${room.board_size}×${room.board_size}, ${room.move_count}수)`;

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
      if (streamPaused || adminConsoleModal.hasAttribute('hidden')) return;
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
    }, 3000);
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
})();
