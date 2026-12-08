import crypto from "node:crypto";
import httpStatus from "http-status";
import { Meeting } from "../models/meeting.model.js";
import { text, meetingCode, meetingSettings } from "../utils/validate.js";
import { getLiveRoom, endLiveRoom } from "./socketManager.js";

const CODE_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";
const MAX_SCHEDULE_AHEAD_MS = 2 * 365 * 24 * 60 * 60 * 1000;

const randomBlock = (length) =>
    Array.from({ length }, () => CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)]).join("");

/** Readable, hard-to-guess codes such as "kfp-w8mn-3tq". */
const generateMeetingCode = () => `${randomBlock(3)}-${randomBlock(4)}-${randomBlock(3)}`;

const createUnique = async (fields) => {
    for (let attempt = 0; attempt < 5; attempt += 1) {
        try {
            return await Meeting.create({ ...fields, meetingCode: generateMeetingCode() });
        } catch (error) {
            if (error.code !== 11000) throw error;
        }
    }
    throw new Error("Could not generate a unique meeting code");
};

/** Client-facing summary of a meeting for one user. */
export const presentMeeting = (meeting, userId) => {
    const live = getLiveRoom(meeting.meetingCode);
    let status = meeting.status;
    if (live?.participantCount) status = "active";
    else if (status === "active") status = "ended"; // left over from a server restart

    const attended = meeting.participants.filter((p) => p.joinedAt);
    const names = [
        ...attended.map((p) => p.name || p.username),
        ...(meeting.guests || []).map((guest) => `${guest} (guest)`)
    ];
    const hostEntry = meeting.participants.find(
        (p) => meeting.hostId && p.userId.toString() === meeting.hostId.toString()
    );

    return {
        id: meeting._id,
        meetingCode: meeting.meetingCode,
        title: meeting.title,
        description: meeting.description,
        hostUsername: meeting.hostUsername,
        hostName: hostEntry?.name || meeting.hostUsername,
        meetingType: meeting.meetingType,
        date: meeting.startTime || meeting.createdAt,
        createdAt: meeting.createdAt,
        scheduledTime: meeting.scheduledTime,
        startTime: meeting.startTime,
        endTime: meeting.endTime,
        duration: meeting.duration,
        totalSeconds: meeting.totalSeconds,
        status,
        endedByHost: meeting.endedByHost,
        isHost: Boolean(meeting.hostId) && meeting.hostId.toString() === userId.toString(),
        participantCount: names.length,
        participants: names,
        liveCount: live?.participantCount || 0,
        settings: meeting.settings
    };
};

const fail = (res, error, message) => {
    console.error(`${message}:`, error);
    return res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ message: `${message}. Please try again.` });
};

const notFound = (res) => res.status(httpStatus.NOT_FOUND).json({ message: "Meeting not found" });

/** Load a meeting by URL parameter, optionally requiring ownership. */
const findOwned = async (req, res, action) => {
    const code = meetingCode(req.params.meetingCode);
    const meeting = code && (await Meeting.findOne({ meetingCode: code }));
    if (!meeting) {
        notFound(res);
        return null;
    }
    if (!meeting.hostId || meeting.hostId.toString() !== req.user._id.toString()) {
        res.status(httpStatus.FORBIDDEN).json({ message: `Only the host can ${action} the meeting` });
        return null;
    }
    return meeting;
};

export const createInstantMeeting = async (req, res) => {
    try {
        const meeting = await createUnique({
            title: text(req.body?.title).slice(0, 120) || `${req.user.name}'s meeting`.slice(0, 120),
            description: text(req.body?.description).slice(0, 500),
            hostId: req.user._id,
            hostUsername: req.user.username,
            meetingType: "instant",
            settings: meetingSettings(req.body?.settings)
        });

        return res.status(httpStatus.CREATED).json({
            message: "Meeting created successfully",
            meeting: presentMeeting(meeting, req.user._id)
        });
    } catch (error) {
        return fail(res, error, "Failed to create meeting");
    }
};

export const scheduleMeeting = async (req, res) => {
    const scheduledTime = new Date(text(req.body?.scheduledTime));

    if (Number.isNaN(scheduledTime.getTime())) {
        return res.status(httpStatus.BAD_REQUEST).json({ message: "A valid date and time is required" });
    }
    const offset = scheduledTime.getTime() - Date.now();
    if (offset < -60 * 1000 || offset > MAX_SCHEDULE_AHEAD_MS) {
        return res.status(httpStatus.BAD_REQUEST).json({ message: "Choose a time in the future" });
    }

    try {
        const meeting = await createUnique({
            title: text(req.body?.title).slice(0, 120) || `${req.user.name}'s meeting`.slice(0, 120),
            description: text(req.body?.description).slice(0, 500),
            hostId: req.user._id,
            hostUsername: req.user.username,
            meetingType: "scheduled",
            scheduledTime,
            settings: meetingSettings(req.body?.settings)
        });

        return res.status(httpStatus.CREATED).json({
            message: "Meeting scheduled successfully",
            meeting: presentMeeting(meeting, req.user._id)
        });
    } catch (error) {
        return fail(res, error, "Failed to schedule meeting");
    }
};

/**
 * Public lobby preview. Exposes only what someone holding the code needs
 * before joining: no participant names, chat or account identifiers.
 */
export const previewMeeting = async (req, res) => {
    const code = meetingCode(req.params.meetingCode);
    if (!code) {
        return res.status(httpStatus.BAD_REQUEST).json({ message: "That meeting code is not valid" });
    }

    try {
        const meeting = await Meeting.findOne({ meetingCode: code }).populate("hostId", "name");
        const live = getLiveRoom(code);

        return res.status(httpStatus.OK).json({
            meetingCode: code,
            exists: Boolean(meeting),
            title: meeting?.title || null,
            hostName: meeting?.hostId?.name || null,
            scheduledTime: meeting?.scheduledTime || null,
            endedByHost: Boolean(meeting?.endedByHost),
            participantCount: live?.participantCount || 0,
            settings: {
                waitingRoom: live?.settings.waitingRoom ?? meeting?.settings?.waitingRoom ?? false,
                muteOnEntry: live?.settings.muteOnEntry ?? meeting?.settings?.muteOnEntry ?? false,
                videoOnEntry: meeting?.settings?.videoOnEntry ?? true,
                locked: live?.settings.locked ?? false
            }
        });
    } catch (error) {
        return fail(res, error, "Failed to load meeting");
    }
};

/** Full details (including chat history) for the host and past participants. */
export const getMeetingByCode = async (req, res) => {
    try {
        const code = meetingCode(req.params.meetingCode);
        const meeting = code && (await Meeting.findOne({ meetingCode: code }));
        if (!meeting) return notFound(res);

        const userId = req.user._id.toString();
        const isHost = meeting.hostId?.toString() === userId;
        const attended = meeting.participants.some((p) => p.userId.toString() === userId && p.joinedAt);

        if (!isHost && !attended) {
            return res.status(httpStatus.FORBIDDEN).json({ message: "You did not attend this meeting" });
        }

        return res.status(httpStatus.OK).json({
            meeting: {
                ...presentMeeting(meeting, req.user._id),
                chatHistory: meeting.chatHistory.map(({ sender, message, timestamp }) => ({
                    sender,
                    message,
                    timestamp
                }))
            }
        });
    } catch (error) {
        return fail(res, error, "Failed to get meeting");
    }
};

export const updateMeeting = async (req, res) => {
    try {
        const meeting = await findOwned(req, res, "update");
        if (!meeting) return undefined;

        const { title, description, scheduledTime, settings } = req.body || {};

        if (text(title)) meeting.title = text(title).slice(0, 120);
        if (typeof description === "string") meeting.description = description.trim().slice(0, 500);
        if (scheduledTime !== undefined) {
            const date = new Date(text(scheduledTime));
            if (Number.isNaN(date.getTime()) || date.getTime() < Date.now() - 60 * 1000) {
                return res.status(httpStatus.BAD_REQUEST).json({ message: "Choose a time in the future" });
            }
            meeting.scheduledTime = date;
            meeting.status = "scheduled";
            meeting.endedByHost = false;
        }
        for (const [key, value] of Object.entries(meetingSettings(settings))) {
            meeting.set(`settings.${key}`, value);
        }

        await meeting.save();

        return res.status(httpStatus.OK).json({
            message: "Meeting updated successfully",
            meeting: presentMeeting(meeting, req.user._id)
        });
    } catch (error) {
        return fail(res, error, "Failed to update meeting");
    }
};

export const endMeeting = async (req, res) => {
    try {
        const meeting = await findOwned(req, res, "end");
        if (!meeting) return undefined;

        await endLiveRoom(meeting.meetingCode, { byOwner: true });
        const updated = await Meeting.findByIdAndUpdate(
            meeting._id,
            { $set: { status: "ended", endedByHost: true, endTime: new Date() } },
            { new: true }
        );

        return res.status(httpStatus.OK).json({
            message: "Meeting ended successfully",
            meeting: presentMeeting(updated, req.user._id)
        });
    } catch (error) {
        return fail(res, error, "Failed to end meeting");
    }
};

/**
 * Hosts delete the meeting (cancelling it if scheduled); attendees only
 * remove it from their own history.
 */
export const removeMeeting = async (req, res) => {
    try {
        const code = meetingCode(req.params.meetingCode);
        const meeting = code && (await Meeting.findOne({ meetingCode: code }));
        if (!meeting) return notFound(res);

        const userId = req.user._id.toString();
        const isHost = meeting.hostId?.toString() === userId;
        const involved = isHost || meeting.participants.some((p) => p.userId.toString() === userId);
        if (!involved) return notFound(res);

        if (getLiveRoom(code)?.participantCount && isHost) {
            return res.status(httpStatus.CONFLICT).json({
                message: "This meeting is live. End it before deleting."
            });
        }

        if (isHost) await meeting.deleteOne();
        else await Meeting.updateOne({ _id: meeting._id }, { $addToSet: { hiddenFor: req.user._id } });

        return res.status(httpStatus.OK).json({ message: isHost ? "Meeting deleted" : "Removed from history" });
    } catch (error) {
        return fail(res, error, "Failed to delete meeting");
    }
};
