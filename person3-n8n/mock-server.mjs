// Local stub for CI: answers the Bawab Person 3 endpoints with the same
// { ok, message, data } contract so Newman can run the collection without
// a live n8n host or the real webhook key. It mimics validation and auth
// (403 without X-Bawab-Key), but it does NOT run the real workflows, Gemini,
// or Google Sheets logic.
import http from 'node:http';

const KEY = process.env.BAWAB_KEY || 'test-key';
const PORT = Number(process.env.PORT || 18080);

const CATS = ['electricity', 'plumbing', 'elevator', 'cleaning', 'other'];
const PRS = ['urgent', 'medium', 'low'];

function send(res, code, obj) {
  const b = JSON.stringify(obj);
  res.writeHead(code, { 'Content-Type': 'application/json' });
  res.end(b);
}
const ok = (res, data, message = 'Done') => send(res, 200, { ok: true, message, data });
const bad = (res, message) => send(res, 200, { ok: false, message, data: null });

function validB64(s) {
  const v = String(s).replace(/^data:image\/[a-z]+;base64,/, '');
  return v.length > 8 && /^[A-Za-z0-9+/=\s]+$/.test(v);
}

const server = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  const p = u.pathname;
  if (req.headers['x-bawab-key'] !== KEY) return send(res, 403, { ok: false, message: 'Forbidden', data: null });

  let body = '';
  req.on('data', c => body += c);
  req.on('end', () => {
    let j = {};
    try { j = body ? JSON.parse(body) : {}; } catch (e) { return bad(res, 'body is not valid JSON'); }

    if (p === '/bawab/maintenance/report' && req.method === 'POST') {
      const d = String(j.description || '').trim();
      if (!j.resident_id || d.length < 5 || d.length > 500) return bad(res, 'description must be 5-500 chars');
      if (j.image_url !== undefined && !/^https?:\/\//.test(String(j.image_url))) return bad(res, 'image_url must be a valid http(s) URL');
      if (j.image_base64 !== undefined && !validB64(j.image_base64)) return bad(res, 'image_base64 is not valid base64');
      return ok(res, { ticket_id: 'T' + Date.now(), resident_id: j.resident_id, description: d, category: CATS[1], priority: PRS[1], status: 'open', created_at: new Date().toISOString() }, 'Ticket created');
    }
    if (p === '/bawab/maintenance' && req.method === 'GET') {
      const rid = u.searchParams.get('resident_id');
      const all = [{ ticket_id: 'T1', resident_id: 'R001', description: 'test', category: 'plumbing', priority: 'medium', status: 'open', created_at: new Date().toISOString() }];
      return ok(res, { tickets: rid ? all.filter(t => t.resident_id === rid) : all });
    }
    if (p === '/bawab/maintenance/status' && req.method === 'POST') {
      if (!['open', 'in_progress', 'done'].includes(j.status)) return bad(res, 'status must be open, in_progress or done');
      if (!j.ticket_id || ['T_DOES_NOT_EXIST', 'T-PASTE-A-REAL-TICKET-ID', 'T1'].includes(j.ticket_id)) return bad(res, 'Ticket not found');
      return ok(res, { ticket_id: j.ticket_id, status: j.status }, 'Ticket updated');
    }
    if (p === '/bawab/maintenance/analytics' && req.method === 'GET') {
      const weeks = Array.from({ length: 8 }, (_, i) => ({ week: '2026-11-' + String(2 + i * 7).padStart(2, '0'), count: i }));
      return ok(res, {
        tickets: { total: 15, open: 5, in_progress: 3, done: 7, share_resolved_pct: 47 },
        resolution_hours_avg_overall: 25.7,
        resolution_hours_avg_by_category: { plumbing: 23 },
        tickets_per_week: weeks,
        satisfaction_trend: weeks.map(w => ({ week: w.week, avg_stars: 4, ratings: 1 })),
        top_categories: [{ category: 'plumbing', count: 4 }]
      });
    }
    if (p === '/bawab/notifications' && req.method === 'GET') {
      const rid = u.searchParams.get('resident_id');
      const all = [{ notif_id: 'N1', audience: 'resident', resident_id: 'R001', title: 't', body: 'b', created_at: new Date().toISOString(), read: '' }];
      const ns = rid ? all.filter(n => n.resident_id === rid) : all;
      return ok(res, { notifications: ns, unread: ns.filter(n => n.read !== 'yes').length });
    }
    if (p === '/bawab/announcements/create' && req.method === 'POST') {
      const t = String(j.title || '').trim(), b2 = String(j.body || '').trim();
      if (t.length < 3 || t.length > 120 || b2.length < 3 || b2.length > 1000) return bad(res, 'title 3-120, body 3-1000');
      return ok(res, {}, 'Announcement created');
    }
    if (p === '/bawab/announcements' && req.method === 'GET') return ok(res, { announcements: [] });
    if (p === '/bawab/ratings' && req.method === 'POST') {
      const s = Number(j.stars);
      if (!Number.isInteger(s) || s < 1 || s > 5) return bad(res, 'stars must be an integer 1-5');
      if (!['doorman', 'service'].includes(j.target)) return bad(res, 'target must be doorman or service');
      return ok(res, {}, 'Rating saved');
    }
    if (p === '/bawab/ratings/summary' && req.method === 'GET') return ok(res, { averages: { doorman: 4.5 }, latest_comments: [], total_ratings: 1 });
    return send(res, 404, { ok: false, message: 'not found', data: null });
  });
});
server.listen(PORT, () => console.log('bawab stub on ' + PORT));
