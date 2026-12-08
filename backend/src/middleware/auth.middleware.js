import httpStatus from "http-status";
import { verifyAccessToken } from "../utils/jwt.js";
import { User } from "../models/user.model.js";

/** Resolve a bearer token to an active user, or null. */
export const userFromToken = async (token) => {
    if (typeof token !== "string" || !token) return null;
    try {
        const decoded = verifyAccessToken(token);
        const user = await User.findById(decoded.userId).select("-password -refreshTokens");
        return user && user.isActive ? user : null;
    } catch {
        return null;
    }
};

/**
 * Authentication middleware to verify the JWT access token.
 */
export const authenticate = async (req, res, next) => {
    const authHeader = req.headers.authorization;

    if (!authHeader || !authHeader.startsWith("Bearer ")) {
        return res.status(httpStatus.UNAUTHORIZED).json({
            message: "Access denied. No token provided."
        });
    }

    const user = await userFromToken(authHeader.substring(7));

    if (!user) {
        return res.status(httpStatus.UNAUTHORIZED).json({
            message: "Invalid or expired token"
        });
    }

    req.user = user;
    return next();
};

/**
 * Authorization middleware to check user roles
 * @param  {...string} allowedRoles - Roles that are allowed to access the route
 */
export const authorize = (...allowedRoles) => (req, res, next) => {
    if (!req.user) {
        return res.status(httpStatus.UNAUTHORIZED).json({ message: "User not authenticated" });
    }

    if (!allowedRoles.includes(req.user.role)) {
        return res.status(httpStatus.FORBIDDEN).json({
            message: "Access denied. Insufficient permissions."
        });
    }

    return next();
};
