import { useEffect, useLayoutEffect, useRef, useState } from "react";
import SendIcon from "@mui/icons-material/SendRounded";
import ChatIcon from "@mui/icons-material/ForumRounded";
import { EmptyState, IconButton } from "../components/ui";
import { formatTime } from "../utils/meeting";

const MAX_LENGTH = 2000;
const URL_PATTERN = /(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g;

export const Linkified = ({ text }) =>
    text.split(URL_PATTERN).map((part, index) =>
        index % 2 ? (
            <a key={index} href={part} target="_blank" rel="noopener noreferrer">
                {part}
            </a>
        ) : (
            part
        )
    );

export default function ChatPanel({ messages, selfId, disabled, draft, onDraftChange, onSend }) {
    const listRef = useRef(null);
    const stickToBottom = useRef(true);
    const inputRef = useRef(null);
    const [sending, setSending] = useState(false);

    useLayoutEffect(() => {
        const list = listRef.current;
        const last = messages[messages.length - 1];
        if (stickToBottom.current || last?.senderId === selfId) list.scrollTop = list.scrollHeight;
    }, [messages, selfId]);

    // Focus the box on desktop only, so phones don't pop the keyboard
    useEffect(() => {
        if (window.matchMedia?.("(pointer: fine)").matches) inputRef.current?.focus();
    }, []);

    const send = async () => {
        const text = draft.trim();
        if (!text || sending || disabled) return;
        setSending(true);
        const sent = await onSend(text);
        setSending(false);
        if (sent) onDraftChange("");
        inputRef.current?.focus();
    };

    return (
        <>
            <div
                className="chat-list"
                ref={listRef}
                role="log"
                aria-live="polite"
                onScroll={(event) => {
                    const { scrollTop, scrollHeight, clientHeight } = event.currentTarget;
                    stickToBottom.current = scrollHeight - scrollTop - clientHeight < 60;
                }}
            >
                {!messages.length && (
                    <EmptyState icon={<ChatIcon />} title="No messages yet">
                        Messages are visible to everyone in the meeting.
                    </EmptyState>
                )}
                {messages.map((message, index) => {
                    const own = message.senderId === selfId;
                    const previous = messages[index - 1];
                    const grouped = previous?.senderId === message.senderId && message.at - previous.at < 120000;
                    return (
                        <div key={message.id} className={`message ${own ? "is-own" : ""} ${grouped ? "is-grouped" : ""}`}>
                            {!grouped && (
                                <p className="message-meta">
                                    <strong>{own ? "You" : message.sender}</strong>
                                    <time dateTime={new Date(message.at).toISOString()}>{formatTime(message.at)}</time>
                                </p>
                            )}
                            <p className="message-body">
                                <Linkified text={message.text} />
                            </p>
                        </div>
                    );
                })}
            </div>
            <form
                className="chat-form"
                onSubmit={(event) => {
                    event.preventDefault();
                    send();
                }}
            >
                <textarea
                    ref={inputRef}
                    rows={1}
                    value={draft}
                    maxLength={MAX_LENGTH}
                    disabled={disabled}
                    aria-label="Message"
                    placeholder={disabled ? "The host turned off chat" : "Message everyone"}
                    onChange={(event) => onDraftChange(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
                            event.preventDefault();
                            send();
                        }
                    }}
                />
                <IconButton label="Send message" type="submit" className="chat-send" disabled={disabled || sending || !draft.trim()}>
                    <SendIcon fontSize="small" />
                </IconButton>
            </form>
        </>
    );
}
