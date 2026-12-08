import { Router } from "express";
import {
    login,
    register,
    refreshToken,
    logout,
    getUserHistory,
    addToHistory,
    getUserProfile
} from "../controllers/user.controller.js";
import { authenticate } from "../middleware/auth.middleware.js";

const router = Router();

// Public routes
router.route("/login").post(login);
router.route("/register").post(register);
router.route("/refresh-token").post(refreshToken);
router.route("/logout").post(logout);

// Protected routes (require authentication)
router.route("/profile").get(authenticate, getUserProfile);
router.route("/add_to_activity").post(authenticate, addToHistory);
router.route("/get_all_activity").get(authenticate, getUserHistory);

export default router;
