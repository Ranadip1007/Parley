import { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import CheckCircleIcon from "@mui/icons-material/CheckCircleRounded";
import ErrorIcon from "@mui/icons-material/ErrorRounded";
import WarningIcon from "@mui/icons-material/WarningAmberRounded";
import InfoIcon from "@mui/icons-material/InfoRounded";
import CloseIcon from "@mui/icons-material/CloseRounded";

const ToastContext = createContext(() => {});

/** toast(message, type?, { action, duration, id }) */
export const useToast = () => useContext(ToastContext);

const ICONS = {
    success: CheckCircleIcon,
    error: ErrorIcon,
    warning: WarningIcon,
    info: InfoIcon
};

const MAX_VISIBLE = 4;

const Toast = ({ toast, onDismiss }) => {
    const [paused, setPaused] = useState(false);
    const Icon = ICONS[toast.type] || InfoIcon;

    useEffect(() => {
        if (paused) return undefined;
        const timer = setTimeout(() => onDismiss(toast.key), toast.duration);
        return () => clearTimeout(timer);
    }, [paused, toast, onDismiss]);

    return (
        <div
            className={`toast toast-${toast.type}`}
            role={toast.type === "error" ? "alert" : "status"}
            onMouseEnter={() => setPaused(true)}
            onMouseLeave={() => setPaused(false)}
        >
            <Icon className="toast-icon" fontSize="small" />
            <span className="toast-message">{toast.message}</span>
            {toast.action && (
                <button
                    type="button"
                    className="toast-action"
                    onClick={() => {
                        toast.action.onClick();
                        onDismiss(toast.key);
                    }}
                >
                    {toast.action.label}
                </button>
            )}
            <button type="button" className="toast-close" aria-label="Dismiss" onClick={() => onDismiss(toast.key)}>
                <CloseIcon fontSize="small" />
            </button>
        </div>
    );
};

export const ToastProvider = ({ children }) => {
    const [toasts, setToasts] = useState([]);
    const counter = useRef(0);

    const dismiss = useCallback((key) => {
        setToasts((list) => list.filter((item) => item.key !== key));
    }, []);

    const toast = useCallback((message, type = "info", options = {}) => {
        counter.current += 1;
        const id = options.id || message;
        const next = {
            key: counter.current,
            id,
            message,
            type,
            action: options.action,
            duration: options.duration || (type === "error" || options.action ? 6000 : 3500)
        };
        // Repeats replace the earlier copy instead of stacking
        setToasts((list) => [...list.filter((item) => item.id !== id), next].slice(-MAX_VISIBLE));
    }, []);

    return (
        <ToastContext.Provider value={toast}>
            {children}
            <div className="toast-stack">
                {toasts.map((item) => (
                    <Toast key={item.key} toast={item} onDismiss={dismiss} />
                ))}
            </div>
        </ToastContext.Provider>
    );
};
