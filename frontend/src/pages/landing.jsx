import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import VideocamIcon from "@mui/icons-material/VideocamRounded";
import MicIcon from "@mui/icons-material/MicRounded";
import MicOffIcon from "@mui/icons-material/MicOffRounded";
import CallEndIcon from "@mui/icons-material/CallEndRounded";
import PresentIcon from "@mui/icons-material/PresentToAllRounded";
import ChatIcon from "@mui/icons-material/ForumRounded";
import ShieldIcon from "@mui/icons-material/AdminPanelSettingsRounded";
import RecordIcon from "@mui/icons-material/RadioButtonCheckedRounded";
import EventIcon from "@mui/icons-material/EventAvailableRounded";
import ArrowIcon from "@mui/icons-material/ArrowForwardRounded";
import LinkIcon from "@mui/icons-material/LinkRounded";
import MenuIcon from "@mui/icons-material/MenuRounded";
import CloseIcon from "@mui/icons-material/CloseRounded";
import { Avatar, Brand, Button, IconButton } from "../components/ui";
import Reveal, { useInView } from "../components/Reveal";
import ThemeToggle from "../components/ThemeToggle";
import useCountUp from "../hooks/useCountUp";
import { useAuth } from "../contexts/AuthContext";
import { appName } from "../environment";
import { generateMeetingCode, parseMeetingCode } from "../utils/meeting";
import "../styles/landing.css";

const PEOPLE = ["Maya Chen", "Leo Martins", "Priya Nair", "Sam Okafor"];
const CHATTER = ["Looks great from here 👏", "Sharing the roadmap now", "Can everyone hear me?", "Love this idea 🎉"];

const FEATURES = [
    { icon: VideocamIcon, title: "Clear video and audio", text: "Direct browser-to-browser calls with echo cancellation and noise suppression." },
    { icon: PresentIcon, title: "Screen sharing", text: "Present a screen, window or tab. The layout puts it front and centre." },
    { icon: ChatIcon, title: "Chat and reactions", text: "Message the room, raise your hand or react without interrupting." },
    { icon: ShieldIcon, title: "Host controls", text: "Waiting room, meeting lock, co-hosts, mute and remove participants." },
    { icon: RecordIcon, title: "Local recording", text: "Hosts record to their own device. Everyone sees when it's on." },
    { icon: EventIcon, title: "Schedule and history", text: "Plan ahead, add to your calendar and revisit past meetings and chats." }
];

const STEPS = [
    ["Start or schedule", "Open a room instantly or pick a time that suits everyone."],
    ["Share the link", "Send one invite link. Guests don't need an account."],
    ["Meet in your browser", "Check your camera in the lobby, then join. Nothing to install."]
];

const HIGHLIGHTS = [
    { value: 12, label: "people per meeting" },
    { value: 0, label: "downloads or plug-ins" },
    { value: 100, suffix: "%", label: "in your browser" },
    { value: 5, label: "keyboard shortcuts" }
];

const NAV_LINKS = [
    ["#features", "Features"],
    ["#how", "How it works"]
];

const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Animated, decorative preview of a call that tilts towards the pointer. */
const HeroPreview = () => {
    const [tick, setTick] = useState(0);
    const ref = useRef(null);

    useEffect(() => {
        if (prefersReducedMotion()) return undefined;
        const timer = setInterval(() => setTick((n) => n + 1), 2400);
        return () => clearInterval(timer);
    }, []);

    const tilt = (event) => {
        if (event.pointerType !== "mouse" || prefersReducedMotion()) return;
        const box = ref.current.getBoundingClientRect();
        const x = (event.clientX - box.left) / box.width - 0.5;
        const y = (event.clientY - box.top) / box.height - 0.5;
        ref.current.style.setProperty("--tilt-x", `${(-y * 8).toFixed(2)}deg`);
        ref.current.style.setProperty("--tilt-y", `${(x * 10).toFixed(2)}deg`);
    };

    const reset = () => {
        ref.current.style.setProperty("--tilt-x", "0deg");
        ref.current.style.setProperty("--tilt-y", "0deg");
    };

    const speaker = tick % PEOPLE.length;

    return (
        <div className="hero-preview" aria-hidden="true" ref={ref} onPointerMove={tilt} onPointerLeave={reset}>
            <div className="mock">
                <div className="mock-bar">
                    <span />
                    <span />
                    <span />
                    <p>Weekly design sync</p>
                    <em className="mock-live">Live</em>
                </div>
                <div className="mock-grid">
                    {PEOPLE.map((person, index) => (
                        <div key={person} className={`mock-tile tone-bg-${index} ${speaker === index ? "is-speaking" : ""}`}>
                            <Avatar name={person} size="lg" />
                            <p>
                                {index === 3 ? <MicOffIcon /> : <MicIcon />}
                                {person.split(" ")[0]}
                            </p>
                        </div>
                    ))}
                </div>
                <div className="mock-controls">
                    <i>
                        <MicIcon />
                    </i>
                    <i>
                        <VideocamIcon />
                    </i>
                    <i>
                        <PresentIcon />
                    </i>
                    <i className="is-leave">
                        <CallEndIcon />
                    </i>
                </div>
            </div>
            <div className="mock-bubble" key={tick}>
                <Avatar name={PEOPLE[speaker]} size="sm" />
                <span>{CHATTER[speaker]}</span>
            </div>
        </div>
    );
};

const Highlight = ({ value, suffix = "", label, delay }) => {
    const [ref, visible] = useInView();
    const shown = useCountUp(value, { active: visible });

    return (
        <li ref={ref} className={`highlight reveal ${visible ? "is-visible" : ""}`} style={{ "--reveal-delay": `${delay}s` }}>
            <strong>
                {Math.round(shown)}
                {suffix}
            </strong>
            <span>{label}</span>
        </li>
    );
};

/** Sticky header: gains a shadow once the page scrolls; links fold into a menu on phones. */
const LandingNav = ({ user }) => {
    const [scrolled, setScrolled] = useState(false);
    const [menuOpen, setMenuOpen] = useState(false);

    useEffect(() => {
        const update = () => setScrolled(window.scrollY > 8);
        update();
        window.addEventListener("scroll", update, { passive: true });
        return () => window.removeEventListener("scroll", update);
    }, []);

    useEffect(() => {
        if (!menuOpen) return undefined;
        const close = (event) => event.key === "Escape" && setMenuOpen(false);
        document.addEventListener("keydown", close);
        return () => document.removeEventListener("keydown", close);
    }, [menuOpen]);

    return (
        <header className={`landing-nav ${scrolled || menuOpen ? "is-scrolled" : ""}`}>
            <div className="container landing-nav-inner">
                <Brand />
                <nav aria-label="Main">
                    {NAV_LINKS.map(([href, label]) => (
                        <a key={href} className="nav-anchor" href={href}>
                            {label}
                        </a>
                    ))}
                    <ThemeToggle />
                    {user ? (
                        <Button to="/home">Open dashboard</Button>
                    ) : (
                        <>
                            <Button variant="ghost" to="/auth" className="hide-mobile">
                                Sign in
                            </Button>
                            <Button to="/auth?mode=register">
                                Sign up<span className="hide-mobile">&nbsp;free</span>
                            </Button>
                        </>
                    )}
                    <IconButton
                        label={menuOpen ? "Close menu" : "Open menu"}
                        className="nav-menu-toggle"
                        aria-expanded={menuOpen}
                        aria-controls="landing-menu"
                        onClick={() => setMenuOpen((open) => !open)}
                    >
                        {menuOpen ? <CloseIcon /> : <MenuIcon />}
                    </IconButton>
                </nav>
            </div>
            {menuOpen && (
                <div id="landing-menu" className="nav-sheet container">
                    {NAV_LINKS.map(([href, label]) => (
                        <a key={href} href={href} onClick={() => setMenuOpen(false)}>
                            {label}
                        </a>
                    ))}
                    {!user && (
                        <Link to="/auth" onClick={() => setMenuOpen(false)}>
                            Sign in
                        </Link>
                    )}
                </div>
            )}
        </header>
    );
};

export default function LandingPage() {
    const navigate = useNavigate();
    const { user } = useAuth();
    const [code, setCode] = useState("");
    const [error, setError] = useState("");

    const join = (event) => {
        event.preventDefault();
        const parsed = parseMeetingCode(code);
        if (!parsed) {
            setError("Enter a valid meeting code or invite link");
            return;
        }
        navigate(`/${parsed}`);
    };

    const start = () => navigate(user ? "/home" : `/${generateMeetingCode()}`);

    return (
        <div className="landing">
            <div className="landing-glow" aria-hidden="true">
                <span />
                <span />
                <span />
            </div>

            <LandingNav user={user} />

            <main>
                <section className="hero container">
                    <div className="hero-copy">
                        <p className="hero-badge">
                            <span /> Free video meetings, right in your browser
                        </p>
                        <h1>
                            Talk face to face, <em className="gradient-text">from anywhere.</em>
                        </h1>
                        <p className="hero-lead">
                            {appName} brings your team into one room in seconds. Share your screen, chat, and stay in
                            control as host, with nothing to install.
                        </p>

                        <div className="hero-actions">
                            <Button size="lg" icon={<VideocamIcon />} onClick={start}>
                                {user ? "Go to dashboard" : "Start a meeting"}
                            </Button>
                            <form className="join-form" onSubmit={join} noValidate>
                                <LinkIcon aria-hidden="true" />
                                <input
                                    value={code}
                                    aria-label="Meeting code or link"
                                    aria-invalid={Boolean(error)}
                                    placeholder="Enter a code or link"
                                    onChange={(event) => {
                                        setCode(event.target.value);
                                        setError("");
                                    }}
                                />
                                <Button type="submit" variant="secondary" disabled={!code.trim()}>
                                    Join
                                </Button>
                            </form>
                        </div>
                        <p className="hero-error" role="alert">
                            {error}
                        </p>
                    </div>
                    <HeroPreview />
                </section>

                <section className="container" aria-label="Highlights">
                    <ul className="highlights">
                        {HIGHLIGHTS.map((item, index) => (
                            <Highlight key={item.label} {...item} delay={index * 0.08} />
                        ))}
                    </ul>
                </section>

                <section id="features" className="section container">
                    <Reveal as="header" className="section-header">
                        <p className="eyebrow">Features</p>
                        <h2>Everything a good meeting needs</h2>
                        <p>Built for small teams, classes and catch-ups, with the controls a host actually uses.</p>
                    </Reveal>
                    <ul className="feature-grid">
                        {FEATURES.map(({ icon: Icon, title, text }, index) => (
                            <Reveal as="li" key={title} delay={(index % 3) * 0.08} className="feature card card-lift">
                                <span className={`feature-icon tone-${index}`}>
                                    <Icon />
                                </span>
                                <h3>{title}</h3>
                                <p>{text}</p>
                            </Reveal>
                        ))}
                    </ul>
                </section>

                <section id="how" className="section container">
                    <Reveal as="header" className="section-header">
                        <p className="eyebrow">How it works</p>
                        <h2>From idea to conversation in three steps</h2>
                    </Reveal>
                    <ol className="steps">
                        {STEPS.map(([title, text], index) => (
                            <Reveal as="li" key={title} delay={index * 0.12}>
                                <span>{index + 1}</span>
                                <h3>{title}</h3>
                                <p>{text}</p>
                            </Reveal>
                        ))}
                    </ol>
                </section>

                <section className="container">
                    <Reveal className="cta">
                        <div>
                            <h2>Ready when your team is</h2>
                            <p>Create an account to schedule meetings and keep your history.</p>
                        </div>
                        <Button size="lg" variant="light" to={user ? "/home" : "/auth?mode=register"} icon={<ArrowIcon />}>
                            {user ? "Open dashboard" : "Create free account"}
                        </Button>
                    </Reveal>
                </section>
            </main>

            <footer className="landing-footer container">
                <Brand />
                <nav aria-label="Footer">
                    {NAV_LINKS.map(([href, label]) => (
                        <a key={href} href={href}>
                            {label}
                        </a>
                    ))}
                    <Link to="/auth">Sign in</Link>
                </nav>
                <p>
                    © {new Date().getFullYear()} {appName}
                </p>
            </footer>
        </div>
    );
}
