/** Pure helpers for meeting codes and formatting. */

const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const CODE_PATTERN = /^[a-z0-9][a-z0-9_-]{2,63}$/;
const RESERVED = new Set(["auth", "home", "history", "api", "health", "static"]);

export const generateMeetingCode = () => {
    const bytes = new Uint8Array(10);
    window.crypto.getRandomValues(bytes);
    const chars = Array.from(bytes, (byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length]).join("");
    return `${chars.slice(0, 3)}-${chars.slice(3, 7)}-${chars.slice(7)}`;
};

/** Accepts a bare code or a full invite link. Returns null if unusable. */
export const parseMeetingCode = (input) => {
    if (typeof input !== "string") return null;
    let value = input.trim();
    if (value.includes("/")) {
        const path = value.split(/[?#]/)[0].replace(/\/+$/, "");
        value = path.slice(path.lastIndexOf("/") + 1);
    }
    value = value.toLowerCase();
    return CODE_PATTERN.test(value) && !RESERVED.has(value) ? value : null;
};

export const meetingLink = (code) => `${window.location.origin}/${code}`;

export const initials = (name) => {
    const parts = String(name || "").trim().split(/\s+/).filter(Boolean);
    if (!parts.length) return "?";
    const first = Array.from(parts[0])[0];
    const second = parts.length > 1 ? Array.from(parts[parts.length - 1])[0] : Array.from(parts[0])[1] || "";
    return `${first}${second}`.toUpperCase();
};

/** Stable pastel tone (0-5) for a person's avatar. */
export const toneFor = (name) => {
    let hash = 0;
    for (const char of String(name || "")) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
    return hash % 6;
};

export const formatDuration = (totalSeconds) => {
    const seconds = Math.max(0, Math.round(totalSeconds || 0));
    if (!seconds) return "—";
    if (seconds < 60) return "< 1 min";
    const minutes = Math.round(seconds / 60);
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    if (!hours) return `${minutes} min`;
    return rest ? `${hours} h ${rest} min` : `${hours} h`;
};

export const formatClock = (totalSeconds) => {
    const seconds = Math.max(0, Math.floor(totalSeconds));
    const pad = (n) => String(n).padStart(2, "0");
    const h = Math.floor(seconds / 3600);
    const m = Math.floor((seconds % 3600) / 60);
    const s = seconds % 60;
    return h ? `${h}:${pad(m)}:${pad(s)}` : `${pad(m)}:${pad(s)}`;
};

export const formatTime = (value) =>
    new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

export const formatDay = (value, now = new Date()) => {
    const date = new Date(value);
    const startOf = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
    const days = Math.round((startOf(date) - startOf(now)) / 86400000);
    if (days === 0) return "Today";
    if (days === 1) return "Tomorrow";
    if (days === -1) return "Yesterday";
    return date.toLocaleDateString([], {
        weekday: "short",
        month: "short",
        day: "numeric",
        ...(date.getFullYear() !== now.getFullYear() ? { year: "numeric" } : {})
    });
};

export const formatDateTime = (value) => `${formatDay(value)} · ${formatTime(value)}`;

/** Value for <input type="datetime-local"> in the user's time zone. */
export const toLocalInputValue = (date) => {
    const offset = date.getTimezoneOffset() * 60000;
    return new Date(date.getTime() - offset).toISOString().slice(0, 16);
};

const icsDate = (date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = (value) => String(value).replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/([,;])/g, "\\$1");

export const buildCalendarFile = ({ meetingCode, title, description, scheduledTime }, link) => {
    const start = new Date(scheduledTime);
    const end = new Date(start.getTime() + 60 * 60 * 1000);
    return [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Parley//EN",
        "BEGIN:VEVENT",
        `UID:${meetingCode}@parley`,
        `DTSTAMP:${icsDate(new Date())}`,
        `DTSTART:${icsDate(start)}`,
        `DTEND:${icsDate(end)}`,
        `SUMMARY:${icsText(title)}`,
        `DESCRIPTION:${icsText(`${description ? `${description}\n` : ""}Join: ${link}`)}`,
        `URL:${link}`,
        "END:VEVENT",
        "END:VCALENDAR"
    ].join("\r\n");
};

export const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = filename;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
};

/** Clipboard with a fallback for non-secure (plain http) origins. */
export const copyText = async (value) => {
    try {
        await navigator.clipboard.writeText(value);
        return true;
    } catch {
        const area = document.createElement("textarea");
        area.value = value;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        let copied = false;
        try {
            copied = document.execCommand("copy");
        } catch {
            copied = false;
        }
        area.remove();
        return copied;
    }
};
