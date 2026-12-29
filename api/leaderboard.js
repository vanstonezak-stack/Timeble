import { neon } from "@neondatabase/serverless";
import { createHash } from "node:crypto";
const sql = neon(process.env.DATABASE_URL);

export default async function handler(req, res) {
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).json({ error: "Method not allowed" }); }
  if (!process.env.DATABASE_URL) return res.status(503).json({ error: "Leaderboard is not configured." });
  const challengeDate = new Date().toISOString().slice(0, 10);
  const token = typeof req.query?.playerToken === "string" ? req.query.playerToken : "";
  const tokenHash = token.length >= 24 && token.length <= 128 ? createHash("sha256").update(token).digest("hex") : null;
  try {
    const rows = await sql.query(`
      WITH ranked AS (
        SELECT dpr.player_id, dpr.total_score, dpr.completed_at,
          RANK() OVER (ORDER BY dpr.total_score DESC, dpr.completed_at ASC) AS rank
        FROM daily_player_results dpr
        JOIN daily_challenges dc ON dc.id=dpr.challenge_id
        WHERE dc.challenge_date=$1::date AND dc.status='published'
      )
      SELECT r.rank::int, 'Player ' || upper(left(replace(r.player_id::text,'-',''),5)) AS player,
        r.total_score AS score, (r.player_id = ap.id) AS is_you
      FROM ranked r
      LEFT JOIN anonymous_players ap ON ap.player_token_hash=$2
      ORDER BY r.rank, r.player_id
      LIMIT 100
    `, [challengeDate, tokenHash]);
    const [count] = await sql.query(`
      SELECT COUNT(*)::int AS players FROM daily_player_results dpr
      JOIN daily_challenges dc ON dc.id=dpr.challenge_id
      WHERE dc.challenge_date=$1::date AND dc.status='published'
    `, [challengeDate]);
    const [mine] = tokenHash ? await sql.query(`
      SELECT RANK() OVER (ORDER BY dpr.total_score DESC, dpr.completed_at ASC)::int AS rank,
        dpr.total_score AS score
      FROM daily_player_results dpr
      JOIN daily_challenges dc ON dc.id=dpr.challenge_id
      JOIN anonymous_players ap ON ap.id=dpr.player_id
      WHERE dc.challenge_date=$1::date AND dc.status='published' AND ap.player_token_hash=$2
    `, [challengeDate, tokenHash]) : [];
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ challengeDate, players: count?.players || 0, entries: rows, yourRank: mine?.rank ?? null, yourScore: mine?.score ?? null });
  } catch (error) {
    console.error("Timeble leaderboard failed", error);
    return res.status(500).json({ error: "We couldn't load the leaderboard." });
  }
}