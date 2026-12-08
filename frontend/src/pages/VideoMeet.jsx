/**
 * The meeting route: lobby, waiting room, live call and exit screens.
 * Owns the lifetime of the camera/mic controller and the room connection.
 */
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { Navigate, useNavigate, useParams } from "react-router-dom";
import { api, errorMessage } from "../api/client";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { appName } from "../environment";
import { parseMeetingCode } from "../utils/meeting";
import { Spinner } from "../components/ui";
import MediaController from "../meeting/MediaController";
import RoomClient from "../meeting/RoomClient";
import Lobby from "../meeting/Lobby";
import CallScreen from "../meeting/CallScreen";
import { JoiningScreen, OutcomeScreen, WaitingScreen } from "../meeting/StatusScreen";
import NotFound from "./notFound";
import "../styles/meeting.css";

const GUEST_NAME_KEY = "parley-guest-name";

const readGuestName = () => {
    try {
        return window.localStorage.getItem(GUEST_NAME_KEY) || "";
    } catch {
        return "";
    }
};

const saveGuestName = (name) => {
    try {
        window.localStorage.setItem(GUEST_NAME_KEY, name);
    } catch {
        /* convenience only */
    }
};

const usePreview = (code, version, enabled) => {
    const [preview, setPreview] = useState({ loading: true, data: null, error: null });

    useEffect(() => {
        if (!enabled) return undefined;
        let cancelled = false;
        const load = () =>
            api
                .get(`/meetings/${code}/preview`)
                .then(({ data }) => !cancelled && setPreview({ loading: false, data, error: null }))
                .catch((error) => {
                    if (cancelled) return;
                    setPreview((current) => ({ loading: false, data: current.data, error: errorMessage(error) }));
                });
        load();
        // Keep the "who's here" line fresh while in the lobby
        const timer = setInterval(load, 10000);
        return () => {
            cancelled = true;
            clearInterval(timer);
        };
    }, [code, version, enabled]);

    return preview;
};

const Session = ({ code, client, media, name, onCancel, onRejoin }) => {
    const state = useSyncExternalStore(client.subscribe, client.getSnapshot);
    const { user } = useAuth();
    const over = state.status === "over";

    // Release the camera and microphone as soon as the meeting is over
    useEffect(() => {
        if (over) media.destroy();
    }, [over, media]);

    if (over) return <OutcomeScreen outcome={state.outcome} user={user} onRejoin={onRejoin} />;
    if (state.status === "waiting") {
        return <WaitingScreen media={media} name={name} title={state.room?.title} onCancel={onCancel} />;
    }
    // After the first join, stay on the call screen through reconnects
    if (state.selfId) return <CallScreen code={code} client={client} media={media} name={name} />;
    return <JoiningScreen onCancel={onCancel} />;
};

const Meeting = ({ code }) => {
    const { user } = useAuth();
    const toast = useToast();
    const navigate = useNavigate();
    const [attempt, setAttempt] = useState(0);
    const [media, setMedia] = useState(null);
    const [client, setClient] = useState(null);
    const [name, setName] = useState(() => user?.name || readGuestName());
    const preview = usePreview(code, attempt, !client);

    useEffect(() => {
        if (user?.name) setName((current) => current || user.name);
    }, [user?.name]);

    useEffect(() => {
        document.title = `${preview.data?.title || code} · ${appName}`;
        return () => {
            document.title = `${appName} · Video meetings`;
        };
    }, [preview.data?.title, code]);

    useEffect(() => {
        const controller = new MediaController();
        setMedia(controller);
        controller.start({ audio: true, video: true });
        return () => controller.destroy();
    }, [attempt]);

    useEffect(() => () => client?.destroy(), [client]);

    const join = useCallback(
        (displayName) => {
            if (!user) saveGuestName(displayName);
            const next = new RoomClient({
                code,
                name: displayName,
                media,
                onEvent: (event) => {
                    switch (event.type) {
                        case "joined":
                            toast(`${event.participant.name} joined`, "info");
                            break;
                        case "left":
                            toast(`${event.name} left`, "info");
                            break;
                        case "hand":
                            toast(`✋ ${event.participant.name} raised their hand`, "info");
                            break;
                        case "knock":
                            toast(`${event.person.name} is waiting to join`, "warning", {
                                id: `knock-${event.person.id}`,
                                duration: 12000,
                                action: {
                                    label: "Admit",
                                    onClick: () => next.command("host:admit", { id: event.person.id })
                                }
                            });
                            break;
                        case "reconnected":
                            toast("Reconnected", "success");
                            break;
                        case "unreachable":
                            toast("Can't reach the meeting server. Retrying…", "error", { id: "unreachable" });
                            break;
                        case "error":
                            toast(event.message, "error");
                            break;
                        case "info":
                            toast(event.message, "info");
                            break;
                        default:
                    }
                }
            });
            setName(displayName);
            setClient(next);
            next.connect();
        },
        [code, media, toast, user]
    );

    const rejoin = () => {
        setClient(null);
        setMedia(null);
        setAttempt((n) => n + 1);
    };

    const cancel = () => {
        client.destroy();
        setClient(null);
        navigate(user ? "/home" : "/");
    };

    if (!media) {
        return (
            <div className="page-center">
                <Spinner size="lg" />
            </div>
        );
    }

    if (client) {
        return <Session code={code} client={client} media={media} name={name} onCancel={cancel} onRejoin={rejoin} />;
    }

    return (
        <Lobby
            code={code}
            media={media}
            preview={preview}
            name={name}
            onNameChange={setName}
            onJoin={join}
            user={user}
        />
    );
};

export default function VideoMeetComponent() {
    const { url } = useParams();
    const code = parseMeetingCode(url);

    if (!code) return <NotFound />;
    if (code !== url) return <Navigate to={`/${code}`} replace />;
    return <Meeting key={code} code={code} />;
}
