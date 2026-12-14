import { q, ensureDb } from '@/lib/db';
export const dynamic = 'force-dynamic';
export async function GET(req, { params }) {
  await ensureDb();
  const { id } = await params;
  const { rows } = await q('SELECT mime,data FROM media WHERE id=$1', [parseInt(id, 10) || 0]);
  if (!rows[0]) return new Response('Not found', { status: 404 });
  return new Response(rows[0].data, {
    headers: { 'Content-Type': rows[0].mime, 'Cache-Control': 'public, max-age=31536000, immutable' },
  });
}
