/** Visitors behind Render's proxy must not share one rate limit. */
import type { Request } from 'express';
import { clientIp, rateLimitKey } from '../src/lib/clientIp';

const req = (ip: string, cf?: string) =>
  ({ ip, headers: cf ? { 'cf-connecting-ip': cf } : {} }) as unknown as Request;

describe('clientIp', () => {
  const before = process.env.RENDER;
  afterEach(() => {
    if (before === undefined) delete process.env.RENDER;
    else process.env.RENDER = before;
  });

  it('uses the visitor address on Render', () => {
    process.env.RENDER = 'true';
    expect(clientIp(req('10.0.0.1', '103.1.2.3'))).toBe('103.1.2.3');
    expect(clientIp(req('10.0.0.1'))).toBe('10.0.0.1');
  });

  it('ignores the header anywhere else, where it could be faked', () => {
    delete process.env.RENDER;
    expect(clientIp(req('10.0.0.1', '103.1.2.3'))).toBe('10.0.0.1');
  });

  it('groups IPv6 addresses by /64 and leaves IPv4 alone', () => {
    delete process.env.RENDER;
    expect(rateLimitKey(req('2401:4900:1:2:3:4:5:6'))).toBe('2401:4900:1:2');
    expect(rateLimitKey(req('2401:4900::6'))).toBe('2401:4900:0:0');
    expect(rateLimitKey(req('::ffff:10.0.0.1'))).toBe('::ffff:10.0.0.1');
  });
});
