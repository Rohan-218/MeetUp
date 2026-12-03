import express from "express";
import { protect } from "../middleware/auth.middleware.js";
import {
    createMeeting,
    getMeeting,
    getMeetingStats,
    getSessionsDetails,
    getUserSessions
} from "../controllers/meeting.controller.js";

const meetingRouter = express.Router();

meetingRouter.use(protect);

meetingRouter.post("/", createMeeting);
meetingRouter.get("/stats", getMeetingStats);
meetingRouter.get("/sessions", getUserSessions);
meetingRouter.get("/sessions/:meetingId", getSessionsDetails);
meetingRouter.get("/:meetingId", getMeeting);

export default meetingRouter;