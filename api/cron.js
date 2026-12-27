import { neon } from "@neondatabase/serverless";
const sql = neon(process.env.DATABASE_URL);
export default async function handler(req, res) {
  if (req.method !== "POST") { res.setHeader("Allow", "POST"); return res.status(405).json({ error: "Method not allowed" }); }
  const expected = process.env.CRON_SECRET;
  if (!expected || req.headers.authorization !== "Bearer " + expected) return res.status(401).json({ error: "Unauthorized" });
  try {
    const scheduledAt = req.body?.data?.scheduled_at;
    const challengeDate = scheduledAt ? new Date(scheduledAt).toISOString().slice(0,10) : new Date().toISOString().slice(0,10);
    const [row] = await sql.query("SELECT ensure_daily_challenge($1::date) AS id", [challengeDate]);
    return res.status(200).json({ ok: true, challengeId: row.id, challengeDate });
  } catch (error) { console.error("Timeble daily challenge schedule failed", error); return res.status(503).json({ error: "Three fully verified photos are not yet available." }); }
}