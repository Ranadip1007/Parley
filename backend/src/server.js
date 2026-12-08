import express from "express";
import { createServer } from "node:http";
import { existsSync } from "node:fs";
import path from "node:path";
import cors from "cors";
import httpStatus from "http-status";
import { connectToSocket } from "./controllers/socketManager.js";
import userRoutes from "./routes/users.routes.js";
import meetingRoutes from "./routes/meeting.routes.js";
import { createRateLimiter } from "./middleware/rateLimit.middleware.js";

/** Build the HTTP + Socket.IO server without connecting to the database. */
export const buildServer = (config) => {
    const app = express();
    const server = createServer(app);

    server.keepAliveTimeout = 65000;
    server.headersTimeout = 66000;

    app.disable("x-powered-by");
    if (config.trustProxy) app.set("trust proxy", config.trustProxy);

    app.use((req, res, next) => {
        res.set({
            "X-Content-Type-Options": "nosniff",
            "X-Frame-Options": "DENY",
            "Referrer-Policy": "no-referrer",
            "Cache-Control": "no-store"
        });
        next();
    });

    app.use(cors({
        // Disallowed origins simply receive no CORS headers, so the browser blocks them.
        origin: (origin, callback) => callback(null, !origin || config.allowedOrigins.includes(origin)),
        credentials: true
    }));

    app.use(express.json({ limit: "40kb" }));

    app.get("/health", (req, res) => {
        res.status(httpStatus.OK).json({
            status: "OK",
            message: "Parley server is running",
            timestamp: new Date().toISOString()
        });
    });

    const authLimiter = createRateLimiter({ windowMs: 15 * 60 * 1000, max: config.authRateLimit });
    app.use(["/api/v1/users/login", "/api/v1/users/register"], authLimiter);

    app.use("/api/v1/users", userRoutes);
    app.use("/api/v1/meetings", meetingRoutes);

    // Hosting as one service: serve the built React app (if present) from the same origin
    const buildDir = config.frontendBuild && path.resolve(process.cwd(), config.frontendBuild);
    if (buildDir && existsSync(path.join(buildDir, "index.html"))) {
        app.use(
            express.static(buildDir, {
                index: false,
                setHeaders: (res, file) => {
                    // Hashed bundles never change; everything else is revalidated
                    res.setHeader(
                        "Cache-Control",
                        file.includes(`${path.sep}static${path.sep}`) ? "public, max-age=31536000, immutable" : "no-cache"
                    );
                }
            })
        );
        // Client-side routes (/home, /abc-defg-hij) all load the app shell
        app.get(/^\/(?!api\/|socket\.io\/|health$).*/, (req, res) => {
            res.set("Cache-Control", "no-cache");
            res.sendFile(path.join(buildDir, "index.html"));
        });
        console.log(`✅ Serving the web app from ${buildDir}`);
    }

    app.use((req, res) => {
        res.status(httpStatus.NOT_FOUND).json({ message: "Route not found" });
    });

    // eslint-disable-next-line no-unused-vars
    app.use((error, req, res, next) => {
        if (error.type === "entity.parse.failed") {
            return res.status(httpStatus.BAD_REQUEST).json({ message: "Invalid JSON body" });
        }
        if (error.type === "entity.too.large") {
            return res.status(413).json({ message: "Request body is too large" });
        }
        console.error("Unhandled error:", error);
        return res.status(httpStatus.INTERNAL_SERVER_ERROR).json({
            message: "Something went wrong. Please try again."
        });
    });

    const io = connectToSocket(server, config);

    return { app, server, io };
};
