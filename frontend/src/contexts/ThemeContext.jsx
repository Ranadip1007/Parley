import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

/**
 * Light / dark theme. Follows the operating system until the user picks one,
 * then remembers the choice. public/index.html applies the same logic before
 * React loads, so there is no flash of the wrong theme.
 */
const STORAGE_KEY = "parley-theme";
const THEME_COLORS = { light: "#f5f6fb", dark: "#0b0d18" };

const ThemeContext = createContext({ theme: "light", toggleTheme: () => {} });

export const useTheme = () => useContext(ThemeContext);

const systemQuery = () => window.matchMedia?.("(prefers-color-scheme: dark)");

const readStored = () => {
    try {
        const value = window.localStorage.getItem(STORAGE_KEY);
        return value === "light" || value === "dark" ? value : null;
    } catch {
        return null;
    }
};

const systemTheme = () => (systemQuery()?.matches ? "dark" : "light");

export const ThemeProvider = ({ children }) => {
    const [stored, setStored] = useState(readStored);
    const [system, setSystem] = useState(systemTheme);
    const theme = stored || system;

    // Track OS changes while the user hasn't chosen a theme
    useEffect(() => {
        const query = systemQuery();
        if (!query) return undefined;
        const update = () => setSystem(query.matches ? "dark" : "light");
        query.addEventListener("change", update);
        return () => query.removeEventListener("change", update);
    }, []);

    useEffect(() => {
        document.documentElement.dataset.theme = theme;
        document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[theme]);
    }, [theme]);

    const toggleTheme = useCallback(() => {
        const next = theme === "dark" ? "light" : "dark";
        setStored(next);
        try {
            window.localStorage.setItem(STORAGE_KEY, next);
        } catch {
            /* the choice lasts until reload */
        }
    }, [theme]);

    const value = useMemo(() => ({ theme, toggleTheme }), [theme, toggleTheme]);

    return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
};
