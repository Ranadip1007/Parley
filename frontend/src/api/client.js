import axios from "axios";
import server from "../environment";
import { clearSession, getAccessToken, getRefreshToken, saveAccessToken } from "./session";

export const api = axios.create({
    baseURL: `${server}/api/v1`,
    timeout: 20000
});

let refreshing = null;

/**
 * Get a new access token. Concurrent callers share one request.
 * The session is cleared only when the server rejects it, not on network errors.
 */
export const refreshSession = () => {
    if (!refreshing) {
        refreshing = (async () => {
            const refreshToken = getRefreshToken();
            if (!refreshToken) {
                clearSession();
                throw new Error("Signed out");
            }
            try {
                const { data } = await axios.post(
                    `${server}/api/v1/users/refresh-token`,
                    { refreshToken },
                    { timeout: 20000 }
                );
                saveAccessToken(data.accessToken);
                return data.accessToken;
            } catch (error) {
                if ([400, 401, 403].includes(error.response?.status)) clearSession();
                throw error;
            }
        })().finally(() => {
            refreshing = null;
        });
    }
    return refreshing;
};

api.interceptors.request.use((config) => {
    const token = getAccessToken();
    if (token) config.headers.Authorization = `Bearer ${token}`;
    return config;
});

const CREDENTIAL_ROUTES = ["/users/login", "/users/register", "/users/logout"];

api.interceptors.response.use(
    (response) => response,
    async (error) => {
        const request = error.config;
        const canRetry =
            error.response?.status === 401 &&
            request &&
            !request.retried &&
            !CREDENTIAL_ROUTES.includes(request.url) &&
            getRefreshToken();

        if (!canRetry) return Promise.reject(error);

        request.retried = true;
        try {
            await refreshSession();
        } catch {
            return Promise.reject(error);
        }
        return api(request);
    }
);

export const errorMessage = (error, fallback = "Something went wrong. Please try again.") => {
    if (error?.response) return error.response.data?.message || fallback;
    if (error?.request) return "Can't reach the server. Check your connection and that the backend is running.";
    return fallback;
};
