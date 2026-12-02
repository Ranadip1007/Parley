import { useState, useSyncExternalStore } from "react";
import { Link, useLocation } from "react-router-dom";
import MicIcon from "@mui/icons-material/MicRounded";
import MicOffIcon from "@mui/icons-material/MicOffRounded";
import VideocamIcon from "@mui/icons-material/VideocamRounded";
import VideocamOffIcon from "@mui/icons-material/VideocamOffRounded";
import LinkIcon from "@mui/icons-material/LinkRounded";
import GroupIcon from "@mui/icons-material/GroupRounded";
import HourglassIcon from "@mui/icons-material/HourglassEmptyRounded";
import LockIcon from "@mui/icons-material/LockRounded";
import EventBusyIcon from "@mui/icons-material/EventBusyRounded";
import ScheduleIcon from "@mui/icons-material/ScheduleRounded";
import { Avatar, Brand, Button, Field, Spinner } from "../components/ui";
import ThemeToggle from "../components/ThemeToggle";
import useCopyLink from "../hooks/useCopyLink";
import { formatDateTime } from "../utils/meeting";
import DeviceSelects from "./DeviceSelects";
import AudioCheck from "./AudioCheck";
import { VideoView } from "./MediaViews";

export const PreviewStage = ({ media, name }) => {
    const state = useSyncExternalStore(media.subscribe, media.getSnapshot);
    const starting = state.pending.video;
    const errors = [...new Set([state.errors.video, state.errors.audio].filter(Boolean))];

    return (
        <div className="preview">
            <div className="preview-screen">
                {state.videoOn ? (
                    <VideoView track={state.videoTrack} mirrored={state.mirror} />
                ) : (
                    <div className="preview-placeholder">
                        {starting ? <Spinner label="Starting camera" /> : <Avatar name={name} size="xl" />}
                        <p>{starting ? "Starting your camera…" : "Camera is off"}</p>
                    </div>
                )}
                <div className="preview-controls">
                    <button
                        type="button"
                        className={`round-toggle ${state.audioOn ? "" : "is-off"}`}
                        aria-label={state.audioOn ? "Mute microphone" : "Unmute microphone"}
                        aria-pressed={state.audioOn}
                        disabled={state.pending.audio}
                        onClick={() => media.setAudio(!state.audioOn)}
                    >
                        {state.audioOn ? <MicIcon /> : <MicOffIcon />}
                    </button>
                    <button
                        type="button"
                        className={`round-toggle ${state.videoOn ? "" : "is-off"}`}
                        aria-label={state.videoOn ? "Turn camera off" : "Turn camera on"}
                        aria-pressed={state.videoOn}
                        disabled={state.pending.video}
                        onClick={() => media.setVideo(!state.videoOn)}
                    >
                        {state.videoOn ? <VideocamIcon /> : <VideocamOffIcon />}
                    </button>
                </div>
            </div>
            {errors.map((message) => (
                <p key={message} className="notice notice-warning" role="alert">
                    {message}
                </p>
            ))}
        </div>
    );
};

const Fact = ({ icon, children, tone }) => (
    <li className={tone ? `is-${tone}` : ""}>
        {icon}
        <span>{children}</span>
    </li>
);

export default function Lobby({ code, media, preview, name, onNameChange, onJoin, user }) {
    const state = useSyncExternalStore(media.subscribe, media.getSnapshot);
    const copyLink = useCopyLink();
    const location = useLocation();
    const [error, setError] = useState("");
    const info = preview.data;
    const count = info?.participantCount || 0;

    const submit = (event) => {
        event.preventDefault();
        if (!name.trim()) {
            setError("Enter your name to join");
            return;
        }
        onJoin(name.trim());
    };

    return (
        <div className="lobby">
            <header className="lobby-header container">
                <Brand to={user ? "/home" : "/"} />
                <div className="lobby-header-actions">
                    <ThemeToggle />
                    {user ? (
                        <span className="lobby-user">
                            <Avatar name={user.name} size="sm" />
                            <span>{user.name}</span>
                        </span>
                    ) : (
                        <Button variant="ghost" to="/auth" state={{ from: location.pathname }}>
                            Sign in
                        </Button>
                    )}
                </div>
            </header>

            <main className="lobby-main container">
                <section className="lobby-preview" aria-label="Camera preview">
                    <PreviewStage media={media} name={name} />
                    <DeviceSelects media={media} state={state} />
                    <AudioCheck state={state} />
                </section>

                <section className="lobby-card card">
                    <p className="eyebrow">{info?.exists ? "You're joining" : "Meeting room"}</p>
                    <h1>{info?.title || (preview.loading ? "Loading…" : "Ready to join?")}</h1>
                    <button type="button" className="code-chip" onClick={() => copyLink(code)}>
                        <span>{code}</span>
                        <LinkIcon fontSize="small" />
                        <span className="sr-only">Copy invite link</span>
                    </button>

                    <ul className="lobby-facts" aria-live="polite">
                        {info && (
                            <Fact icon={<GroupIcon fontSize="small" />}>
                                {count === 0
                                    ? "No one else is here yet"
                                    : `${count} ${count === 1 ? "person is" : "people are"} in the call`}
                                {info.hostName ? ` · Hosted by ${info.hostName}` : ""}
                            </Fact>
                        )}
                        {info?.scheduledTime && (
                            <Fact icon={<ScheduleIcon fontSize="small" />}>
                                Scheduled for {formatDateTime(info.scheduledTime)}
                            </Fact>
                        )}
                        {info?.settings.waitingRoom && (
                            <Fact icon={<HourglassIcon fontSize="small" />}>
                                Waiting room is on. The host lets people in.
                            </Fact>
                        )}
                        {info?.settings.muteOnEntry && (
                            <Fact icon={<MicOffIcon fontSize="small" />}>Participants join muted</Fact>
                        )}
                        {info?.settings.locked && (
                            <Fact icon={<LockIcon fontSize="small" />} tone="warning">
                                This meeting is locked right now
                            </Fact>
                        )}
                        {info?.endedByHost && (
                            <Fact icon={<EventBusyIcon fontSize="small" />} tone="warning">
                                The host ended this meeting. Only the host can reopen it.
                            </Fact>
                        )}
                        {preview.error && <Fact tone="warning">{preview.error}</Fact>}
                    </ul>

                    <form onSubmit={submit} noValidate>
                        <Field
                            label="Your name"
                            value={name}
                            maxLength={50}
                            autoComplete="name"
                            placeholder="How others will see you"
                            error={error}
                            onChange={(event) => {
                                setError("");
                                onNameChange(event.target.value);
                            }}
                        />
                        <Button type="submit" size="lg" block>
                            {info?.settings.waitingRoom ? "Ask to join" : "Join meeting"}
                        </Button>
                    </form>

                    {!user && (
                        <p className="lobby-hint">
                            Joining as a guest.{" "}
                            <Link to="/auth" state={{ from: location.pathname }}>
                                Sign in
                            </Link>{" "}
                            to host and keep your meeting history.
                        </p>
                    )}
                </section>
            </main>
        </div>
    );
}
