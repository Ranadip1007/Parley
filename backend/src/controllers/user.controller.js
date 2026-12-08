import httpStatus from "http-status";
import bcrypt from "bcrypt";
import { User } from "../models/user.model.js";
import { Meeting } from "../models/meeting.model.js";
import {
    generateAccessToken,
    generateRefreshToken,
    verifyRefreshToken,
    hashToken
} from "../utils/jwt.js";
import { text, meetingCode, USERNAME_PATTERN, EMAIL_PATTERN } from "../utils/validate.js";
import { presentMeeting } from "./meeting.controller.js";

const MAX_SESSIONS = 5;

const publicUser = (user) => ({
    id: user._id,
    name: user.name,
    username: user.username,
    email: user.email,
    role: user.role,
    profilePicture: user.profilePicture,
    createdAt: user.createdAt
});

const tokenPayload = (user) => ({
    userId: user._id,
    username: user.username,
    role: user.role
});

const fail = (res, error, message) => {
    console.error(`${message}:`, error);
    return res.status(httpStatus.INTERNAL_SERVER_ERROR).json({ message: `${message}. Please try again.` });
};

const startSession = async (user) => {
    const accessToken = generateAccessToken(tokenPayload(user));
    const refreshToken = generateRefreshToken(tokenPayload(user));

    await User.updateOne(
        { _id: user._id },
        {
            $set: { lastLogin: new Date() },
            $push: { refreshTokens: { $each: [hashToken(refreshToken)], $slice: -MAX_SESSIONS } }
        }
    );

    return { accessToken, refreshToken, user: publicUser(user) };
};

/** Sign in with username (or email) and password. */
const login = async (req, res) => {
    const identifier = text(req.body?.username).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    if (!identifier || !password) {
        return res.status(httpStatus.BAD_REQUEST).json({
            message: "Username and password are required"
        });
    }

    try {
        const user = await User.findOne(
            identifier.includes("@")
                ? { $or: [{ email: identifier }, { username: identifier }] }
                : { username: identifier }
        );

        // Same answer for unknown user and wrong password, so accounts cannot be probed.
        const isPasswordCorrect = user ? await bcrypt.compare(password, user.password) : false;

        if (!user || !isPasswordCorrect) {
            return res.status(httpStatus.UNAUTHORIZED).json({
                message: "Invalid username or password"
            });
        }

        if (!user.isActive) {
            return res.status(httpStatus.FORBIDDEN).json({
                message: "Account is inactive. Please contact support."
            });
        }

        return res.status(httpStatus.OK).json({
            message: "Login successful",
            ...(await startSession(user))
        });
    } catch (error) {
        return fail(res, error, "Login failed");
    }
};

/** Create an account and sign the new user in. */
const register = async (req, res) => {
    const name = text(req.body?.name);
    const username = text(req.body?.username).toLowerCase();
    const email = text(req.body?.email).toLowerCase();
    const password = typeof req.body?.password === "string" ? req.body.password : "";

    const errors = {};
    if (!name || name.length > 60) errors.name = "Enter your name (up to 60 characters)";
    if (!USERNAME_PATTERN.test(username)) {
        errors.username = "Use 3-30 letters, numbers, dots, dashes or underscores";
    }
    if (email && !EMAIL_PATTERN.test(email)) errors.email = "Enter a valid email address";
    if (password.length < 8 || Buffer.byteLength(password) > 72) {
        errors.password = "Use between 8 and 72 characters";
    }

    if (Object.keys(errors).length) {
        return res.status(httpStatus.BAD_REQUEST).json({
            message: Object.values(errors)[0],
            errors
        });
    }

    try {
        const existingUser = await User.findOne({
            $or: [{ username }, ...(email ? [{ email }] : [])]
        });

        if (existingUser) {
            const field = existingUser.username === username ? "username" : "email";
            const message = `That ${field} is already registered`;
            return res.status(httpStatus.CONFLICT).json({ message, errors: { [field]: message } });
        }

        const user = await User.create({
            name,
            username,
            // Omit empty email entirely so the sparse unique index ignores it
            ...(email ? { email } : {}),
            password: await bcrypt.hash(password, 10)
        });

        return res.status(httpStatus.CREATED).json({
            message: "Account created successfully",
            ...(await startSession(user))
        });
    } catch (error) {
        if (error.code === 11000) {
            return res.status(httpStatus.CONFLICT).json({
                message: "That username or email is already registered"
            });
        }
        return fail(res, error, "Registration failed");
    }
};

/** Exchange a refresh token for a new access token. */
const refreshToken = async (req, res) => {
    const token = text(req.body?.refreshToken);

    if (!token) {
        return res.status(httpStatus.BAD_REQUEST).json({ message: "Refresh token is required" });
    }

    let decoded;
    try {
        decoded = verifyRefreshToken(token);
    } catch {
        return res.status(httpStatus.UNAUTHORIZED).json({ message: "Invalid or expired refresh token" });
    }

    try {
        const user = await User.findOne({ _id: decoded.userId, refreshTokens: hashToken(token) });

        if (!user || !user.isActive) {
            return res.status(httpStatus.UNAUTHORIZED).json({ message: "Invalid refresh token" });
        }

        return res.status(httpStatus.OK).json({
            accessToken: generateAccessToken(tokenPayload(user))
        });
    } catch (error) {
        return fail(res, error, "Could not refresh the session");
    }
};

/** Revoke the refresh token for this device. */
const logout = async (req, res) => {
    const token = text(req.body?.refreshToken);
    try {
        if (token) {
            await User.updateOne(
                { refreshTokens: hashToken(token) },
                { $pull: { refreshTokens: hashToken(token) } }
            );
        }
        return res.status(httpStatus.OK).json({ message: "Signed out" });
    } catch (error) {
        return fail(res, error, "Sign out failed");
    }
};

/** Meetings the user hosted or attended, newest first. */
const getUserHistory = async (req, res) => {
    try {
        const userId = req.user._id;

        const meetings = await Meeting.find({
            $or: [{ hostId: userId }, { "participants.userId": userId }],
            hiddenFor: { $ne: userId }
        })
            .select("-chatHistory")
            .sort({ createdAt: -1 })
            .limit(100);

        return res.status(httpStatus.OK).json(meetings.map((meeting) => presentMeeting(meeting, userId)));
    } catch (error) {
        return fail(res, error, "Failed to retrieve history");
    }
};

/** Record that the user opened a meeting code. */
const addToHistory = async (req, res) => {
    const code = meetingCode(req.body?.meeting_code);

    if (!code) {
        return res.status(httpStatus.BAD_REQUEST).json({ message: "A valid meeting code is required" });
    }

    try {
        const userId = req.user._id;

        const meeting = await Meeting.findOneAndUpdate(
            { meetingCode: code },
            {
                $setOnInsert: {
                    meetingCode: code,
                    hostId: userId,
                    hostUsername: req.user.username,
                    title: `${req.user.name}'s meeting`.slice(0, 120)
                }
            },
            { upsert: true, new: true }
        );

        await Meeting.updateOne({ _id: meeting._id }, { $pull: { hiddenFor: userId } });
        await Meeting.updateOne(
            { _id: meeting._id, "participants.userId": { $ne: userId } },
            { $push: { participants: { userId, username: req.user.username } } }
        );

        return res.status(httpStatus.CREATED).json({
            message: "Meeting added to history",
            meetingId: meeting._id
        });
    } catch (error) {
        return fail(res, error, "Failed to add to history");
    }
};

/** Current user profile */
const getUserProfile = async (req, res) =>
    res.status(httpStatus.OK).json({ user: publicUser(req.user) });

export {
    login,
    register,
    refreshToken,
    logout,
    getUserHistory,
    addToHistory,
    getUserProfile
};
