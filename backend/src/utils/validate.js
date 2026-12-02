/** Input helpers. Anything that is not a string is treated as empty. */

export const text = (value) => (typeof value === "string" ? value.trim() : "");

export const USERNAME_PATTERN = /^[a-z0-9._-]{3,30}$/;
export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MEETING_CODE_PATTERN = /^[a-z0-9][a-z0-9_-]{2,63}$/;

const RESERVED_CODES = new Set(["auth", "home", "history", "api", "health", "static"]);

/** Returns the normalised meeting code, or null when it is not usable. */
export const meetingCode = (value) => {
    const code = text(value).toLowerCase();
    return MEETING_CODE_PATTERN.test(code) && !RESERVED_CODES.has(code) ? code : null;
};

const SETTING_KEYS = [
    "allowScreenShare",
    "allowChat",
    "allowRecording",
    "muteOnEntry",
    "videoOnEntry",
    "waitingRoom",
    "locked"
];

/** Keep only known boolean meeting settings. */
export const meetingSettings = (value) => {
    const result = {};
    if (!value || typeof value !== "object") return result;
    for (const key of SETTING_KEYS) {
        if (typeof value[key] === "boolean") result[key] = value[key];
    }
    return result;
};
