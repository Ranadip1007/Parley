import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import CloseIcon from "@mui/icons-material/CloseRounded";
import LinkIcon from "@mui/icons-material/LinkRounded";
import GroupIcon from "@mui/icons-material/GroupRounded";
import VolumeIcon from "@mui/icons-material/VolumeUpRounded";
import LockIcon from "@mui/icons-material/LockRounded";
import { BrandMark, Button, IconButton, Spinner, Switch } from "../components/ui";
import Modal, { ConfirmDialog } from "../components/Modal";
import { useToast } from "../contexts/ToastContext";
import useCopyLink from "../hooks/useCopyLink";
import { formatClock } from "../utils/meeting";
import ChatPanel from "./ChatPanel";
import PeoplePanel from "./PeoplePanel";
import ControlBar from "./ControlBar";
import Stage from "./Stage";
import DeviceSelects from "./DeviceSelects";
import { RemoteAudio } from "./MediaViews";
import AudioCheck from "./AudioCheck";
import useSpeakers from "./useSpeakers";
import useRecording from "./useRecording";
import { canRecord } from "./Recorder";

const SHORTCUTS = [
    ["M", "Mute or unmute"],
    ["V", "Start or stop camera"],
    ["H", "Raise or lower hand"],
    ["C", "Open chat"],
    ["P", "Open people"],
    ["Esc", "Close the side panel"]
];

const Timer = ({ elapsed }) => {
    // Measured from when this state arrived, so client clocks don't matter
    const start = useMemo(() => Date.now() - elapsed, [elapsed]);
    const [now, setNow] = useState(Date.now);

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), 1000);
        return () => clearInterval(timer);
    }, []);

    return <span className="meet-timer">{formatClock((now - start) / 1000)}</span>;
};

/** Stop the screen dimming during a call. */
const useWakeLock = () => {
    useEffect(() => {
        let lock = null;
        let released = false;
        const request = async () => {
            if (document.visibilityState !== "visible") return;
            try {
                lock = await navigator.wakeLock?.request("screen");
                if (released) lock?.release();
            } catch {
                /* not essential */
            }
        };
        request();
        document.addEventListener("visibilitychange", request);
        return () => {
            released = true;
            document.removeEventListener("visibilitychange", request);
            lock?.release().catch(() => {});
        };
    }, []);
};

export default function CallScreen({ code, client, media, name }) {
    const state = useSyncExternalStore(client.subscribe, client.getSnapshot);
    const mediaState = useSyncExternalStore(media.subscribe, media.getSnapshot);
    const toast = useToast();
    const copyLink = useCopyLink();

    const [panel, setPanel] = useState(null);
    const [layout, setLayout] = useState("grid");
    const [pinnedId, setPinnedId] = useState(null);
    const [dialog, setDialog] = useState(null);
    const [draft, setDraft] = useState("");
    const [lastReadAt, setLastReadAt] = useState(0);
    const [audioBlocked, setAudioBlocked] = useState(false);
    const [audioRetry, setAudioRetry] = useState(0);
    const [isFullscreen, setFullscreen] = useState(Boolean(document.fullscreenElement));
    const [lastRemoteSpeaker, setLastRemoteSpeaker] = useState(null);

    const { participants, streams, links, messages, selfId, room, waiting, reactions } = state;
    const connected = state.status === "joined";

    const self = participants[selfId] || {
        id: "self",
        name,
        role: "participant",
        handRaisedAt: null,
        recording: false,
        media: { audio: mediaState.audioOn, video: mediaState.videoOn, screen: false }
    };
    const selfTileId = self.id;

    useWakeLock();

    const tiles = useMemo(() => {
        const mine = {
            id: selfTileId,
            name: self.name,
            isSelf: true,
            media: {
                audio: mediaState.audioOn,
                video: mediaState.videoOn,
                screen: Boolean(self.media.screen && mediaState.screenTrack)
            },
            track: mediaState.videoTrack,
            audioTrack: mediaState.audioTrack,
            mirrored: mediaState.mirror,
            handRaisedAt: self.handRaisedAt
        };
        const others = Object.values(participants)
            .filter((p) => p.id !== selfId)
            .sort((a, b) => a.joinedAt - b.joinedAt)
            .map((p) => ({
                id: p.id,
                name: p.name,
                isSelf: false,
                media: p.media,
                track: streams[p.id]?.getVideoTracks()[0] || null,
                audioTrack: streams[p.id]?.getAudioTracks()[0] || null,
                handRaisedAt: p.handRaisedAt,
                link: links[p.id]
            }));
        return [mine, ...others];
    }, [participants, streams, links, selfId, selfTileId, self.name, self.handRaisedAt, self.media.screen, mediaState]);

    const speakers = useSpeakers(tiles.map((t) => ({ id: t.id, track: t.audioTrack })));

    useEffect(() => {
        if (speakers.active && speakers.active !== selfTileId) setLastRemoteSpeaker(speakers.active);
    }, [speakers.active, selfTileId]);

    const presenter = tiles.find((t) => t.media.screen);
    const exists = (id) => tiles.some((t) => t.id === id);
    let spotlightId = null;
    if (pinnedId && exists(pinnedId)) spotlightId = pinnedId;
    else if (presenter) spotlightId = presenter.id;
    else if (layout === "speaker" && tiles.length > 1) {
        spotlightId = exists(lastRemoteSpeaker) ? lastRemoteSpeaker : tiles[1].id;
    }

    const recordingScene = useMemo(
        () => ({
            tiles: tiles.map((t) => ({
                id: t.id,
                name: t.name,
                track: t.media.video || t.media.screen ? (t.isSelf && t.media.screen ? mediaState.screenTrack : t.track) : null,
                screen: t.media.screen,
                mirrored: false
            })),
            audioTracks: tiles.map((t) => t.audioTrack)
        }),
        [tiles, mediaState.screenTrack]
    );

    const moderator = self.role === "host" || self.role === "cohost";
    const recording = useRecording({
        client,
        code,
        selfId,
        allowed: !participants[selfId] || moderator,
        scene: recordingScene
    });
    const recorders = Object.values(participants).filter((p) => p.recording);

    // Unread chat and message previews
    const unread = panel === "chat" ? 0 : messages.filter((m) => m.at > lastReadAt && m.senderId !== selfId).length;
    const latest = messages[messages.length - 1];

    useEffect(() => {
        if (panel === "chat" && latest) setLastReadAt(latest.at);
    }, [panel, latest]);

    const announcedRef = useRef(latest?.id);
    useEffect(() => {
        if (!latest || latest.id === announcedRef.current) return;
        announcedRef.current = latest.id;
        if (panel === "chat" || latest.senderId === selfId) return;
        const preview = latest.text.length > 90 ? `${latest.text.slice(0, 90)}…` : latest.text;
        toast(`${latest.sender}: ${preview}`, "info", {
            id: "chat-preview",
            action: { label: "Reply", onClick: () => setPanel("chat") }
        });
    }, [latest, panel, selfId, toast]);

    // Surface device problems that happen during the call
    const { audio: audioError, video: videoError } = mediaState.errors;
    useEffect(() => {
        if (audioError) toast(audioError, "error");
    }, [audioError, toast]);
    useEffect(() => {
        if (videoError) toast(videoError, "error");
    }, [videoError, toast]);

    useEffect(() => {
        const warn = (event) => {
            event.preventDefault();
            event.returnValue = "";
        };
        window.addEventListener("beforeunload", warn);
        return () => window.removeEventListener("beforeunload", warn);
    }, []);

    useEffect(() => {
        const sync = () => setFullscreen(Boolean(document.fullscreenElement));
        document.addEventListener("fullscreenchange", sync);
        return () => {
            document.removeEventListener("fullscreenchange", sync);
            if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
        };
    }, []);

    const actions = {
        toggleAudio: () => media.setAudio(!media.getSnapshot().audioOn),
        toggleVideo: () => media.setVideo(!media.getSnapshot().videoOn),
        toggleScreen: () => (media.getSnapshot().screenTrack ? client.stopScreenShare() : client.startScreenShare()),
        toggleHand: () => client.raiseHand(!client.self()?.handRaisedAt),
        react: (emoji) => client.react(emoji),
        togglePanel: (next) => setPanel((current) => (current === next ? null : next)),
        toggleLayout: () => {
            setPinnedId(null);
            setLayout((current) => (current === "grid" ? "speaker" : "grid"));
        },
        toggleRecording: () => (recording.isRecording ? recording.stop() : recording.start()),
        toggleFullscreen: () => {
            const change = document.fullscreenElement
                ? document.exitFullscreen()
                : document.documentElement.requestFullscreen();
            change?.catch(() => toast("Full screen isn't available here", "warning"));
        },
        invite: () => copyLink(code),
        openSettings: () => {
            media.refreshDevices();
            setDialog({ type: "settings" });
        },
        openShortcuts: () => setDialog({ type: "shortcuts" }),
        leave: () => (recording.isRecording ? setDialog({ type: "leave" }) : client.leave()),
        endForAll: () => setDialog({ type: "end" })
    };

    const actionsRef = useRef(actions);
    actionsRef.current = actions;
    const dialogOpen = Boolean(dialog);

    useEffect(() => {
        const handleKey = (event) => {
            if (event.ctrlKey || event.metaKey || event.altKey || event.repeat || dialogOpen) return;
            if (event.target.closest?.("input, textarea, select, [contenteditable]")) return;
            const run = {
                m: () => actionsRef.current.toggleAudio(),
                v: () => actionsRef.current.toggleVideo(),
                h: () => actionsRef.current.toggleHand(),
                c: () => actionsRef.current.togglePanel("chat"),
                p: () => actionsRef.current.togglePanel("people"),
                escape: () => setPanel(null)
            }[event.key.toLowerCase()];
            if (run) {
                event.preventDefault();
                run();
            }
        };
        document.addEventListener("keydown", handleKey);
        return () => document.removeEventListener("keydown", handleKey);
    }, [dialogOpen]);

    const blockAudio = useCallback(() => setAudioBlocked(true), []);
    const closeDialog = () => setDialog(null);
    const chatDisabled = !connected || (room && !room.settings?.allowChat && !moderator);

    return (
        <div className="meet">
            <header className="meet-top">
                <div className="meet-title">
                    <BrandMark />
                    <div>
                        <h1>{room?.title || "Meeting"}</h1>
                        <button type="button" className="meet-code" onClick={() => copyLink(code)} title="Copy invite link">
                            {code} <LinkIcon />
                        </button>
                    </div>
                </div>
                <div className="meet-status">
                    {(recorders.length > 0 || recording.isRecording) && (
                        <span
                            className="pill pill-recording"
                            title={recorders.map((p) => p.name).join(", ")}
                            role="status"
                        >
                            <i /> REC
                        </span>
                    )}
                    {room?.settings?.locked && (
                        <span className="pill" title="Meeting locked">
                            <LockIcon />
                        </span>
                    )}
                    {room?.elapsed !== undefined && <Timer elapsed={room.elapsed} />}
                    <button type="button" className="pill pill-button" onClick={() => actions.togglePanel("people")} aria-label="Show participants">
                        <GroupIcon /> {tiles.length}
                        {waiting.length > 0 && <span className="badge">{waiting.length}</span>}
                    </button>
                </div>
            </header>

            {!connected && (
                <div className="meet-banner" role="alert">
                    <Spinner size="sm" /> Connection lost. Reconnecting…
                </div>
            )}
            {audioBlocked && (
                <div className="meet-banner">
                    <VolumeIcon fontSize="small" /> Your browser paused the sound.
                    <Button
                        size="sm"
                        onClick={() => {
                            setAudioBlocked(false);
                            setAudioRetry((n) => n + 1);
                        }}
                    >
                        Turn on sound
                    </Button>
                </div>
            )}

            <div className="meet-body">
                <Stage
                    tiles={tiles}
                    spotlightId={spotlightId}
                    pinnedId={pinnedId}
                    speaking={speakers.speaking}
                    reactions={reactions}
                    onPin={setPinnedId}
                    onInvite={() => copyLink(code)}
                    onStopPresenting={() => client.stopScreenShare()}
                />

                {panel && (
                    <aside className="meet-panel" aria-label={panel === "chat" ? "Chat" : "People"}>
                        <div className="panel-header">
                            <div className="tabs" role="tablist">
                                <button type="button" role="tab" aria-selected={panel === "chat"} onClick={() => setPanel("chat")}>
                                    Chat
                                    {unread > 0 && <span className="badge">{unread}</span>}
                                </button>
                                <button type="button" role="tab" aria-selected={panel === "people"} onClick={() => setPanel("people")}>
                                    People
                                    {waiting.length > 0 && <span className="badge">{waiting.length}</span>}
                                </button>
                            </div>
                            <IconButton label="Close panel" onClick={() => setPanel(null)}>
                                <CloseIcon fontSize="small" />
                            </IconButton>
                        </div>
                        {panel === "chat" ? (
                            <ChatPanel
                                messages={messages}
                                selfId={selfId}
                                disabled={chatDisabled}
                                draft={draft}
                                onDraftChange={setDraft}
                                onSend={async (text) => {
                                    const response = await client.sendMessage(text);
                                    if (!response?.ok) toast(response?.message || "Message not sent", "error");
                                    return Boolean(response?.ok);
                                }}
                            />
                        ) : (
                            <PeoplePanel
                                participants={Object.values(participants)}
                                self={self}
                                waiting={waiting}
                                settings={room?.settings}
                                client={client}
                                onInvite={() => copyLink(code)}
                                onRemove={(person) => setDialog({ type: "remove", person })}
                            />
                        )}
                    </aside>
                )}
            </div>

            <ControlBar
                media={media}
                mediaState={mediaState}
                self={self}
                panel={panel}
                unread={unread}
                waitingCount={moderator ? waiting.length : 0}
                layout={layout}
                isRecording={recording.isRecording}
                recordingAvailable={canRecord() && room?.settings?.allowRecording !== false}
                isFullscreen={isFullscreen}
                actions={actions}
            />

            <div hidden>
                {tiles
                    .filter((t) => !t.isSelf)
                    .map((t) => (
                        <RemoteAudio
                            key={t.id}
                            track={t.audioTrack}
                            speakerId={mediaState.selected.audiooutput}
                            onBlocked={blockAudio}
                            retry={audioRetry}
                        />
                    ))}
            </div>

            {dialog?.type === "settings" && (
                <Modal title="Settings" onClose={closeDialog} footer={<Button onClick={closeDialog}>Done</Button>}>
                    <DeviceSelects media={media} state={mediaState} />
                    <AudioCheck state={mediaState} />
                    <Switch
                        label="Mirror my video"
                        description="Only changes how you see yourself"
                        checked={mediaState.mirror}
                        onChange={(value) => media.setMirror(value)}
                    />
                </Modal>
            )}
            {dialog?.type === "shortcuts" && (
                <Modal title="Keyboard shortcuts" onClose={closeDialog} size="sm">
                    <dl className="shortcuts">
                        {SHORTCUTS.map(([key, label]) => (
                            <div key={key}>
                                <dt>
                                    <kbd>{key}</kbd>
                                </dt>
                                <dd>{label}</dd>
                            </div>
                        ))}
                    </dl>
                </Modal>
            )}
            {dialog?.type === "leave" && (
                <ConfirmDialog
                    title="Leave and stop recording?"
                    message="Your recording will be saved to your downloads."
                    confirmText="Leave"
                    onCancel={closeDialog}
                    onConfirm={async () => {
                        closeDialog();
                        await recording.stop();
                        client.leave();
                    }}
                />
            )}
            {dialog?.type === "end" && (
                <ConfirmDialog
                    title="End meeting for everyone?"
                    message="All participants will be disconnected."
                    confirmText="End meeting"
                    onCancel={closeDialog}
                    onConfirm={async () => {
                        closeDialog();
                        await recording.stop();
                        client.endForAll();
                    }}
                />
            )}
            {dialog?.type === "remove" && (
                <ConfirmDialog
                    title={`Remove ${dialog.person.name}?`}
                    message="They won't be able to rejoin this session."
                    confirmText="Remove"
                    onCancel={closeDialog}
                    onConfirm={() => {
                        closeDialog();
                        client.command("host:remove", { id: dialog.person.id });
                    }}
                />
            )}
        </div>
    );
}
