/**
 * Client side of a live meeting: socket connection, room state and one
 * WebRTC peer per participant. The server is authoritative; this mirrors it.
 */
import { io } from "socket.io-client";
import { refreshSession } from "../api/client";
import { getAccessToken } from "../api/session";
import { socketServer, stunServer } from "../environment";
import Peer from "./Peer";
import { Store } from "./store";

const ACK_TIMEOUT = 10000;
const REACTION_LIFETIME = 3500;

const sessionKey = (code) => {
    const storageKey = `parley-key-${code}`;
    try {
        let key = window.sessionStorage.getItem(storageKey);
        if (!key) {
            key = Array.from(window.crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
            window.sessionStorage.setItem(storageKey, key);
        }
        return key;
    } catch {
        return `${Date.now()}-${Math.random()}`;
    }
};

const INITIAL = {
    status: "connecting", // connecting | waiting | joined | reconnecting | over
    outcome: null, // { reason, message } when status is "over"
    selfId: null,
    room: null,
    participants: {},
    streams: {},
    links: {},
    messages: [],
    waiting: [],
    reactions: []
};

export default class RoomClient extends Store {
    /** onEvent receives one-off notifications for toasts and side effects. */
    constructor({ code, name, media, onEvent }) {
        super(INITIAL);
        this.code = code;
        this.name = name;
        this.media = media;
        this.onEvent = onEvent;
        this.key = sessionKey(code);
        this.peers = new Map();
        this.iceServers = [{ urls: stunServer }];
        this.screenApproved = false;
        this.sent = null;
        this.timers = new Set();
        this.reactionId = 0;
        this.retriedAuth = false;
        this.hasJoined = false;
        this.destroyed = false;
    }

    connect() {
        this.socket = io(socketServer, {
            auth: (callback) => {
                const token = getAccessToken();
                callback(token ? { token } : {});
            },
            reconnectionDelay: 800,
            reconnectionDelayMax: 5000
        });

        this.unsubscribeMedia = this.media.subscribe(() => this.syncMedia());
        this.bind();
    }

    bind() {
        const socket = this.socket;

        socket.on("connect", () => this.join());

        socket.on("connect_error", async (error) => {
            if (error.message === "auth_expired") {
                if (!this.retriedAuth) {
                    this.retriedAuth = true;
                    // A rejected refresh clears the session, so we then join as a guest
                    await refreshSession().catch(() => {});
                    if (!this.destroyed) socket.connect();
                    return;
                }
                this.finish("error", "Your sign-in has expired. Please sign in again.");
                return;
            }
            if (!socket.active) setTimeout(() => !this.destroyed && socket.connect(), 3000);
            this.set({ status: this.hasJoined ? "reconnecting" : "connecting" });
            this.emitEvent({ type: "unreachable" });
        });

        socket.on("disconnect", (reason) => {
            if (this.destroyed || this.state.status === "over") return;
            this.closePeers();
            this.screenApproved = false;
            this.media.stopScreen();
            this.set({ status: "reconnecting", participants: {}, streams: {}, links: {}, waiting: [], reactions: [] });
            if (reason === "io server disconnect") socket.connect();
        });

        socket.on("room:admitted", (payload) => this.applyJoin(payload));
        socket.on("room:denied", ({ reason }) =>
            this.finish(
                "denied",
                reason === "host-left"
                    ? "Everyone left before you could be admitted."
                    : "The host didn't let you into this meeting."
            )
        );
        socket.on("room:removed", () => this.finish("removed", "The host removed you from this meeting."));
        socket.on("room:ended", () => this.finish("ended", "The host ended the meeting for everyone."));
        socket.on("room:replaced", () => this.finish("replaced", "You joined this meeting from another tab."));

        socket.on("room:state", (room) => {
            const before = this.state.room?.settings;
            this.set({ room });
            const self = this.self();
            if (!before || !self || self.role !== "participant") return;
            if (before.allowChat !== room.settings.allowChat) {
                this.emitEvent({ type: "info", message: room.settings.allowChat ? "Chat is on" : "The host turned off chat" });
            }
        });

        socket.on("participant:joined", (participant) => {
            this.putParticipant(participant);
            this.emitEvent({ type: "joined", participant });
        });

        socket.on("participant:updated", (participant) => {
            const before = this.state.participants[participant.id];
            this.putParticipant(participant);
            this.announceChange(before, participant);
        });

        socket.on("participant:left", ({ id, name }) => {
            this.removePeer(id);
            this.set(({ participants, streams, links }) => {
                const next = { participants: { ...participants }, streams: { ...streams }, links: { ...links } };
                delete next.participants[id];
                delete next.streams[id];
                delete next.links[id];
                return next;
            });
            this.emitEvent({ type: "left", name });
        });

        socket.on("signal", ({ from, data }) => {
            let peer = this.peers.get(from);
            if (!peer) {
                if (data.description?.type !== "offer") return;
                peer = this.createPeer(from, false);
            } else if (data.description?.type === "offer" && peer.initiator) {
                return;
            }
            peer.handleSignal(data);
        });

        socket.on("chat:message", (message) => {
            if (this.state.messages.some((m) => m.id === message.id)) return;
            this.set(({ messages }) => ({ messages: [...messages, message] }));
            if (message.senderId !== this.state.selfId) this.emitEvent({ type: "message", message });
        });

        socket.on("reaction", ({ id, emoji }) => {
            this.reactionId += 1;
            const reaction = { key: this.reactionId, id, emoji, offset: 10 + Math.random() * 70 };
            this.set(({ reactions }) => ({ reactions: [...reactions.slice(-20), reaction] }));
            const timer = setTimeout(() => {
                this.timers.delete(timer);
                this.set(({ reactions }) => ({ reactions: reactions.filter((r) => r.key !== reaction.key) }));
            }, REACTION_LIFETIME);
            this.timers.add(timer);
        });

        socket.on("waiting:list", (waiting) => {
            const known = new Set(this.state.waiting.map((w) => w.id));
            this.set({ waiting });
            waiting.filter((w) => !known.has(w.id)).forEach((person) => this.emitEvent({ type: "knock", person }));
        });

        socket.on("host:command", ({ type, by }) => {
            if (type === "mute") {
                this.media.setAudio(false);
                this.emitEvent({ type: "info", message: `${by} muted you` });
            } else if (type === "stop-video") {
                this.media.setVideo(false);
                this.emitEvent({ type: "info", message: `${by} turned off your camera` });
            } else if (type === "stop-screen") {
                this.screenApproved = false;
                this.media.stopScreen();
                this.emitEvent({ type: "info", message: `${by} stopped your screen share` });
            } else if (type === "stop-recording") {
                this.emitEvent({ type: "stop-recording" });
            }
        });
    }

    emitEvent(event) {
        if (!this.destroyed) this.onEvent?.(event);
    }

    /** Emit and wait for the server's answer. */
    request(event, payload = {}) {
        return new Promise((resolve) => {
            if (!this.socket?.connected) {
                resolve({ ok: false, message: "You're offline. Reconnecting…" });
                return;
            }
            this.socket.timeout(ACK_TIMEOUT).emit(event, payload, (error, response) => {
                resolve(error ? { ok: false, timedOut: true, message: "The server did not respond" } : response);
            });
        });
    }

    /** Run a command and report failures. */
    async command(event, payload) {
        const response = await this.request(event, payload);
        if (response && !response.ok) this.emitEvent({ type: "error", message: response.message });
        return Boolean(response?.ok);
    }

    mediaFlags() {
        const { audioOn, videoOn, screenTrack } = this.media.getSnapshot();
        return { audio: audioOn, video: videoOn, screen: this.screenApproved && Boolean(screenTrack) };
    }

    outgoingTracks() {
        const { audioTrack, videoTrack, screenTrack } = this.media.getSnapshot();
        return {
            audio: audioTrack,
            video: this.screenApproved && screenTrack ? screenTrack : videoTrack
        };
    }

    async join() {
        if (this.destroyed || this.state.status === "over") return;
        const socket = this.socket;
        this.closePeers();
        const flags = this.mediaFlags();
        const response = await this.request("room:join", {
            code: this.code,
            name: this.name,
            key: this.key,
            media: flags
        });
        if (this.destroyed || !socket.connected || this.state.status === "over") return;

        if (response?.status === "joined") {
            this.applyJoin(response);
        } else if (response?.status === "waiting") {
            this.set({ status: "waiting", room: response.room });
        } else if (response?.timedOut) {
            socket.disconnect().connect();
        } else {
            this.finish(response?.reason || "error", response?.message || "Could not join the meeting.");
        }
    }

    applyJoin(payload) {
        if (this.destroyed) return;
        this.retriedAuth = false;
        this.iceServers = payload.iceServers?.length ? payload.iceServers : this.iceServers;

        const participants = Object.fromEntries(payload.participants.map((p) => [p.id, p]));
        const self = participants[payload.selfId];
        const rejoined = this.hasJoined;
        this.hasJoined = true;

        this.set(({ messages }) => {
            // Keep messages seen before a reconnect even if the room restarted
            const merged = new Map([...messages, ...payload.messages].map((m) => [m.id, m]));
            return {
                status: "joined",
                selfId: payload.selfId,
                room: payload.room,
                participants,
                waiting: payload.waiting,
                messages: [...merged.values()].sort((a, b) => a.at - b.at)
            };
        });

        this.sent = { ...self.media };
        // Only the host's setting mutes; a mic still awaiting permission must not
        if (payload.room.settings.muteOnEntry && self.role === "participant" && this.media.want.audio) {
            this.media.setAudio(false);
            this.emitEvent({ type: "info", message: "You joined muted" });
        }

        Object.keys(participants)
            .filter((id) => id !== payload.selfId)
            .forEach((id) => this.createPeer(id, true));

        this.syncMedia();
        this.emitEvent({ type: rejoined ? "reconnected" : "connected" });
    }

    createPeer(id, initiator) {
        this.removePeer(id);
        const peer = new Peer({
            iceServers: this.iceServers,
            initiator,
            tracks: this.outgoingTracks(),
            sendSignal: (data) => {
                if (this.socket.connected) this.socket.emit("signal", { to: id, data });
            },
            onStream: (stream) => this.set(({ streams }) => ({ streams: { ...streams, [id]: stream } })),
            onState: (link) => this.set(({ links }) => ({ links: { ...links, [id]: link } }))
        });
        this.peers.set(id, peer);
        return peer;
    }

    removePeer(id) {
        this.peers.get(id)?.close();
        this.peers.delete(id);
    }

    closePeers() {
        this.peers.forEach((peer) => peer.close());
        this.peers.clear();
    }

    /** Push local device changes to peers and tell the room. */
    syncMedia() {
        if (this.destroyed) return;
        if (!this.media.getSnapshot().screenTrack) this.screenApproved = false;

        const tracks = this.outgoingTracks();
        this.peers.forEach((peer) => peer.setTracks(tracks));

        if (this.state.status !== "joined" || !this.socket.connected) return;
        const flags = this.mediaFlags();
        if (this.sent && ["audio", "video", "screen"].every((k) => this.sent[k] === flags[k])) return;
        this.sent = flags;
        this.socket.emit("media:state", flags);
    }

    async startScreenShare() {
        const { room, participants } = this.state;
        const self = this.self();
        if (!room?.settings.allowScreenShare && self?.role === "participant") {
            this.emitEvent({ type: "error", message: "The host has turned off screen sharing" });
            return;
        }
        const presenter = Object.values(participants).find((p) => p.media.screen);
        if (presenter) {
            this.emitEvent({ type: "error", message: `${presenter.name} is already presenting` });
            return;
        }

        try {
            if (!(await this.media.startScreen())) return;
        } catch (error) {
            if (error.name !== "NotAllowedError") {
                this.emitEvent({ type: "error", message: "Screen sharing could not start" });
            }
            return;
        }

        // The server decides: someone else may have started while the picker was open
        const response = await this.request("media:state", { screen: true });
        if (!response?.ok || !this.media.getSnapshot().screenTrack) {
            if (response && !response.ok) this.emitEvent({ type: "error", message: response.message });
            this.media.stopScreen();
            this.socket.emit("media:state", { screen: false });
            return;
        }
        this.screenApproved = true;
        this.sent = null;
        this.syncMedia();
    }

    stopScreenShare() {
        this.media.stopScreen();
    }

    self() {
        return this.state.participants[this.state.selfId] || null;
    }

    putParticipant(participant) {
        this.set(({ participants }) => ({ participants: { ...participants, [participant.id]: participant } }));
    }

    announceChange(before, after) {
        if (!before) return;
        const isSelf = after.id === this.state.selfId;

        if (before.role !== after.role) {
            const title = after.role === "host" ? "the host" : after.role === "cohost" ? "a co-host" : "a participant";
            if (isSelf) this.emitEvent({ type: "info", message: `You are now ${title}` });
            else if (after.role === "host") this.emitEvent({ type: "info", message: `${after.name} is now the host` });
            if (isSelf && after.role === "participant") this.set({ waiting: [] });
        }
        if (isSelf) return;
        if (!before.handRaisedAt && after.handRaisedAt) this.emitEvent({ type: "hand", participant: after });
        if (!before.media.screen && after.media.screen) {
            this.emitEvent({ type: "info", message: `${after.name} started presenting` });
        }
        if (before.recording !== after.recording) {
            this.emitEvent({
                type: "info",
                message: after.recording ? `${after.name} started recording` : `${after.name} stopped recording`
            });
        }
    }

    sendMessage(text) {
        return this.request("chat:send", { text });
    }

    raiseHand(raised) {
        if (this.socket.connected) this.socket.emit("hand", { raised });
    }

    react(emoji) {
        if (this.socket.connected) this.socket.emit("reaction", { emoji });
    }

    endForAll() {
        return this.command("host:end");
    }

    /** Terminal state: tear everything down but keep the outcome visible. */
    finish(reason, message) {
        if (this.state.status === "over") return;
        this.set({
            status: "over",
            outcome: { reason, message },
            participants: {},
            streams: {},
            waiting: [],
            reactions: []
        });
        this.closePeers();
        this.media.stopScreen();
        this.socket?.disconnect();
    }

    leave() {
        if (this.socket?.connected) this.socket.emit("room:leave");
        this.finish("left", "You left the meeting.");
    }

    destroy() {
        this.destroyed = true;
        this.unsubscribeMedia?.();
        this.timers.forEach(clearTimeout);
        this.closePeers();
        if (this.socket) {
            this.socket.removeAllListeners();
            this.socket.disconnect();
        }
        this.listeners.clear();
    }
}
