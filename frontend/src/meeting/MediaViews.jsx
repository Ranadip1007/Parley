import { useEffect, useRef } from "react";

/** A silent video element for one track. Sound is played by RemoteAudio. */
export const VideoView = ({ track, mirrored, contain }) => {
    const ref = useRef(null);

    useEffect(() => {
        const element = ref.current;
        element.srcObject = track ? new MediaStream([track]) : null;
        element.play?.()?.catch(() => {});
        return () => {
            element.srcObject = null;
        };
    }, [track]);

    return (
        <video
            ref={ref}
            className={`video${mirrored ? " is-mirrored" : ""}${contain ? " is-contain" : ""}`}
            autoPlay
            playsInline
            muted
        />
    );
};

/**
 * Plays one participant's sound. Kept outside the tiles so layout changes never interrupt it.
 * It recovers on its own: playback restarts when the track starts carrying sound, after any
 * click or key press if the browser paused it, and the system speaker is used if the chosen
 * one has gone (unplugged headphones, a renamed device).
 */
export const RemoteAudio = ({ track, speakerId, onBlocked, retry }) => {
    const ref = useRef(null);

    useEffect(() => {
        const element = ref.current;
        element.srcObject = track ? new MediaStream([track]) : null;
        return () => {
            element.srcObject = null;
        };
    }, [track]);

    useEffect(() => {
        if (!track) return undefined;
        const element = ref.current;
        const play = () => {
            if (!element.paused || !element.srcObject) return;
            element.play?.()?.catch((error) => error.name === "NotAllowedError" && onBlocked());
        };
        play();
        // Remote tracks start "muted" until packets arrive; make sure playback is running then
        track.addEventListener("unmute", play);
        document.addEventListener("pointerdown", play);
        document.addEventListener("keydown", play);
        return () => {
            track.removeEventListener("unmute", play);
            document.removeEventListener("pointerdown", play);
            document.removeEventListener("keydown", play);
        };
    }, [track, retry, onBlocked]);

    useEffect(() => {
        const element = ref.current;
        if (typeof element.setSinkId !== "function") return;
        element.setSinkId(speakerId || "").catch(() => element.setSinkId("").catch(() => {}));
    }, [speakerId]);

    return <audio ref={ref} autoPlay />;
};
