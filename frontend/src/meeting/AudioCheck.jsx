/**
 * Self-check for sound: a live microphone level meter and a "Test speaker" chime
 * played through the selected output, so people can tell which side is silent.
 */
import { useEffect, useRef, useState } from "react";
import VolumeIcon from "@mui/icons-material/VolumeUpRounded";
import MicIcon from "@mui/icons-material/MicRounded";
import MicOffIcon from "@mui/icons-material/MicOffRounded";
import { Button } from "../components/ui";

const AudioContextClass = () => window.AudioContext || window.webkitAudioContext;

/** Bar that follows the microphone volume. Updates the DOM directly, without re-rendering. */
const MicMeter = ({ track, on }) => {
    const barRef = useRef(null);
    const [heard, setHeard] = useState(false);

    useEffect(() => {
        const Context = AudioContextClass();
        if (!track || !on || !Context) return undefined;
        const context = new Context();
        const source = context.createMediaStreamSource(new MediaStream([track]));
        const analyser = context.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        let frame;

        const tick = () => {
            analyser.getByteTimeDomainData(data);
            let sum = 0;
            for (const value of data) sum += ((value - 128) / 128) ** 2;
            const level = Math.min(1, Math.sqrt(sum / data.length) * 6);
            if (barRef.current) barRef.current.style.transform = `scaleX(${level})`;
            if (level > 0.15) setHeard(true);
            frame = requestAnimationFrame(tick);
        };
        // A context created before a click can start suspended: resume on the first interaction
        const resume = () => context.state === "suspended" && context.resume().catch(() => {});
        resume();
        document.addEventListener("pointerdown", resume);
        document.addEventListener("keydown", resume);
        tick();

        return () => {
            document.removeEventListener("pointerdown", resume);
            document.removeEventListener("keydown", resume);
            cancelAnimationFrame(frame);
            source.disconnect();
            context.close().catch(() => {});
        };
    }, [track, on]);

    let status = "Say something to test your microphone";
    if (!track) status = "No microphone available";
    else if (!on) status = "Your microphone is muted";
    else if (heard) status = "Your microphone is working";

    return (
        <div className={`mic-meter ${on && track ? "" : "is-off"}`}>
            {on && track ? <MicIcon fontSize="small" /> : <MicOffIcon fontSize="small" />}
            <div className="mic-meter-body">
                <span className="mic-meter-label">{status}</span>
                <span className="mic-meter-track" aria-hidden="true">
                    <span ref={barRef} className="mic-meter-bar" />
                </span>
            </div>
        </div>
    );
};

/** Plays a short two-note chime through the chosen speaker. */
const playChime = async (speakerId) => {
    const Context = AudioContextClass();
    if (!Context) throw new Error("Audio is not supported in this browser");
    const context = new Context();
    await context.resume();

    const output = context.createGain();
    output.gain.value = 0.25;
    const element = new Audio();
    const routeToSpeaker = speakerId && typeof element.setSinkId === "function";

    if (routeToSpeaker) {
        // Send the tone through an <audio> element so it uses the selected output device
        const destination = context.createMediaStreamDestination();
        output.connect(destination);
        element.srcObject = destination.stream;
        await element.setSinkId(speakerId).catch(() => {});
        await element.play();
    } else {
        output.connect(context.destination);
    }

    const start = context.currentTime + 0.05;
    [660, 880].forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const envelope = context.createGain();
        const at = start + index * 0.22;
        oscillator.frequency.value = frequency;
        envelope.gain.setValueAtTime(0, at);
        envelope.gain.linearRampToValueAtTime(1, at + 0.02);
        envelope.gain.exponentialRampToValueAtTime(0.001, at + 0.5);
        oscillator.connect(envelope).connect(output);
        oscillator.start(at);
        oscillator.stop(at + 0.55);
    });

    setTimeout(() => {
        element.pause();
        element.srcObject = null;
        context.close().catch(() => {});
    }, 1200);
};

export default function AudioCheck({ state }) {
    const [testing, setTesting] = useState(false);
    const [problem, setProblem] = useState("");

    const test = async () => {
        setProblem("");
        setTesting(true);
        try {
            await playChime(state.selected.audiooutput);
        } catch {
            setProblem("Couldn't play the test sound. Check that this tab isn't muted.");
        }
        setTimeout(() => setTesting(false), 1200);
    };

    return (
        <div className="audio-check">
            <MicMeter track={state.audioTrack} on={state.audioOn} />
            <Button variant="secondary" size="sm" icon={<VolumeIcon />} onClick={test} disabled={testing}>
                {testing ? "Playing…" : "Test speaker"}
            </Button>
            {problem && <p className="audio-check-problem">{problem}</p>}
        </div>
    );
}
