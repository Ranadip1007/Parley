/**
 * Central configuration. Every secret comes from environment variables
 * (backend/.env locally); nothing sensitive is hard-coded.
 */
import "dotenv/config";

const toList = (value) =>
    (value || "")
        .split(",")
        .map((item) => item.trim().replace(/\/+$/, ""))
        .filter(Boolean);

const toPositiveInt = (value, fallback) => {
    const parsed = Number.parseInt(value, 10);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
};

const REQUIRED = ["MONGODB_URI", "JWT_SECRET", "JWT_REFRESH_SECRET"];

export const loadConfig = (env = process.env) => {
    const missing = REQUIRED.filter((key) => !env[key]);
    if (missing.length) {
        throw new Error(
            `Missing required environment variables: ${missing.join(", ")}. ` +
            "Copy backend/.env.example to backend/.env and fill in the values."
        );
    }

    const isProduction = env.NODE_ENV === "production";

    if (isProduction) {
        const weak = ["JWT_SECRET", "JWT_REFRESH_SECRET"].filter((key) => env[key].length < 32);
        if (weak.length) {
            throw new Error(`${weak.join(", ")} must be at least 32 characters in production.`);
        }
    }

    const frontendUrl = (env.FRONTEND_URL || "http://localhost:3000").replace(/\/+$/, "");
    const allowedOrigins = toList(env.ALLOWED_ORIGINS);
    if (!allowedOrigins.length) allowedOrigins.push(frontendUrl);

    // "*" is honoured for sockets in development only.
    const socketSetting = toList(env.SOCKET_CORS_ORIGIN);
    let socketOrigins = allowedOrigins;
    if (socketSetting.includes("*")) {
        if (!isProduction) socketOrigins = "*";
    } else if (socketSetting.length) {
        socketOrigins = socketSetting;
    }

    const iceServers = [];
    const stun = toList(env.STUN_SERVERS);
    iceServers.push({
        urls: stun.length ? stun : ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"]
    });

    // TURN credentials stay on the server and are only sent to admitted participants.
    const turn = toList(env.TURN_URLS);
    if (turn.length) {
        iceServers.push({
            urls: turn,
            username: env.TURN_USERNAME || "",
            credential: env.TURN_CREDENTIAL || ""
        });
    }

    return {
        port: toPositiveInt(env.PORT, 8000),
        nodeEnv: env.NODE_ENV || "development",
        isProduction,
        mongoUri: env.MONGODB_URI,
        frontendUrl,
        allowedOrigins,
        socketOrigins,
        iceServers,
        maxParticipants: toPositiveInt(env.MAX_PARTICIPANTS, 12),
        authRateLimit: toPositiveInt(env.AUTH_RATE_LIMIT, 30),
        trustProxy: toPositiveInt(env.TRUST_PROXY, 0),
        // Built React app to serve from this server: on in production, or with SERVE_FRONTEND=true
        frontendBuild:
            (isProduction && env.SERVE_FRONTEND !== "false") || env.SERVE_FRONTEND === "true"
                ? env.FRONTEND_BUILD_DIR || "../frontend/build"
                : ""
    };
};
