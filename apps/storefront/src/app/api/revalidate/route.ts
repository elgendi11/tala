import * as crypto from 'crypto';
import { revalidateTag } from 'next/cache';
import { NextRequest, NextResponse } from 'next/server';

export async function POST(req: NextRequest) {
  const secret =
    process.env.STOREFRONT_REVALIDATE_SECRET ||
    process.env.WEBSITE_PREVIEW_SECRET ||
    'tala-local-revalidate-secret';

  const sigHeader = req.headers.get('x-tala-revalidate-signature') || '';
  const rawBody = await req.text();

  const expectedSig = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');

  const sigBuf = Buffer.from(sigHeader, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');

  if (
    sigBuf.length === 0 ||
    sigBuf.length !== expectedBuf.length ||
    !crypto.timingSafeEqual(sigBuf, expectedBuf)
  ) {
    return NextResponse.json({ ok: false, error: 'Invalid revalidation signature' }, { status: 401 });
  }

  try {
    const parsed = JSON.parse(rawBody) as { tags?: unknown };
    const tags = Array.isArray(parsed.tags)
      ? parsed.tags.filter((t): t is string => typeof t === 'string' && t.length > 0 && t.length <= 64)
      : ['website:all'];

    for (const tag of tags) {
      revalidateTag(tag);
    }

    return NextResponse.json({ ok: true, revalidated: tags });
  } catch {
    return NextResponse.json({ ok: false, error: 'Invalid JSON payload' }, { status: 400 });
  }
}
