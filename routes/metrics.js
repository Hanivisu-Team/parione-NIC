const express = require('express');
const router = express.Router();
const db = require('../db');

// GET /api/metrics?product=einvoice&start=YYYY-MM-DD&end=YYYY-MM-DD&groupBy=day|hour
router.get('/', async (req, res) => {
  try {
    const product = req.query.product || null;
    const groupBy = req.query.groupBy === 'hour' ? 'hour' : 'day';
    const start = req.query.start || new Date(new Date().setDate(1)).toISOString().slice(0,10);
    const end = req.query.end || new Date().toISOString().slice(0,10);

    // If a Bearer token is provided, restrict results to that client's logs
    let clientIdFromToken = null;
    try {
      const authHeader = req.headers.authorization || req.headers.Authorization || '';
      if (authHeader && authHeader.startsWith('Bearer ')) {
        const token = authHeader.split(' ')[1];
        const clientRes = await db.query('SELECT id FROM clients WHERE token = $1 AND status = $2', [token, 'ACTIVE']);
        const clientRows = clientRes && clientRes.rows ? clientRes.rows : clientRes;
        if (clientRows && clientRows.length > 0) clientIdFromToken = clientRows[0].id;
      }
    } catch (_) {}

    // Postgres-compatible period expressions
    const periodSelect = groupBy === 'hour'
      ? "to_char(date_trunc('hour', created_at), 'YYYY-MM-DD HH24:00:00')"
      : "to_char(created_at::date, 'YYYY-MM-DD')";
    const periodGroup = groupBy === 'hour' ? "date_trunc('hour', created_at)" : "created_at::date";

    // Build WHERE with $1, $2, ... placeholders
    const params = [];
    let idx = 1;
    const whereParts = [];
    whereParts.push(`created_at BETWEEN $${idx} AND $${idx+1}`);
    params.push(`${start} 00:00:00`, `${end} 23:59:59`);
    idx += 2;
    if (product) { whereParts.push(`product = $${idx}`); params.push(product); idx += 1; }
    if (clientIdFromToken) { whereParts.push(`client_id = $${idx}`); params.push(clientIdFromToken); idx += 1; }
    const where = whereParts.join(' AND ');

    const sqlSeries = `
      SELECT product, ${periodSelect} AS period, COUNT(*) AS cnt
      FROM user_logs
      WHERE ${where}
      GROUP BY product, ${periodGroup}
      ORDER BY ${periodGroup} ASC
    `;

    const seriesRes = await db.query(sqlSeries, params);
    const seriesRows = seriesRes && seriesRes.rows ? seriesRes.rows : seriesRes;

    const sqlByClient = `
      SELECT client_id, product, COUNT(*) AS cnt
      FROM user_logs
      WHERE ${where}
      GROUP BY client_id, product
      ORDER BY cnt DESC
    `;
    const byClientRes = await db.query(sqlByClient, params);
    const byClientRows = byClientRes && byClientRes.rows ? byClientRes.rows : byClientRes;

    // Summary: today calls (restrict to client if token provided)
    let todayCalls = 0;
    try {
      let todaySql = 'SELECT COUNT(*) AS cnt FROM user_logs WHERE created_at::date = CURRENT_DATE';
      const todayParams = [];
      if (clientIdFromToken) {
        todaySql += ' AND client_id = $1';
        todayParams.push(clientIdFromToken);
      }
      const todayRes = await db.query(todaySql, todayParams);
      const todayRows = todayRes && todayRes.rows ? todayRes.rows : todayRes;
      todayCalls = (todayRows && todayRows[0] && todayRows[0].cnt) ? todayRows[0].cnt : 0;
    } catch (e) {
      todayCalls = 0;
    }

    const sqlTotals = `
      SELECT
        COUNT(*) AS total,
        SUM(CASE WHEN status_code BETWEEN 200 AND 299 THEN 1 ELSE 0 END) AS success,
        SUM(CASE WHEN status_code IS NULL OR NOT(status_code BETWEEN 200 AND 299) THEN 1 ELSE 0 END) AS failed
      FROM user_logs
      WHERE ${where}
    `;
    const totalsRes = await db.query(sqlTotals, params);
    const totals = totalsRes && totalsRes.rows ? totalsRes.rows : totalsRes;
    const totalsRow = totals && totals[0] ? totals[0] : { total:0, success:0, failed:0 };

    // Per-endpoint stats (group by endpoint)
    const sqlByEndpoint = `
      SELECT endpoint,
        COUNT(*) AS total,
        SUM(CASE WHEN status_code BETWEEN 200 AND 299 THEN 1 ELSE 0 END) AS success,
        SUM(CASE WHEN status_code IS NULL OR NOT(status_code BETWEEN 200 AND 299) THEN 1 ELSE 0 END) AS failed
      FROM user_logs
      WHERE ${where}
      GROUP BY endpoint
      ORDER BY total DESC
    `;
    const endpointRes = await db.query(sqlByEndpoint, params);
    const endpointRows = endpointRes && endpointRes.rows ? endpointRes.rows : endpointRes;

    // compute success_percent for each endpoint
    const endpointStats = (endpointRows || []).map(r => ({
      endpoint: r.endpoint,
      total: r.total || 0,
      success: r.success || 0,
      failed: r.failed || 0,
      success_percent: r.total ? Math.round((r.success || 0) * 1000 / r.total) / 10 : 0
    }));

    res.json({ series: seriesRows, byClient: byClientRows, summary: { todayCalls, total: totalsRow.total, success: totalsRow.success, failed: totalsRow.failed }, endpointStats });
  } catch (err) {
    res.status(500).json({ error: 'metrics_error', detail: err.message });
  }
});

module.exports = router;
