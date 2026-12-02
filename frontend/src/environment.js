/**
 * Public runtime configuration.
 *
 * Every REACT_APP_* value is compiled into the JavaScript bundle and is
 * visible to anyone using the site. Never put secrets here: keys, passwords
 * and TURN credentials belong in backend/.env.
 */
const trimSlash = (url) => url.replace(/\/+$/, "");

const LOCAL_URL = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/**
 * In development, a phone or second computer opens the app at this machine's network
 * address, where "localhost" would mean the visitor's own device. Then the backend is
 * reached through the dev server's proxy (src/setupProxy.js) at the page's own origin.
 */
const resolve = (url) => {
    const visitingFromAnotherDevice = !["localhost", "127.0.0.1"].includes(window.location.hostname);
    if (process.env.NODE_ENV === "development" && visitingFromAnotherDevice && LOCAL_URL.test(url)) {
        return window.location.origin;
    }
    return url;
};

// Production builds talk to the server they were loaded from (one-service hosting),
// unless REACT_APP_API_URL points the app at a separately hosted backend.
const server = resolve(
    trimSlash(
        process.env.REACT_APP_API_URL ||
            (process.env.NODE_ENV === "production" ? window.location.origin : "http://localhost:8000")
    )
);

export const socketServer = resolve(trimSlash(process.env.REACT_APP_SOCKET_URL || server));
export const appName = process.env.REACT_APP_NAME || "Parley";
export const stunServer = process.env.REACT_APP_STUN_SERVER || "stun:stun.l.google.com:19302";

export default server;
