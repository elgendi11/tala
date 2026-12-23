import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';

@Injectable()
export class WebsiteRevalidationService {
  private readonly logger = new Logger(WebsiteRevalidationService.name);

  /**
   * Notifies the independent Next.js storefront to invalidate cache tags immediately on CMS publish changes.
   * Non-blocking and SSRF-safe (targets only explicitly configured STOREFRONT_REVALIDATE_URL).
   */
  async revalidateTags(tags: string[]): Promise<void> {
    const targetUrl = process.env.STOREFRONT_REVALIDATE_URL?.trim();
    if (!targetUrl) return;

    const secret =
      process.env.STOREFRONT_REVALIDATE_SECRET ||
      process.env.WEBSITE_PREVIEW_SECRET ||
      'tala-local-revalidate-secret';

    const payload = JSON.stringify({ tags, ts: Date.now() });
    const sig = crypto.createHmac('sha256', secret).update(payload).digest('hex');

    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 2500);
      await fetch(targetUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'X-Tala-Revalidate-Signature': sig,
        },
        body: payload,
        signal: controller.signal,
      });
      clearTimeout(timer);
    } catch (err) {
      this.logger.warn(
        `Storefront revalidation webhook skipped/failed for tags [${tags.join(',')}]: ${
          err instanceof Error ? err.message : 'unknown error'
        }`
      );
    }
  }
}
