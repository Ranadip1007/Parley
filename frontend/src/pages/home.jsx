import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import VideocamIcon from "@mui/icons-material/VideocamRounded";
import LinkIcon from "@mui/icons-material/LinkRounded";
import EventIcon from "@mui/icons-material/CalendarMonthRounded";
import ForumIcon from "@mui/icons-material/Diversity3Rounded";
import ClockIcon from "@mui/icons-material/ScheduleRounded";
import StarIcon from "@mui/icons-material/WorkspacePremiumRounded";
import AppShell from "../components/AppShell";
import MeetingItem from "../components/MeetingItem";
import ScheduleDialog from "../components/ScheduleDialog";
import { Button, EmptyState } from "../components/ui";
import useCountUp from "../hooks/useCountUp";
import { api, errorMessage } from "../api/client";
import useMeetings, { isUpcoming } from "../api/useMeetings";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { formatDuration, parseMeetingCode } from "../utils/meeting";
import withAuth from "../utils/withAuth";
import "../styles/app.css";

const greeting = (hour) => {
    if (hour < 12) return "Good morning";
    if (hour < 18) return "Good afternoon";
    return "Good evening";
};

const useNow = () => {
    const [now, setNow] = useState(() => new Date());
    useEffect(() => {
        const timer = setInterval(() => setNow(new Date()), 1000);
        return () => clearInterval(timer);
    }, []);
    return now;
};

const Welcome = ({ name }) => {
    const now = useNow();
    return (
        <section className="welcome">
            <div>
                <h1>
                    {greeting(now.getHours())}, {name.split(" ")[0]}
                </h1>
                <p>What would you like to do today?</p>
            </div>
            <div className="clock" aria-label="Current time">
                <strong>{now.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}</strong>
                <span>{now.toLocaleDateString([], { weekday: "long", month: "long", day: "numeric" })}</span>
            </div>
        </section>
    );
};

/** A stat that counts up to its value; `format` turns the number into display text. */
const StatValue = ({ value, format = (n) => Math.round(n), loading }) => {
    const shown = useCountUp(value, { active: !loading });
    return <dd>{loading ? "…" : format(shown)}</dd>;
};

export const MeetingSkeleton = () => (
    <ul className="meeting-list" aria-label="Loading meetings">
        {[0, 1, 2].map((key) => (
            <li key={key} className="meeting-item skeleton" />
        ))}
    </ul>
);

function HomeComponent() {
    const navigate = useNavigate();
    const toast = useToast();
    const { user } = useAuth();
    const { meetings, loading, error, reload } = useMeetings();
    const [code, setCode] = useState("");
    const [codeError, setCodeError] = useState("");
    const [creating, setCreating] = useState(false);
    const [dialog, setDialog] = useState(null);

    const createMeeting = async () => {
        setCreating(true);
        try {
            const { data } = await api.post("/meetings/create", {});
            navigate(`/${data.meeting.meetingCode}`);
        } catch (err) {
            toast(errorMessage(err), "error");
            setCreating(false);
        }
    };

    const join = (event) => {
        event.preventDefault();
        const parsed = parseMeetingCode(code);
        if (!parsed) {
            setCodeError("That doesn't look like a meeting code or link");
            return;
        }
        navigate(`/${parsed}`);
    };

    const upcoming = meetings
        .filter((m) => isUpcoming(m))
        .sort((a, b) => new Date(a.scheduledTime) - new Date(b.scheduledTime));
    const past = meetings
        .filter((m) => !isUpcoming(m))
        .sort((a, b) => (b.status === "active") - (a.status === "active") || new Date(b.date) - new Date(a.date));

    const stats = [
        { icon: ForumIcon, label: "Meetings", value: meetings.filter((m) => m.participantCount > 0).length },
        {
            icon: ClockIcon,
            label: "Time in sessions",
            value: meetings.reduce((sum, m) => sum + (m.totalSeconds || 0), 0),
            format: formatDuration
        },
        { icon: StarIcon, label: "Hosted", value: meetings.filter((m) => m.isHost && m.participantCount > 0).length }
    ];

    const list = (items) => (
        <ul className="meeting-list stagger">
            {items.map((meeting) => (
                <MeetingItem
                    key={meeting.id}
                    meeting={meeting}
                    onChanged={reload}
                    onEdit={(target) => setDialog({ meeting: target })}
                />
            ))}
        </ul>
    );

    return (
        <AppShell>
            <Welcome name={user.name} />

            <section className="actions stagger" aria-label="Quick actions">
                <article className="action action-primary">
                    <span className="action-icon">
                        <VideocamIcon />
                    </span>
                    <h2>New meeting</h2>
                    <p>Start an instant meeting and invite people with a link.</p>
                    <Button variant="light" onClick={createMeeting} loading={creating}>
                        Start now
                    </Button>
                </article>

                <article className="action card card-lift">
                    <span className="action-icon tone-2">
                        <LinkIcon />
                    </span>
                    <h2>Join a meeting</h2>
                    <form onSubmit={join} noValidate>
                        <div className="inline-form">
                            <input
                                className="input"
                                value={code}
                                aria-label="Meeting code or link"
                                aria-invalid={Boolean(codeError)}
                                placeholder="Code or invite link"
                                onChange={(event) => {
                                    setCode(event.target.value);
                                    setCodeError("");
                                }}
                            />
                            <Button type="submit" disabled={!code.trim()}>
                                Join
                            </Button>
                        </div>
                        <p className="inline-error" role="alert">
                            {codeError}
                        </p>
                    </form>
                </article>

                <article className="action card card-lift">
                    <span className="action-icon tone-1">
                        <EventIcon />
                    </span>
                    <h2>Schedule</h2>
                    <p>Plan ahead and add it to your calendar.</p>
                    <Button variant="secondary" onClick={() => setDialog({ meeting: null })}>
                        Schedule meeting
                    </Button>
                </article>
            </section>

            <dl className="stats stagger">
                {stats.map(({ icon: Icon, label, value, format }) => (
                    <div key={label} className="stat card card-lift">
                        <Icon />
                        <div>
                            <dt>{label}</dt>
                            <StatValue value={value} format={format} loading={loading} />
                        </div>
                    </div>
                ))}
            </dl>

            {error && (
                <div className="notice notice-error notice-row" role="alert">
                    <span>{error}</span>
                    <Button variant="secondary" size="sm" onClick={reload}>
                        Try again
                    </Button>
                </div>
            )}

            <div className="dashboard-columns">
                <section className="panel card">
                    <header className="panel-title">
                        <h2>Upcoming</h2>
                    </header>
                    {loading ? (
                        <MeetingSkeleton />
                    ) : upcoming.length ? (
                        list(upcoming.slice(0, 6))
                    ) : (
                        <EmptyState
                            icon={<EventIcon />}
                            title="Nothing scheduled"
                            action={
                                <Button variant="secondary" size="sm" onClick={() => setDialog({ meeting: null })}>
                                    Schedule one
                                </Button>
                            }
                        >
                            Scheduled meetings will show up here.
                        </EmptyState>
                    )}
                </section>

                <section className="panel card">
                    <header className="panel-title">
                        <h2>Recent</h2>
                        <Link to="/history">View all</Link>
                    </header>
                    {loading ? (
                        <MeetingSkeleton />
                    ) : past.length ? (
                        list(past.slice(0, 5))
                    ) : (
                        <EmptyState icon={<VideocamIcon />} title="No meetings yet">
                            Start a new meeting and it will appear here.
                        </EmptyState>
                    )}
                </section>
            </div>

            {dialog && (
                <ScheduleDialog
                    meeting={dialog.meeting}
                    defaultTitle={`${user.name}'s meeting`}
                    onClose={() => setDialog(null)}
                    onSaved={reload}
                />
            )}
        </AppShell>
    );
}

export default withAuth(HomeComponent);
