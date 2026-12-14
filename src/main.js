// さめがめ SameGame — vanilla JS engine
const SIZES = {
  s: { cols: 8, rows: 10 },
  m: { cols: 10, rows: 12 },
  l: { cols: 12, rows: 14 },
};
const SIZE_LABEL = { s: '小 8×10', m: '中 10×12', l: '大 12×14' };

const CONFIG_KEY = 'samegame-config';
const savedConfig = JSON.parse(localStorage.getItem(CONFIG_KEY) || '{"colors":5,"size":"m"}');
const config = {
  colors: [3, 4, 5].includes(savedConfig.colors) ? savedConfig.colors : 5,
  size: SIZES[savedConfig.size] ? savedConfig.size : 'm',
};
let COLS = SIZES[config.size].cols;
let ROWS = SIZES[config.size].rows;
let COLORS = config.colors;

const boardEl = document.getElementById('board');
const scoreEl = document.getElementById('score');
const highEl = document.getElementById('high');
const leftEl = document.getElementById('left');
const statusEl = document.getElementById('status');
const overlayEl = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlayTitle');
const overlayText = document.getElementById('overlayText');
const newGameBtn = document.getElementById('newGame');
const undoBtn = document.getElementById('undo');
const restartBtn = document.getElementById('overlayRestart');

const HIGH_PREFIX = 'samegame-high'; // キー: samegame-high-<size>-<colors>
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;

let grid = [];      // grid[row][col] = color index | null
let score = 0;
let high = 0;       // 現在のモードのハイスコア
let undoStack = [];
let gameOver = false;

function highKey() {
  return `${HIGH_PREFIX}-${config.size}-${config.colors}`;
}

function loadHigh() {
  high = Number(localStorage.getItem(highKey()) || 0);
}

function saveConfig() {
  localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
}

function applyConfig() {
  COLS = SIZES[config.size].cols;
  ROWS = SIZES[config.size].rows;
  COLORS = config.colors;
  boardEl.style.setProperty('--cols', COLS);
  document.querySelectorAll('[data-colors]').forEach(b =>
    b.classList.toggle('active', Number(b.dataset.colors) === config.colors));
  document.querySelectorAll('[data-size]').forEach(b =>
    b.classList.toggle('active', b.dataset.size === config.size));
  loadHigh();
  document.getElementById('highMode').textContent = `${SIZE_LABEL[config.size]}・${config.colors}色`;
}

function newGame() {
  grid = Array.from({ length: ROWS }, () =>
    Array.from({ length: COLS }, () => Math.floor(Math.random() * COLORS))
  );
  score = 0;
  undoStack = [];
  gameOver = false;
  overlayEl.classList.remove('show');
  render();
  updateHud();
  statusEl.textContent = `${SIZE_LABEL[config.size]}・${config.colors}色モード。2つ以上つながった同色を選んでください。`;
}

function groupAt(r, c) {
  const color = grid[r][c];
  if (color === null) return [];
  const seen = new Set([r * COLS + c]);
  const stack = [[r, c]];
  const out = [];
  while (stack.length) {
    const [cr, cc] = stack.pop();
    out.push([cr, cc]);
    for (const [dr, dc] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nr = cr + dr, nc = cc + dc;
      if (nr < 0 || nr >= ROWS || nc < 0 || nc >= COLS) continue;
      const k = nr * COLS + nc;
      if (!seen.has(k) && grid[nr][nc] === color) {
        seen.add(k);
        stack.push([nr, nc]);
      }
    }
  }
  return out;
}

function hasMoves() {
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++) {
      if (grid[r][c] === null) continue;
      if (r + 1 < ROWS && grid[r + 1][c] === grid[r][c]) return true;
      if (c + 1 < COLS && grid[r][c + 1] === grid[r][c]) return true;
    }
  return false;
}

function remaining() {
  let n = 0;
  for (const row of grid) for (const v of row) if (v !== null) n++;
  return n;
}

function removeGroup(cells) {
  undoStack.push({ grid: grid.map(row => row.slice()), score });
  if (undoStack.length > 1) undoStack.shift(); // 1手分だけ保持
  const n = cells.length;
  score += n * (n - 1);
  cells.forEach(([r, c]) => {
    const el = cellEl(r, c);
    if (el && !reduceMotion) el.classList.add('removing');
  });
  const apply = () => {
    cells.forEach(([r, c]) => { grid[r][c] = null; });
    collapse();
    render();
    updateHud();
    afterMove(n);
  };
  if (reduceMotion) apply(); else setTimeout(apply, 140);
}

function collapse() {
  // 縦: 下に詰める
  for (let c = 0; c < COLS; c++) {
    const kept = [];
    for (let r = ROWS - 1; r >= 0; r--) if (grid[r][c] !== null) kept.push(grid[r][c]);
    for (let r = ROWS - 1; r >= 0; r--) grid[r][c] = kept[ROWS - 1 - r] ?? null;
  }
  // 横: 空列を詰める
  const cols = [];
  for (let c = 0; c < COLS; c++) {
    if (grid.some(row => row[c] !== null)) {
      cols.push(grid.map(row => row[c]));
    }
  }
  while (cols.length < COLS) cols.push(Array(ROWS).fill(null));
  for (let c = 0; c < COLS; c++)
    for (let r = 0; r < ROWS; r++) grid[r][c] = cols[c][r];
}

function afterMove(removed) {
  if (!hasMoves()) {
    gameOver = true;
    const rest = remaining();
    const bonus = rest === 0 ? 1000 : 0;
    score += bonus;
    if (score > high) {
      high = score;
      localStorage.setItem(highKey(), String(high));
    }
    updateHud();
    overlayTitle.textContent = rest === 0 ? '完璧！全消し' : 'ゲーム終了';
    overlayText.textContent = rest === 0
      ? `全消しボーナス +1000。最終スコア ${score} 点！`
      : `最終スコア ${score} 点（残り ${rest} 個）。${rest <= 5 ? 'おしい！' : 'もう一度挑戦してみてください。'}`;
    overlayEl.classList.add('show');
  } else {
    statusEl.textContent = `${removed}個消去 (+${removed * (removed - 1)}点)`;
  }
  undoBtn.disabled = undoStack.length === 0;
}

function undo() {
  const prev = undoStack.pop();
  if (!prev || gameOver) return;
  grid = prev.grid;
  score = prev.score;
  render();
  updateHud();
  statusEl.textContent = '1手戻しました。';
  undoBtn.disabled = undoStack.length === 0;
}

function cellEl(r, c) {
  return boardEl.querySelector(`[data-r="${r}"][data-c2="${c}"]`);
}

function render() {
  boardEl.innerHTML = '';
  const frag = document.createDocumentFragment();
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'cell';
      b.dataset.r = r;
      b.dataset.c2 = c;
      if (grid[r][c] === null) {
        b.classList.add('empty');
        b.disabled = true;
      } else {
        b.dataset.c = grid[r][c];
        b.setAttribute('aria-label', `ブロック 行${r + 1} 列${c + 1}`);
      }
      frag.appendChild(b);
    }
  }
  boardEl.appendChild(frag);
}

function updateHud() {
  scoreEl.textContent = score;
  highEl.textContent = high;
  leftEl.textContent = remaining();
}

// イベント: クリック / タップ共通（Pointer Events）
boardEl.addEventListener('click', e => {
  if (gameOver) return;
  const el = e.target.closest('.cell');
  if (!el || el.classList.contains('empty')) return;
  const r = Number(el.dataset.r), c = Number(el.dataset.c2);
  const g = groupAt(r, c);
  if (g.length < 2) {
    statusEl.textContent = 'そのブロックは孤立しています。隣接する同色を選んでください。';
    return;
  }
  removeGroup(g);
});

// ホバー/タッチでグループ強調（R5: タップでも動く）
boardEl.addEventListener('pointerover', e => {
  if (gameOver || e.pointerType !== 'mouse') return;
  highlight(e.target, true);
});
boardEl.addEventListener('pointerout', e => {
  if (e.pointerType !== 'mouse') return;
  highlight(e.target, false);
});
function highlight(target, on) {
  const el = target.closest('.cell');
  boardEl.querySelectorAll('.cell.group').forEach(x => x.classList.remove('group'));
  if (!on || !el || el.classList.contains('empty')) return;
  const g = groupAt(Number(el.dataset.r), Number(el.dataset.c2));
  if (g.length < 2) return;
  g.forEach(([r, c]) => cellEl(r, c)?.classList.add('group'));
}

newGameBtn.addEventListener('click', newGame);
restartBtn.addEventListener('click', newGame);
undoBtn.addEventListener('click', undo);

// 難易度セグメント: 選択を保存して新しいゲームを開始
document.querySelectorAll('[data-colors]').forEach(btn => {
  btn.addEventListener('click', () => {
    config.colors = Number(btn.dataset.colors);
    saveConfig();
    applyConfig();
    newGame();
  });
});
document.querySelectorAll('[data-size]').forEach(btn => {
  btn.addEventListener('click', () => {
    config.size = btn.dataset.size;
    saveConfig();
    applyConfig();
    newGame();
  });
});

applyConfig();
newGame();
