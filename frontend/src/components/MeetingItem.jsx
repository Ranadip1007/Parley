import { useState } from "react";
import { useNavigate } from "react-router-dom";
import VideocamIcon from "@mui/icons-material/VideocamRounded";
import EventIcon from "@mui/icons-material/EventRounded";
import LinkIcon from "@mui/icons-material/LinkRounded";
import MoreIcon from "@mui/icons-material/MoreHorizRounded";
import DeleteIcon from "@mui/icons-material/DeleteOutlineRounded";
import EditIcon from "@mui/icons-material/EditRounded";
import DownloadIcon from "@mui/icons-material/EventAvailableRounded";
import InfoIcon from "@mui/icons-material/InfoOutlined";
import { Button, IconButton } from "./ui";
import Menu, { MenuItem } from "./Menu";
import { ConfirmDialog } from "./Modal";
import { api, errorMessage } from "../api/client";
import { isUpcoming } from "../api/useMeetings";
import { useToast } from "../contexts/ToastContext";
import useCopyLink from "../hooks/useCopyLink";
import { buildCalendarFile, downloadBlob, formatDateTime, formatDuration, meetingLink } from "../utils/meeting";

export const meetingStatus = (meeting) => {
    if (meeting.status === "active") return { key: "live", label: "Live now" };
    if (isUpcoming(meeting)) return { key: "upcoming", label: "Upcoming" };
    if (meeting.status === "ended") return { key: "ended", label: "Ended" };
    return { key: "idle", label: "Not started" };
};

export default function MeetingItem({ meeting, onChanged, onEdit, onDetails }) {
    const navigate = useNavigate();
    const toast = useToast();
    const copyLink = useCopyLink();
    const [confirming, setConfirming] = useState(false);
    const [busy, setBusy] = useState(false);
    const status = meetingStatus(meeting);
    const upcoming = status.key === "upcoming";
    const closed = status.key === "ended" && meeting.endedByHost && !meeting.isHost;
    const when = upcoming ? meeting.scheduledTime : meeting.date;

    let primary = meeting.isHost ? "Start" : "Join";
    if (status.key === "live") primary = "Join";
    else if (status.key === "ended") primary = meeting.isHost ? "Restart" : "Rejoin";

    const addToCalendar = () => {
        const file = buildCalendarFile(meeting, meetingLink(meeting.meetingCode));
        downloadBlob(new Blob([file], { type: "text/calendar" }), `${meeting.meetingCode}.ics`);
    };

    const remove = async () => {
        setBusy(true);
        try {
            const { data } = await api.delete(`/meetings/${meeting.meetingCode}`);
            toast(data.message, "success");
            setConfirming(false);
            await onChanged();
        } catch (error) {
            toast(errorMessage(error), "error");
            setConfirming(false);
        } finally {
            setBusy(false);
        }
    };

    return (
        <li className={`meeting-item is-${status.key}`}>
            <span className="meeting-icon">{upcoming ? <EventIcon /> : <VideocamIcon />}</span>
            <div className="meeting-info">
                <div className="meeting-title-row">
                    <h3>{meeting.title || "Meeting"}</h3>
                    <span className={`status status-${status.key}`}>{status.label}</span>
                    {meeting.isHost && <span className="status status-host">Host</span>}
                </div>
                <p className="meeting-meta">
                    <span>{formatDateTime(when)}</span>
                    <span className="mono">{meeting.meetingCode}</span>
                    {status.key === "ended" && <span>{formatDuration(meeting.totalSeconds)}</span>}
                    {status.key === "live" && <span>{meeting.liveCount} in call</span>}
                    {status.key === "ended" && meeting.participantCount > 0 && (
                        <span>
                            {meeting.participantCount} {meeting.participantCount === 1 ? "participant" : "participants"}
                        </span>
                    )}
                </p>
            </div>
            <div className="meeting-actions">
                <Button
                    size="sm"
                    variant={status.key === "ended" || status.key === "idle" ? "secondary" : "primary"}
                    disabled={closed}
                    title={closed ? "The host ended this meeting" : undefined}
                    onClick={() => navigate(`/${meeting.meetingCode}`)}
                >
                    {closed ? "Closed" : primary}
                </Button>
                <IconButton label="Copy invite link" onClick={() => copyLink(meeting.meetingCode)}>
                    <LinkIcon fontSize="small" />
                </IconButton>
                <Menu
                    trigger={(props) => (
                        <IconButton label="More options" {...props}>
                            <MoreIcon fontSize="small" />
                        </IconButton>
                    )}
                >
                    {(close) => {
                        const item = (action) => () => {
                            close();
                            action();
                        };
                        return (
                            <>
                                {onDetails && (
                                    <MenuItem icon={<InfoIcon fontSize="small" />} onClick={item(() => onDetails(meeting))}>
                                        View details
                                    </MenuItem>
                                )}
                                {upcoming && (
                                    <MenuItem icon={<DownloadIcon fontSize="small" />} onClick={item(addToCalendar)}>
                                        Add to calendar
                                    </MenuItem>
                                )}
                                {upcoming && meeting.isHost && onEdit && (
                                    <MenuItem icon={<EditIcon fontSize="small" />} onClick={item(() => onEdit(meeting))}>
                                        Edit
                                    </MenuItem>
                                )}
                                <MenuItem
                                    danger
                                    icon={<DeleteIcon fontSize="small" />}
                                    onClick={item(() => setConfirming(true))}
                                >
                                    {meeting.isHost ? "Delete meeting" : "Remove from history"}
                                </MenuItem>
                            </>
                        );
                    }}
                </Menu>
            </div>
            {confirming && (
                <ConfirmDialog
                    title={meeting.isHost ? "Delete this meeting?" : "Remove from history?"}
                    message={
                        meeting.isHost
                            ? `“${meeting.title}” and its chat history will be permanently deleted.`
                            : `“${meeting.title}” will no longer appear in your history.`
                    }
                    confirmText={meeting.isHost ? "Delete" : "Remove"}
                    busy={busy}
                    onCancel={() => setConfirming(false)}
                    onConfirm={remove}
                />
            )}
        </li>
    );
}
