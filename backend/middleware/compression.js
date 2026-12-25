import zlib from "node:zlib";

const MIN_BYTES = 1024;
const COMPRESSIBLE_RE = /json|text|javascript|svg|xml/i;

export function compressionMiddleware(req, res, next) {
  const acceptEncoding = req.get("accept-encoding") || "";
  const encoding = /\bbr\b/.test(acceptEncoding)
    ? "br"
    : /\bgzip\b/.test(acceptEncoding)
      ? "gzip"
      : null;

  if (!encoding || req.method === "HEAD") return next();

  const originalJson = res.json.bind(res);
  res.json = (body) => {
    const payload = Buffer.from(JSON.stringify(body));
    if (
      res.headersSent ||
      payload.length < MIN_BYTES ||
      !COMPRESSIBLE_RE.test(res.getHeader("content-type") || "application/json")
    ) {
      return originalJson(body);
    }

    const compressed =
      encoding === "br"
        ? zlib.brotliCompressSync(payload, {
            params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 },
          })
        : zlib.gzipSync(payload, { level: 5 });

    res.setHeader("Content-Type", "application/json; charset=utf-8");
    res.setHeader("Content-Encoding", encoding);
    res.setHeader("Vary", "Accept-Encoding");
    res.setHeader("Content-Length", compressed.length);
    return res.end(compressed);
  };

  next();
}
