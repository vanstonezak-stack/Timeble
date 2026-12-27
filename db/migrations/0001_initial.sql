-- Timeble production foundation: verified photo bank and UTC daily challenges.
-- Answers remain server-side; public clients must never query photos directly.

CREATE TABLE IF NOT EXISTS photos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_platform text NOT NULL CHECK (source_platform IN ('flickr','wikimedia_commons','direct_permission','other')),
  source_photo_id text NOT NULL,
  source_page_url text NOT NULL,
  source_file_url text,
  storage_key text,
  title text,
  photographer_name text NOT NULL,
  photographer_url text,
  licence_name text NOT NULL,
  licence_url text NOT NULL,
  licence_allows_display boolean NOT NULL DEFAULT false,
  licence_allows_modification boolean NOT NULL DEFAULT false,
  attribution_text text NOT NULL,
  captured_at_utc timestamptz NOT NULL,
  captured_local timestamp NOT NULL,
  timezone_iana text NOT NULL,
  timezone_evidence text NOT NULL,
  latitude double precision,
  longitude double precision,
  location_name text NOT NULL,
  capture_time_evidence text NOT NULL,
  exif_datetime_original text,
  exif_offset_time_original text,
  exif_gps_timestamp text,
  exif_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  source_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  visual_review_status text NOT NULL DEFAULT 'pending'
    CHECK (visual_review_status IN ('pending','approved','rejected')),
  time_review_status text NOT NULL DEFAULT 'pending'
    CHECK (time_review_status IN ('pending','approved','rejected')),
  rights_review_status text NOT NULL DEFAULT 'pending'
    CHECK (rights_review_status IN ('pending','approved','rejected')),
  has_visible_time_clue boolean NOT NULL DEFAULT false,
  review_notes text,
  reviewed_by text,
  reviewed_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_platform, source_photo_id),
  CHECK (latitude IS NULL OR latitude BETWEEN -90 AND 90),
  CHECK (longitude IS NULL OR longitude BETWEEN -180 AND 180),
  CHECK (captured_local = captured_at_utc AT TIME ZONE timezone_iana)
);

CREATE TABLE IF NOT EXISTS photo_ingest_candidates (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  source_platform text NOT NULL,
  source_photo_id text NOT NULL,
  source_page_url text NOT NULL,
  candidate_metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  ingest_status text NOT NULL DEFAULT 'new'
    CHECK (ingest_status IN ('new','fetched','needs_review','imported','rejected','error')),
  rejection_reason text,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (source_platform, source_photo_id)
);

CREATE TABLE IF NOT EXISTS daily_challenges (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_date date NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','published','retired')),
  published_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS daily_challenge_rounds (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  challenge_id uuid NOT NULL REFERENCES daily_challenges(id) ON DELETE CASCADE,
  photo_id uuid NOT NULL REFERENCES photos(id),
  round_number smallint NOT NULL CHECK (round_number BETWEEN 1 AND 3),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (challenge_id, round_number),
  UNIQUE (challenge_id, photo_id)
);

CREATE TABLE IF NOT EXISTS anonymous_players (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_token_hash text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS guesses (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES anonymous_players(id),
  challenge_round_id uuid NOT NULL REFERENCES daily_challenge_rounds(id),
  guessed_minute smallint NOT NULL CHECK (guessed_minute BETWEEN 0 AND 1439),
  difference_minutes smallint NOT NULL CHECK (difference_minutes BETWEEN 0 AND 720),
  score integer NOT NULL CHECK (score BETWEEN 50 AND 1000),
  submitted_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (player_id, challenge_round_id)
);

CREATE TABLE IF NOT EXISTS daily_player_results (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  player_id uuid NOT NULL REFERENCES anonymous_players(id),
  challenge_id uuid NOT NULL REFERENCES daily_challenges(id),
  total_score integer NOT NULL CHECK (total_score BETWEEN 0 AND 3000),
  completed_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (player_id, challenge_id)
);

CREATE TABLE IF NOT EXISTS photo_review_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  photo_id uuid NOT NULL REFERENCES photos(id) ON DELETE CASCADE,
  reviewer text NOT NULL,
  action text NOT NULL CHECK (action IN ('approved','rejected','reopened','metadata_corrected')),
  notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS photos_eligible_idx
  ON photos (visual_review_status, time_review_status, rights_review_status, created_at)
  WHERE has_visible_time_clue = false;
CREATE INDEX IF NOT EXISTS daily_challenges_date_idx ON daily_challenges (challenge_date DESC);
CREATE INDEX IF NOT EXISTS guesses_player_idx ON guesses (player_id, submitted_at DESC);

-- Atomic, idempotent daily assignment. Called by the UTC cron and as a safety fallback.
-- It publishes only when three distinct fully-approved photographs are available.
CREATE OR REPLACE FUNCTION ensure_daily_challenge(p_challenge_date date)
RETURNS uuid
LANGUAGE plpgsql
AS $$
DECLARE
  v_challenge_id uuid;
  v_selected integer;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtext('timeble-daily-' || p_challenge_date::text));

  SELECT id INTO v_challenge_id
  FROM daily_challenges
  WHERE challenge_date = p_challenge_date;

  IF v_challenge_id IS NOT NULL THEN
    RETURN v_challenge_id;
  END IF;

  INSERT INTO daily_challenges (challenge_date, status)
  VALUES (p_challenge_date, 'draft')
  RETURNING id INTO v_challenge_id;

  INSERT INTO daily_challenge_rounds (challenge_id, photo_id, round_number)
  SELECT v_challenge_id, chosen.id, chosen.round_number
  FROM (
    SELECT id, row_number() OVER (ORDER BY random())::smallint AS round_number
    FROM photos
    WHERE visual_review_status = 'approved'
      AND time_review_status = 'approved'
      AND rights_review_status = 'approved'
      AND licence_allows_display = true
      AND has_visible_time_clue = false
    ORDER BY random()
    LIMIT 3
  ) AS chosen;

  GET DIAGNOSTICS v_selected = ROW_COUNT;

  IF v_selected <> 3 THEN
    DELETE FROM daily_challenges WHERE id = v_challenge_id;
    RAISE EXCEPTION 'Timeble needs three fully verified, rights-cleared photos; found %', v_selected;
  END IF;

  UPDATE daily_challenges
  SET status = 'published', published_at = now()
  WHERE id = v_challenge_id;

  RETURN v_challenge_id;
END;
$$;

-- Scoring uses circular 24-hour distance and the agreed quadratic formula.
CREATE OR REPLACE FUNCTION timeble_score(p_guess_minute integer, p_answer_minute integer)
RETURNS TABLE(difference_minutes integer, score integer)
LANGUAGE sql IMMUTABLE STRICT AS $$
  SELECT
    LEAST(ABS(p_guess_minute - p_answer_minute), 1440 - ABS(p_guess_minute - p_answer_minute))::integer,
    ROUND(50 + 950 * POWER(1 - LEAST(ABS(p_guess_minute - p_answer_minute), 1440 - ABS(p_guess_minute - p_answer_minute))::numeric / 720, 2))::integer
  WHERE p_guess_minute BETWEEN 0 AND 1439
    AND p_answer_minute BETWEEN 0 AND 1439;
$$;
