/**
 * Small in-memory fixed-window rate limiter (single server instance).
 */
export const createRateLimiter = ({ windowMs, max }) => {
    const hits = new Map();

    const sweep = setInterval(() => {
        const now = Date.now();
        for (const [key, entry] of hits) {
            if (entry.resetAt <= now) hits.delete(key);
        }
    }, windowMs);
    sweep.unref();

    return (req, res, next) => {
        if (req.method === "OPTIONS") return next();

        const now = Date.now();
        const key = req.ip;
        let entry = hits.get(key);

        if (!entry || entry.resetAt <= now) {
            entry = { count: 0, resetAt: now + windowMs };
            hits.set(key, entry);
        }

        entry.count += 1;

        if (entry.count > max) {
            const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
            res.set("Retry-After", String(retryAfter));
            return res.status(429).json({
                message: `Too many attempts. Try again in ${Math.ceil(retryAfter / 60)} minute(s).`
            });
        }

        return next();
    };
};
