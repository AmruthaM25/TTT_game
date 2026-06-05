-- =====================================================
--   TIC TAC TOE — Supabase SQL Schema
--   Run this in: Supabase Dashboard → SQL Editor → New Query
-- =====================================================


-- ─────────────────────────────────────────────────────
-- 1. MATCH HISTORY TABLE
--    Stores every finished game (win or draw)
-- ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ttt_matches (
  id            BIGSERIAL PRIMARY KEY,
  p1_name       TEXT        NOT NULL,                    -- Player 1 name (X)
  p2_name       TEXT        NOT NULL,                    -- Player 2 name (O)
  winner        TEXT        CHECK (winner IN ('X','O','draw')),  -- who won
  winner_name   TEXT,                                   -- display name of winner
  game_mode     TEXT        NOT NULL DEFAULT 'pvp'      -- 'pvp' or 'ai'
                CHECK (game_mode IN ('pvp','ai')),
  difficulty    TEXT        CHECK (difficulty IN ('easy','medium','hard')), -- AI difficulty (null for pvp)
  board_state   TEXT[],                                 -- final board array e.g. ['X','O',null,...]
  played_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for fast leaderboard queries
CREATE INDEX IF NOT EXISTS idx_ttt_matches_winner_name ON ttt_matches (winner_name);
CREATE INDEX IF NOT EXISTS idx_ttt_matches_played_at   ON ttt_matches (played_at DESC);


-- ─────────────────────────────────────────────────────
-- 2. PLAYER STATS TABLE
--    Cumulative wins / losses / draws per player name
-- ─────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS ttt_player_stats (
  id         BIGSERIAL PRIMARY KEY,
  player_name TEXT     NOT NULL UNIQUE,
  wins        INT      NOT NULL DEFAULT 0,
  losses      INT      NOT NULL DEFAULT 0,
  draws       INT      NOT NULL DEFAULT 0,
  total_games INT      GENERATED ALWAYS AS (wins + losses + draws) STORED,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Index for leaderboard sorting
CREATE INDEX IF NOT EXISTS idx_ttt_stats_wins ON ttt_player_stats (wins DESC);


-- ─────────────────────────────────────────────────────
-- 3. AUTO-UPDATE player stats after each match
--    Triggered automatically on INSERT into ttt_matches
-- ─────────────────────────────────────────────────────
CREATE OR REPLACE FUNCTION update_player_stats()
RETURNS TRIGGER AS $$
BEGIN
  -- Update / insert Player 1 (X)
  INSERT INTO ttt_player_stats (player_name, wins, losses, draws)
  VALUES (
    NEW.p1_name,
    CASE WHEN NEW.winner = 'X'    THEN 1 ELSE 0 END,
    CASE WHEN NEW.winner = 'O'    THEN 1 ELSE 0 END,
    CASE WHEN NEW.winner = 'draw' THEN 1 ELSE 0 END
  )
  ON CONFLICT (player_name) DO UPDATE SET
    wins       = ttt_player_stats.wins   + CASE WHEN NEW.winner = 'X'    THEN 1 ELSE 0 END,
    losses     = ttt_player_stats.losses + CASE WHEN NEW.winner = 'O'    THEN 1 ELSE 0 END,
    draws      = ttt_player_stats.draws  + CASE WHEN NEW.winner = 'draw' THEN 1 ELSE 0 END,
    updated_at = NOW();

  -- Update / insert Player 2 (O)
  INSERT INTO ttt_player_stats (player_name, wins, losses, draws)
  VALUES (
    NEW.p2_name,
    CASE WHEN NEW.winner = 'O'    THEN 1 ELSE 0 END,
    CASE WHEN NEW.winner = 'X'    THEN 1 ELSE 0 END,
    CASE WHEN NEW.winner = 'draw' THEN 1 ELSE 0 END
  )
  ON CONFLICT (player_name) DO UPDATE SET
    wins       = ttt_player_stats.wins   + CASE WHEN NEW.winner = 'O'    THEN 1 ELSE 0 END,
    losses     = ttt_player_stats.losses + CASE WHEN NEW.winner = 'X'    THEN 1 ELSE 0 END,
    draws      = ttt_player_stats.draws  + CASE WHEN NEW.winner = 'draw' THEN 1 ELSE 0 END,
    updated_at = NOW();

  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Attach trigger to matches table
DROP TRIGGER IF EXISTS trg_update_player_stats ON ttt_matches;
CREATE TRIGGER trg_update_player_stats
  AFTER INSERT ON ttt_matches
  FOR EACH ROW
  EXECUTE FUNCTION update_player_stats();


-- ─────────────────────────────────────────────────────
-- 4. ENABLE ROW LEVEL SECURITY (RLS)
--    Allows public read + insert (no login required)
-- ─────────────────────────────────────────────────────
ALTER TABLE ttt_matches      ENABLE ROW LEVEL SECURITY;
ALTER TABLE ttt_player_stats ENABLE ROW LEVEL SECURITY;

-- Allow anyone to INSERT a match result
CREATE POLICY "Allow public insert on ttt_matches"
  ON ttt_matches FOR INSERT
  WITH CHECK (true);

-- Allow anyone to SELECT match history
CREATE POLICY "Allow public select on ttt_matches"
  ON ttt_matches FOR SELECT
  USING (true);

-- Allow anyone to SELECT player stats (for leaderboard)
CREATE POLICY "Allow public select on ttt_player_stats"
  ON ttt_player_stats FOR SELECT
  USING (true);

-- Allow trigger function to INSERT/UPDATE player stats
CREATE POLICY "Allow trigger upsert on ttt_player_stats"
  ON ttt_player_stats FOR ALL
  USING (true)
  WITH CHECK (true);


-- ─────────────────────────────────────────────────────
-- 5. USEFUL VIEWS (optional, for dashboard/analytics)
-- ─────────────────────────────────────────────────────

-- Leaderboard view: top players by wins
CREATE OR REPLACE VIEW ttt_leaderboard AS
SELECT
  player_name,
  wins,
  losses,
  draws,
  total_games,
  CASE WHEN total_games > 0
    THEN ROUND((wins::NUMERIC / total_games) * 100, 1)
    ELSE 0
  END AS win_rate_pct
FROM ttt_player_stats
ORDER BY wins DESC, win_rate_pct DESC;

-- Recent matches view
CREATE OR REPLACE VIEW ttt_recent_matches AS
SELECT
  id,
  p1_name,
  p2_name,
  winner_name,
  CASE winner
    WHEN 'draw' THEN 'Draw'
    ELSE winner_name || ' won'
  END AS result,
  game_mode,
  difficulty,
  played_at
FROM ttt_matches
ORDER BY played_at DESC
LIMIT 50;


-- ─────────────────────────────────────────────────────
-- DONE ✅
-- Tables created:
--   • ttt_matches       — one row per game
--   • ttt_player_stats  — auto-updated cumulative stats
-- Views created:
--   • ttt_leaderboard   — sorted by wins
--   • ttt_recent_matches — last 50 games
-- ─────────────────────────────────────────────────────
