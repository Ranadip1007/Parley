import CallEndIcon from "@mui/icons-material/CallEndRounded";
import BlockIcon from "@mui/icons-material/BlockRounded";
import LockIcon from "@mui/icons-material/LockRounded";
import GroupIcon from "@mui/icons-material/GroupRounded";
import ErrorIcon from "@mui/icons-material/ErrorOutlineRounded";
import TabIcon from "@mui/icons-material/TabRounded";
import { Brand, Button, Spinner } from "../components/ui";
import { PreviewStage } from "./Lobby";

const Frame = ({ children }) => (
    <div className="status-page">
        <header className="lobby-header container">
            <Brand />
        </header>
        <main className="status-main">{children}</main>
    </div>
);

export const JoiningScreen = ({ onCancel }) => (
    <Frame>
        <div className="status-card card">
            <Spinner size="lg" />
            <h1>Joining…</h1>
            <p>Connecting you to the meeting.</p>
            <Button variant="ghost" onClick={onCancel}>
                Cancel
            </Button>
        </div>
    </Frame>
);

export const WaitingScreen = ({ media, name, title, onCancel }) => (
    <Frame>
        <div className="status-card status-wide card">
            <h1>Waiting for the host</h1>
            <p aria-live="polite">
                {title ? `You asked to join “${title}”. ` : ""}You'll enter automatically once the host lets you in.
            </p>
            <PreviewStage media={media} name={name} />
            <div className="waiting-dots" aria-hidden="true">
                <span />
                <span />
                <span />
            </div>
            <Button variant="ghost" onClick={onCancel}>
                Leave waiting room
            </Button>
        </div>
    </Frame>
);

const OUTCOMES = {
    left: { title: "You left the meeting", icon: CallEndIcon, rejoin: true },
    ended: { title: "Meeting ended", icon: CallEndIcon },
    removed: { title: "You were removed", icon: BlockIcon },
    denied: { title: "Not admitted", icon: BlockIcon, rejoin: true },
    locked: { title: "Meeting is locked", icon: LockIcon, rejoin: true },
    full: { title: "Meeting is full", icon: GroupIcon, rejoin: true },
    replaced: { title: "Moved to another tab", icon: TabIcon, rejoin: true },
    error: { title: "Couldn't join", icon: ErrorIcon, rejoin: true }
};

export const OutcomeScreen = ({ outcome, user, onRejoin }) => {
    const details = OUTCOMES[outcome.reason] || OUTCOMES.error;
    const Icon = details.icon;

    return (
        <Frame>
            <div className="status-card card" role="status">
                <div className="status-icon">
                    <Icon fontSize="large" />
                </div>
                <h1>{details.title}</h1>
                <p>{outcome.message}</p>
                <div className="status-actions">
                    {details.rejoin && (
                        <Button variant="secondary" onClick={onRejoin}>
                            {outcome.reason === "left" ? "Rejoin" : "Try again"}
                        </Button>
                    )}
                    <Button to={user ? "/home" : "/"}>{user ? "Back to dashboard" : "Back to home"}</Button>
                </div>
                {!user && (
                    <p className="lobby-hint">Create a free account to schedule meetings and keep your history.</p>
                )}
            </div>
        </Frame>
    );
};
