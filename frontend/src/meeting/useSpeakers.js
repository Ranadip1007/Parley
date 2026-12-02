/** Detect who is talking by measuring each audio track's volume. */
import { useEffect, useRef, useState } from "react";

const INTERVAL = 200;
const THRESHOLD = 0.035;
const HOLD = 900;

/**
 * @param sources [{ id, track }]
 * @returns { speaking: Set of ids, active: id of the most recent main speaker }
 */
export default function useSpeakers(sources) {
    const [result, setResult] = useState({ speaking: new Set(), active: null });
    const contextRef = useRef(null);
    const nodesRef = useRef(new Map());

    const signature = sources.map((s) => `${s.id}:${s.track?.id || ""}`).join("|");

    useEffect(() => {
        const AudioContext = window.AudioContext || window.webkitAudioContext;
        if (!AudioContext) return;
        if (!contextRef.current) contextRef.current = new AudioContext();
        const context = contextRef.current;
        const nodes = nodesRef.current;

        const wanted = new Map(sources.filter((s) => s.track).map((s) => [s.id, s.track]));

        for (const [id, node] of nodes) {
            if (wanted.get(id) !== node.track) {
                node.source.disconnect();
                nodes.delete(id);
            }
        }
        for (const [id, track] of wanted) {
            if (nodes.has(id)) continue;
            const source = context.createMediaStreamSource(new MediaStream([track]));
            const analyser = context.createAnalyser();
            analyser.fftSize = 512;
            source.connect(analyser);
            nodes.set(id, { track, source, analyser, data: new Uint8Array(analyser.fftSize), heard: 0 });
        }
        // `signature` captures every change in sources
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [signature]);

    useEffect(() => {
        const nodes = nodesRef.current;
        const resume = () => contextRef.current?.state === "suspended" && contextRef.current.resume().catch(() => {});
        document.addEventListener("pointerdown", resume);

        const timer = setInterval(() => {
            resume();
            const now = Date.now();
            const speaking = new Set();
            let loudest = null;
            let peak = THRESHOLD;

            for (const [id, node] of nodes) {
                node.analyser.getByteTimeDomainData(node.data);
                let sum = 0;
                for (const value of node.data) sum += ((value - 128) / 128) ** 2;
                const level = Math.sqrt(sum / node.data.length);
                if (level > THRESHOLD && node.track.enabled) node.heard = now;
                if (now - node.heard < HOLD) speaking.add(id);
                if (level > peak && node.track.enabled) {
                    peak = level;
                    loudest = id;
                }
            }

            setResult((previous) => {
                const previousStillTalking = previous.active && speaking.has(previous.active);
                const active = previousStillTalking ? previous.active : loudest || previous.active;
                const same =
                    active === previous.active &&
                    speaking.size === previous.speaking.size &&
                    [...speaking].every((id) => previous.speaking.has(id));
                return same ? previous : { speaking, active };
            });
        }, INTERVAL);

        return () => {
            clearInterval(timer);
            document.removeEventListener("pointerdown", resume);
            nodes.forEach((node) => node.source.disconnect());
            nodes.clear();
            contextRef.current?.close().catch(() => {});
            contextRef.current = null;
        };
    }, []);

    return result;
}
