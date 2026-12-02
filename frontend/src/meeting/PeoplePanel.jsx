import MicIcon from "@mui/icons-material/MicRounded";
import MicOffIcon from "@mui/icons-material/MicOffRounded";
import VideocamIcon from "@mui/icons-material/VideocamRounded";
import VideocamOffIcon from "@mui/icons-material/VideocamOffRounded";
import PanToolIcon from "@mui/icons-material/PanToolRounded";
import MoreIcon from "@mui/icons-material/MoreVertRounded";
import PersonAddIcon from "@mui/icons-material/PersonAddAlt1Rounded";
import ShieldIcon from "@mui/icons-material/AddModeratorRounded";
import ShieldOffIcon from "@mui/icons-material/RemoveModeratorRounded";
import RemoveIcon from "@mui/icons-material/PersonRemoveRounded";
import { Avatar, Button, IconButton, Switch } from "../components/ui";
import Menu, { MenuItem } from "../components/Menu";

const ROLE_LABEL = { host: "Host", cohost: "Co-host" };
const ROLE_ORDER = { host: 0, cohost: 1, participant: 2 };

/** Self first, then raised hands in order, then hosts, then by join time. */
export const sortPeople = (people, selfId) =>
    [...people].sort(
        (a, b) =>
            (b.id === selfId) - (a.id === selfId) ||
            (a.handRaisedAt || Infinity) - (b.handRaisedAt || Infinity) ||
            ROLE_ORDER[a.role] - ROLE_ORDER[b.role] ||
            a.joinedAt - b.joinedAt
    );

const PersonActions = ({ person, self, client, onRemove }) => {
    const isSelf = person.id === self.id;
    const moderator = self.role === "host" || self.role === "cohost";
    const outranked = !isSelf && (person.role === "participant" || (person.role === "cohost" && self.role === "host"));
    const canLower = moderator && !isSelf && person.handRaisedAt;
    if (!moderator || isSelf || (!outranked && !canLower)) return null;

    const act = (close, event, payload) => () => {
        close();
        client.command(event, payload);
    };

    return (
        <Menu
            trigger={(props) => (
                <IconButton label={`Options for ${person.name}`} {...props}>
                    <MoreIcon fontSize="small" />
                </IconButton>
            )}
        >
            {(close) => (
                <>
                    {outranked && (
                        <>
                            <MenuItem
                                icon={<MicOffIcon fontSize="small" />}
                                disabled={!person.media.audio}
                                onClick={act(close, "host:mute", { id: person.id })}
                            >
                                Mute
                            </MenuItem>
                            <MenuItem
                                icon={<VideocamOffIcon fontSize="small" />}
                                disabled={!person.media.video}
                                onClick={act(close, "host:stop-video", { id: person.id })}
                            >
                                Turn off camera
                            </MenuItem>
                        </>
                    )}
                    {canLower && (
                        <MenuItem
                            icon={<PanToolIcon fontSize="small" />}
                            onClick={act(close, "host:lower-hand", { id: person.id })}
                        >
                            Lower hand
                        </MenuItem>
                    )}
                    {self.role === "host" && (
                        <MenuItem
                            icon={
                                person.role === "cohost" ? (
                                    <ShieldOffIcon fontSize="small" />
                                ) : (
                                    <ShieldIcon fontSize="small" />
                                )
                            }
                            onClick={act(close, "host:role", {
                                id: person.id,
                                role: person.role === "cohost" ? "participant" : "cohost"
                            })}
                        >
                            {person.role === "cohost" ? "Remove as co-host" : "Make co-host"}
                        </MenuItem>
                    )}
                    {outranked && (
                        <MenuItem
                            danger
                            icon={<RemoveIcon fontSize="small" />}
                            onClick={() => {
                                close();
                                onRemove(person);
                            }}
                        >
                            Remove from meeting
                        </MenuItem>
                    )}
                </>
            )}
        </Menu>
    );
};

export default function PeoplePanel({ participants, self, waiting, settings, client, onInvite, onRemove }) {
    const moderator = self.role === "host" || self.role === "cohost";
    const people = sortPeople(participants, self.id);
    const set = (key) => (value) => client.command("host:settings", { [key]: value });

    return (
        <div className="people">
            <Button variant="secondary" block icon={<PersonAddIcon fontSize="small" />} onClick={onInvite}>
                Copy invite link
            </Button>

            {moderator && waiting.length > 0 && (
                <section className="people-section waiting-section" aria-live="polite">
                    <div className="people-heading">
                        <h3>Waiting room ({waiting.length})</h3>
                        {waiting.length > 1 && (
                            <Button variant="ghost" size="sm" onClick={() => client.command("host:admit-all")}>
                                Admit all
                            </Button>
                        )}
                    </div>
                    <ul>
                        {waiting.map((person) => (
                            <li key={person.id} className="person is-waiting">
                                <Avatar name={person.name} size="sm" />
                                <div className="person-info">
                                    <span className="person-name">{person.name}</span>
                                    {person.isGuest && <span className="person-role">Guest</span>}
                                </div>
                                <Button variant="ghost" size="sm" onClick={() => client.command("host:deny", { id: person.id })}>
                                    Deny
                                </Button>
                                <Button size="sm" onClick={() => client.command("host:admit", { id: person.id })}>
                                    Admit
                                </Button>
                            </li>
                        ))}
                    </ul>
                </section>
            )}

            <section className="people-section">
                <div className="people-heading">
                    <h3>In the meeting ({people.length})</h3>
                    {moderator && people.some((p) => p.role === "participant" && p.media.audio) && (
                        <Button variant="ghost" size="sm" onClick={() => client.command("host:mute-all")}>
                            Mute all
                        </Button>
                    )}
                </div>
                <ul>
                    {people.map((person) => (
                        <li key={person.id} className="person">
                            <Avatar name={person.name} size="sm" />
                            <div className="person-info">
                                <span className="person-name">
                                    {person.name}
                                    {person.id === self.id ? " (You)" : ""}
                                </span>
                                <span className="person-role">
                                    {[ROLE_LABEL[person.role], person.isGuest && "Guest", person.recording && "Recording"]
                                        .filter(Boolean)
                                        .join(" · ")}
                                </span>
                            </div>
                            <span className="person-status">
                                {person.handRaisedAt && <PanToolIcon className="is-hand" titleAccess="Hand raised" />}
                                {person.media.audio ? (
                                    <MicIcon titleAccess="Microphone on" />
                                ) : (
                                    <MicOffIcon className="is-off" titleAccess="Muted" />
                                )}
                                {person.media.video ? (
                                    <VideocamIcon titleAccess="Camera on" />
                                ) : (
                                    <VideocamOffIcon className="is-off" titleAccess="Camera off" />
                                )}
                            </span>
                            <PersonActions person={person} self={self} client={client} onRemove={onRemove} />
                        </li>
                    ))}
                </ul>
            </section>

            {moderator && settings && (
                <section className="people-section host-controls">
                    <div className="people-heading">
                        <h3>Host controls</h3>
                    </div>
                    <Switch label="Waiting room" description="Approve people before they join" checked={settings.waitingRoom} onChange={set("waitingRoom")} />
                    <Switch label="Lock meeting" description="Stop anyone new from joining" checked={settings.locked} onChange={set("locked")} />
                    <Switch label="Allow chat" checked={settings.allowChat} onChange={set("allowChat")} />
                    <Switch label="Allow screen sharing" checked={settings.allowScreenShare} onChange={set("allowScreenShare")} />
                    <Switch label="Mute on entry" checked={settings.muteOnEntry} onChange={set("muteOnEntry")} />
                </section>
            )}
        </div>
    );
}
