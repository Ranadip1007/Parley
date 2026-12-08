import {
    buildCalendarFile,
    formatClock,
    formatDuration,
    generateMeetingCode,
    initials,
    parseMeetingCode
} from "./utils/meeting";
import { fitTiles } from "./meeting/Stage";

beforeAll(() => {
    Object.defineProperty(window, "crypto", {
        configurable: true,
        value: require("crypto").webcrypto
    });
});

test("generated codes are readable and parse back", () => {
    const code = generateMeetingCode();
    expect(code).toMatch(/^[a-z0-9]{3}-[a-z0-9]{4}-[a-z0-9]{3}$/);
    expect(parseMeetingCode(code)).toBe(code);
});

test("accepts codes and invite links, rejects everything else", () => {
    expect(parseMeetingCode("  ABC-defg-hij ")).toBe("abc-defg-hij");
    expect(parseMeetingCode("https://meet.example.com/abc123/?x=1")).toBe("abc123");
    expect(parseMeetingCode("home")).toBeNull();
    expect(parseMeetingCode("a b")).toBeNull();
    expect(parseMeetingCode("<script>")).toBeNull();
    expect(parseMeetingCode("")).toBeNull();
});

test("formats names and durations", () => {
    expect(initials("Maya Chen")).toBe("MC");
    expect(initials("leo")).toBe("LE");
    expect(initials("")).toBe("?");
    expect(formatDuration(0)).toBe("—");
    expect(formatDuration(30)).toBe("< 1 min");
    expect(formatDuration(3900)).toBe("1 h 5 min");
    expect(formatClock(65)).toBe("01:05");
    expect(formatClock(3725)).toBe("1:02:05");
});

test("calendar files escape user text", () => {
    const file = buildCalendarFile(
        { meetingCode: "abc", title: "Plan; review, ship", scheduledTime: "2030-01-02T10:00:00Z" },
        "http://x/abc"
    );
    expect(file).toContain("SUMMARY:Plan\\; review\\, ship");
    expect(file).toContain("DTSTART:20300102T100000Z");
    expect(file).toContain("DTEND:20300102T110000Z");
});

test.each([1, 2, 3, 5, 9, 12])("%i tiles fit inside both wide and tall stages", (count) => {
    for (const [width, height] of [[1200, 700], [360, 640]]) {
        const tile = fitTiles(width, height, count);
        const columns = Math.floor((width + 12) / (tile.width + 12));
        const rows = Math.ceil(count / Math.max(1, columns));
        expect(tile.width).toBeLessThanOrEqual(width);
        expect(rows * tile.height + (rows - 1) * 12).toBeLessThanOrEqual(height);
    }
});
