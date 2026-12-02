import { useEffect, useMemo, useState } from "react";
import SearchIcon from "@mui/icons-material/SearchRounded";
import HistoryIcon from "@mui/icons-material/HistoryRounded";
import AppShell from "../components/AppShell";
import MeetingItem from "../components/MeetingItem";
import ScheduleDialog from "../components/ScheduleDialog";
import Modal from "../components/Modal";
import { Avatar, Button, EmptyState, Spinner } from "../components/ui";
import { api, errorMessage } from "../api/client";
import useMeetings, { isUpcoming } from "../api/useMeetings";
import { useAuth } from "../contexts/AuthContext";
import { formatDateTime, formatDay, formatDuration, formatTime } from "../utils/meeting";
import { Linkified } from "../meeting/ChatPanel";
import { MeetingSkeleton } from "./home";
import withAuth from "../utils/withAuth";
import "../styles/app.css";

const FILTERS = [
    { id: "all", label: "All", test: () => true },
    { id: "hosted", label: "Hosted", test: (m) => m.isHost },
    { id: "joined", label: "Joined", test: (m) => !m.isHost },
    { id: "upcoming", label: "Upcoming", test: (m) => isUpcoming(m) }
];

const when = (meeting) => (isUpcoming(meeting) ? meeting.scheduledTime : meeting.date);

const DetailsDialog = ({ meeting, onClose }) => {
    const [state, setState] = useState({ loading: true, data: null, error: null });

    useEffect(() => {
        let cancelled = false;
        api.get(`/meetings/${meeting.meetingCode}`)
            .then(({ data }) => !cancelled && setState({ loading: false, data: data.meeting, error: null }))
            .catch((error) => !cancelled && setState({ loading: false, data: null, error: errorMessage(error) }));
        return () => {
            cancelled = true;
        };
    }, [meeting.meetingCode]);

    const { data } = state;

    return (
        <Modal title={meeting.title} onClose={onClose} size="lg">
            {state.loading && (
                <div className="center-block">
                    <Spinner />
                </div>
            )}
            {state.error && <p className="notice notice-error">{state.error}</p>}
            {data && (
                <>
                    {data.description && <p className="modal-text">{data.description}</p>}
                    <dl className="detail-grid">
                        <div>
                            <dt>Code</dt>
                            <dd className="mono">{data.meetingCode}</dd>
                        </div>
                        <div>
                            <dt>{isUpcoming(data) ? "Scheduled" : "Date"}</dt>
                            <dd>{formatDateTime(when(data))}</dd>
                        </div>
                        <div>
                            <dt>Time in session</dt>
                            <dd>{formatDuration(data.totalSeconds)}</dd>
                        </div>
                        <div>
                            <dt>Host</dt>
                            <dd>{data.hostName}</dd>
                        </div>
                    </dl>

                    <h3 className="detail-heading">Participants ({data.participants.length})</h3>
                    {data.participants.length ? (
                        <ul className="chips">
                            {data.participants.map((name, index) => (
                                <li key={`${name}-${index}`}>
                                    <Avatar name={name} size="sm" />
                                    {name}
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="muted">No one has joined yet.</p>
                    )}

                    <h3 className="detail-heading">Chat</h3>
                    {data.chatHistory.length ? (
                        <ul className="transcript">
                            {data.chatHistory.map((entry, index) => (
                                <li key={index}>
                                    <p>
                                        <strong>{entry.sender}</strong>
                                        <time>{formatTime(entry.timestamp)}</time>
                                    </p>
                                    <p>
                                        <Linkified text={entry.message} />
                                    </p>
                                </li>
                            ))}
                        </ul>
                    ) : (
                        <p className="muted">No messages were sent.</p>
                    )}
                </>
            )}
        </Modal>
    );
};

function History() {
    const { user } = useAuth();
    const { meetings, loading, error, reload } = useMeetings();
    const [query, setQuery] = useState("");
    const [filter, setFilter] = useState("all");
    const [details, setDetails] = useState(null);
    const [editing, setEditing] = useState(null);

    const groups = useMemo(() => {
        const active = FILTERS.find((f) => f.id === filter);
        const needle = query.trim().toLowerCase();
        const matches = meetings
            .filter(active.test)
            .filter(
                (m) =>
                    !needle ||
                    [m.title, m.meetingCode, m.hostName, m.hostUsername, ...m.participants].some((value) =>
                        String(value).toLowerCase().includes(needle)
                    )
            )
            .sort((a, b) => new Date(when(b)) - new Date(when(a)));
        if (filter === "upcoming") matches.reverse();

        const byDay = new Map();
        for (const meeting of matches) {
            const day = formatDay(when(meeting));
            if (!byDay.has(day)) byDay.set(day, []);
            byDay.get(day).push(meeting);
        }
        return [...byDay];
    }, [meetings, query, filter]);

    return (
        <AppShell>
            <section className="page-heading">
                <h1>Meeting history</h1>
                <p>Everything you've hosted, joined or scheduled.</p>
            </section>

            <div className="toolbar">
                <div className="search">
                    <SearchIcon fontSize="small" />
                    <input
                        type="search"
                        value={query}
                        aria-label="Search meetings"
                        placeholder="Search by title, code or person"
                        onChange={(event) => setQuery(event.target.value)}
                    />
                </div>
                <div className="filter-chips" role="group" aria-label="Filter">
                    {FILTERS.map(({ id, label, test }) => (
                        <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
                            {label}
                            <span>{meetings.filter(test).length}</span>
                        </button>
                    ))}
                </div>
            </div>

            {error && (
                <div className="notice notice-error notice-row" role="alert">
                    <span>{error}</span>
                    <Button variant="secondary" size="sm" onClick={reload}>
                        Try again
                    </Button>
                </div>
            )}

            {loading ? (
                <MeetingSkeleton />
            ) : groups.length ? (
                groups.map(([day, items]) => (
                    <section key={day} className="history-group">
                        <h2>{day}</h2>
                        <ul className="meeting-list card stagger">
                            {items.map((meeting) => (
                                <MeetingItem
                                    key={meeting.id}
                                    meeting={meeting}
                                    onChanged={reload}
                                    onEdit={setEditing}
                                    onDetails={setDetails}
                                />
                            ))}
                        </ul>
                    </section>
                ))
            ) : (
                !error && (
                    <div className="card">
                        <EmptyState
                            icon={<HistoryIcon />}
                            title={meetings.length ? "No matches" : "No meeting history yet"}
                            action={
                                meetings.length ? (
                                    <Button
                                        variant="secondary"
                                        onClick={() => {
                                            setQuery("");
                                            setFilter("all");
                                        }}
                                    >
                                        Clear filters
                                    </Button>
                                ) : (
                                    <Button to="/home">Start a meeting</Button>
                                )
                            }
                        >
                            {meetings.length ? "Try a different search or filter." : "Your meetings will appear here."}
                        </EmptyState>
                    </div>
                )
            )}

            {details && <DetailsDialog meeting={details} onClose={() => setDetails(null)} />}
            {editing && (
                <ScheduleDialog
                    meeting={editing}
                    defaultTitle={`${user.name}'s meeting`}
                    onClose={() => setEditing(null)}
                    onSaved={reload}
                />
            )}
        </AppShell>
    );
}

export default withAuth(History);
