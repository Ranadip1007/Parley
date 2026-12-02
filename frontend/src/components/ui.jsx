import { forwardRef, useId } from "react";
import { Link } from "react-router-dom";
import { appName } from "../environment";
import { initials, toneFor } from "../utils/meeting";

const cx = (...names) => names.filter(Boolean).join(" ");

export const Button = forwardRef(function Button(
    { variant = "primary", size = "md", block, loading, icon, children, className, disabled, type = "button", to, ...props },
    ref
) {
    const classes = cx("btn", `btn-${variant}`, `btn-${size}`, block && "btn-block", className);
    const content = (
        <>
            {loading ? <Spinner size="sm" /> : icon}
            {children && <span>{children}</span>}
        </>
    );

    if (to) {
        return (
            <Link ref={ref} to={to} className={classes} {...props}>
                {content}
            </Link>
        );
    }

    return (
        <button ref={ref} type={type} className={classes} disabled={disabled || loading} {...props}>
            {content}
        </button>
    );
});

export const IconButton = forwardRef(function IconButton({ label, className, children, ...props }, ref) {
    return (
        <button ref={ref} type="button" className={cx("icon-btn", className)} aria-label={label} title={label} {...props}>
            {children}
        </button>
    );
});

export const Field = ({ label, error, hint, optional, trailing, as: Tag = "input", className, ...props }) => {
    const id = useId();
    const describedBy = error || hint ? `${id}-help` : undefined;

    return (
        <div className={cx("field", error && "field-invalid", className)}>
            {label && (
                <label htmlFor={id}>
                    {label}
                    {optional && <span className="field-optional">Optional</span>}
                </label>
            )}
            <div className="field-control">
                <Tag id={id} aria-invalid={Boolean(error)} aria-describedby={describedBy} {...props} />
                {trailing}
            </div>
            {describedBy && (
                <p id={describedBy} className="field-help">
                    {error || hint}
                </p>
            )}
        </div>
    );
};

export const Switch = ({ label, description, checked, onChange, disabled }) => (
    <label className={cx("switch-row", disabled && "is-disabled")}>
        <span className="switch-text">
            <span className="switch-label">{label}</span>
            {description && <span className="switch-description">{description}</span>}
        </span>
        <input
            type="checkbox"
            role="switch"
            checked={checked}
            disabled={disabled}
            onChange={(event) => onChange(event.target.checked)}
        />
        <span className="switch-track" aria-hidden="true" />
    </label>
);

export const Spinner = ({ size = "md", label }) => (
    <span className={cx("spinner", `spinner-${size}`)} role="status" aria-label={label || "Loading"} />
);

export const Avatar = ({ name, size = "md", className }) => (
    <span className={cx("avatar", `avatar-${size}`, `tone-${toneFor(name)}`, className)} aria-hidden="true">
        {initials(name)}
    </span>
);

/** Parley logo: a speech bubble on the brand gradient (same artwork as public/favicon.svg). */
export const BrandMark = () => {
    const gradientId = `brand-${useId().replace(/:/g, "")}`;
    return (
        <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
            <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="32" y2="32" gradientUnits="userSpaceOnUse">
                    <stop offset="0" stopColor="#5b47f0" />
                    <stop offset="0.55" stopColor="#8b4cf0" />
                    <stop offset="1" stopColor="#0fb5a6" />
                </linearGradient>
            </defs>
            <rect width="32" height="32" rx="9" fill={`url(#${gradientId})`} />
            <path
                d="M10.5 8h11a3.5 3.5 0 0 1 3.5 3.5v6a3.5 3.5 0 0 1-3.5 3.5H15l-4.2 3.4a.6.6 0 0 1-1-.47V21a3.5 3.5 0 0 1-2.8-3.5v-6A3.5 3.5 0 0 1 10.5 8z"
                fill="#fff"
            />
            <circle className="brand-dot" cx="12" cy="14.5" r="1.5" fill="#5b47f0" />
            <circle className="brand-dot" cx="16" cy="14.5" r="1.5" fill="#0fb5a6" />
            <circle className="brand-dot" cx="20" cy="14.5" r="1.5" fill="#5b47f0" />
        </svg>
    );
};

export const Brand = ({ to = "/" }) => (
    <Link to={to} className="brand">
        <BrandMark />
        <span>{appName}</span>
    </Link>
);

export const EmptyState = ({ icon, title, children, action }) => (
    <div className="empty-state">
        {icon && <div className="empty-icon">{icon}</div>}
        <h3>{title}</h3>
        {children && <p>{children}</p>}
        {action}
    </div>
);
