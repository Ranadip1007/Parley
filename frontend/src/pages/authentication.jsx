import { useState } from "react";
import { Link, Navigate, useLocation, useSearchParams } from "react-router-dom";
import VisibilityIcon from "@mui/icons-material/VisibilityRounded";
import VisibilityOffIcon from "@mui/icons-material/VisibilityOffRounded";
import CheckIcon from "@mui/icons-material/CheckCircleRounded";
import { Brand, Button, Field, IconButton } from "../components/ui";
import ThemeToggle from "../components/ThemeToggle";
import { useAuth } from "../contexts/AuthContext";
import { useToast } from "../contexts/ToastContext";
import { errorMessage } from "../api/client";
import "../styles/auth.css";

const EMPTY = { name: "", username: "", email: "", password: "" };

const validate = (values, registering) => {
    const errors = {};
    const username = values.username.trim().toLowerCase();

    if (!username) errors.username = "Enter your username";
    if (!values.password) errors.password = "Enter your password";

    if (registering) {
        if (!values.name.trim()) errors.name = "Enter your name";
        if (username && !/^[a-z0-9._-]{3,30}$/.test(username)) {
            errors.username = "Use 3-30 letters, numbers, dots, dashes or underscores";
        }
        if (values.email.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email.trim())) {
            errors.email = "Enter a valid email address";
        }
        if (values.password && (values.password.length < 8 || values.password.length > 72)) {
            errors.password = "Use between 8 and 72 characters";
        }
    }
    return errors;
};

export const passwordStrength = (password) => {
    if (!password) return 0;
    let score = 0;
    if (password.length >= 8) score += 1;
    if (password.length >= 12) score += 1;
    if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score += 1;
    if (/\d/.test(password) && /[^A-Za-z0-9]/.test(password)) score += 1;
    return Math.max(1, score);
};

const STRENGTH = ["", "Weak", "Fair", "Good", "Strong"];

export default function Authentication() {
    const { user, login, register } = useAuth();
    const toast = useToast();
    const location = useLocation();
    const [params, setParams] = useSearchParams();
    const registering = params.get("mode") === "register";

    const [values, setValues] = useState(EMPTY);
    const [errors, setErrors] = useState({});
    const [formError, setFormError] = useState("");
    const [busy, setBusy] = useState(false);
    const [showPassword, setShowPassword] = useState(false);

    const destination = location.state?.from || "/home";
    if (user) return <Navigate to={destination} replace />;

    const bind = (key) => ({
        name: key,
        value: values[key],
        error: errors[key],
        onChange: (event) => {
            setValues((current) => ({ ...current, [key]: event.target.value }));
            setErrors((current) => ({ ...current, [key]: undefined }));
            setFormError("");
        }
    });

    const switchMode = (toRegister) => {
        setErrors({});
        setFormError("");
        setParams(toRegister ? { mode: "register" } : {}, { replace: true, state: location.state });
    };

    const submit = async (event) => {
        event.preventDefault();
        if (busy) return;
        const found = validate(values, registering);
        setErrors(found);
        if (Object.keys(found).length) return;

        setBusy(true);
        setFormError("");
        try {
            const username = values.username.trim().toLowerCase();
            const account = registering
                ? await register({
                      name: values.name.trim(),
                      username,
                      email: values.email.trim(),
                      password: values.password
                  })
                : await login(username, values.password);
            toast(registering ? `Welcome, ${account.name}!` : `Welcome back, ${account.name}`, "success");
            // The redirect happens as soon as the user is set
        } catch (error) {
            setErrors(error.response?.data?.errors || {});
            setFormError(errorMessage(error));
            setBusy(false);
        }
    };

    const strength = passwordStrength(values.password);

    return (
        <div className="auth">
            <ThemeToggle className="corner-toggle" />
            <aside className="auth-side">
                <Brand />
                <div>
                    <h2>
                        Your meetings, organised and <span className="gradient-text">in your control.</span>
                    </h2>
                    <ul className="stagger">
                        {[
                            "Schedule meetings and add them to your calendar",
                            "Host with a waiting room, lock and co-hosts",
                            "Revisit who joined and what was said"
                        ].map((line) => (
                            <li key={line}>
                                <CheckIcon />
                                {line}
                            </li>
                        ))}
                    </ul>
                </div>
                <p className="auth-side-foot">Guests can join from any invite link, no account needed.</p>
            </aside>

            <main className="auth-main">
                <div className="auth-mobile-brand">
                    <Brand />
                </div>
                <div className="auth-card card page-enter">
                    <h1>{registering ? "Create your account" : "Welcome back"}</h1>
                    <p className="auth-subtitle">
                        {registering ? "It takes less than a minute." : "Sign in to start and manage meetings."}
                    </p>

                    <div className={`segmented ${registering ? "is-second" : ""}`} role="tablist" aria-label="Account">
                        <button type="button" role="tab" aria-selected={!registering} onClick={() => switchMode(false)}>
                            Sign in
                        </button>
                        <button type="button" role="tab" aria-selected={registering} onClick={() => switchMode(true)}>
                            Create account
                        </button>
                    </div>

                    <form onSubmit={submit} noValidate key={registering ? "register" : "login"} className="auth-form">
                        {registering && (
                            <Field label="Full name" autoComplete="name" maxLength={60} autoFocus {...bind("name")} />
                        )}
                        <Field
                            label={registering ? "Username" : "Username or email"}
                            autoComplete="username"
                            autoCapitalize="none"
                            spellCheck={false}
                            autoFocus={!registering}
                            {...bind("username")}
                        />
                        {registering && (
                            <Field label="Email" optional type="email" autoComplete="email" {...bind("email")} />
                        )}
                        <Field
                            label="Password"
                            type={showPassword ? "text" : "password"}
                            autoComplete={registering ? "new-password" : "current-password"}
                            maxLength={72}
                            trailing={
                                <IconButton
                                    label={showPassword ? "Hide password" : "Show password"}
                                    onClick={() => setShowPassword((value) => !value)}
                                >
                                    {showPassword ? <VisibilityOffIcon fontSize="small" /> : <VisibilityIcon fontSize="small" />}
                                </IconButton>
                            }
                            {...bind("password")}
                        />
                        {registering && values.password && (
                            <div className={`strength strength-${strength}`}>
                                <div>
                                    <i />
                                    <i />
                                    <i />
                                    <i />
                                </div>
                                <span>{STRENGTH[strength]}</span>
                            </div>
                        )}

                        {formError && (
                            <p className="notice notice-error" role="alert">
                                {formError}
                            </p>
                        )}

                        <Button type="submit" size="lg" block loading={busy}>
                            {registering ? "Create account" : "Sign in"}
                        </Button>
                    </form>

                    <p className="auth-foot">
                        Just joining someone's meeting? <Link to="/">Continue as guest</Link>
                    </p>
                </div>
            </main>
        </div>
    );
}
