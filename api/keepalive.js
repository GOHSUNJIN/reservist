// Daily keep-alive (Vercel cron, see vercel.json "crons").
// Supabase's free plan pauses a project after about 7 days without database
// activity. This writes one heartbeat row a day, which also triggers the weekly
// backup if one is due. Uses the same public settings as the website build.
module.exports = async function handler(req, res) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    res.status(500).json({ ok: false, error: 'SUPABASE_URL / SUPABASE_ANON_KEY not set in Vercel' });
    return;
  }
  try {
    const r = await fetch(url.replace(/\/$/, '') + '/rest/v1/rpc/heartbeat', {
      method: 'POST',
      headers: { apikey: key, Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
      body: '{}',
    });
    const body = await r.text();
    res.status(r.ok ? 200 : 502).json({ ok: r.ok, status: r.status, body: body.slice(0, 200) });
  } catch (e) {
    res.status(502).json({ ok: false, error: String(e && e.message || e) });
  }
};
