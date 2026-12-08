/**
 * Records the meeting in the browser: every tile is drawn onto a canvas,
 * all audio is mixed, and the result is saved to the recorder's device.
 * Nothing is uploaded.
 */
import { initials, toneFor } from "../utils/meeting";

const WIDTH = 1280;
const HEIGHT = 720;
const FPS = 24;
const GAP = 12;
const TONES = ["#c9c4ff", "#ffc9bf", "#b5e8d8", "#ffe0a3", "#bcdcff", "#f2c4ec"];
const MIME_TYPES = [
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
    "video/mp4"
];

export const canRecord = () =>
    typeof window.MediaRecorder !== "undefined" &&
    typeof HTMLCanvasElement.prototype.captureStream === "function";

/** A timer in a worker keeps frames coming while the tab is in the background. */
const createTicker = (onTick) => {
    try {
        const source = `setInterval(() => postMessage(0), ${Math.round(1000 / FPS)})`;
        const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
        const worker = new Worker(url);
        worker.onmessage = onTick;
        return () => {
            worker.terminate();
            URL.revokeObjectURL(url);
        };
    } catch {
        const timer = setInterval(onTick, Math.round(1000 / FPS));
        return () => clearInterval(timer);
    }
};

const roundedRect = (ctx, x, y, w, h, r) => {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
};

export default class Recorder {
    constructor() {
        this.tiles = [];
        this.videos = new Map();
        this.audio = new Map();
        this.chunks = [];
    }

    start(scene) {
        this.canvas = Object.assign(document.createElement("canvas"), { width: WIDTH, height: HEIGHT });
        this.ctx = this.canvas.getContext("2d");
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        this.audioContext = new AudioContext();
        this.audioContext.resume().catch(() => {});
        this.destination = this.audioContext.createMediaStreamDestination();

        this.update(scene);
        this.draw();

        const stream = new MediaStream([
            ...this.canvas.captureStream(FPS).getVideoTracks(),
            ...this.destination.stream.getAudioTracks()
        ]);
        const mimeType = MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));

        try {
            this.recorder = new MediaRecorder(stream, {
                ...(mimeType ? { mimeType } : {}),
                videoBitsPerSecond: 2500000
            });
            this.recorder.ondataavailable = (event) => event.data.size && this.chunks.push(event.data);
            this.recorder.start(1000);
        } catch (error) {
            this.dispose();
            throw error;
        }
        this.stopTicker = createTicker(() => this.draw());
    }

    /** @param scene { tiles: [{id, name, track, screen, mirrored}], audioTracks: [track] } */
    update({ tiles, audioTracks }) {
        this.tiles = tiles;

        const live = new Set();
        for (const tile of tiles) {
            if (!tile.track) continue;
            live.add(tile.id);
            const existing = this.videos.get(tile.id);
            if (existing?.track === tile.track) continue;
            const element = Object.assign(document.createElement("video"), { muted: true, playsInline: true });
            element.srcObject = new MediaStream([tile.track]);
            element.play().catch(() => {});
            this.videos.set(tile.id, { element, track: tile.track });
        }
        for (const [id, video] of this.videos) {
            if (!live.has(id)) {
                video.element.srcObject = null;
                this.videos.delete(id);
            }
        }

        if (!this.audioContext) return;
        const wanted = new Set(audioTracks.filter(Boolean));
        for (const [track, source] of this.audio) {
            if (!wanted.has(track)) {
                source.disconnect();
                this.audio.delete(track);
            }
        }
        for (const track of wanted) {
            if (this.audio.has(track)) continue;
            const source = this.audioContext.createMediaStreamSource(new MediaStream([track]));
            source.connect(this.destination);
            this.audio.set(track, source);
        }
    }

    draw() {
        const { ctx } = this;
        ctx.fillStyle = "#eef0f8";
        ctx.fillRect(0, 0, WIDTH, HEIGHT);

        const presenter = this.tiles.find((tile) => tile.screen);
        if (presenter) {
            const others = this.tiles.filter((tile) => tile !== presenter).slice(0, 4);
            const side = others.length ? 240 : 0;
            this.drawTile(presenter, GAP, GAP, WIDTH - side - GAP * (side ? 3 : 2), HEIGHT - GAP * 2);
            const h = (HEIGHT - GAP * 5) / 4;
            others.forEach((tile, i) => this.drawTile(tile, WIDTH - side - GAP, GAP + i * (h + GAP), side, h));
            return;
        }

        const count = Math.max(1, this.tiles.length);
        const columns = Math.ceil(Math.sqrt(count));
        const rows = Math.ceil(count / columns);
        const w = (WIDTH - GAP * (columns + 1)) / columns;
        const h = (HEIGHT - GAP * (rows + 1)) / rows;
        this.tiles.forEach((tile, i) => {
            this.drawTile(tile, GAP + (i % columns) * (w + GAP), GAP + Math.floor(i / columns) * (h + GAP), w, h);
        });
    }

    drawTile(tile, x, y, w, h) {
        const { ctx } = this;
        const video = tile.track && this.videos.get(tile.id)?.element;

        ctx.save();
        roundedRect(ctx, x, y, w, h, 14);
        ctx.clip();
        ctx.fillStyle = tile.screen ? "#ffffff" : "#dfe2f2";
        ctx.fillRect(x, y, w, h);

        if (video && video.videoWidth) {
            const fit = tile.screen ? Math.min : Math.max;
            const scale = fit(w / video.videoWidth, h / video.videoHeight);
            const dw = video.videoWidth * scale;
            const dh = video.videoHeight * scale;
            if (tile.mirrored) {
                ctx.translate(x * 2 + w, 0);
                ctx.scale(-1, 1);
            }
            ctx.drawImage(video, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
        } else {
            const radius = Math.min(w, h) * 0.2;
            ctx.fillStyle = TONES[toneFor(tile.name)];
            ctx.beginPath();
            ctx.arc(x + w / 2, y + h / 2, radius, 0, Math.PI * 2);
            ctx.fill();
            ctx.fillStyle = "#171a2f";
            ctx.font = `600 ${Math.round(radius * 0.8)}px sans-serif`;
            ctx.textAlign = "center";
            ctx.textBaseline = "middle";
            ctx.fillText(initials(tile.name), x + w / 2, y + h / 2);
        }
        ctx.restore();

        ctx.font = "600 18px sans-serif";
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        const labelWidth = Math.min(ctx.measureText(tile.name).width + 24, w - 20);
        ctx.fillStyle = "rgba(255,255,255,0.9)";
        roundedRect(ctx, x + 10, y + h - 44, labelWidth, 34, 10);
        ctx.fill();
        ctx.fillStyle = "#171a2f";
        ctx.fillText(tile.name, x + 22, y + h - 27, labelWidth - 24);
    }

    /** Stop and resolve with the finished file (or null if nothing was captured). */
    stop() {
        return new Promise((resolve) => {
            const finish = () => {
                const blob = this.chunks.length ? new Blob(this.chunks, { type: this.recorder.mimeType }) : null;
                this.dispose();
                resolve(blob);
            };
            if (!this.recorder || this.recorder.state === "inactive") {
                finish();
                return;
            }
            this.recorder.onstop = finish;
            this.recorder.stop();
        });
    }

    dispose() {
        this.stopTicker?.();
        this.videos.forEach((video) => {
            video.element.srcObject = null;
        });
        this.videos.clear();
        this.audio.forEach((source) => source.disconnect());
        this.audio.clear();
        this.audioContext?.close().catch(() => {});
        this.audioContext = null;
        this.chunks = [];
    }
}
