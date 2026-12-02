/**
 * Owns the local camera, microphone and screen capture.
 * Turning the camera off stops the device (so its light goes out);
 * muting keeps the microphone open for instant unmute.
 */
import { Store } from "./store";

const PREFERENCE_KEY = "parley-devices";

const BASE_CONSTRAINTS = {
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 }, facingMode: "user" }
};

const DEVICE_KIND = { audio: "audioinput", video: "videoinput" };
const LABEL = { audio: "Microphone", video: "Camera" };

export const describeMediaError = (error, kind) => {
    const device = LABEL[kind];
    switch (error?.name) {
        case "NotAllowedError":
        case "SecurityError":
            return `${device} access is blocked. Allow it from your browser's address bar, then try again.`;
        case "NotFoundError":
        case "OverconstrainedError":
            return `No ${device.toLowerCase()} was found.`;
        case "NotReadableError":
        case "AbortError":
            return `${device} is being used by another app or browser. Turn it off there, then try again.`;
        default:
            return `Could not start the ${device.toLowerCase()}.`;
    }
};

const loadPreferences = () => {
    try {
        return JSON.parse(window.localStorage.getItem(PREFERENCE_KEY)) || {};
    } catch {
        return {};
    }
};

const savePreferences = (preferences) => {
    try {
        window.localStorage.setItem(PREFERENCE_KEY, JSON.stringify(preferences));
    } catch {
        /* preference only */
    }
};

export default class MediaController extends Store {
    constructor() {
        const preferences = loadPreferences();
        super({
            audioOn: false,
            videoOn: false,
            audioTrack: null,
            videoTrack: null,
            screenTrack: null,
            pending: { audio: false, video: false },
            errors: { audio: null, video: null },
            devices: { audioinput: [], videoinput: [], audiooutput: [] },
            selected: {
                audioinput: preferences.audioinput || "",
                videoinput: preferences.videoinput || "",
                audiooutput: preferences.audiooutput || ""
            },
            mirror: preferences.mirror !== false
        });
        this.want = { audio: false, video: false };
        this.requests = {};
        this.destroyed = false;
        this.supported = Boolean(navigator.mediaDevices?.getUserMedia);
        this.canShareScreen = Boolean(navigator.mediaDevices?.getDisplayMedia);
    }

    /** Turn on the requested devices, asking for permission once when possible. */
    async start({ audio = true, video = true } = {}) {
        if (!this.supported) {
            const message = "Camera and microphone need a secure connection (https or localhost).";
            this.set({ errors: { audio: message, video: message } });
            return;
        }

        navigator.mediaDevices.addEventListener?.("devicechange", this.refreshDevices);
        this.want = { audio, video };

        if (audio && video) {
            this.set({ pending: { audio: true, video: true } });
            const combined = navigator.mediaDevices.getUserMedia({
                audio: this.constraintsFor("audio"),
                video: this.constraintsFor("video")
            });
            // Register as in flight so toggles during the prompt don't open a second one
            const settled = combined.then(
                (stream) => {
                    this.adopt("audio", stream.getAudioTracks()[0]);
                    this.adopt("video", stream.getVideoTracks()[0]);
                    return true;
                },
                () => false
            );
            this.requests.audio = settled;
            this.requests.video = settled;
            const ok = await settled;
            delete this.requests.audio;
            delete this.requests.video;
            if (this.destroyed) return;
            // One device failing should not take the other down: retry each alone
            if (!ok) await Promise.all([this.acquire("audio"), this.acquire("video")]);
        } else {
            await Promise.all([audio && this.acquire("audio"), video && this.acquire("video")].filter(Boolean));
        }
        await this.refreshDevices();
    }

    constraintsFor(kind, deviceId = this.state.selected[DEVICE_KIND[kind]], exact = false) {
        const constraints = { ...BASE_CONSTRAINTS[kind] };
        if (deviceId) {
            constraints.deviceId = exact ? { exact: deviceId } : { ideal: deviceId };
            delete constraints.facingMode;
        }
        return constraints;
    }

    adopt(kind, track) {
        if (!track) return;
        if (this.destroyed) {
            track.stop();
            return;
        }

        const previous = this.state[`${kind}Track`];
        if (previous && previous !== track) {
            previous.onended = null;
            previous.stop();
        }

        const wanted = this.want[kind];
        if (kind === "video" && !wanted) {
            track.stop();
            track = null;
        } else {
            track.enabled = wanted;
            track.onended = () => this.handleLost(kind, track);
        }

        const deviceId = track?.getSettings?.().deviceId;
        this.set((state) => ({
            [`${kind}Track`]: track,
            [`${kind}On`]: Boolean(track) && wanted,
            pending: { ...state.pending, [kind]: false },
            errors: { ...state.errors, [kind]: null },
            selected: deviceId ? { ...state.selected, [DEVICE_KIND[kind]]: deviceId } : state.selected
        }));
    }

    acquire(kind, deviceId, exact = false) {
        if (!this.supported || this.destroyed) return Promise.resolve(false);
        if (this.requests[kind] && !exact) return this.requests[kind];

        this.set((state) => ({
            pending: { ...state.pending, [kind]: true },
            errors: { ...state.errors, [kind]: null }
        }));

        const request = navigator.mediaDevices
            .getUserMedia({ [kind]: this.constraintsFor(kind, deviceId, exact) })
            .then((stream) => {
                this.adopt(kind, stream.getTracks()[0]);
                return true;
            })
            .catch((error) => {
                if (this.destroyed) return false;
                const keepsCurrent = Boolean(this.state[`${kind}Track`]);
                if (!keepsCurrent) this.want[kind] = false;
                this.set((state) => ({
                    pending: { ...state.pending, [kind]: false },
                    errors: { ...state.errors, [kind]: describeMediaError(error, kind) },
                    [`${kind}On`]: keepsCurrent && state[`${kind}On`]
                }));
                return false;
            })
            .finally(() => {
                if (this.requests[kind] === request) delete this.requests[kind];
            });

        this.requests[kind] = request;
        return request;
    }

    handleLost(kind, track) {
        if (this.state[`${kind}Track`] !== track) return;
        this.want[kind] = false;
        this.set((state) => ({
            [`${kind}Track`]: null,
            [`${kind}On`]: false,
            errors: { ...state.errors, [kind]: `${LABEL[kind]} was disconnected.` }
        }));
        this.refreshDevices();
    }

    async setAudio(on) {
        this.want.audio = on;
        const track = this.state.audioTrack;
        if (track) {
            track.enabled = on;
            this.set({ audioOn: on });
            return true;
        }
        if (!on) {
            this.set({ audioOn: false });
            return true;
        }
        const ok = await this.acquire("audio");
        if (ok) await this.refreshDevices();
        return ok;
    }

    async setVideo(on) {
        this.want.video = on;
        const track = this.state.videoTrack;
        if (!on) {
            if (track) {
                track.onended = null;
                track.stop();
            }
            this.set({ videoTrack: null, videoOn: false });
            return true;
        }
        if (track) return true;
        const ok = await this.acquire("video");
        if (ok) await this.refreshDevices();
        return ok;
    }

    async selectDevice(kind, deviceId) {
        const previous = this.state.selected[kind];
        const choose = (id) => {
            this.set((state) => ({ selected: { ...state.selected, [kind]: id } }));
            savePreferences({ ...loadPreferences(), [kind]: id });
        };
        choose(deviceId);

        const media = kind === "audioinput" ? "audio" : kind === "videoinput" ? "video" : null;
        if (!media) return;

        if (media === "video") {
            if (!this.want.video) return; // applied next time the camera starts
            const current = this.state.videoTrack;
            if (current) {
                // Many phones cannot open a second camera while the first is running
                current.onended = null;
                current.stop();
                this.set({ videoTrack: null, videoOn: false });
            }
        }

        if (await this.acquire(media, deviceId, true)) return;

        // The new device failed: go back to the one that was working
        const message = this.state.errors[media];
        choose(previous);
        if (media === "video" && !this.destroyed) {
            this.want.video = true;
            await this.acquire("video");
        }
        this.set((state) => ({ errors: { ...state.errors, [media]: message } }));
    }

    setMirror(mirror) {
        this.set({ mirror });
        savePreferences({ ...loadPreferences(), mirror });
    }

    refreshDevices = async () => {
        if (!navigator.mediaDevices?.enumerateDevices || this.destroyed) return;
        try {
            const list = await navigator.mediaDevices.enumerateDevices();
            if (this.destroyed) return;
            const devices = { audioinput: [], videoinput: [], audiooutput: [] };
            for (const device of list) {
                if (device.deviceId && devices[device.kind]) {
                    devices[device.kind].push({
                        id: device.deviceId,
                        label: device.label || `Device ${devices[device.kind].length + 1}`
                    });
                }
            }
            // Forget a saved speaker that no longer exists, so sound goes to the system default
            const speaker = this.state.selected.audiooutput;
            if (speaker && devices.audiooutput.length && !devices.audiooutput.some((d) => d.id === speaker)) {
                this.set((state) => ({ devices, selected: { ...state.selected, audiooutput: "" } }));
                savePreferences({ ...loadPreferences(), audiooutput: "" });
                return;
            }
            this.set({ devices });
        } catch {
            /* the picker simply stays empty */
        }
    };

    /** Prompt for a screen or window. Resolves false if the user cancels. */
    async startScreen() {
        if (!this.canShareScreen || this.state.screenTrack) return false;
        const stream = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: 15, max: 30 } },
            audio: false
        });
        const track = stream.getVideoTracks()[0];
        if (this.destroyed) {
            track.stop();
            return false;
        }
        if ("contentHint" in track) track.contentHint = "detail";
        track.onended = () => this.stopScreen(); // browser's own "Stop sharing" button
        this.set({ screenTrack: track });
        return true;
    }

    stopScreen() {
        const track = this.state.screenTrack;
        if (!track) return;
        track.onended = null;
        track.stop();
        this.set({ screenTrack: null });
    }

    destroy() {
        this.destroyed = true;
        navigator.mediaDevices?.removeEventListener?.("devicechange", this.refreshDevices);
        for (const track of [this.state.audioTrack, this.state.videoTrack, this.state.screenTrack]) {
            if (track) {
                track.onended = null;
                track.stop();
            }
        }
        this.listeners.clear();
    }
}
