import { NextResponse } from 'next/server';
import { handle } from '@/lib/server/actions';

export const dynamic = 'force-dynamic';

export async function POST(req) {
  try {
    return NextResponse.json(await handle(req));
  } catch (e) {
    return NextResponse.json({ error: e.message || 'Server error' }, { status: e.status || 500 });
  }
}
