CREATE OR REPLACE FUNCTION ensure_daily_challenge(p_challenge_date date)
RETURNS uuid LANGUAGE plpgsql AS $$
DECLARE v_challenge_id uuid; v_selected integer;
BEGIN
 PERFORM pg_advisory_xact_lock(hashtext('timeble-daily-' || p_challenge_date::text));
 SELECT id INTO v_challenge_id FROM daily_challenges WHERE challenge_date=p_challenge_date;
 IF v_challenge_id IS NOT NULL THEN RETURN v_challenge_id; END IF;
 INSERT INTO daily_challenges (challenge_date,status) VALUES (p_challenge_date,'draft') RETURNING id INTO v_challenge_id;
 INSERT INTO daily_challenge_rounds (challenge_id,photo_id,round_number)
 SELECT v_challenge_id,chosen.id,chosen.round_number FROM (
  SELECT id,row_number() OVER (ORDER BY random())::smallint AS round_number
  FROM photos
  WHERE visual_review_status='approved' AND time_review_status='approved' AND rights_review_status='approved'
   AND licence_allows_display=true AND has_visible_time_clue=false AND storage_key IS NOT NULL
  ORDER BY random() LIMIT 3
 ) chosen;
 GET DIAGNOSTICS v_selected=ROW_COUNT;
 IF v_selected<>3 THEN DELETE FROM daily_challenges WHERE id=v_challenge_id;
  RAISE EXCEPTION 'Timeble needs three fully verified, rights-cleared, stored photos; found %',v_selected; END IF;
 UPDATE daily_challenges SET status='published',published_at=now() WHERE id=v_challenge_id;
 RETURN v_challenge_id;
END; $$