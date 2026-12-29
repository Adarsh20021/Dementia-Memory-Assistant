/**
 * Rate limiters. Disabled under NODE_ENV=test so tests are deterministic
 * (lockout logic is tested separately and does not depend on these).
 */
import type { RequestHandler } from 'express';
import rateLimit from 'express-rate-limit';
import { isTest } from '../config/env';
import { rateLimitKey } from '../lib/clientIp';

const make = (windowMin: number, limit: number): RequestHandler =>
  isTest
    ? (_req, _res, next) => next()
    : rateLimit({
        windowMs: windowMin * 60 * 1000,
        limit,
        keyGenerator: rateLimitKey,
        standardHeaders: 'draft-7',
        legacyHeaders: false,
        message: {
          error: {
            code: 'RATE_LIMITED',
            message: 'Too many requests. Please wait a little and try again.',
          },
        },
      });

/** Whole API: generous ceiling. */
export const apiLimiter = make(15, 600);
/** Login / register / account deletion. */
export const authLimiter = make(15, 30);
/** Session refresh runs every time the app opens, often from a shared home or college network. */
export const refreshLimiter = make(15, 300);
/** Device pairing codes: strict, to make guessing impractical. */
export const pairLimiter = make(15, 10);
