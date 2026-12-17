// Shared by Vite and Vercel. Only public player and archive reads are allowed.
export default async function chess(req, res) {
  const path = new URL(req.url, 'http://localhost').searchParams.get('path');
  if (req.method !== 'GET' || !path || !/^[a-z0-9_-]+(?:\/games\/(?:archives|\d{4}\/(?:0[1-9]|1[0-2])))?$/.test(path)) {
    res.writeHead(400).end();
    return;
  }
  try {
    const response = await fetch('https://api.chess.com/pub/player/' + path, {
      headers: { 'User-Agent': 'Tempo/1.0 (chess study app)', Accept: 'application/json' },
      signal: AbortSignal.timeout(25000),
    });
    if (!response.ok) return res.writeHead(response.status).end();
    if (!response.headers.get('content-type')?.includes('application/json')) return res.writeHead(502).end();
    const body = await response.text();
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=60' });
    res.end(body);
  } catch {
    res.writeHead(502).end();
  }
}
