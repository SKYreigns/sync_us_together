import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';

export function createAdminClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const secret = process.env.SUPABASE_SECRET_KEY;
  if (!url || !secret) return null;

  return createClient(url, secret, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
}

export function createGuestToken() {
  return randomBytes(32).toString('hex');
}

export function hashGuestToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function roomCookieName(roomId: string) {
  return `twogether_room_${roomId}`;
}

export function isValidGuestToken(token: string | undefined): token is string {
  return typeof token === 'string' && /^[0-9a-f]{64}$/.test(token);
}
