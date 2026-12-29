/**
 * The visitor's own IP address.
 *
 * On Render every request arrives through Render's proxy, so `req.ip` is the
 * proxy's address unless TRUST_PROXY matches the exact number of hops. Without
 * this, all visitors would share one rate limit and could lock each other out.
 * Render's edge (Cloudflare) always overwrites CF-Connecting-IP, so a visitor
 * cannot fake it there. The header is ignored everywhere else.
 */
import type { Request } from 'express';

export function clientIp(req: Request): string | undefined {
  if (process.env.RENDER === 'true') {
    const ip = req.headers['cf-connecting-ip'];
    if (typeof ip === 'string' && ip) return ip;
  }
  return req.ip;
}

/** Key for rate limits: IPv6 visitors own a whole /64, so count that as one. */
export function rateLimitKey(req: Request): string {
  const ip = clientIp(req) ?? 'unknown';
  if (!ip.includes(':') || ip.includes('.')) return ip;
  const [head, tail] = ip.split('::');
  const start = head ? head.split(':') : [];
  const end = tail ? tail.split(':') : [];
  const zeros = ip.includes('::')
    ? Array(Math.max(0, 8 - start.length - end.length)).fill('0')
    : [];
  return [...start, ...zeros, ...end].slice(0, 4).join(':');
}
