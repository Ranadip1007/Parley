import { useCallback, useEffect, useRef, useState } from "react";
import { api, errorMessage } from "./client";

const REFRESH_INTERVAL = 20000;

/** The signed-in user's meetings, refreshed while the page is visible. */
export default function useMeetings() {
    const [state, setState] = useState({ meetings: [], loading: true, error: null });
    const mounted = useRef(true);
    const latestRequest = useRef(0);

    const reload = useCallback(async () => {
        latestRequest.current += 1;
        const request = latestRequest.current;
        try {
            const { data } = await api.get("/users/get_all_activity");
            if (mounted.current && request === latestRequest.current) {
                setState({ meetings: data, loading: false, error: null });
            }
        } catch (error) {
            if (mounted.current && request === latestRequest.current) {
                setState((current) => ({ ...current, loading: false, error: errorMessage(error) }));
            }
        }
    }, []);

    useEffect(() => {
        mounted.current = true;
        reload();
        const refresh = () => document.visibilityState === "visible" && reload();
        const timer = setInterval(refresh, REFRESH_INTERVAL);
        document.addEventListener("visibilitychange", refresh);
        return () => {
            mounted.current = false;
            clearInterval(timer);
            document.removeEventListener("visibilitychange", refresh);
        };
    }, [reload]);

    return { ...state, reload };
}

const STALE_AFTER = 12 * 60 * 60 * 1000;

export const isUpcoming = (meeting, now = Date.now()) =>
    meeting.meetingType === "scheduled" &&
    meeting.status === "scheduled" &&
    Boolean(meeting.scheduledTime) &&
    new Date(meeting.scheduledTime).getTime() > now - STALE_AFTER;
