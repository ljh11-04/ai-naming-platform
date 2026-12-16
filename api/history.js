/**
 * 起名历史查询接口（Vercel Serverless Function）
 * GET /api/history?limit=20
 * 从 Supabase 的 name_history 表读取最近的起名记录，按时间倒序返回。
 */

require('dotenv').config();

function sendJson(res, status, obj) {
  if (res.headersSent) {
    try { res.end(); } catch (_) { /* ignore */ }
    return;
  }
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.end(JSON.stringify(obj));
}

async function handler(req, res) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return sendJson(res, 405, { error: '仅支持 GET 请求' });
  }

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_ANON_KEY;
  if (!url || !key) {
    return sendJson(res, 503, {
      error: '尚未配置 Supabase（SUPABASE_URL / SUPABASE_ANON_KEY），历史记录不可用。',
      items: [],
    });
  }

  let limit = 20;
  try {
    const u = new URL(req.url, 'http://localhost');
    limit = Math.min(parseInt(u.searchParams.get('limit') || '20', 10) || 20, 50);
  } catch (_) { /* 使用默认值 */ }

  const { createClient } = require('@supabase/supabase-js');
  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const { data, error } = await supabase
    .from('name_history')
    .select('id,user_requirement,name_result,model_name,created_at')
    .order('created_at', { ascending: false })
    .limit(limit);

  if (error) {
    return sendJson(res, 500, {
      error: '读取历史记录失败：' + error.message + '（请确认已执行建表 SQL，并检查 RLS 权限）',
      items: [],
    });
  }

  return sendJson(res, 200, { items: data || [] });
}

module.exports = handler;
module.exports.handler = handler;
