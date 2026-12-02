/**
 * Integration tests for the REST API and live meeting rooms.
 * Runs against a throwaway local database; never the one in .env.
 *
 *   npm test
 *   TEST_MONGODB_URI=mongodb://host/name_test npm test
 */
import { test, before, after, describe } from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { io as connect } from "socket.io-client";

const MONGO = process.env.TEST_MONGODB_URI || "mongodb://127.0.0.1:27017/parley_api_test";
process.env.MONGODB_URI = MONGO;
process.env.JWT_SECRET = "test-access-secret-test-access-secret";
process.env.JWT_REFRESH_SECRET = "test-refresh-secret-test-refresh-secret";

const { loadConfig } = await import("../src/config.js");
const { buildServer } = await import("../src/server.js");
const { flushRooms } = await import("../src/controllers/socketManager.js");
const { User } = await import("../src/models/user.model.js");
const { Meeting } = await import("../src/models/meeting.model.js");

let base;
let instance;
const sockets = [];

const request = async (method, path, { token, body, headers } = {}) => {
    const response = await fetch(`${base}${path}`, {
        method,
        headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
            ...headers
        },
        body: body === undefined ? undefined : typeof body === "string" ? body : JSON.stringify(body)
    });
    return { status: response.status, body: await response.json().catch(() => null), headers: response.headers };
};

/** Socket wrapper that buffers events so none are missed between awaits. */
const client = (token) =>
    new Promise((resolve, reject) => {
        const socket = connect(base, {
            auth: token ? { token } : {},
            transports: ["websocket"],
            reconnection: false,
            forceNew: true
        });
        sockets.push(socket);
        const inbox = [];
        const waiters = [];
        socket.onAny((event, payload) => {
            const index = waiters.findIndex((w) => w.event === event && w.match(payload));
            if (index >= 0) waiters.splice(index, 1)[0].resolve(payload);
            else inbox.push({ event, payload });
        });
        socket.next = (event, match = () => true) => {
            const index = inbox.findIndex((m) => m.event === event && match(m.payload));
            if (index >= 0) return Promise.resolve(inbox.splice(index, 1)[0].payload);
            return new Promise((res, rej) => {
                const timer = setTimeout(() => rej(new Error(`Timed out waiting for ${event}`)), 3000);
                waiters.push({ event, match, resolve: (p) => (clearTimeout(timer), res(p)) });
            });
        };
        socket.ask = (event, payload) => socket.timeout(3000).emitWithAck(event, payload);
        socket.join = (code, name, key, media = { audio: true, video: true }) =>
            socket.ask("room:join", { code, name, key, media });
        socket.once("connect", () => resolve(socket));
        socket.once("connect_error", reject);
    });

const settle = () => new Promise((resolve) => setTimeout(resolve, 150));

const signUp = async (username, name = username) => {
    const result = await request("POST", "/api/v1/users/register", {
        body: { name, username, password: "password123" }
    });
    assert.equal(result.status, 201, JSON.stringify(result.body));
    return result.body;
};

before(async () => {
    await mongoose.connect(MONGO);
    assert.match(mongoose.connection.name, /_test$/, "Refusing to run against a non-test database");
    await mongoose.connection.dropDatabase();
    await Promise.all([User.init(), Meeting.init()]);

    instance = buildServer(loadConfig({ ...process.env, AUTH_RATE_LIMIT: "200", MAX_PARTICIPANTS: "4" }));
    await new Promise((resolve) => instance.server.listen(0, resolve));
    base = `http://127.0.0.1:${instance.server.address().port}`;
});

after(async () => {
    sockets.forEach((socket) => socket.close());
    await settle();
    await flushRooms();
    await new Promise((resolve) => instance.io.close(resolve));
    await mongoose.connection.dropDatabase();
    await mongoose.disconnect();
});

describe("accounts", () => {
    test("registers two users without an email", async () => {
        await signUp("alice", "Alice");
        const second = await request("POST", "/api/v1/users/register", {
            body: { name: "Bob", username: "bob", password: "password123", email: "" }
        });
        assert.equal(second.status, 201);
    });

    test("rejects weak input and duplicates", async () => {
        const weak = await request("POST", "/api/v1/users/register", {
            body: { name: "X", username: "a b", password: "1" }
        });
        assert.equal(weak.status, 400);
        assert.ok(weak.body.errors.username && weak.body.errors.password);

        const duplicate = await request("POST", "/api/v1/users/register", {
            body: { name: "A", username: "ALICE", password: "password123" }
        });
        assert.equal(duplicate.status, 409);
    });

    test("login is case-insensitive and does not reveal which part was wrong", async () => {
        const good = await request("POST", "/api/v1/users/login", {
            body: { username: "Alice", password: "password123" }
        });
        assert.equal(good.status, 200);
        assert.equal(good.body.user.password, undefined);

        const wrong = await request("POST", "/api/v1/users/login", { body: { username: "alice", password: "nope" } });
        const unknown = await request("POST", "/api/v1/users/login", { body: { username: "zed", password: "nope" } });
        assert.equal(wrong.status, 401);
        assert.deepEqual(wrong.body, unknown.body);
    });

    test("blocks query injection and malformed bodies", async () => {
        const injected = await request("POST", "/api/v1/users/login", {
            body: { username: { $ne: null }, password: "password123" }
        });
        assert.equal(injected.status, 400);

        const broken = await request("POST", "/api/v1/users/login", { body: "{bad" });
        assert.equal(broken.status, 400);
    });

    test("refresh works per device until logout, and tokens are stored hashed", async () => {
        const login = () =>
            request("POST", "/api/v1/users/login", { body: { username: "alice", password: "password123" } });
        const first = (await login()).body;
        const second = (await login()).body;

        const refresh = (refreshToken) =>
            request("POST", "/api/v1/users/refresh-token", { body: { refreshToken } });

        assert.equal((await refresh(first.refreshToken)).status, 200);
        assert.equal((await refresh(second.refreshToken)).status, 200);

        const stored = await User.findOne({ username: "alice" }).lean();
        assert.ok(!stored.refreshTokens.includes(first.refreshToken));

        await request("POST", "/api/v1/users/logout", { body: { refreshToken: first.refreshToken } });
        assert.equal((await refresh(first.refreshToken)).status, 401);
        assert.equal((await refresh(second.refreshToken)).status, 200);
    });

    test("protects private routes", async () => {
        assert.equal((await request("GET", "/api/v1/users/profile")).status, 401);
        assert.equal((await request("GET", "/api/v1/users/get_all_activity", { token: "x" })).status, 401);
    });

    test("only allowed origins receive CORS headers", async () => {
        const ok = await request("GET", "/health", { headers: { Origin: "http://localhost:3000" } });
        const no = await request("GET", "/health", { headers: { Origin: "http://evil.example" } });
        assert.equal(ok.headers.get("access-control-allow-origin"), "http://localhost:3000");
        assert.equal(no.status, 200);
        assert.equal(no.headers.get("access-control-allow-origin"), null);
    });
});

describe("meetings", () => {
    let host;
    let guestUser;
    before(async () => {
        host = await signUp("hannah", "Hannah");
        guestUser = await signUp("gus", "Gus");
    });

    test("creates, previews, schedules, updates and deletes", async () => {
        const created = await request("POST", "/api/v1/meetings/create", { token: host.accessToken, body: {} });
        assert.equal(created.status, 201);
        const code = created.body.meeting.meetingCode;
        assert.match(code, /^[a-z0-9]{3}-[a-z0-9]{4}-[a-z0-9]{3}$/);

        const preview = await request("GET", `/api/v1/meetings/${code}/preview`);
        assert.equal(preview.status, 200);
        assert.equal(preview.body.hostName, "Hannah");
        assert.equal(preview.body.participants, undefined);

        const past = await request("POST", "/api/v1/meetings/schedule", {
            token: host.accessToken,
            body: { scheduledTime: "2000-01-01T00:00:00Z" }
        });
        assert.equal(past.status, 400);

        const later = new Date(Date.now() + 3600_000).toISOString();
        const scheduled = await request("POST", "/api/v1/meetings/schedule", {
            token: host.accessToken,
            body: { title: "Planning", scheduledTime: later, settings: { waitingRoom: true, bogus: true } }
        });
        assert.equal(scheduled.status, 201);
        const planned = scheduled.body.meeting.meetingCode;
        assert.equal(scheduled.body.meeting.settings.waitingRoom, true);

        const forbidden = await request("PUT", `/api/v1/meetings/${planned}`, {
            token: guestUser.accessToken,
            body: { title: "Mine now" }
        });
        assert.equal(forbidden.status, 403);
        assert.equal(
            (await request("GET", `/api/v1/meetings/${planned}`, { token: guestUser.accessToken })).status,
            403
        );

        const updated = await request("PUT", `/api/v1/meetings/${planned}`, {
            token: host.accessToken,
            body: { title: "Planning v2", settings: { muteOnEntry: true } }
        });
        assert.equal(updated.body.meeting.title, "Planning v2");
        assert.equal(updated.body.meeting.settings.muteOnEntry, true);
        assert.equal(updated.body.meeting.settings.waitingRoom, true);

        assert.equal(
            (await request("DELETE", `/api/v1/meetings/${planned}`, { token: host.accessToken })).status,
            200
        );
        assert.equal(await Meeting.countDocuments({ meetingCode: planned }), 0);
    });

    test("rejects expired socket tokens", async () => {
        await assert.rejects(client("not-a-token"), /auth_expired/);
    });

    test("full call: roles, signalling, chat, moderation and history", async () => {
        const { body } = await request("POST", "/api/v1/meetings/create", { token: host.accessToken, body: {} });
        const code = body.meeting.meetingCode;

        // A guest arriving first must not take over an owned meeting
        const guest = await client();
        const guestJoin = await guest.join(code, "Visitor", "k-guest");
        assert.equal(guestJoin.status, "joined");
        assert.equal(guestJoin.participants[0].role, "participant");

        const owner = await client(host.accessToken);
        const ownerJoin = await owner.join(code, "Hannah", "k-host");
        assert.equal(ownerJoin.participants.find((p) => p.id === owner.id).role, "host");
        assert.equal(ownerJoin.participants.length, 2);
        assert.ok(ownerJoin.iceServers.length);
        assert.equal((await guest.next("participant:joined")).name, "Hannah");

        // Signalling stays within the room
        owner.emit("signal", { to: guest.id, data: { hello: 1 } });
        assert.deepEqual(await guest.next("signal"), { from: owner.id, data: { hello: 1 } });
        const outsider = await client();
        await outsider.join("somewhere-else", "Eve", "k-eve");
        outsider.emit("signal", { to: guest.id, data: { evil: 1 } });
        await assert.rejects(guest.next("signal"));

        // Chat uses the server-side name and is replayed to newcomers
        assert.equal((await guest.ask("chat:send", { text: "hi", sender: "Hannah" })).ok, true);
        assert.equal((await owner.next("chat:message")).sender, "Visitor");
        assert.equal((await guest.ask("chat:send", { text: "   " })).ok, false);
        assert.equal((await guest.ask("chat:send", { text: "x".repeat(2001) })).ok, false);

        const second = await client(guestUser.accessToken);
        const secondJoin = await second.join(code, "Gus", "k-gus");
        assert.equal(secondJoin.messages.length, 1);

        // Participants cannot moderate
        assert.equal((await guest.ask("host:mute", { id: owner.id })).ok, false);
        assert.equal((await guest.ask("host:end", {})).ok, false);
        assert.equal((await guest.ask("recording", { active: true })).ok, false);

        // Raise hand and media state
        guest.emit("hand", { raised: true });
        assert.ok((await owner.next("participant:updated", (p) => p.id === guest.id && p.handRaisedAt)));

        // One presenter at a time, and the host can disable sharing
        assert.equal((await guest.ask("media:state", { screen: true })).ok, true);
        assert.equal((await second.ask("media:state", { screen: true })).ok, false);
        await owner.ask("host:settings", { allowScreenShare: false, allowChat: false });
        assert.equal((await guest.next("host:command")).type, "stop-screen");
        assert.equal((await second.ask("media:state", { screen: true })).ok, false);
        assert.equal((await second.ask("chat:send", { text: "blocked" })).ok, false);
        assert.equal((await owner.ask("chat:send", { text: "host may" })).ok, true);

        // Mute, co-host, and co-host limits
        assert.equal((await owner.ask("host:mute", { id: guest.id })).ok, true);
        assert.equal((await guest.next("host:command")).type, "mute");
        assert.equal((await owner.ask("host:role", { id: second.id, role: "cohost" })).ok, true);
        assert.equal((await second.ask("host:remove", { id: owner.id })).ok, false);
        assert.equal((await second.ask("host:end", {})).ok, false);
        assert.equal((await second.ask("recording", { active: true })).ok, true);

        // Removal sticks
        assert.equal((await second.ask("host:remove", { id: guest.id })).ok, true);
        await guest.next("room:removed");
        assert.equal((await guest.join(code, "Visitor", "k-guest")).reason, "removed");

        // Owner leaving hands the seat to the co-host; returning takes it back
        await owner.ask("room:leave", {});
        await second.next("participant:updated", (p) => p.id === second.id && p.role === "host");
        const back = await owner.join(code, "Hannah", "k-host");
        assert.equal(back.participants.find((p) => p.id === owner.id).role, "host");
        assert.equal(back.participants.find((p) => p.id === second.id).role, "cohost");

        // Reconnecting with the same key replaces the stale entry
        const again = await client(guestUser.accessToken);
        const rejoin = await again.join(code, "Gus", "k-gus");
        assert.equal(rejoin.participants.length, 2);

        await owner.ask("host:end", {});
        await again.next("room:ended");
        await settle();

        const stored = await Meeting.findOne({ meetingCode: code }).lean();
        assert.equal(stored.status, "ended");
        assert.equal(stored.endedByHost, true);
        assert.equal(stored.chatHistory.length, 2);
        assert.equal(stored.participants.length, 2);
        assert.ok(stored.guests.includes("Visitor"));

        const late = await client();
        assert.equal((await late.join(code, "Late", "k-late")).reason, "ended");

        const history = await request("GET", "/api/v1/users/get_all_activity", { token: guestUser.accessToken });
        const entry = history.body.find((m) => m.meetingCode === code);
        assert.equal(entry.isHost, false);
        assert.ok(entry.participants.includes("Hannah") && entry.participants.includes("Visitor (guest)"));
        assert.equal(entry.hostName, "Hannah");

        await request("DELETE", `/api/v1/meetings/${code}`, { token: guestUser.accessToken });
        const trimmed = await request("GET", "/api/v1/users/get_all_activity", { token: guestUser.accessToken });
        assert.ok(!trimmed.body.some((m) => m.meetingCode === code));
        assert.equal(await Meeting.countDocuments({ meetingCode: code }), 1);

        // The owner can open it again
        const reopened = await client(host.accessToken);
        assert.equal((await reopened.join(code, "Hannah", "k-host-2")).status, "joined");
        await reopened.ask("room:leave", {});
    });

    test("waiting room, lock and capacity", async () => {
        const { body } = await request("POST", "/api/v1/meetings/create", {
            token: host.accessToken,
            body: { settings: { waitingRoom: true, muteOnEntry: true } }
        });
        const code = body.meeting.meetingCode;

        const early = await client();
        assert.equal((await early.join(code, "Early", "w-early")).status, "waiting");
        assert.equal((await early.ask("chat:send", { text: "peek" })).ok, false);

        const owner = await client(host.accessToken);
        const joined = await owner.join(code, "Hannah", "w-host");
        assert.equal(joined.waiting.length, 1);
        assert.equal(joined.participants.length, 1);

        await owner.ask("host:admit", { id: early.id });
        const admitted = await early.next("room:admitted");
        assert.equal(admitted.participants.find((p) => p.id === early.id).media.audio, false);

        const unwanted = await client();
        assert.equal((await unwanted.join(code, "Nope", "w-nope")).status, "waiting");
        await owner.ask("host:deny", { id: unwanted.id });
        assert.equal((await unwanted.next("room:denied")).reason, "denied");

        await owner.ask("host:settings", { locked: true });
        const locked = await client();
        assert.equal((await locked.join(code, "Locked", "w-locked")).reason, "locked");
        await owner.ask("host:settings", { locked: false });

        const waiting = [];
        for (let i = 0; i < 3; i += 1) {
            const socket = await client();
            assert.equal((await socket.join(code, `Q${i}`, `w-q${i}`)).status, "waiting");
            waiting.push(socket);
        }
        // Capacity is 4: host + early + two more
        const all = await owner.ask("host:admit-all", {});
        assert.equal(all.ok, false);
        const full = await client();
        assert.equal((await full.join(code, "Full", "w-full")).reason, "full");
        await owner.ask("host:end", {});
        await waiting[2].next("room:ended");
    });

    test("guest-only rooms work and are not stored", async () => {
        const a = await client();
        const b = await client();
        const first = await a.join("guest-room-1", "A", "g-a");
        assert.equal(first.participants[0].role, "host");
        await b.join("guest-room-1", "B", "g-b");
        a.disconnect();
        await b.next("participant:updated", (p) => p.id === b.id && p.role === "host");
        await b.ask("room:leave", {});
        await settle();
        assert.equal(await Meeting.countDocuments({ meetingCode: "guest-room-1" }), 0);
    });

    test("survives malformed socket payloads", async () => {
        const socket = await client();
        assert.equal((await socket.ask("room:join", null)).status, "error");
        assert.equal((await socket.join("../etc", "A", "m")).reason, "invalid");
        socket.emit("signal");
        socket.emit("hand", 5);
        socket.emit("chat:send", "text");
        assert.equal((await socket.join("still-alive", "A", "m")).status, "joined");
    });
});
