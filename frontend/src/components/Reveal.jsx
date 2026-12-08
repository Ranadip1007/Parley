import { useEffect, useRef, useState } from "react";

/**
 * Fades and slides its content in the first time it scrolls into view.
 * `delay` (seconds) staggers neighbouring items. Content is shown immediately
 * when IntersectionObserver is unavailable; reduced motion is handled in CSS.
 */
export const useInView = (options = { threshold: 0.15, rootMargin: "0px 0px -40px 0px" }) => {
    const ref = useRef(null);
    const [visible, setVisible] = useState(() => typeof IntersectionObserver === "undefined");

    useEffect(() => {
        const node = ref.current;
        if (visible || !node) return undefined;
        const observer = new IntersectionObserver(([entry]) => {
            if (entry.isIntersecting) {
                setVisible(true);
                observer.disconnect();
            }
        }, options);
        observer.observe(node);
        return () => observer.disconnect();
        // Options are fixed for the element's lifetime
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [visible]);

    return [ref, visible];
};

export default function Reveal({ as: Tag = "div", delay = 0, className = "", style, children, ...props }) {
    const [ref, visible] = useInView();

    return (
        <Tag
            ref={ref}
            className={`reveal ${visible ? "is-visible" : ""} ${className}`}
            style={delay ? { ...style, "--reveal-delay": `${delay}s` } : style}
            {...props}
        >
            {children}
        </Tag>
    );
}
