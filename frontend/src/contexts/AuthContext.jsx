import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { api } from "../api/client";
import {
    SESSION_EVENT,
    clearSession,
    getRefreshToken,
    getUser,
    saveSession,
    saveUser
} from "../api/session";

const AuthContext = createContext(null);

export const useAuth = () => useContext(AuthContext);

export const AuthProvider = ({ children }) => {
    const [user, setUser] = useState(getUser);

    useEffect(() => {
        const sync = () => setUser(getUser());
        window.addEventListener(SESSION_EVENT, sync);
        window.addEventListener("storage", sync);
        return () => {
            window.removeEventListener(SESSION_EVENT, sync);
            window.removeEventListener("storage", sync);
        };
    }, []);

    // Confirm a stored session is still valid (refreshes or signs out as needed)
    useEffect(() => {
        if (!getUser()) return;
        api.get("/users/profile")
            .then(({ data }) => saveUser(data.user))
            .catch(() => {});
    }, []);

    const login = useCallback(async (username, password) => {
        const { data } = await api.post("/users/login", { username, password });
        saveSession(data);
        return data.user;
    }, []);

    const register = useCallback(async (fields) => {
        const { data } = await api.post("/users/register", fields);
        saveSession(data);
        return data.user;
    }, []);

    const logout = useCallback(() => {
        const refreshToken = getRefreshToken();
        clearSession();
        if (refreshToken) api.post("/users/logout", { refreshToken }).catch(() => {});
    }, []);

    const value = useMemo(() => ({ user, login, register, logout }), [user, login, register, logout]);

    return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};
