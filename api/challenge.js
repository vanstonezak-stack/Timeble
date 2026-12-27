import { neon } from "@neondatabase/serverless";
const sql = neon(process.env.DATABASE_URL);
const PHOTO_BASE = process.env.PHOTO_PUBLIC_BASE_URL;
export default async function handler(req, res) {
  if (req.method !== "GET") { res.setHeader("Allow", "GET"); return res.status(405).json({ error: "Method not allowed" }); }
  if (!process.env.DATABASE_URL || !PHOTO_BASE) return res.status(503).json({ error: "Timeble backend is not configured." });
  const challengeDate = new Date().toISOString().slice(0, 10);
  try {
    const [challenge] = await sql.query("SELECT ensure_daily_challenge($1::date) AS id", [challengeDate]);
    const rounds = await sql.query("SELECT r.id AS round_id, r.round_number, p.title, p.storage_key, p.photographer_name FROM daily_challenge_rounds r JOIN daily_challenges c ON c.id=r.challenge_id JOIN photos p ON p.id=r.photo_id WHERE c.id=$1 AND c.status='published' ORDER BY r.round_number", [challenge.id]);
    if (rounds.length !== 3) return res.status(503).json({ error: "Today's photo set is being prepared. Please try again shortly." });
    const publicRounds = rounds.map(round => ({ roundId: round.round_id, roundNumber: round.round_number, title: round.title || "A moment, somewhere.", photographer: round.photographer_name, imageUrl: PHOTO_BASE.replace(/\/$/, "") + "/" + round.storage_key.split("/").map(encodeURIComponent).join("/") }));
    res.setHeader("Cache-Control", "no-store");
    return res.status(200).json({ challengeId: challenge.id, challengeDate, rounds: publicRounds });
  } catch (error) {
    console.error("Timeble challenge load failed", error);
    return res.status(503).json({ error: "Today's challenge is not ready yet. The photo bank must contain three fully approved images." });
  }
}