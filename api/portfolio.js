/**
 * Serverless Proxy Example: /api/portfolio
 *
 * 목적
 * - 프론트에서 Google Apps Script doGet()을 직접 fetch 하지 않음 (CORS 이슈 완화)
 * - 60초 단위 캐시로 중복 호출 비용 감소
 * - 응답을 GAS payload 포맷(ok/err) 그대로 전달
 *
 * 배포 시 포인트
 * - Vercel: api/portfolio.js 로 배포하면 /api/portfolio 경로로 동작
 * - Netlify: functions/portfolio.js 형태로 경로가 다르니 라우팅만 맞추면 됨
 */

const CACHE_TTL_MS = 60 * 1000;

const cache = globalThis.__PORTFOLIO_CACHE__ || (globalThis.__PORTFOLIO_CACHE__ = {});

function corsHeaders() {
  return {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };
}

module.exports = async function handler(req, res) {
  try {
    if (req?.method === "OPTIONS") {
      res.writeHead(204, corsHeaders());
      return res.end();
    }

    const sheetUrl = req?.query?.sheetUrl || req?.query?.url || "";
    if (!sheetUrl) {
      res.writeHead(400, { ...corsHeaders(), "Content-Type": "application/json" });
      res.end(JSON.stringify({ ok: false, error: { message: "sheetUrl required" } }));
      return;
    }

    const cacheKey = `sheetUrl:${sheetUrl}`;
    const now = Date.now();
    const hit = cache[cacheKey];
    if (hit && hit.expiresAt > now) {
      res.writeHead(200, { ...corsHeaders(), "Content-Type": "application/json" });
      res.end(JSON.stringify(hit.value));
      return;
    }

    const gasUrl = `${sheetUrl}${sheetUrl.includes("?") ? "&" : "?"}_=${now}`;
    const gasRes = await fetch(gasUrl);
    const data = await gasRes.json().catch(() => null);

    // GAS 응답이 예기치 않으면 기본 에러 구조로 감싸서 프론트에서 처리 가능하게 함
    const payload = data && typeof data === "object" ? data : { ok: false, error: { message: "Invalid GAS response" } };

    cache[cacheKey] = { value: payload, expiresAt: now + CACHE_TTL_MS };
    res.writeHead(200, { ...corsHeaders(), "Content-Type": "application/json" });
    res.end(JSON.stringify(payload));
  } catch (err) {
    res.writeHead(500, { ...corsHeaders(), "Content-Type": "application/json" });
    res.end(JSON.stringify({ ok: false, error: { message: err?.message ? err.message : String(err) } }));
  }
};

