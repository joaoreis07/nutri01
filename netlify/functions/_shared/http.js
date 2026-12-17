export function json(statusCode, body, headers = {}) {
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...headers },
    body: JSON.stringify(body),
  };
}

export function parseBody(event) {
  try {
    const raw = event.body || '{}';
    if (typeof raw !== 'string' || raw.length > 128_000) return null;
    const body = JSON.parse(raw);
    return body && typeof body === 'object' && !Array.isArray(body) ? body : null;
  } catch {
    return null;
  }
}

export function errorResponse(error) {
  if (error?.code === '23505') return json(409, { error: 'Este horário acabou de ser reservado. Por favor, escolha outro horário.' });
  if (error?.statusCode && Number.isInteger(error.statusCode)) return json(error.statusCode, { error: error.message });
  console.error('API request failed');
  return json(500, { error: 'Não foi possível concluir a solicitação. Tente novamente.' });
}

export function normalizedPath(event) {
  const raw = event.rawUrl ? new URL(event.rawUrl).pathname : (event.path || '/');
  return raw
    .replace(/^\/\.netlify\/functions\/api(?=\/|$)/, '')
    .replace(/^\/api(?=\/|$)/, '') || '/';
}
