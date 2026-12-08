import { useEffect, useId, useRef } from "react";
import { createPortal } from "react-dom";
import CloseIcon from "@mui/icons-material/CloseRounded";
import { Button, IconButton } from "./ui";

const FOCUSABLE = 'button:not([disabled]), [href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function Modal({ title, onClose, children, footer, size = "md" }) {
    const titleId = useId();
    const dialogRef = useRef(null);
    const closeRef = useRef(onClose);
    closeRef.current = onClose;

    useEffect(() => {
        const previous = document.activeElement;
        const dialog = dialogRef.current;
        const initial = dialog.querySelector("[data-autofocus]") || dialog;
        initial.focus();

        const handleKey = (event) => {
            if (event.key === "Escape") {
                event.stopPropagation();
                closeRef.current();
                return;
            }
            if (event.key !== "Tab") return;
            const items = [...dialog.querySelectorAll(FOCUSABLE)];
            if (!items.length) return;
            const first = items[0];
            const last = items[items.length - 1];
            if (event.shiftKey && (document.activeElement === first || document.activeElement === dialog)) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && document.activeElement === last) {
                event.preventDefault();
                first.focus();
            }
        };

        document.addEventListener("keydown", handleKey, true);
        return () => {
            document.removeEventListener("keydown", handleKey, true);
            previous?.focus?.();
        };
    }, []);

    return createPortal(
        <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
            <div
                className={`modal modal-${size}`}
                role="dialog"
                aria-modal="true"
                aria-labelledby={titleId}
                tabIndex={-1}
                ref={dialogRef}
            >
                <header className="modal-header">
                    <h2 id={titleId}>{title}</h2>
                    <IconButton label="Close" onClick={onClose}>
                        <CloseIcon fontSize="small" />
                    </IconButton>
                </header>
                <div className="modal-body">{children}</div>
                {footer && <footer className="modal-footer">{footer}</footer>}
            </div>
        </div>,
        document.body
    );
}

export const ConfirmDialog = ({ title, message, confirmText = "Confirm", cancelText = "Cancel", danger = true, busy, onConfirm, onCancel }) => (
    <Modal
        title={title}
        onClose={onCancel}
        size="sm"
        footer={
            <>
                <Button variant="ghost" onClick={onCancel}>
                    {cancelText}
                </Button>
                <Button variant={danger ? "danger" : "primary"} onClick={onConfirm} loading={busy} data-autofocus>
                    {confirmText}
                </Button>
            </>
        }
    >
        <p className="modal-text">{message}</p>
    </Modal>
);
