/**
 * K-Go 재사용 가능 바둑판(Goban) 캔버스 컴포넌트
 * - 9x9 / 19x19 전환, 화점(Star Points), 흑/백 돌 입체 렌더링
 * - HiDPI(devicePixelRatio) 및 ResizeObserver 반응형 리사이징 지원
 * - 모바일 터치 오착 방지(1차 터치 반투명 미리보기 돌 → 2차 터치 착수 확정)
 * - 마지막 착수점 강조 및 파동(Ripple) 애니메이션
 * - 기본 따내기(사석 제거) 및 자살수 방지 로직 포함
 */
class GobanBoard {
  constructor(canvas, options = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.size = options.size || 9;
    this.interactive = options.interactive !== false;
    this.onMove = options.onMove || null;
    this.onPreview = options.onPreview || null;
    this.playSound = options.playSound !== false;

    this.board = [];
    this.history = [];
    this.turn = 1; // 1 = Black, 2 = White
    this.lastMove = null; // { x, y, color }
    this.ghostMove = null; // { x, y, color } for touch 2-step confirm
    this.ripples = [];
    this._animFrame = null;
    this._lastPointerType = 'mouse';
    this._logicalSize = canvas.width || 460;

    this._syncHiDPI();
    this._bindResize();
    this.reset(this.size);
    if (this.interactive) {
      this._bindEvents();
    }
  }

  _syncHiDPI() {
    const rect = this.canvas.getBoundingClientRect();
    const cssWidth = rect.width > 0 ? rect.width : (parseInt(this.canvas.getAttribute('width'), 10) || 460);
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    this._logicalSize = cssWidth;
    const targetPx = Math.round(cssWidth * dpr);
    if (this.canvas.width !== targetPx || this.canvas.height !== targetPx) {
      this.canvas.width = targetPx;
      this.canvas.height = targetPx;
    }
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  _bindResize() {
    if (typeof ResizeObserver !== 'undefined') {
      this._resizeObserver = new ResizeObserver(() => {
        this._syncHiDPI();
        this.draw();
      });
      this._resizeObserver.observe(this.canvas);
    } else {
      window.addEventListener('resize', () => {
        this._syncHiDPI();
        this.draw();
      });
    }
  }

  reset(newSize = this.size) {
    this.size = newSize;
    this.board = Array.from({ length: this.size }, () => Array(this.size).fill(0));
    this.history = [];
    this.turn = 1;
    this.lastMove = null;
    this.ghostMove = null;
    this.ripples = [];
    this._syncHiDPI();
    this.draw();
  }

  _bindEvents() {
    this.canvas.addEventListener('pointerdown', (e) => {
      this._lastPointerType = e.pointerType || 'mouse';
    });

    this.canvas.addEventListener('click', (e) => {
      if (!this.interactive) return;
      const rect = this.canvas.getBoundingClientRect();
      const px = e.clientX - rect.left;
      const py = e.clientY - rect.top;

      const { padding, cell } = this._metrics();
      const gx = Math.round((px - padding) / cell);
      const gy = Math.round((py - padding) / cell);

      if (gx < 0 || gx >= this.size || gy < 0 || gy >= this.size) return;

      // 모바일 터치 환경: 1차 터치 시 Ghost Stone 미리보기, 2차 터치 시 착수 확정
      if (this._lastPointerType === 'touch') {
        if (this.board[gy][gx] !== 0) return;
        if (this.ghostMove && this.ghostMove.x === gx && this.ghostMove.y === gy) {
          this.ghostMove = null;
          this.placeStone(gx, gy);
        } else {
          this.ghostMove = { x: gx, y: gy, color: this.turn };
          this.draw();
          if (this.onPreview) {
            this.onPreview({ x: gx, y: gy, color: this.turn });
          }
        }
        return;
      }

      this.ghostMove = null;
      this.placeStone(gx, gy);
    });
  }

  _metrics() {
    const w = this._logicalSize || 460;
    const padding = Math.round(w * 0.065);
    const cell = (w - padding * 2) / (this.size - 1);
    return { w, padding, cell };
  }

  _neighbors(x, y) {
    const res = [];
    if (x > 0) res.push([x - 1, y]);
    if (x < this.size - 1) res.push([x + 1, y]);
    if (y > 0) res.push([x, y - 1]);
    if (y < this.size - 1) res.push([x, y + 1]);
    return res;
  }

  _getGroupAndLiberties(x, y, board = this.board) {
    const color = board[y][x];
    const visited = new Set();
    const group = [];
    const liberties = new Set();
    const stack = [[x, y]];

    while (stack.length) {
      const [cx, cy] = stack.pop();
      const key = `${cx},${cy}`;
      if (visited.has(key)) continue;
      visited.add(key);
      group.push([cx, cy]);

      for (const [nx, ny] of this._neighbors(cx, cy)) {
        if (board[ny][nx] === 0) {
          liberties.add(`${nx},${ny}`);
        } else if (board[ny][nx] === color && !visited.has(`${nx},${ny}`)) {
          stack.push([nx, ny]);
        }
      }
    }
    return { group, liberties: liberties.size };
  }

  placeStone(x, y, forceColor = null, silent = false) {
    if (x < 0 || x >= this.size || y < 0 || y >= this.size) return false;
    if (this.board[y][x] !== 0) return false;

    const color = forceColor || this.turn;
    const opponent = color === 1 ? 2 : 1;

    const prevBoard = this.board.map((row) => [...row]);
    const prevTurn = this.turn;
    const prevLast = this.lastMove ? { ...this.lastMove } : null;

    this.board[y][x] = color;

    let captured = 0;
    for (const [nx, ny] of this._neighbors(x, y)) {
      if (this.board[ny][nx] === opponent) {
        const { group, liberties } = this._getGroupAndLiberties(nx, ny);
        if (liberties === 0) {
          for (const [gx, gy] of group) {
            this.board[gy][gx] = 0;
            captured++;
          }
        }
      }
    }

    const selfCheck = this._getGroupAndLiberties(x, y);
    if (captured === 0 && selfCheck.liberties === 0) {
      this.board = prevBoard;
      return false;
    }

    this.history.push({ board: prevBoard, turn: prevTurn, lastMove: prevLast });
    this.lastMove = { x, y, color };
    this.ghostMove = null;
    this.turn = opponent;

    if (!silent) {
      if (this.playSound && window.kgoAudio) {
        window.kgoAudio.playStoneSound();
      }
      this._triggerRipple(x, y);
    } else {
      this.draw();
    }

    if (this.onMove) {
      this.onMove({ x, y, color, nextTurn: this.turn, moveCount: this.history.length });
    }
    return true;
  }

  undo() {
    if (this.history.length === 0) return false;
    const prev = this.history.pop();
    this.board = prev.board;
    this.turn = prev.turn;
    this.lastMove = prev.lastMove;
    this.ghostMove = null;
    this.draw();
    if (this.onMove) {
      this.onMove({ nextTurn: this.turn, moveCount: this.history.length, undone: true });
    }
    return true;
  }

  /**
   * 외부(관전 데이터 등)에서 2차원 보드 배열 또는 돌 배열과 마지막 착수점을 일괄 반영합니다.
   */
  setState(size, boardOrStones, lastMove = null) {
    if (this.size !== size) {
      this.size = size;
    }
    this._syncHiDPI();
    this.board = Array.from({ length: this.size }, () => Array(this.size).fill(0));
    if (Array.isArray(boardOrStones) && boardOrStones.length > 0 && Array.isArray(boardOrStones[0])) {
      for (let y = 0; y < Math.min(this.size, boardOrStones.length); y++) {
        for (let x = 0; x < Math.min(this.size, boardOrStones[y].length); x++) {
          this.board[y][x] = Number(boardOrStones[y][x]) || 0;
        }
      }
    } else if (Array.isArray(boardOrStones)) {
      for (const s of boardOrStones) {
        if (s.x >= 0 && s.x < this.size && s.y >= 0 && s.y < this.size) {
          this.board[s.y][s.x] = s.color;
        }
      }
    }
    this.lastMove = lastMove;
    this.ghostMove = null;
    if (lastMove && typeof lastMove.x === 'number' && typeof lastMove.y === 'number') {
      this._triggerRipple(lastMove.x, lastMove.y);
    } else {
      this.draw();
    }
  }

  _triggerRipple(x, y) {
    this.ripples.push({ x, y, start: performance.now(), duration: 520 });
    if (!this._animFrame) {
      const step = (now) => {
        this.ripples = this.ripples.filter((r) => now - r.start < r.duration);
        this.draw(now);
        if (this.ripples.length > 0) {
          this._animFrame = requestAnimationFrame(step);
        } else {
          this._animFrame = null;
        }
      };
      this._animFrame = requestAnimationFrame(step);
    }
  }

  _starPoints() {
    if (this.size === 9) {
      return [
        [2, 2], [6, 2],
        [4, 4],
        [2, 6], [6, 6]
      ];
    }
    if (this.size === 19) {
      const pts = [];
      for (const y of [3, 9, 15]) {
        for (const x of [3, 9, 15]) {
          pts.push([x, y]);
        }
      }
      return pts;
    }
    return [];
  }

  draw(now = performance.now()) {
    const ctx = this.ctx;
    const { w, padding, cell } = this._metrics();
    if (w <= 0 || cell <= 0) return;

    // 1. 비자나무 바둑판 배경
    const woodGrad = ctx.createLinearGradient(0, 0, w, w);
    woodGrad.addColorStop(0, '#e3be7a');
    woodGrad.addColorStop(0.5, '#d8af67');
    woodGrad.addColorStop(1, '#cba055');
    ctx.fillStyle = woodGrad;
    ctx.fillRect(0, 0, w, w);

    // 은은한 나무결 라인
    ctx.strokeStyle = 'rgba(130, 86, 24, 0.08)';
    ctx.lineWidth = 1;
    for (let i = 0; i < w; i += 14) {
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.bezierCurveTo(w * 0.3, i + 4, w * 0.7, i - 4, w, i);
      ctx.stroke();
    }

    // 2. 바둑판 격자선
    ctx.strokeStyle = '#3b2b18';
    ctx.lineWidth = this.size === 19 ? 1 : 1.3;
    for (let i = 0; i < this.size; i++) {
      const pos = padding + i * cell;
      ctx.beginPath();
      ctx.moveTo(padding, pos);
      ctx.lineTo(w - padding, pos);
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(pos, padding);
      ctx.lineTo(pos, w - padding);
      ctx.stroke();
    }

    // 3. 화점(Star points)
    ctx.fillStyle = '#2b1e10';
    const starR = this.size === 19 ? 2.8 : 3.5;
    for (const [sx, sy] of this._starPoints()) {
      ctx.beginPath();
      ctx.arc(padding + sx * cell, padding + sy * cell, starR, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. 바둑돌 렌더링
    const stoneR = cell * 0.45;
    for (let y = 0; y < this.size; y++) {
      for (let x = 0; x < this.size; x++) {
        const c = this.board[y][x];
        if (!c) continue;
        const cx = padding + x * cell;
        const cy = padding + y * cell;

        ctx.save();
        ctx.beginPath();
        ctx.arc(cx + 1.5, cy + 2.2, stoneR, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
        ctx.fill();
        ctx.restore();

        const grad = ctx.createRadialGradient(
          cx - stoneR * 0.3,
          cy - stoneR * 0.3,
          stoneR * 0.1,
          cx,
          cy,
          stoneR
        );
        if (c === 1) {
          grad.addColorStop(0, '#52525b');
          grad.addColorStop(0.55, '#1c1c21');
          grad.addColorStop(1, '#09090b');
        } else {
          grad.addColorStop(0, '#ffffff');
          grad.addColorStop(0.75, '#ebe8e0');
          grad.addColorStop(1, '#c8c3b8');
        }
        ctx.beginPath();
        ctx.arc(cx, cy, stoneR, 0, Math.PI * 2);
        ctx.fillStyle = grad;
        ctx.fill();
      }
    }

    // 5. 모바일 2단계 착수 미리보기(Ghost Stone)
    if (this.ghostMove) {
      const gx = padding + this.ghostMove.x * cell;
      const gy = padding + this.ghostMove.y * cell;
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.beginPath();
      ctx.arc(gx, gy, stoneR, 0, Math.PI * 2);
      ctx.fillStyle = this.ghostMove.color === 1 ? '#18181b' : '#ffffff';
      ctx.fill();
      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#c89b54';
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.restore();
    }

    // 6. 마지막 착수점 강조 마커
    if (this.lastMove) {
      const lx = padding + this.lastMove.x * cell;
      const ly = padding + this.lastMove.y * cell;
      ctx.beginPath();
      ctx.arc(lx, ly, stoneR * 0.36, 0, Math.PI * 2);
      ctx.strokeStyle = this.lastMove.color === 1 ? '#f4c56a' : '#c87f24';
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // 7. 파동(Ripple) 애니메이션
    for (const r of this.ripples) {
      const progress = Math.min(1, (now - r.start) / r.duration);
      const rx = padding + r.x * cell;
      const ry = padding + r.y * cell;
      const radius = stoneR * (0.9 + progress * 1.45);
      ctx.beginPath();
      ctx.arc(rx, ry, radius, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(200, 155, 84, ${(1 - progress) * 0.85})`;
      ctx.lineWidth = 2.2;
      ctx.stroke();
    }
  }
}

window.GobanBoard = GobanBoard;
