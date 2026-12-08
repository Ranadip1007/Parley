import { useCallback, useEffect, useRef, useState } from "react";
import { useToast } from "../contexts/ToastContext";
import { downloadBlob } from "../utils/meeting";
import Recorder from "./Recorder";

/** Local recording of the meeting, announced to everyone in the room. */
export default function useRecording({ client, code, selfId, allowed, scene }) {
    const toast = useToast();
    const recorderRef = useRef(null);
    const startingRef = useRef(false);
    const [startedAt, setStartedAt] = useState(null);

    const stop = useCallback(async () => {
        const recorder = recorderRef.current;
        if (!recorder) return;
        recorderRef.current = null;
        setStartedAt(null);
        client.request("recording", { active: false });
        const blob = await recorder.stop();
        if (!blob) return;
        const extension = blob.type.includes("mp4") ? "mp4" : "webm";
        const stamp = new Date().toISOString().slice(0, 16).replace(/[:T]/g, "-");
        downloadBlob(blob, `Parley-${code}-${stamp}.${extension}`);
        toast("Recording saved to your downloads", "success");
    }, [client, code, toast]);

    const start = useCallback(async () => {
        if (recorderRef.current || startingRef.current) return;
        startingRef.current = true;
        try {
            if (!(await client.command("recording", { active: true }))) return;
            const recorder = new Recorder();
            recorder.start(scene);
            recorderRef.current = recorder;
            setStartedAt(Date.now());
            toast("Recording started. Everyone can see that you're recording.", "info");
        } catch (error) {
            console.warn("Recording failed to start:", error);
            client.request("recording", { active: false });
            toast("This browser couldn't start a recording", "error");
        } finally {
            startingRef.current = false;
        }
    }, [client, scene, toast]);

    // Keep the picture and audio mix in step with the meeting
    useEffect(() => {
        recorderRef.current?.update(scene);
    }, [scene]);

    // Losing host rights ends the recording
    useEffect(() => {
        if (!allowed) stop();
    }, [allowed, stop]);

    // After a reconnect the room needs to hear that we're still recording
    useEffect(() => {
        if (recorderRef.current && selfId) client.request("recording", { active: true });
    }, [client, selfId]);

    // Leaving the meeting saves whatever was captured
    useEffect(() => () => void stop(), [stop]);

    return { isRecording: Boolean(startedAt), start, stop };
}
