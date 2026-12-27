CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT UNIQUE NOT NULL,
  password_hash TEXT NOT NULL,
  selected_character_id TEXT NOT NULL DEFAULT 'vanguard',
  loadout_json JSONB NOT NULL DEFAULT '{"primary":"assault_rifle","secondary":"pistol","tacticalSlot":"pistol"}'::jsonb,
  kills INTEGER NOT NULL DEFAULT 0,
  deaths INTEGER NOT NULL DEFAULT 0,
  matches_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,
  headshots INTEGER NOT NULL DEFAULT 0,
  xp INTEGER NOT NULL DEFAULT 0,
  saved_settings_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS player_profiles (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  selected_character_id TEXT NOT NULL DEFAULT 'vanguard',
  avatar_badge TEXT NOT NULL DEFAULT 'RECRUIT',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS player_statistics (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  kills INTEGER NOT NULL DEFAULT 0,
  deaths INTEGER NOT NULL DEFAULT 0,
  assists INTEGER NOT NULL DEFAULT 0,
  headshots INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  mvp_awards INTEGER NOT NULL DEFAULT 0,
  matches_played INTEGER NOT NULL DEFAULT 0,
  score INTEGER NOT NULL DEFAULT 0,
  shots_fired INTEGER NOT NULL DEFAULT 0,
  shots_hit INTEGER NOT NULL DEFAULT 0,
  best_kill_streak INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS player_progression (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  level INTEGER NOT NULL DEFAULT 1,
  total_xp INTEGER NOT NULL DEFAULT 0,
  rank_title TEXT NOT NULL DEFAULT 'Recruit',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS player_wallets (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  balance INTEGER NOT NULL DEFAULT 500 CHECK (balance >= 0),
  total_earned INTEGER NOT NULL DEFAULT 500,
  total_spent INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS coin_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  amount INTEGER NOT NULL,
  balance_after INTEGER NOT NULL CHECK (balance_after >= 0),
  tx_type TEXT NOT NULL,
  reference_id TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS purchased_weapons (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weapon_id TEXT NOT NULL,
  purchased_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, weapon_id)
);

CREATE TABLE IF NOT EXISTS equipped_weapons (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  primary_weapon TEXT NOT NULL DEFAULT 'pistol',
  secondary_weapon TEXT NOT NULL DEFAULT 'pistol',
  tactical_weapon TEXT NOT NULL DEFAULT 'pistol',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS weapon_upgrades (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weapon_id TEXT NOT NULL,
  upgrade_level INTEGER NOT NULL DEFAULT 1 CHECK (upgrade_level BETWEEN 1 AND 5),
  attachments_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  skin_id TEXT NOT NULL DEFAULT 'default',
  PRIMARY KEY (user_id, weapon_id)
);

CREATE TABLE IF NOT EXISTS weapon_mastery (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weapon_id TEXT NOT NULL,
  kills INTEGER NOT NULL DEFAULT 0,
  headshots INTEGER NOT NULL DEFAULT 0,
  shots_fired INTEGER NOT NULL DEFAULT 0,
  shots_hit INTEGER NOT NULL DEFAULT 0,
  matches_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  weapon_xp INTEGER NOT NULL DEFAULT 0,
  weapon_level INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (user_id, weapon_id)
);

CREATE TABLE IF NOT EXISTS weapon_challenges (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  challenge_id TEXT NOT NULL,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, challenge_id)
);

CREATE TABLE IF NOT EXISTS player_achievements (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  achievement_id TEXT NOT NULL,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, achievement_id)
);

CREATE TABLE IF NOT EXISTS match_results (
  match_id TEXT PRIMARY KEY,
  room_id TEXT NOT NULL,
  mode TEXT NOT NULL,
  map_id TEXT NOT NULL,
  winner_team TEXT,
  mvp_player_id TEXT,
  duration_seconds INTEGER NOT NULL DEFAULT 0,
  played_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS match_rewards (
  reward_id TEXT PRIMARY KEY,
  match_id TEXT NOT NULL REFERENCES match_results(match_id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  kills INTEGER NOT NULL DEFAULT 0,
  deaths INTEGER NOT NULL DEFAULT 0,
  headshots INTEGER NOT NULL DEFAULT 0,
  assists INTEGER NOT NULL DEFAULT 0,
  is_mvp BOOLEAN NOT NULL DEFAULT FALSE,
  coins_earned INTEGER NOT NULL DEFAULT 0,
  xp_earned INTEGER NOT NULL DEFAULT 0,
  breakdown_json JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (match_id, user_id)
);

CREATE INDEX IF NOT EXISTS idx_users_score ON users (score DESC);
CREATE INDEX IF NOT EXISTS idx_coin_tx_user ON coin_transactions (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_match_rewards_user ON match_rewards (user_id, created_at DESC);


-- ==================== CHARACTER SHOP, UPGRADES, COSMETICS & MASTERY ====================

CREATE TABLE IF NOT EXISTS character_catalog (
  character_id VARCHAR(32) PRIMARY KEY,
  title VARCHAR(64) NOT NULL,
  rarity VARCHAR(16) NOT NULL,
  price_coins INT NOT NULL DEFAULT 0 CHECK (price_coins >= 0)
);

CREATE TABLE IF NOT EXISTS player_characters (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character_id VARCHAR(32) NOT NULL,
  equipped BOOLEAN NOT NULL DEFAULT FALSE,
  purchased_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, character_id)
);

CREATE TABLE IF NOT EXISTS character_upgrades (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character_id VARCHAR(32) NOT NULL,
  armor_level INT NOT NULL DEFAULT 1 CHECK (armor_level BETWEEN 1 AND 5),
  movement_level INT NOT NULL DEFAULT 1 CHECK (movement_level BETWEEN 1 AND 5),
  stamina_level INT NOT NULL DEFAULT 1 CHECK (stamina_level BETWEEN 1 AND 5),
  recovery_level INT NOT NULL DEFAULT 1 CHECK (recovery_level BETWEEN 1 AND 5),
  handling_level INT NOT NULL DEFAULT 1 CHECK (handling_level BETWEEN 1 AND 5),
  appearance_level INT NOT NULL DEFAULT 1 CHECK (appearance_level BETWEEN 1 AND 5),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, character_id)
);

CREATE TABLE IF NOT EXISTS character_cosmetics (
  cosmetic_id VARCHAR(48) PRIMARY KEY,
  slot VARCHAR(24) NOT NULL,
  rarity VARCHAR(16) NOT NULL,
  price_coins INT NOT NULL DEFAULT 0 CHECK (price_coins >= 0)
);

CREATE TABLE IF NOT EXISTS player_unlocked_cosmetics (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  cosmetic_id VARCHAR(48) NOT NULL,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, cosmetic_id)
);

CREATE TABLE IF NOT EXISTS player_unlocked_attachments (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  weapon_id TEXT NOT NULL,
  attachment_id TEXT NOT NULL,
  unlocked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, weapon_id, attachment_id)
);

CREATE TABLE IF NOT EXISTS player_character_cosmetics (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character_id VARCHAR(32) NOT NULL,
  slot VARCHAR(24) NOT NULL,
  cosmetic_id VARCHAR(48) NOT NULL,
  equipped_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, character_id, slot)
);

CREATE TABLE IF NOT EXISTS character_mastery (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character_id VARCHAR(32) NOT NULL,
  character_xp INT NOT NULL DEFAULT 0,
  character_level INT NOT NULL DEFAULT 1,
  matches_played INT NOT NULL DEFAULT 0,
  kills INT NOT NULL DEFAULT 0,
  headshots INT NOT NULL DEFAULT 0,
  wins INT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, character_id)
);

CREATE TABLE IF NOT EXISTS character_challenges (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  challenge_id VARCHAR(64) NOT NULL,
  claimed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, challenge_id)
);

CREATE TABLE IF NOT EXISTS character_transactions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  character_id VARCHAR(32) NOT NULL,
  tx_type VARCHAR(32) NOT NULL,
  amount INT NOT NULL,
  balance_after INT NOT NULL CHECK (balance_after >= 0),
  details TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_char_tx_user_time ON character_transactions(user_id, created_at DESC);
