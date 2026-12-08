import MicIcon from "@mui/icons-material/MicRounded";
import MicOffIcon from "@mui/icons-material/MicOffRounded";
import VideocamIcon from "@mui/icons-material/VideocamRounded";
import VideocamOffIcon from "@mui/icons-material/VideocamOffRounded";
import PresentIcon from "@mui/icons-material/PresentToAllRounded";
import StopPresentIcon from "@mui/icons-material/CancelPresentationRounded";
import PanToolIcon from "@mui/icons-material/PanToolRounded";
import EmojiIcon from "@mui/icons-material/AddReactionRounded";
import RecordIcon from "@mui/icons-material/FiberManualRecordRounded";
import StopIcon from "@mui/icons-material/StopRounded";
import PeopleIcon from "@mui/icons-material/GroupRounded";
import ChatIcon from "@mui/icons-material/ForumRounded";
import MoreIcon from "@mui/icons-material/MoreVertRounded";
import CallEndIcon from "@mui/icons-material/CallEndRounded";
import LogoutIcon from "@mui/icons-material/LogoutRounded";
import GridIcon from "@mui/icons-material/GridViewRounded";
import SpeakerViewIcon from "@mui/icons-material/ViewSidebarRounded";
import SettingsIcon from "@mui/icons-material/SettingsRounded";
import LinkIcon from "@mui/icons-material/LinkRounded";
import FullscreenIcon from "@mui/icons-material/FullscreenRounded";
import FullscreenExitIcon from "@mui/icons-material/FullscreenExitRounded";
import KeyboardIcon from "@mui/icons-material/KeyboardRounded";
import Menu, { MenuItem } from "../components/Menu";

export const REACTIONS = ["👍", "👏", "❤️", "😂", "😮", "🎉"];

const Control = ({ label, shortcut, active, off, badge, warning, className = "", children, ...props }) => (
    <button
        type="button"
        className={`control ${active ? "is-active" : ""} ${off ? "is-off" : ""} ${className}`}
        aria-label={label}
        data-tip={shortcut ? `${label} (${shortcut})` : label}
        {...props}
    >
        {children}
        {badge ? <span className="badge">{badge > 99 ? "99+" : badge}</span> : null}
        {warning && <span className="badge badge-warning">!</span>}
    </button>
);

const ReactionPicker = ({ onReact }) => (
    <div className="reaction-picker">
        {REACTIONS.map((emoji) => (
            <button key={emoji} type="button" aria-label={`React ${emoji}`} onClick={() => onReact(emoji)}>
                {emoji}
            </button>
        ))}
    </div>
);

export default function ControlBar({
    media,
    mediaState,
    self,
    panel,
    unread,
    waitingCount,
    layout,
    isRecording,
    recordingAvailable,
    isFullscreen,
    actions
}) {
    const moderator = self.role === "host" || self.role === "cohost";
    const sharing = Boolean(mediaState.screenTrack);
    const recordVisible = recordingAvailable && (moderator || isRecording);
    const fullscreenAvailable = Boolean(document.documentElement.requestFullscreen);

    return (
        <div className="control-bar" role="toolbar" aria-label="Meeting controls">
            <Control
                label={mediaState.audioOn ? "Mute" : "Unmute"}
                shortcut="M"
                off={!mediaState.audioOn}
                warning={Boolean(mediaState.errors.audio)}
                disabled={mediaState.pending.audio}
                onClick={actions.toggleAudio}
            >
                {mediaState.audioOn ? <MicIcon /> : <MicOffIcon />}
            </Control>
            <Control
                label={mediaState.videoOn ? "Stop camera" : "Start camera"}
                shortcut="V"
                off={!mediaState.videoOn}
                warning={Boolean(mediaState.errors.video)}
                disabled={mediaState.pending.video}
                onClick={actions.toggleVideo}
            >
                {mediaState.videoOn ? <VideocamIcon /> : <VideocamOffIcon />}
            </Control>

            {media.canShareScreen && (
                <Control
                    label={sharing ? "Stop presenting" : "Present screen"}
                    active={sharing}
                    className="hide-mobile"
                    onClick={actions.toggleScreen}
                >
                    {sharing ? <StopPresentIcon /> : <PresentIcon />}
                </Control>
            )}

            <Menu
                side="top"
                align="center"
                className="hide-mobile"
                trigger={(props) => (
                    <Control label="React" {...props}>
                        <EmojiIcon />
                    </Control>
                )}
            >
                {() => <ReactionPicker onReact={actions.react} />}
            </Menu>

            <Control
                label={self.handRaisedAt ? "Lower hand" : "Raise hand"}
                shortcut="H"
                active={Boolean(self.handRaisedAt)}
                onClick={actions.toggleHand}
            >
                <PanToolIcon />
            </Control>

            {recordVisible && (
                <Control
                    label={isRecording ? "Stop recording" : "Record meeting"}
                    active={isRecording}
                    className="hide-mobile control-record"
                    onClick={actions.toggleRecording}
                >
                    {isRecording ? <StopIcon /> : <RecordIcon />}
                </Control>
            )}

            <span className="control-divider hide-mobile" />

            <Control
                label="People"
                shortcut="P"
                active={panel === "people"}
                badge={waitingCount}
                className="hide-mobile"
                onClick={() => actions.togglePanel("people")}
            >
                <PeopleIcon />
            </Control>
            <Control
                label="Chat"
                shortcut="C"
                active={panel === "chat"}
                badge={unread}
                onClick={() => actions.togglePanel("chat")}
            >
                <ChatIcon />
            </Control>

            <Menu
                side="top"
                align="center"
                trigger={(props) => (
                    <Control label="More options" {...props}>
                        <MoreIcon />
                        {waitingCount ? <span className="badge show-mobile">{waitingCount}</span> : null}
                    </Control>
                )}
            >
                {(close) => {
                    const item = (action) => () => {
                        close();
                        action();
                    };
                    return (
                        <>
                            <div className="show-mobile">
                                <ReactionPicker
                                    onReact={(emoji) => {
                                        close();
                                        actions.react(emoji);
                                    }}
                                />
                                <MenuItem icon={<PeopleIcon fontSize="small" />} onClick={item(() => actions.togglePanel("people"))}>
                                    People{waitingCount ? ` (${waitingCount} waiting)` : ""}
                                </MenuItem>
                                {media.canShareScreen && (
                                    <MenuItem icon={<PresentIcon fontSize="small" />} onClick={item(actions.toggleScreen)}>
                                        {sharing ? "Stop presenting" : "Present screen"}
                                    </MenuItem>
                                )}
                                {recordVisible && (
                                    <MenuItem icon={<RecordIcon fontSize="small" />} onClick={item(actions.toggleRecording)}>
                                        {isRecording ? "Stop recording" : "Record meeting"}
                                    </MenuItem>
                                )}
                            </div>
                            <MenuItem
                                icon={layout === "grid" ? <SpeakerViewIcon fontSize="small" /> : <GridIcon fontSize="small" />}
                                onClick={item(actions.toggleLayout)}
                            >
                                {layout === "grid" ? "Speaker view" : "Grid view"}
                            </MenuItem>
                            <MenuItem icon={<LinkIcon fontSize="small" />} onClick={item(actions.invite)}>
                                Copy invite link
                            </MenuItem>
                            {fullscreenAvailable && (
                                <MenuItem
                                    icon={isFullscreen ? <FullscreenExitIcon fontSize="small" /> : <FullscreenIcon fontSize="small" />}
                                    onClick={item(actions.toggleFullscreen)}
                                >
                                    {isFullscreen ? "Exit full screen" : "Full screen"}
                                </MenuItem>
                            )}
                            <MenuItem icon={<SettingsIcon fontSize="small" />} onClick={item(actions.openSettings)}>
                                Settings
                            </MenuItem>
                            <MenuItem
                                className="hide-mobile"
                                icon={<KeyboardIcon fontSize="small" />}
                                onClick={item(actions.openShortcuts)}
                            >
                                Keyboard shortcuts
                            </MenuItem>
                        </>
                    );
                }}
            </Menu>

            {self.role === "host" ? (
                <Menu
                    side="top"
                    trigger={(props) => (
                        <Control label="Leave" className="control-leave" {...props}>
                            <CallEndIcon />
                        </Control>
                    )}
                >
                    {(close) => (
                        <>
                            <MenuItem
                                icon={<LogoutIcon fontSize="small" />}
                                onClick={() => {
                                    close();
                                    actions.leave();
                                }}
                            >
                                Leave meeting
                            </MenuItem>
                            <MenuItem
                                danger
                                icon={<CallEndIcon fontSize="small" />}
                                onClick={() => {
                                    close();
                                    actions.endForAll();
                                }}
                            >
                                End for everyone
                            </MenuItem>
                        </>
                    )}
                </Menu>
            ) : (
                <Control label="Leave" className="control-leave" onClick={actions.leave}>
                    <CallEndIcon />
                </Control>
            )}
        </div>
    );
}
