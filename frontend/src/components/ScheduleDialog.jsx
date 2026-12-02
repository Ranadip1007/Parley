import { useState } from "react";
import Modal from "./Modal";
import { Button, Field, Switch } from "./ui";
import { api, errorMessage } from "../api/client";
import { useToast } from "../contexts/ToastContext";
import { toLocalInputValue } from "../utils/meeting";

const nextHalfHour = () => {
    const date = new Date(Date.now() + 30 * 60 * 1000);
    date.setMinutes(date.getMinutes() > 30 ? 60 : 30, 0, 0);
    return date;
};

/** Create a scheduled meeting, or edit `meeting` when provided. */
export default function ScheduleDialog({ meeting, defaultTitle, onClose, onSaved }) {
    const toast = useToast();
    const editing = Boolean(meeting);
    const [values, setValues] = useState(() => ({
        title: meeting?.title || defaultTitle,
        description: meeting?.description || "",
        when: toLocalInputValue(meeting ? new Date(meeting.scheduledTime) : nextHalfHour()),
        waitingRoom: meeting?.settings?.waitingRoom ?? true,
        muteOnEntry: meeting?.settings?.muteOnEntry ?? false
    }));
    const [errors, setErrors] = useState({});
    const [busy, setBusy] = useState(false);

    const set = (key, value) => {
        setValues((current) => ({ ...current, [key]: value }));
        setErrors({});
    };

    const submit = async (event) => {
        event.preventDefault();
        const date = new Date(values.when);
        const found = {};
        if (!values.title.trim()) found.title = "Give your meeting a title";
        if (Number.isNaN(date.getTime())) found.when = "Choose a date and time";
        else if (date.getTime() < Date.now() - 60 * 1000) found.when = "Choose a time in the future";
        setErrors(found);
        if (Object.keys(found).length) return;

        const body = {
            title: values.title.trim(),
            description: values.description.trim(),
            scheduledTime: date.toISOString(),
            settings: { waitingRoom: values.waitingRoom, muteOnEntry: values.muteOnEntry }
        };

        setBusy(true);
        try {
            if (editing) await api.put(`/meetings/${meeting.meetingCode}`, body);
            else await api.post("/meetings/schedule", body);
            toast(editing ? "Meeting updated" : "Meeting scheduled", "success");
            await onSaved();
            onClose();
        } catch (error) {
            setErrors({ form: errorMessage(error) });
            setBusy(false);
        }
    };

    return (
        <Modal
            title={editing ? "Edit meeting" : "Schedule a meeting"}
            onClose={onClose}
            footer={
                <>
                    <Button variant="ghost" onClick={onClose}>
                        Cancel
                    </Button>
                    <Button type="submit" form="schedule-form" loading={busy}>
                        {editing ? "Save changes" : "Schedule"}
                    </Button>
                </>
            }
        >
            <form id="schedule-form" onSubmit={submit} noValidate>
                <Field
                    label="Title"
                    value={values.title}
                    maxLength={120}
                    data-autofocus
                    error={errors.title}
                    onChange={(event) => set("title", event.target.value)}
                />
                <Field
                    label="Date and time"
                    type="datetime-local"
                    value={values.when}
                    min={toLocalInputValue(new Date())}
                    error={errors.when}
                    onChange={(event) => set("when", event.target.value)}
                />
                <Field
                    as="textarea"
                    label="Description"
                    optional
                    rows={3}
                    maxLength={500}
                    value={values.description}
                    onChange={(event) => set("description", event.target.value)}
                />
                <Switch
                    label="Waiting room"
                    description="You approve people before they join"
                    checked={values.waitingRoom}
                    onChange={(value) => set("waitingRoom", value)}
                />
                <Switch
                    label="Mute participants on entry"
                    checked={values.muteOnEntry}
                    onChange={(value) => set("muteOnEntry", value)}
                />
                {errors.form && (
                    <p className="notice notice-error" role="alert">
                        {errors.form}
                    </p>
                )}
            </form>
        </Modal>
    );
}
