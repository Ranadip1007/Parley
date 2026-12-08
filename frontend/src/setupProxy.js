/**
 * Development only (Create React App loads this file automatically).
 *
 * Forwards API and Socket.IO traffic from the React dev server to the backend, so a
 * phone or second laptop on the same Wi-Fi only needs one address (the dev server's)
 * and everything, including the camera and microphone, works over the same HTTPS origin.
 */
const { createProxyMiddleware } = require("http-proxy-middleware");

const BACKEND = process.env.DEV_BACKEND_URL || "http://localhost:8000";

module.exports = (app) => {
    app.use(
        createProxyMiddleware(["/api", "/socket.io", "/health"], {
            target: BACKEND,
            changeOrigin: true,
            ws: true,
            logLevel: "warn",
            // The browser sees one origin; present an allowed one to the backend's CORS check
            onProxyReq: (proxyReq) => proxyReq.setHeader("origin", "http://localhost:3000"),
            onProxyReqWs: (proxyReq) => proxyReq.setHeader("origin", "http://localhost:3000")
        })
    );
};
