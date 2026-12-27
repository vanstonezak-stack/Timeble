import { neon } from "@neondatabase/serverless";
import { createHash } from "node:crypto";
const sql = neon(process.env.DATABASE_URL);
function parseGuess(value) {
  if (typeof value !== "string" || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return null;
  const [hour, minute] = value.split(":").map(Number);
  return hour * 60 + minute;
}
export default async function handler(req, res) {
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ error: "Method not allowed" }); }
  if (!process.env.DATABASE_URL) return res.status(503).json({ error: "Timeble backend is not configured." });
  try {
    const { challengeId, roundId, guess, playerToken } = req.body || {};
    const guessedMinute = parseGuess(guess);
    if (guessedMinute === null) return res.status(400).json({ error: "Enter a valid 24-hour time, HH:MM." });
    if (typeof challengeId !== "string" || typeof roundId !== "string" || typeof playerToken !== "string" || playerToken.length < 24 || playerToken.length > 128) return res.status(400).json({ error: "Invalid game submission." });
    const [photo] = await sql.query("SELECT r.id AS round_id, r.round_number, EXTRACT(HOUR FROM p.captured_local)::int*60+EXTRACT(MINUTE FROM p.captured_local)::int AS answer_minute, to_char(p.captured_local,'HH24:MI') AS answer_time, p.location_name, p.timezone_iana, p.photographer_name, p.source_page_url, p.licence_name FROM daily_challenge_rounds r JOIN daily_challenges c ON c.id=r.challenge_id JOIN photos p ON p.id=r.photo_id WHERE c.id=$1 AND r.id=$2 AND c.status='published' LIMIT 1", [challengeId, roundId]);
    if (!photo) return res.status(404).json({ error: "That round is not part of today's published challenge." });
    const tokenHash = createHash("sha256").update(playerToken).digest("hex");
    const [player] = await sql.query("INSERT INTO anonymous_players (player_token_hash) VALUES ($1) ON CONFLICT (player_token_hash) DO UPDATE SET last_seen_at=now() RETURNING id", [tokenHash]);
    const [scoring] = await sql.query("SELECT * FROM timeble_score($1,$2)", [guessedMinute, photo.answer_minute]);
    const [saved] = await sql.query("INSERT INTO guesses (player_id,challenge_round_id,guessed_minute,difference_minutes,score) VALUES ($1,$2,$3,$4,$5) ON CONFLICT (player_id,challenge_round_id) DO NOTHING RETURNING id,guessed_minute,difference_minutes,score", [player.id, roundId, guessedMinute, scoring.difference_minutes, scoring.score]);
    const [result] = saved ? [saved] : await sql.query("SELECT id,guessed_minute,difference_minutes,score FROM guesses WHERE player_id=$1 AND challenge_round_id=$2", [player.id, roundId]);
    const [aggregate] = await sql.query("SELECT COUNT(*)::int AS completed,COALESCE(SUM(g.score),0)::int AS total_score FROM guesses g JOIN daily_challenge_rounds r ON r.id=g.challenge_round_id WHERE g.player_id=$1 AND r.challenge_id=$2", [player.id, challengeId]);
    if (aggregate.completed === 3) await sql.query("INSERT INTO daily_player_results (player_id,challenge_id,total_score) VALUES ($1,$2,$3) ON CONFLICT (player_id,challenge_id) DO NOTHING", [player.id, challengeId, aggregate.total_score]);
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ guess: String(Math.floor(result.guessed_minute/60)).padStart(2,"0")+":"+String(result.guessed_minute%60).padStart(2,"0"), answer: photo.answer_time, differenceMinutes: result.difference_minutes, score: result.score, location: photo.location_name, timezone: photo.timezone_iana, photographer: photo.photographer_name, sourceUrl: photo.source_page_url, licence: photo.licence_name, completedRounds: aggregate.completed, dailyScore: aggregate.total_score, complete: aggregate.completed===3 });
  } catch (error) { console.error("Timeble guess failed", error); return res.status(500).json({ error: "We couldn't save that guess. Please try again." }); }
}