// =====================================================
//   supabase.js — Supabase DB Integration
//   Tables used:
//     • ttt_matches  — one row per finished game
//     • ttt_scores   — cumulative scores per session
// =====================================================

'use strict';

let _supabase = null;
let _dbReady  = false;

/* ── Init ── */
async function initSupabase() {
  if (_dbReady) return true;

  // Validate config — reject only obvious placeholders
  const isPlaceholderUrl = !SUPABASE_CONFIG?.url     || SUPABASE_CONFIG.url.includes('your-project-id');
  const isPlaceholderKey = !SUPABASE_CONFIG?.anonKey || SUPABASE_CONFIG.anonKey.includes('your-anon-public-key');

  if (isPlaceholderUrl || isPlaceholderKey) {
    console.warn('[Supabase] Credentials not set in config.js — running in offline mode.');
    showDbBanner('offline');
    return false;
  }

  try {
    // Use the Supabase CDN client
    _supabase = window.supabase.createClient(SUPABASE_CONFIG.url, SUPABASE_CONFIG.anonKey);

    // Quick connectivity check
    const { error } = await _supabase.from('ttt_matches').select('id').limit(1);
    if (error) throw error;

    _dbReady = true;
    showDbBanner('online');
    console.log('[Supabase] ✅ Connected successfully!');
    return true;
  } catch (err) {
    console.error('[Supabase] ❌ Connection failed:', err.message);
    showDbBanner('error', err.message);
    return false;
  }
}

/* ── Save a finished match ── */
async function dbSaveMatch({ winner, winnerName, p1Name, p2Name, mode, difficulty, board }) {
  if (!_dbReady) return;
  try {
    const { error } = await _supabase.from('ttt_matches').insert({
      winner,
      winner_name: winnerName,
      p1_name:     p1Name,
      p2_name:     p2Name,
      game_mode:   mode,
      difficulty:  difficulty || null,
      board_state: board,
      played_at:   new Date().toISOString(),
    });
    if (error) throw error;
  } catch (err) {
    console.warn('[Supabase] Could not save match:', err.message);
  }
}

/* ── Load last 20 matches from DB ── */
async function dbLoadHistory() {
  if (!_dbReady) return null;
  try {
    const { data, error } = await _supabase
      .from('ttt_matches')
      .select('winner, winner_name, p1_name, p2_name, game_mode, played_at')
      .order('played_at', { ascending: false })
      .limit(20);
    if (error) throw error;
    return data;
  } catch (err) {
    console.warn('[Supabase] Could not load history:', err.message);
    return null;
  }
}

/* ── Load leaderboard (wins per player) ── */
async function dbLoadLeaderboard() {
  if (!_dbReady) return null;
  try {
    const { data, error } = await _supabase
      .from('ttt_matches')
      .select('winner_name')
      .not('winner', 'is', null)
      .neq('winner', 'draw');
    if (error) throw error;

    // Count wins per player name
    const counts = {};
    (data || []).forEach(row => {
      if (row.winner_name) {
        counts[row.winner_name] = (counts[row.winner_name] || 0) + 1;
      }
    });
    return Object.entries(counts)
      .sort((a,b) => b[1] - a[1])
      .slice(0, 10);
  } catch (err) {
    console.warn('[Supabase] Could not load leaderboard:', err.message);
    return null;
  }
}

/* ── DB Status Banner ── */
function showDbBanner(status, msg = '') {
  // Remove existing banner
  const existing = document.getElementById('db-banner');
  if (existing) existing.remove();

  const configs = {
    online:  { icon: '🟢', text: 'Supabase Connected',  cls: 'banner-online'  },
    offline: { icon: '🔴', text: 'Offline Mode (set credentials in config.js)', cls: 'banner-offline' },
    error:   { icon: '🟠', text: `DB Error: ${msg}`,    cls: 'banner-error'   },
  };
  const cfg = configs[status] || configs.offline;

  const banner = document.createElement('div');
  banner.id = 'db-banner';
  banner.className = `db-banner ${cfg.cls}`;
  banner.innerHTML = `<span>${cfg.icon}</span><span>${cfg.text}</span>`;
  document.body.appendChild(banner);

  // Auto-hide after 4 seconds if online
  if (status === 'online') {
    setTimeout(() => banner.classList.add('banner-fade'), 3000);
    setTimeout(() => banner.remove(), 4000);
  }
}
