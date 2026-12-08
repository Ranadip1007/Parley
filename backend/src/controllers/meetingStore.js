/**
 * Persistence for live meetings. Writes for one meeting run in order, and
 * use atomic updates so concurrent events never overwrite each other.
 * A database failure is logged and never interrupts the live call.
 */
import { Meeting } from "../models/meeting.model.js";

const queues = new Map();

const enqueue = (code, task) => {
    const next = (queues.get(code) || Promise.resolve())
        .then(task)
        .catch((error) => console.error(`Meeting persistence error (${code}):`, error.message));
    queues.set(code, next);
    next.finally(() => {
        if (queues.get(code) === next) queues.delete(code);
    });
    return next;
};

export const flushWrites = () => Promise.all([...queues.values()]);

export const findMeeting = async (code) => {
    // Let pending writes land first, so a fast rejoin sees current data
    await queues.get(code);
    return Meeting.findOne({ meetingCode: code }).select("-chatHistory").lean();
};

export const recordJoin = (code, room, participant) =>
    enqueue(code, async () => {
        // Rooms made only of guests are never stored
        if (!participant.userId && !room.ownerId) return;

        await Meeting.updateOne(
            { meetingCode: code },
            {
                $setOnInsert: {
                    meetingCode: code,
                    hostId: room.ownerId,
                    hostUsername: room.ownerUsername || "Guest",
                    title: room.title || "Parley meeting",
                    settings: room.settings
                }
            },
            { upsert: true }
        );

        // Includes guests who arrived before the meeting was first stored
        const guests = [...room.participants.values()].filter((p) => !p.userId).map((p) => p.name);
        if (!participant.userId) guests.push(participant.name);
        if (guests.length) {
            await Meeting.updateOne({ meetingCode: code }, { $addToSet: { guests: { $each: guests } } });
        }

        // Mark the session active; startTime only moves when a new session begins
        await Meeting.updateOne(
            { meetingCode: code },
            { $set: { status: "active", startTime: room.startedAt, endTime: null } }
        );

        if (!participant.userId) return;

        const joinedAt = new Date(participant.joinedAt);
        const role = participant.role === "cohost" ? "co-host" : participant.role;

        await Meeting.updateOne(
            { meetingCode: code, "participants.userId": { $ne: participant.userId } },
            { $push: { participants: { userId: participant.userId, username: participant.username, role } } }
        );
        await Meeting.updateOne(
            { meetingCode: code, "participants.userId": participant.userId },
            {
                $set: {
                    "participants.$.name": participant.name,
                    "participants.$.joinedAt": joinedAt,
                    "participants.$.leftAt": null,
                    "participants.$.role": role
                },
                $pull: { hiddenFor: participant.userId }
            }
        );

        if (participant.userId === room.ownerId) {
            await Meeting.updateOne({ meetingCode: code }, { $set: { endedByHost: false } });
        }
    });

export const recordLeave = (code, participant) =>
    enqueue(code, async () => {
        if (!participant.userId) return;
        await Meeting.updateOne(
            { meetingCode: code, "participants.userId": participant.userId },
            {
                $set: { "participants.$.leftAt": new Date() },
                $inc: { "participants.$.duration": Math.round((Date.now() - participant.joinedAt) / 1000) }
            }
        );
    });

export const recordSessionEnd = (code, startedAt, { byOwner = false } = {}) =>
    enqueue(code, async () => {
        const seconds = Math.max(0, Math.round((Date.now() - startedAt.getTime()) / 1000));
        const meeting = await Meeting.findOneAndUpdate(
            { meetingCode: code },
            {
                $set: { status: "ended", endTime: new Date(), ...(byOwner ? { endedByHost: true } : {}) },
                $inc: { totalSeconds: seconds }
            },
            { new: true, projection: { totalSeconds: 1 } }
        );
        if (meeting) {
            await Meeting.updateOne(
                { _id: meeting._id },
                { $set: { duration: Math.round(meeting.totalSeconds / 60) } }
            );
        }
    });

export const recordChat = (code, { sender, text, at }) =>
    enqueue(code, () =>
        Meeting.updateOne(
            { meetingCode: code },
            { $push: { chatHistory: { $each: [{ sender, message: text, timestamp: at }], $slice: -500 } } }
        )
    );

export const recordSettings = (code, changes) =>
    enqueue(code, () =>
        Meeting.updateOne(
            { meetingCode: code },
            { $set: Object.fromEntries(Object.entries(changes).map(([key, value]) => [`settings.${key}`, value])) }
        )
    );

export const recordRecording = (code, active) =>
    enqueue(code, () =>
        Meeting.updateOne(
            { meetingCode: code },
            {
                $set: active
                    ? { "recording.isRecorded": true, "recording.recordingStartTime": new Date() }
                    : { "recording.recordingEndTime": new Date() }
            }
        )
    );
