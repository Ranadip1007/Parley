import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

/**
 * Dropdown menu. `trigger` receives props to spread onto its button;
 * `children` receives a close() function.
 */
export default function Menu({ trigger, children, align = "end", side = "bottom", className = "" }) {
    const [open, setOpen] = useState(false);
    const [shift, setShift] = useState(0);
    const rootRef = useRef(null);
    const listRef = useRef(null);
    const close = useCallback(() => setOpen(false), []);

    useEffect(() => {
        if (!open) return undefined;
        const outside = (event) => {
            if (!rootRef.current.contains(event.target)) close();
        };
        const escape = (event) => {
            if (event.key === "Escape") {
                event.stopPropagation();
                close();
                rootRef.current.querySelector("button")?.focus();
            }
        };
        document.addEventListener("pointerdown", outside);
        document.addEventListener("keydown", escape, true);
        return () => {
            document.removeEventListener("pointerdown", outside);
            document.removeEventListener("keydown", escape, true);
        };
    }, [open, close]);

    // Keep the popup inside the viewport
    useLayoutEffect(() => {
        if (!open) {
            setShift(0);
            return;
        }
        const box = listRef.current.getBoundingClientRect();
        const margin = 8;
        if (box.left < margin) setShift(margin - box.left);
        else if (box.right > window.innerWidth - margin) setShift(window.innerWidth - margin - box.right);
    }, [open]);

    return (
        <div className={`menu ${className}`} ref={rootRef}>
            {trigger({
                onClick: () => setOpen((value) => !value),
                "aria-expanded": open,
                "aria-haspopup": "menu"
            })}
            {open && (
                <div
                    className={`menu-popup menu-${side} menu-align-${align}`}
                    role="menu"
                    ref={listRef}
                    style={shift ? { marginLeft: shift, marginRight: -shift } : undefined}
                >
                    {children(close)}
                </div>
            )}
        </div>
    );
}

export const MenuItem = ({ icon, children, danger, className = "", ...props }) => (
    <button type="button" role="menuitem" className={`menu-item ${danger ? "is-danger" : ""} ${className}`} {...props}>
        {icon}
        <span>{children}</span>
    </button>
);
