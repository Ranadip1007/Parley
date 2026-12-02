import mongoose, { Schema } from "mongoose";

const participantSchema = new Schema({
    userId: {
        type: Schema.Types.ObjectId,
        ref: "User",
        required: true
    },
    username: {
        type: String,
        required: true
    },
    // Display name used in the call
    name: {
        type: String,
        default: null
    },
    role: {
        type: String,
        enum: ["host", "co-host", "participant"],
        default: "participant"
    },
    joinedAt: {
        type: Date,
        default: null
    },
    leftAt: {
        type: Date,
        default: null
    },
    duration: {
        type: Number, // in seconds
        default: 0
    }
});

const meetingSchema = new Schema(
    {
        meetingCode: {
            type: String,
            required: true,
            unique: true
        },
        title: {
            type: String,
            default: "Parley meeting",
            maxlength: 120
        },
        description: {
            type: String,
            default: "",
            maxlength: 500
        },
        // Null when a guest started the room
        hostId: {
            type: Schema.Types.ObjectId,
            ref: "User",
            default: null
        },
        hostUsername: {
            type: String,
            default: "Guest"
        },
        meetingType: {
            type: String,
            enum: ["instant", "scheduled"],
            default: "instant"
        },
        scheduledTime: {
            type: Date,
            default: null
        },
        startTime: {
            type: Date,
            default: null
        },
        endTime: {
            type: Date,
            default: null
        },
        duration: {
            type: Number, // in minutes, across all sessions
            default: 0
        },
        totalSeconds: {
            type: Number,
            default: 0
        },
        status: {
            type: String,
            enum: ["scheduled", "active", "ended"],
            default: "scheduled"
        },
        // True once the owner ends the meeting for everyone
        endedByHost: {
            type: Boolean,
            default: false
        },
        participants: [participantSchema],
        // Display names of people who joined without an account
        guests: [String],
        // Users who removed this meeting from their own history
        hiddenFor: [{ type: Schema.Types.ObjectId, ref: "User" }],
        settings: {
            allowScreenShare: { type: Boolean, default: true },
            allowChat: { type: Boolean, default: true },
            allowRecording: { type: Boolean, default: true },
            muteOnEntry: { type: Boolean, default: false },
            videoOnEntry: { type: Boolean, default: true },
            waitingRoom: { type: Boolean, default: false },
            locked: { type: Boolean, default: false }
        },
        recording: {
            isRecorded: { type: Boolean, default: false },
            recordingStartTime: { type: Date, default: null },
            recordingEndTime: { type: Date, default: null }
        },
        chatHistory: [{
            sender: String,
            message: String,
            timestamp: {
                type: Date,
                default: Date.now
            }
        }]
    },
    {
        timestamps: true
    }
);

meetingSchema.index({ hostId: 1, createdAt: -1 });
meetingSchema.index({ "participants.userId": 1, createdAt: -1 });

const Meeting = mongoose.model("Meeting", meetingSchema);

export { Meeting };
