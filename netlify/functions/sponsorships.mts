// Netlify Function: risponde su /api/sponsorships usando la stessa logica di api/sponsorships.ts
import { POST } from '../../api/sponsorships';

export default (request: Request) =>
  request.method === 'POST'
    ? POST(request)
    : new Response(JSON.stringify({ error: 'Usa POST' }), {
        status: 405,
        headers: { 'Content-Type': 'application/json' },
      });

export const config = { path: '/api/sponsorships' };
