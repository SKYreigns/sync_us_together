import { NextResponse } from 'next/server';
import { createClient } from '@supabase/supabase-js';
import { createRoomSchema } from '@/lib/room/validation';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  if (!request.headers.get('content-type')?.toLowerCase().includes('application/json')) {
    return NextResponse.json({ error: 'Content-Type must be application/json.' }, { status: 415 });
  }

  const parsed = createRoomSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: 'Invalid room request.' }, { status: 400 });
  }

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SECRET_KEY;
  if (!url || !serviceKey) {
    return NextResponse.json(
      { error: 'Room service is not configured. Add NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY to the server environment.' },
      { status: 503 },
    );
  }

  const supabase = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data, error } = await supabase.rpc('create_private_room');

  if (error || typeof data !== 'string') {
    return NextResponse.json({ error: 'Could not create a room. Please try again.' }, { status: 500 });
  }

  return NextResponse.json({ roomId: data }, { status: 201 });
}
