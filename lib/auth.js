import crypto from 'crypto';
import { q } from './db';

export async function createSession(res, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  await q('INSERT INTO sessions(token,user_id) VALUES($1,$2)', [token, userId]);
  res.cookies.set('session', token, { httpOnly: true, sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30, secure: process.env.NODE_ENV === 'production' });
  return token;
}
export async function currentUser(req) {
  const token = req.cookies.get('session')?.value;
  if (!token) return null;
  const { rows } = await q(
    `SELECT u.id,u.name,u.email,u.phone,u.region,u.role,u.banned,u.created_at
     FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.token=$1`, [token]);
  const u = rows[0];
  if (!u || u.banned) return null;
  return u;
}
export const logActivity = (userId, action, tt = '', tid = null) =>
  q('INSERT INTO activity(user_id,action,target_type,target_id) VALUES($1,$2,$3,$4)', [userId, action, tt, tid]).catch(() => {});
