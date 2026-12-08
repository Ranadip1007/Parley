import { useEffect, useRef, useState } from "react";

const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Animates a number from its previous value to `target` with an ease-out curve.
 * Starts only when `active` is true (e.g. once the element is on screen).
 */
export default function useCountUp(target, { duration = 1100, active = true } = {}) {
    const [value, setValue] = useState(0);
    // Last value shown, so a new target animates from where the number currently is
    const shownRef = useRef(0);

    useEffect(() => {
        if (!active) return undefined;
        const from = shownRef.current;
        const show = (next) => {
            shownRef.current = next;
            setValue(next);
        };
        if (from === target || prefersReducedMotion()) {
            show(target);
            return undefined;
        }

        let frame;
        const start = performance.now();
        const step = (now) => {
            const progress = Math.min(1, (now - start) / duration);
            const eased = 1 - (1 - progress) ** 3;
            show(from + (target - from) * eased);
            if (progress < 1) frame = requestAnimationFrame(step);
        };
        frame = requestAnimationFrame(step);
        return () => cancelAnimationFrame(frame);
    }, [target, duration, active]);

    return value;
}
