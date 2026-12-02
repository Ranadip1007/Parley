import crypto from "node:crypto";
import jwt from "jsonwebtoken";

const ALGORITHM = "HS256";

/**
 * Generate JWT access token
 * @param {Object} payload - User data to encode in token
 * @returns {string} JWT token
 */
export const generateAccessToken = (payload) =>
    jwt.sign(payload, process.env.JWT_SECRET, {
        algorithm: ALGORITHM,
        expiresIn: process.env.JWT_EXPIRES_IN || "24h"
    });

/**
 * Generate JWT refresh token
 * @param {Object} payload - User data to encode in token
 * @returns {string} JWT refresh token
 */
export const generateRefreshToken = (payload) =>
    jwt.sign(payload, process.env.JWT_REFRESH_SECRET, {
        algorithm: ALGORITHM,
        expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || "7d",
        jwtid: crypto.randomUUID()
    });

export const verifyAccessToken = (token) =>
    jwt.verify(token, process.env.JWT_SECRET, { algorithms: [ALGORITHM] });

export const verifyRefreshToken = (token) =>
    jwt.verify(token, process.env.JWT_REFRESH_SECRET, { algorithms: [ALGORITHM] });

/** Refresh tokens are stored hashed so a database leak cannot replay them. */
export const hashToken = (token) => crypto.createHash("sha256").update(token).digest("hex");
