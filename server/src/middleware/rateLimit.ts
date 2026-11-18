import rateLimit from "express-rate-limit";

// The DB-backed integration suites drive hundreds of requests through the same
// loopback IP, so the production limits (20 auth / 200 API per 15 min) would
// reject the tests themselves. Rate limiting is irrelevant to those suites,
// which assert route behavior; it stays fully enabled everywhere else.
const skipInTest = () => process.env.NODE_ENV === "test";

export const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 200,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTest,
  message: { error: "Too many requests, please try again later" },
});

export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTest,
  message: { error: "Too many auth attempts, please try again later" },
});

export const messageLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 60,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTest,
  message: { error: "Message rate limit exceeded" },
});

export const aiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skip: skipInTest,
  message: { error: "AI request limit exceeded" },
});
