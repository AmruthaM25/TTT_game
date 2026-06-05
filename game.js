/* =====================================================
   TIC TAC TOE — Game Logic (game.js)
   Features: PvP | AI (Easy/Medium/Hard/Minimax)
             Sound | Animations | History | LocalStorage
   ===================================================== */

'use strict';

/* ──────────────────────────────────────────
   State
────────────────────────────────────────── */
const state = {
  mode:       'pvp',   // 'pvp' | 'ai'
  difficulty: 'easy',  // 'easy' | 'medium' | 'hard'
  p1Name:     'Player 1',
  p2Name:     'Player 2',
  board:      Array(9).fill(null),
  current:    'X',
  gameOver:   false,
  scores:     { X: 0, O: 0, draw: 0 },
  history:    [],
  soundOn:    true,
  aiThinking: false,
};

/* Win combos */
const WIN_LINES = [
  [0,1,2],[3,4,5],[6,7,8],   // rows
  [0,3,6],[1,4,7],[2,5,8],   // cols
  [0,4,8],[2,4,6],            // diagonals
];

/* ──────────────────────────────────────────
   Audio (Web Audio API — no files needed)
────────────────────────────────────────── */
let audioCtx = null;

function getAudioCtx() {
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  return audioCtx;
}

function beep(freq = 440, type = 'sine', duration = 0.15, vol = 0.25) {
  if (!state.soundOn) return;
  try {
    const ctx = getAudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.type = type;
    osc.frequency.setValueAtTime(freq, ctx.currentTime);
    gain.gain.setValueAtTime(vol, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + duration);
    osc.start(ctx.currentTime);
    osc.stop(ctx.currentTime + duration);
  } catch (_) {}
}

function playMove(isX) { beep(isX ? 440 : 330, 'sine', 0.12, 0.2); }
function playWin()  {
  [523, 659, 784, 1047].forEach((f, i) =>
    setTimeout(() => beep(f, 'sine', 0.25, 0.3), i * 100)
  );
}
function playDraw() { beep(220, 'sawtooth', 0.3, 0.15); }
function playClick(){ beep(600, 'sine', 0.07, 0.12); }

/* ──────────────────────────────────────────
   LocalStorage Persistence
────────────────────────────────────────── */
function saveData() {
  try {
    localStorage.setItem('ttt_scores',  JSON.stringify(state.scores));
    localStorage.setItem('ttt_history', JSON.stringify(state.history));
  } catch(_) {}
}
function loadData() {
  try {
    const sc = localStorage.getItem('ttt_scores');
    const hi = localStorage.getItem('ttt_history');
    if (sc) state.scores  = JSON.parse(sc);
    if (hi) state.history = JSON.parse(hi);
  } catch(_) {}
}

/* ──────────────────────────────────────────
   DOM Helpers
────────────────────────────────────────── */
const $ = id => document.getElementById(id);

function showScreen(id) {
  document.querySelectorAll('.screen').forEach(s => {
    s.classList.remove('active');
    s.style.display = '';
  });
  const el = $(id);
  el.style.display = 'flex';
  requestAnimationFrame(() => el.classList.add('active'));
}

/* ──────────────────────────────────────────
   Splash Screen Controls
────────────────────────────────────────── */
function selectMode(mode) {
  playClick();
  state.mode = mode;

  $('btn-pvp').classList.toggle('active', mode === 'pvp');
  $('btn-pvp').setAttribute('aria-pressed', mode === 'pvp');
  $('btn-ai').classList.toggle('active', mode === 'ai');
  $('btn-ai').setAttribute('aria-pressed', mode === 'ai');

  const aiDiff = $('ai-difficulty');
  const p2Wrap = $('p2-name-wrap');
  if (mode === 'ai') {
    aiDiff.classList.remove('hidden');
    $('p2-name').value = 'AI Bot';
    $('p2-name').disabled = true;
    p2Wrap.style.opacity = '0.5';
  } else {
    aiDiff.classList.add('hidden');
    $('p2-name').value = 'Player 2';
    $('p2-name').disabled = false;
    p2Wrap.style.opacity = '1';
  }
}

function selectDiff(diff) {
  playClick();
  state.difficulty = diff;
  ['easy','medium','hard'].forEach(d => {
    const btn = $('diff-' + d);
    btn.classList.toggle('active', d === diff);
    btn.setAttribute('aria-pressed', d === diff);
  });
}

function startGame() {
  playClick();
  state.p1Name = $('p1-name').value.trim() || 'Player 1';
  state.p2Name = state.mode === 'ai' ? 'AI Bot' : ($('p2-name').value.trim() || 'Player 2');

  // Update UI labels
  $('score-name-p1').textContent = state.p1Name;
  $('score-name-p2').textContent = state.p2Name;
  $('mode-badge').textContent    = state.mode === 'ai' ? 'AI' : '2P';

  updateScoreUI();
  renderHistory();
  loadLeaderboard();
  resetRound(true);
  showScreen('game-screen');
}

function goHome() {
  playClick();
  showScreen('splash');
}

/* ──────────────────────────────────────────
   Game Logic
────────────────────────────────────────── */
function resetRound(silent = false) {
  if (!silent) playClick();
  state.board    = Array(9).fill(null);
  state.current  = 'X';
  state.gameOver = false;
  state.aiThinking = false;

  // Clear cells
  for (let i = 0; i < 9; i++) {
    const cell = $(`cell-${i}`);
    cell.textContent = '';
    cell.className = 'cell';
    cell.removeAttribute('data-taken');
    cell.disabled = false;
  }

  // Clear win line
  $('win-line-svg').innerHTML = '';

  // Reset highlights
  $('score-p1').classList.remove('active-player');
  $('score-p2').classList.remove('active-player');

  updateTurnIndicator();
}

function resetAll() {
  playClick();
  state.scores  = { X: 0, O: 0, draw: 0 };
  state.history = [];
  saveData();
  updateScoreUI();
  renderHistory();
  resetRound(true);
}

function handleCell(idx) {
  if (state.gameOver || state.board[idx] || state.aiThinking) return;

  placeMove(idx, state.current);

  const result = checkResult();
  if (result) {
    endGame(result);
    return;
  }

  state.current = state.current === 'X' ? 'O' : 'X';
  updateTurnIndicator();

  if (state.mode === 'ai' && state.current === 'O' && !state.gameOver) {
    triggerAI();
  }
}

function placeMove(idx, player) {
  state.board[idx] = player;
  const cell = $(`cell-${idx}`);
  cell.textContent = player === 'X' ? '✕' : '○';
  cell.classList.add(player === 'X' ? 'x-cell' : 'o-cell');
  cell.setAttribute('data-taken', player);
  cell.disabled = true;
  playMove(player === 'X');
}

function checkResult() {
  // Check wins
  for (const line of WIN_LINES) {
    const [a, b, c] = line;
    if (state.board[a] && state.board[a] === state.board[b] && state.board[a] === state.board[c]) {
      return { type: 'win', winner: state.board[a], line };
    }
  }
  // Check draw
  if (state.board.every(cell => cell !== null)) return { type: 'draw' };
  return null;
}

function endGame(result) {
  state.gameOver = true;
  disableAllCells();

  if (result.type === 'win') {
    highlightWinCells(result.line, result.winner);
    drawWinLine(result.line, result.winner);
    state.scores[result.winner]++;
    const winnerName = result.winner === 'X' ? state.p1Name : state.p2Name;
    const entry = {
      emoji: result.winner === 'X' ? '🔵' : '💗',
      text:  `${winnerName} won!`,
      time:  fmtTime(),
    };
    state.history.unshift(entry);
    saveData();
    updateScoreUI();
    renderHistory();
    playWin();

    // Save to Supabase
    dbSaveMatch({
      winner:     result.winner,
      winnerName,
      p1Name:     state.p1Name,
      p2Name:     state.p2Name,
      mode:       state.mode,
      difficulty: state.difficulty,
      board:      state.board,
    }).then(() => loadLeaderboard());

    setTimeout(() => showModal({
      emoji: result.winner === 'X' ? '🎉' : '🎊',
      title: `${winnerName} Wins!`,
      sub:   result.winner === 'X'
        ? `Brilliant play, ${winnerName}! ✕`
        : `Amazing round, ${winnerName}! ○`,
    }), 600);

  } else {
    state.scores.draw++;
    state.history.unshift({ emoji: '🤝', text: "It's a draw!", time: fmtTime() });
    saveData();
    updateScoreUI();
    renderHistory();
    playDraw();

    // Save draw to Supabase
    dbSaveMatch({
      winner:     'draw',
      winnerName: null,
      p1Name:     state.p1Name,
      p2Name:     state.p2Name,
      mode:       state.mode,
      difficulty: state.difficulty,
      board:      state.board,
    });

    setTimeout(() => showModal({
      emoji: '🤝',
      title: "It's a Draw!",
      sub:   'Evenly matched — play again!',
    }), 600);
  }
}

function disableAllCells() {
  for (let i = 0; i < 9; i++) {
    const c = $(`cell-${i}`);
    c.disabled = true;
    c.classList.add('disabled');
  }
}

function highlightWinCells(line, winner) {
  line.forEach(idx => $(`cell-${idx}`).classList.add('winner'));
}

/* ──────────────────────────────────────────
   Win Line Drawing
────────────────────────────────────────── */
const LINE_COORDS = {
  // rows
  '0,1,2': [[50,50],[250,50]],
  '3,4,5': [[50,150],[250,150]],
  '6,7,8': [[50,250],[250,250]],
  // cols
  '0,3,6': [[50,50],[50,250]],
  '1,4,7': [[150,50],[150,250]],
  '2,5,8': [[250,50],[250,250]],
  // diagonals
  '0,4,8': [[30,30],[270,270]],
  '2,4,6': [[270,30],[30,270]],
};

function drawWinLine(line, winner) {
  const key = line.join(',');
  const coords = LINE_COORDS[key];
  if (!coords) return;
  const svg = $('win-line-svg');
  const path = document.createElementNS('http://www.w3.org/2000/svg','path');
  path.setAttribute('d', `M${coords[0][0]} ${coords[0][1]} L${coords[1][0]} ${coords[1][1]}`);
  path.setAttribute('class', `win-line-path ${winner === 'X' ? 'win-line-x' : 'win-line-o'}`);
  svg.appendChild(path);
}

/* ──────────────────────────────────────────
   Turn Indicator UI
────────────────────────────────────────── */
function updateTurnIndicator() {
  const isX   = state.current === 'X';
  const name  = isX ? state.p1Name : state.p2Name;
  const mark  = $('turn-mark');
  const text  = $('turn-text');

  mark.textContent = isX ? '✕' : '○';
  mark.className   = `turn-mark ${isX ? 'x-turn' : 'o-turn'}`;
  text.textContent = `${name}'s turn`;

  // Highlight active player card
  $('score-p1').classList.toggle('active-player', isX);
  $('score-p2').classList.toggle('active-player', !isX);
}

/* ──────────────────────────────────────────
   Score UI
────────────────────────────────────────── */
function updateScoreUI() {
  $('score-val-p1').textContent = state.scores.X;
  $('score-val-p2').textContent = state.scores.O;
  $('score-draws').textContent  = state.scores.draw;
}

/* ──────────────────────────────────────────
   History Log
────────────────────────────────────────── */
function renderHistory() {
  const list = $('history-list');
  if (state.history.length === 0) {
    list.innerHTML = '<p class="history-empty">No matches yet — play your first round!</p>';
    return;
  }
  list.innerHTML = state.history.slice(0, 20).map(e => `
    <div class="history-entry">
      <span class="history-icon">${e.emoji}</span>
      <span class="history-text">${escHtml(e.text)}</span>
      <span class="history-time">${e.time}</span>
    </div>
  `).join('');
}

function fmtTime() {
  const now = new Date();
  return now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}
function escHtml(s) {
  return s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;');
}

/* ──────────────────────────────────────────
   Result Modal
────────────────────────────────────────── */
function showModal({ emoji, title, sub }) {
  $('modal-emoji').textContent = emoji;
  $('modal-title').textContent = title;
  $('modal-sub').textContent   = sub;
  $('result-modal').classList.remove('hidden');
}
function hideModal() { $('result-modal').classList.add('hidden'); }
function playAgain() { playClick(); hideModal(); resetRound(true); }

/* ──────────────────────────────────────────
   Sound Toggle
────────────────────────────────────────── */
function toggleSound() {
  state.soundOn = !state.soundOn;
  $('sound-on-icon').classList.toggle('hidden', !state.soundOn);
  $('sound-off-icon').classList.toggle('hidden', state.soundOn);
  if (state.soundOn) playClick();
}

/* ──────────────────────────────────────────
   AI Engine
────────────────────────────────────────── */
function triggerAI() {
  state.aiThinking = true;
  const delay = state.difficulty === 'easy' ? 400 : state.difficulty === 'medium' ? 600 : 800;
  setTimeout(() => {
    if (state.gameOver) { state.aiThinking = false; return; }
    const move = getAIMove();
    if (move !== -1) {
      placeMove(move, 'O');
      const result = checkResult();
      if (result) { endGame(result); }
      else {
        state.current = 'X';
        updateTurnIndicator();
      }
    }
    state.aiThinking = false;
  }, delay);
}

function getAIMove() {
  const board = state.board;

  if (state.difficulty === 'easy') {
    // 30% smart, 70% random
    if (Math.random() < 0.3) return smartMove(board) ?? randomMove(board);
    return randomMove(board);
  }

  if (state.difficulty === 'medium') {
    // Win if can, block if can, else random
    const win   = findWinningMove(board, 'O');
    const block = findWinningMove(board, 'X');
    if (win   !== -1) return win;
    if (block !== -1) return block;
    // Prefer center, then corner, then edge
    return preferredMove(board);
  }

  // Hard — full Minimax with alpha-beta
  return minimaxRoot(board);
}

function randomMove(board) {
  const empty = board.map((v,i) => v === null ? i : -1).filter(i => i !== -1);
  if (!empty.length) return -1;
  return empty[Math.floor(Math.random() * empty.length)];
}

function smartMove(board) {
  const win   = findWinningMove(board, 'O');
  const block = findWinningMove(board, 'X');
  if (win   !== -1) return win;
  if (block !== -1) return block;
  return null;
}

function findWinningMove(board, player) {
  for (const [a,b,c] of WIN_LINES) {
    const vals = [board[a], board[b], board[c]];
    const empties = [a,b,c].filter(i => board[i] === null);
    if (vals.filter(v => v === player).length === 2 && empties.length === 1) {
      return empties[0];
    }
  }
  return -1;
}

function preferredMove(board) {
  const order = [4, 0,2,6,8, 1,3,5,7]; // center, corners, edges
  for (const i of order) {
    if (board[i] === null) return i;
  }
  return randomMove(board);
}

/* Minimax with alpha-beta pruning */
function minimaxRoot(board) {
  let best = -Infinity, bestMove = -1;
  for (let i = 0; i < 9; i++) {
    if (board[i] !== null) continue;
    board[i] = 'O';
    const score = minimax(board, 0, false, -Infinity, Infinity);
    board[i] = null;
    if (score > best) { best = score; bestMove = i; }
  }
  return bestMove;
}

function minimax(board, depth, isMax, alpha, beta) {
  const score = evalBoard(board);
  if (score !== 0) return score - depth * Math.sign(score);
  if (board.every(v => v !== null)) return 0;

  if (isMax) {
    let best = -Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i]) continue;
      board[i] = 'O';
      best = Math.max(best, minimax(board, depth+1, false, alpha, beta));
      board[i] = null;
      alpha = Math.max(alpha, best);
      if (beta <= alpha) break;
    }
    return best;
  } else {
    let best = Infinity;
    for (let i = 0; i < 9; i++) {
      if (board[i]) continue;
      board[i] = 'X';
      best = Math.min(best, minimax(board, depth+1, true, alpha, beta));
      board[i] = null;
      beta = Math.min(beta, best);
      if (beta <= alpha) break;
    }
    return best;
  }
}

function evalBoard(board) {
  for (const [a,b,c] of WIN_LINES) {
    if (board[a] && board[a] === board[b] && board[a] === board[c]) {
      return board[a] === 'O' ? 10 : -10;
    }
  }
  return 0;
}

/* ──────────────────────────────────────────
   Leaderboard
────────────────────────────────────────── */
async function loadLeaderboard() {
  const section = $('leaderboard-section');
  const list    = $('leaderboard-list');
  const data    = await dbLoadLeaderboard();

  if (!data) {
    section.style.display = 'none';
    return;
  }

  section.style.display = 'flex';

  if (data.length === 0) {
    list.innerHTML = '<p class="history-empty">No wins recorded yet!</p>';
    return;
  }

  const medals = ['🥇','🥈','🥉'];
  list.innerHTML = data.map(([name, wins], i) => `
    <div class="history-entry leaderboard-entry">
      <span class="history-icon">${medals[i] || '🏅'}</span>
      <span class="history-text">${escHtml(name)}</span>
      <span class="history-time">${wins} win${wins !== 1 ? 's' : ''}</span>
    </div>
  `).join('');
}

/* ──────────────────────────────────────────
   Init
────────────────────────────────────────── */
document.addEventListener('DOMContentLoaded', () => {
  loadData();

  // Init Supabase connection
  initSupabase();

  // Show splash
  showScreen('splash');

  // Keyboard navigation for board cells
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      hideModal();
    }
  });

  // Close modal on backdrop click
  $('result-modal').addEventListener('click', e => {
    if (e.target === $('result-modal')) hideModal();
  });

  // Hover sound for cells
  document.querySelectorAll('.cell').forEach(cell => {
    cell.addEventListener('mouseenter', () => {
      if (!cell.getAttribute('data-taken') && !state.gameOver && !state.aiThinking) {
        beep(500, 'sine', 0.04, 0.05);
      }
    });
  });
});
