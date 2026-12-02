import { useCallback } from "react";
import { useToast } from "../contexts/ToastContext";
import { copyText, meetingLink } from "../utils/meeting";

export default function useCopyLink() {
    const toast = useToast();

    return useCallback(
        async (code) => {
            const copied = await copyText(meetingLink(code));
            if (copied) toast("Invite link copied", "success");
            else toast(`Copy this link: ${meetingLink(code)}`, "info", { duration: 10000 });
        },
        [toast]
    );
}
