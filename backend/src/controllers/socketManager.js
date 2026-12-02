/**
 * Live meeting rooms over Socket.IO.
 *
 * The server is the only authority on who is in a room and what they may do.
 * Identity comes from the verified JWT, never from the client payload.
 * Media flows peer to peer; the server only relays WebRTC signalling between
 * two admitted members of the same room.
 */
import crypto from "node:crypto";
import { Server } from "socket.io";
import { userFromToken } from "../middleware/auth.middleware.js";
import { text, meetingCode, meetingSettings } from "../utils/validate.js";
import * as store from "./meetingStore.js";

const MAX_MESSAGES = 200;
const MAX_MESSAGE_LENGTH = 2000;
const MAX_NAME_LENGTH = 50;
const MAX_WAITING = 50;
const REACTIONS = new Set(["👍", "👏", "❤️", "😂", "😮", "🎉"]);
const LIVE_SETTINGS = ["waitingRoom", "locked", "allowChat", "allowScreenShare", "muteOnEntry"];

const rooms = new Map();
const loading = new Map();
let io = null;
let config = null;

const channel = (code) => `room:${code}`;
const isModerator = (member) => member.role === "host" || member.role === "cohost";

const publicParticipant = (p) => ({
    id: p.id,
    name: p.name,
    role: p.role,
    isGuest: !p.userId,
    media: { ...p.media },
    handRaisedAt: p.handRaisedAt,
    recording: p.recording,
    joinedAt: p.joinedAt
});

const roomState = (room) => ({
    code: room.code,
    title: room.title,
    // Elapsed time (not a timestamp) so client clock differences do not matter
    elapsed: Date.now() - room.startedAt.getTime(),
    settings: { ...room.settings }
});

const waitingList = (room) => [...room.waiting.values()].map(({ id, name, isGuest }) => ({ id, name, isGuest }));

const notifyWaitingList = (room) => {
    const list = waitingList(room);
    for (const p of room.participants.values()) {
        if (isModerator(p)) io.to(p.id).emit("waiting:list", list);
    }
};

const broadcastParticipant = (room, participant) => {
    io.to(channel(room.code)).emit("participant:updated", publicParticipant(participant));
};

const setRole = (room, participant, role) => {
    if (participant.role === role) return;
    participant.role = role;
    broadcastParticipant(room, participant);
    if (isModerator(participant)) io.to(participant.id).emit("waiting:list", waitingList(room));
};

const loadRoom = async (code) => {
    if (rooms.has(code)) return rooms.get(code);
    if (loading.has(code)) return loading.get(code);

    const promise = (async () => {
        const meeting = await store.findMeeting(code);
        const room = {
            code,
            title: meeting?.title || null,
            ownerId: meeting?.hostId ? String(meeting.hostId) : null,
            ownerUsername: meeting?.hostUsername || null,
            endedByHost: Boolean(meeting?.endedByHost),
            startedAt: new Date(),
            started: false,
            settings: {
                waitingRoom: meeting?.settings?.waitingRoom ?? false,
                locked: false,
                allowChat: meeting?.settings?.allowChat ?? true,
                allowScreenShare: meeting?.settings?.allowScreenShare ?? true,
                allowRecording: meeting?.settings?.allowRecording ?? true,
                muteOnEntry: meeting?.settings?.muteOnEntry ?? false
            },
            participants: new Map(),
            waiting: new Map(),
            messages: [],
            admittedKeys: new Set(),
            cohostKeys: new Set(),
            removedKeys: new Set(),
            removedUsers: new Set()
        };
        rooms.set(code, room);
        return room;
    })().finally(() => loading.delete(code));

    loading.set(code, promise);
    return promise;
};

const discardIfEmpty = (room) => {
    if (!room.participants.size && !room.waiting.size && rooms.get(room.code) === room) {
        rooms.delete(room.code);
    }
};

/** Move an entrant into the call and tell everyone. Returns the join payload. */
const admit = (socket, room, entrant) => {
    const isOwner = Boolean(entrant.userId) && entrant.userId === room.ownerId;
    const first = room.participants.size === 0;

    if (first) {
        room.startedAt = new Date();
        room.started = true;
    }

    // A guest-started room that gains its first signed-in host becomes theirs in history
    let role = "participant";
    if (isOwner) role = "host";
    else if (first && !room.ownerId) role = "host";
    else if (room.cohostKeys.has(entrant.key)) role = "cohost";

    if (isOwner) {
        room.endedByHost = false;
        // The owner takes the host seat back from any stand-in
        for (const other of room.participants.values()) {
            if (other.role === "host") setRole(room, other, "cohost");
        }
    }

    if (role === "host" && !room.ownerId && entrant.userId) {
        room.ownerId = entrant.userId;
        room.ownerUsername = entrant.username;
        room.title = room.title || `${entrant.name}'s meeting`;
    }

    const muted = room.settings.muteOnEntry && role === "participant";
    const participant = {
        ...entrant,
        role,
        media: { audio: muted ? false : entrant.media.audio, video: entrant.media.video, screen: false },
        handRaisedAt: null,
        recording: false,
        joinedAt: Date.now()
    };

    room.admittedKeys.add(participant.key);
    room.participants.set(participant.id, participant);
    socket.join(channel(room.code));
    socket.to(channel(room.code)).emit("participant:joined", publicParticipant(participant));
    store.recordJoin(room.code, room, participant);

    return {
        status: "joined",
        selfId: participant.id,
        room: roomState(room),
        participants: [...room.participants.values()].map(publicParticipant),
        messages: room.messages,
        waiting: isModerator(participant) ? waitingList(room) : [],
        iceServers: config.iceServers
    };
};

/** Fill the host seat after the host leaves. */
const ensureHost = (room) => {
    const members = [...room.participants.values()];
    if (!members.length || members.some((p) => p.role === "host")) return;
    const next =
        members.find((p) => p.role === "cohost") ||
        members.find((p) => p.userId) ||
        members[0];
    setRole(room, next, "host");
};

const leaveRoom = (socket) => {
    const code = socket.data.code;
    if (!code) return;
    socket.data.code = null;

    const room = rooms.get(code);
    if (!room) return;

    if (room.waiting.delete(socket.id)) {
        notifyWaitingList(room);
        discardIfEmpty(room);
        return;
    }

    const participant = room.participants.get(socket.id);
    if (!participant) return;

    room.participants.delete(socket.id);
    socket.leave(channel(code));
    store.recordLeave(code, participant);
    if (participant.recording) store.recordRecording(code, false);
    io.to(channel(code)).emit("participant:left", { id: participant.id, name: participant.name });

    if (room.participants.size) {
        const wasHost = participant.role === "host";
        if (wasHost) ensureHost(room);
        return;
    }

    if (room.started) store.recordSessionEnd(code, room.startedAt);
    room.started = false;

    // With nobody left to admit them, an unowned room cannot let waiting people in
    if (!room.ownerId) {
        for (const entrant of room.waiting.values()) {
            const waitingSocket = io.sockets.sockets.get(entrant.id);
            if (waitingSocket) waitingSocket.data.code = null;
            io.to(entrant.id).emit("room:denied", { reason: "host-left" });
        }
        room.waiting.clear();
    }
    discardIfEmpty(room);
};

export const getLiveRoom = (code) => {
    const room = rooms.get(code);
    return room ? { participantCount: room.participants.size, settings: room.settings } : null;
};

/** End the call for everyone in it, including the waiting room. */
export const endLiveRoom = async (code, { byOwner = false } = {}) => {
    const room = rooms.get(code);
    if (!room) return;
    rooms.delete(code);

    for (const id of [...room.participants.keys(), ...room.waiting.keys()]) {
        const member = io.sockets.sockets.get(id);
        io.to(id).emit("room:ended");
        if (member) {
            member.data.code = null;
            member.leave(channel(code));
        }
    }

    for (const participant of room.participants.values()) store.recordLeave(code, participant);
    if (room.started) await store.recordSessionEnd(code, room.startedAt, { byOwner });
};

/** Persist every open session before the process exits. */
export const flushRooms = async () => {
    for (const room of rooms.values()) {
        for (const participant of room.participants.values()) store.recordLeave(room.code, participant);
        if (room.started) store.recordSessionEnd(room.code, room.startedAt);
    }
    rooms.clear();
    await store.flushWrites();
};

const allowEvent = (socket, bucket, max, windowMs) => {
    const now = Date.now();
    const recent = (socket.data.buckets[bucket] || []).filter((time) => now - time < windowMs);
    if (recent.length >= max) {
        socket.data.buckets[bucket] = recent;
        return false;
    }
    recent.push(now);
    socket.data.buckets[bucket] = recent;
    return true;
};

const registerHandlers = (socket) => {
    /** Wrap handlers so malformed payloads can never crash the server. */
    const on = (event, handler) => {
        socket.on(event, async (...args) => {
            const reply = typeof args.at(-1) === "function" ? args.pop() : () => {};
            const payload = args[0] && typeof args[0] === "object" ? args[0] : {};
            try {
                await handler(payload, reply);
            } catch (error) {
                console.error(`Socket handler "${event}" failed:`, error);
                reply({ ok: false, status: "error", reason: "server", message: "Something went wrong" });
            }
        });
    };

    /** Handlers that require the caller to be admitted to a room. */
    const inRoom = (event, handler) =>
        on(event, (payload, reply) => {
            const room = rooms.get(socket.data.code);
            const self = room?.participants.get(socket.id);
            if (!self) return reply({ ok: false, message: "You are not in this meeting" });
            return handler({ room, self, payload, reply });
        });

    const moderation = (event, handler) =>
        inRoom(event, (context) => {
            if (!isModerator(context.self)) {
                return context.reply({ ok: false, message: "Only hosts can do that" });
            }
            return handler(context);
        });

    /** Moderator action aimed at another participant who is not above them. */
    const onTarget = (event, handler) =>
        moderation(event, (context) => {
            const target = context.room.participants.get(context.payload.id);
            if (!target || target.id === context.self.id) {
                return context.reply({ ok: false, message: "Participant not found" });
            }
            if (target.role === "host" || (target.role === "cohost" && context.self.role !== "host")) {
                return context.reply({ ok: false, message: "You cannot do that to a host" });
            }
            handler({ ...context, target });
            return context.reply({ ok: true });
        });

    on("room:join", async (payload, reply) => {
        const reject = (reason, message) => reply({ status: "error", reason, message });

        const code = meetingCode(payload.code);
        if (!code) return reject("invalid", "That meeting code is not valid.");

        const user = socket.data.user;
        const name = text(payload.name).slice(0, MAX_NAME_LENGTH) || user?.name?.slice(0, MAX_NAME_LENGTH);
        if (!name) return reject("name", "Enter your name to join.");

        if (socket.data.joining) return reject("busy", "Already joining.");
        socket.data.joining = true;

        try {
            leaveRoom(socket);
            // Reload if the room closed while we were waiting for it
            let room;
            do {
                room = await loadRoom(code);
            } while (rooms.get(code) !== room);

            if (!socket.connected) {
                discardIfEmpty(room);
                return undefined;
            }

            const key = text(payload.key).slice(0, 80) || crypto.randomUUID();
            const entrant = {
                id: socket.id,
                key,
                name,
                userId: user ? String(user._id) : null,
                username: user?.username || null,
                isGuest: !user,
                media: {
                    audio: Boolean(payload.media?.audio),
                    video: Boolean(payload.media?.video),
                    screen: false
                }
            };
            const isOwner = Boolean(entrant.userId) && entrant.userId === room.ownerId;

            // A reconnect can arrive before the old socket has timed out
            for (const list of [room.participants, room.waiting]) {
                for (const old of list.values()) {
                    if (old.key === key && old.id !== socket.id) {
                        const oldSocket = io.sockets.sockets.get(old.id);
                        if (oldSocket) {
                            oldSocket.emit("room:replaced");
                            leaveRoom(oldSocket);
                        }
                    }
                }
            }
            if (!rooms.has(code)) rooms.set(code, room);

            const refuse = (reason, message) => {
                discardIfEmpty(room);
                return reject(reason, message);
            };

            if (room.removedKeys.has(key) || (entrant.userId && room.removedUsers.has(entrant.userId))) {
                return refuse("removed", "The host removed you from this meeting.");
            }
            if (room.endedByHost && !isOwner) {
                return refuse("ended", "The host has ended this meeting.");
            }
            if (room.participants.size >= config.maxParticipants) {
                return refuse("full", `This meeting is full (${config.maxParticipants} people).`);
            }

            const alreadyAdmitted = isOwner || room.admittedKeys.has(key);

            if (!alreadyAdmitted && room.settings.locked) {
                return refuse("locked", "This meeting is locked. Ask the host to unlock it.");
            }

            socket.data.code = code;

            const openingUnownedRoom = !room.ownerId && room.participants.size === 0;
            if (!alreadyAdmitted && room.settings.waitingRoom && !openingUnownedRoom) {
                if (room.waiting.size >= MAX_WAITING) {
                    socket.data.code = null;
                    return refuse("full", "The waiting room is full.");
                }
                room.waiting.set(socket.id, entrant);
                notifyWaitingList(room);
                return reply({ status: "waiting", room: { code, title: room.title } });
            }

            return reply(admit(socket, room, entrant));
        } finally {
            socket.data.joining = false;
        }
    });

    on("room:leave", (_, reply) => {
        leaveRoom(socket);
        reply({ ok: true });
    });

    inRoom("signal", ({ room, payload }) => {
        const { to, data } = payload;
        if (typeof to !== "string" || !room.participants.has(to) || !data) return;
        io.to(to).emit("signal", { from: socket.id, data });
    });

    inRoom("media:state", ({ room, self, payload, reply }) => {
        const next = { ...self.media };
        for (const key of ["audio", "video", "screen"]) {
            if (typeof payload[key] === "boolean") next[key] = payload[key];
        }

        if (next.screen && !self.media.screen) {
            if (!room.settings.allowScreenShare && !isModerator(self)) {
                return reply({ ok: false, message: "The host has turned off screen sharing" });
            }
            const presenter = [...room.participants.values()].find((p) => p.media.screen);
            if (presenter) return reply({ ok: false, message: `${presenter.name} is already presenting` });
        }

        self.media = next;
        broadcastParticipant(room, self);
        return reply({ ok: true });
    });

    inRoom("hand", ({ room, self, payload }) => {
        self.handRaisedAt = payload.raised ? self.handRaisedAt || Date.now() : null;
        broadcastParticipant(room, self);
    });

    inRoom("reaction", ({ room, self, payload }) => {
        if (!REACTIONS.has(payload.emoji) || !allowEvent(socket, "reaction", 8, 4000)) return;
        io.to(channel(room.code)).emit("reaction", { id: self.id, emoji: payload.emoji });
    });

    inRoom("chat:send", ({ room, self, payload, reply }) => {
        const body = text(payload.text);
        if (!body) return reply({ ok: false, message: "Message is empty" });
        if (body.length > MAX_MESSAGE_LENGTH) {
            return reply({ ok: false, message: `Messages are limited to ${MAX_MESSAGE_LENGTH} characters` });
        }
        if (!room.settings.allowChat && !isModerator(self)) {
            return reply({ ok: false, message: "The host has turned off chat" });
        }
        if (!allowEvent(socket, "chat", 8, 5000)) {
            return reply({ ok: false, message: "You are sending messages too quickly" });
        }

        const message = {
            id: crypto.randomUUID(),
            senderId: self.id,
            sender: self.name,
            text: body,
            at: Date.now()
        };
        room.messages.push(message);
        if (room.messages.length > MAX_MESSAGES) room.messages.shift();
        io.to(channel(room.code)).emit("chat:message", message);
        store.recordChat(room.code, message);
        return reply({ ok: true });
    });

    inRoom("recording", ({ room, self, payload, reply }) => {
        const active = Boolean(payload.active);
        if (active && !isModerator(self)) return reply({ ok: false, message: "Only hosts can record" });
        if (active && !room.settings.allowRecording) {
            return reply({ ok: false, message: "Recording is disabled for this meeting" });
        }
        if (self.recording !== active) {
            self.recording = active;
            broadcastParticipant(room, self);
            store.recordRecording(room.code, active);
        }
        return reply({ ok: true });
    });

    const admitWaiting = (room, id) => {
        const entrant = room.waiting.get(id);
        const entrantSocket = io.sockets.sockets.get(id);
        if (!entrant || !entrantSocket) {
            room.waiting.delete(id);
            return false;
        }
        if (room.participants.size >= config.maxParticipants) return false;
        room.waiting.delete(id);
        entrantSocket.emit("room:admitted", admit(entrantSocket, room, entrant));
        return true;
    };

    moderation("host:admit", ({ room, payload, reply }) => {
        const admitted = admitWaiting(room, payload.id);
        notifyWaitingList(room);
        reply(admitted ? { ok: true } : { ok: false, message: "Could not admit. The meeting may be full." });
    });

    moderation("host:admit-all", ({ room, reply }) => {
        for (const id of [...room.waiting.keys()]) admitWaiting(room, id);
        notifyWaitingList(room);
        reply(room.waiting.size ? { ok: false, message: "The meeting is full" } : { ok: true });
    });

    moderation("host:deny", ({ room, payload, reply }) => {
        const entrant = room.waiting.get(payload.id);
        if (entrant) {
            room.waiting.delete(entrant.id);
            const entrantSocket = io.sockets.sockets.get(entrant.id);
            if (entrantSocket) entrantSocket.data.code = null;
            io.to(entrant.id).emit("room:denied", { reason: "denied" });
            notifyWaitingList(room);
        }
        reply({ ok: true });
    });

    onTarget("host:mute", ({ room, self, target }) => {
        if (!target.media.audio) return;
        target.media.audio = false;
        io.to(target.id).emit("host:command", { type: "mute", by: self.name });
        broadcastParticipant(room, target);
    });

    onTarget("host:stop-video", ({ room, self, target }) => {
        if (!target.media.video) return;
        target.media.video = false;
        io.to(target.id).emit("host:command", { type: "stop-video", by: self.name });
        broadcastParticipant(room, target);
    });

    moderation("host:mute-all", ({ room, self, reply }) => {
        for (const target of room.participants.values()) {
            if (target.role === "participant" && target.media.audio) {
                target.media.audio = false;
                io.to(target.id).emit("host:command", { type: "mute", by: self.name });
                broadcastParticipant(room, target);
            }
        }
        reply({ ok: true });
    });

    moderation("host:lower-hand", ({ room, payload, reply }) => {
        const target = room.participants.get(payload.id);
        if (target?.handRaisedAt) {
            target.handRaisedAt = null;
            broadcastParticipant(room, target);
        }
        reply({ ok: true });
    });

    onTarget("host:remove", ({ room, target }) => {
        room.removedKeys.add(target.key);
        if (target.userId) room.removedUsers.add(target.userId);
        room.admittedKeys.delete(target.key);
        room.cohostKeys.delete(target.key);
        const targetSocket = io.sockets.sockets.get(target.id);
        io.to(target.id).emit("room:removed");
        if (targetSocket) leaveRoom(targetSocket);
    });

    inRoom("host:role", ({ room, self, payload, reply }) => {
        if (self.role !== "host") return reply({ ok: false, message: "Only the host can change roles" });
        const target = room.participants.get(payload.id);
        if (!target || target.id === self.id) return reply({ ok: false, message: "Participant not found" });

        if (payload.role === "cohost") {
            room.cohostKeys.add(target.key);
            setRole(room, target, "cohost");
        } else {
            room.cohostKeys.delete(target.key);
            if (target.recording) {
                target.recording = false;
                io.to(target.id).emit("host:command", { type: "stop-recording", by: self.name });
                store.recordRecording(room.code, false);
            }
            setRole(room, target, "participant");
            broadcastParticipant(room, target);
        }
        return reply({ ok: true });
    });

    moderation("host:settings", ({ room, self, payload, reply }) => {
        const requested = meetingSettings(payload);
        const changes = {};
        for (const key of LIVE_SETTINGS) {
            if (key in requested && requested[key] !== room.settings[key]) changes[key] = requested[key];
        }
        Object.assign(room.settings, changes);

        if (changes.allowScreenShare === false) {
            for (const target of room.participants.values()) {
                if (target.media.screen && !isModerator(target)) {
                    target.media.screen = false;
                    io.to(target.id).emit("host:command", { type: "stop-screen", by: self.name });
                    broadcastParticipant(room, target);
                }
            }
        }

        if (Object.keys(changes).length) {
            io.to(channel(room.code)).emit("room:state", roomState(room));
            const { locked, ...persisted } = changes; // locking applies to this session only
            if (Object.keys(persisted).length) store.recordSettings(room.code, persisted);
        }

        // Turning the waiting room off lets everyone who is waiting in
        if (changes.waitingRoom === false) {
            for (const id of [...room.waiting.keys()]) admitWaiting(room, id);
            notifyWaitingList(room);
        }
        reply({ ok: true });
    });

    inRoom("host:end", async ({ room, self, reply }) => {
        if (self.role !== "host") return reply({ ok: false, message: "Only the host can end the meeting" });
        const byOwner = Boolean(self.userId) && self.userId === room.ownerId;
        reply({ ok: true });
        await endLiveRoom(room.code, { byOwner });
        return undefined;
    });

    socket.on("disconnect", () => leaveRoom(socket));
    socket.on("error", (error) => console.error(`Socket error (${socket.id}):`, error.message));
};

export const connectToSocket = (server, appConfig) => {
    config = appConfig;
    io = new Server(server, {
        cors: { origin: config.socketOrigins, methods: ["GET", "POST"] },
        maxHttpBufferSize: 256 * 1024
    });

    // Signed-in users present their access token; guests connect without one.
    io.use(async (socket, next) => {
        try {
            socket.data.buckets = {};
            const token = socket.handshake.auth?.token;
            if (!token) return next();
            const user = await userFromToken(token);
            if (!user) return next(new Error("auth_expired"));
            socket.data.user = user;
            return next();
        } catch (error) {
            console.error("Socket authentication failed:", error.message);
            return next(new Error("server_error"));
        }
    });

    io.on("connection", registerHandlers);

    return io;
};
