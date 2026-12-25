const CACHE_TTL_MS = 10 * 60 * 1000;
const MAX_KEYS = 500;
const responses = new Map();

function prune() {
  const now = Date.now();
  for (const [key, entry] of responses) {
    if (now >= entry.expiresAt) responses.delete(key);
  }
  while (responses.size >= MAX_KEYS) {
    const oldest = responses.keys().next().value;
    responses.delete(oldest);
  }
}

export function idempotencyMiddleware(req, res, next) {
  const key = req.get("idempotency-key")?.trim();
  if (!key) return next();
  if (key.length > 128) {
    return res.status(400).json({ error: "Idempotency-Key must be 128 characters or fewer" });
  }

  const scopedKey = `${req.user?.user_id || "anon"}|${req.method}|${req.baseUrl}${req.path}|${key}`;
  prune();
  const cached = responses.get(scopedKey);
  if (cached) {
    res.setHeader("Idempotent-Replay", "true");
    return res.status(cached.status).json(cached.body);
  }

  const originalJson = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      responses.set(scopedKey, {
        status: res.statusCode,
        body,
        expiresAt: Date.now() + CACHE_TTL_MS,
      });
    }
    return originalJson(body);
  };

  next();
}
