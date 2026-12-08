import { Router } from "express";
import {
    createInstantMeeting,
    scheduleMeeting,
    previewMeeting,
    getMeetingByCode,
    updateMeeting,
    endMeeting,
    removeMeeting
} from "../controllers/meeting.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";

const router = Router();

// Public: guests need basic details in the lobby
router.route("/:meetingCode/preview").get(previewMeeting);

// Everything below requires authentication
router.use(authenticate);

router.route("/create").post(createInstantMeeting);
router.route("/schedule").post(scheduleMeeting);
router.route("/:meetingCode")
    .get(getMeetingByCode)
    .put(updateMeeting)
    .delete(removeMeeting);
router.route("/:meetingCode/end").post(endMeeting);

export default router;
