import mongoose from "mongoose";
import { loadConfig } from "./config.js";
import { buildServer } from "./server.js";
import { flushRooms } from "./controllers/socketManager.js";

const start = async () => {
    const config = loadConfig();

    const connection = await mongoose.connect(config.mongoUri);
    console.log(`✅ MongoDB connected (database: ${connection.connection.name})`);

    const { server, io } = buildServer(config);

    server.on("error", (error) => {
        console.error(
            error.code === "EADDRINUSE"
                ? `❌ Port ${config.port} is already in use.`
                : `❌ Server error: ${error.message}`
        );
        process.exit(1);
    });

    server.listen(config.port, () => {
        console.log(`✅ Parley server running on port ${config.port} (${config.nodeEnv})`);
        console.log(`✅ Allowed origins: ${config.allowedOrigins.join(", ")}`);
    });

    let shuttingDown = false;
    const shutdown = async (signal) => {
        if (shuttingDown) return;
        shuttingDown = true;
        console.log(`${signal} received. Shutting down...`);
        setTimeout(() => process.exit(1), 8000).unref();
        await flushRooms();
        io.close();
        await mongoose.connection.close();
        process.exit(0);
    };

    process.on("SIGINT", () => shutdown("SIGINT"));
    process.on("SIGTERM", () => shutdown("SIGTERM"));
};

start().catch((error) => {
    console.error("❌ Failed to start server:", error.message);
    process.exit(1);
});
