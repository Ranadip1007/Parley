/** Signed-in session kept in localStorage and shared across tabs. */
export const SESSION_EVENT = "parley:session";

const KEYS = { access: "accessToken", refresh: "refreshToken", user: "user" };

const read = (key) => {
    try {
        return window.localStorage.getItem(key);
    } catch {
        return null;
    }
};

const write = (key, value) => {
    try {
        if (value === null) window.localStorage.removeItem(key);
        else window.localStorage.setItem(key, value);
    } catch {
        /* storage unavailable: the session lasts until reload */
    }
};

const announce = () => window.dispatchEvent(new Event(SESSION_EVENT));

export const getAccessToken = () => read(KEYS.access);
export const getRefreshToken = () => read(KEYS.refresh);

export const getUser = () => {
    if (!getAccessToken()) return null;
    try {
        const user = JSON.parse(read(KEYS.user));
        return user && user.username ? user : null;
    } catch {
        return null;
    }
};

export const saveSession = ({ accessToken, refreshToken, user }) => {
    write(KEYS.access, accessToken);
    write(KEYS.refresh, refreshToken);
    write(KEYS.user, JSON.stringify(user));
    announce();
};

export const saveAccessToken = (token) => write(KEYS.access, token);

export const saveUser = (user) => {
    write(KEYS.user, JSON.stringify(user));
    announce();
};

export const clearSession = () => {
    Object.values(KEYS).forEach((key) => write(key, null));
    announce();
};
