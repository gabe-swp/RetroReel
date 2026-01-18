import bcrypt from 'bcrypt';
import jwt, { SignOptions } from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';
import {
  createUser,
  getUserByEmail,
  getUserByUsername,
  getUserById,
  generateId,
  User,
} from '../db';

// Configuration
const JWT_SECRET = process.env.JWT_SECRET || 'gametok-dev-secret-change-in-production';
const JWT_EXPIRES_IN = 30 * 24 * 60 * 60; // 30 days in seconds
const SALT_ROUNDS = 10;

// Types
export interface AuthUser {
  id: string;
  username: string;
  email: string;
  isAdmin: boolean;
}

export interface JWTPayload {
  userId: string;
  email: string;
  username: string;
  isAdmin: boolean;
  iat: number;
  exp: number;
}

export interface AuthRequest extends Request {
  user?: AuthUser;
}

// ============ Auth Functions ============

/**
 * Register a new user
 */
export async function register(
  username: string,
  email: string,
  password: string
): Promise<{ user: AuthUser; token: string }> {
  // Validate input
  if (!username || username.length < 3) {
    throw new AuthError('Username must be at least 3 characters', 'INVALID_USERNAME');
  }
  if (!email || !email.includes('@')) {
    throw new AuthError('Invalid email address', 'INVALID_EMAIL');
  }
  if (!password || password.length < 6) {
    throw new AuthError('Password must be at least 6 characters', 'INVALID_PASSWORD');
  }

  // Check if email already exists
  const existingEmail = getUserByEmail(email.toLowerCase());
  if (existingEmail) {
    throw new AuthError('Email already registered', 'EMAIL_EXISTS');
  }

  // Check if username already exists
  const existingUsername = getUserByUsername(username);
  if (existingUsername) {
    throw new AuthError('Username already taken', 'USERNAME_EXISTS');
  }

  // Hash password
  const passwordHash = await bcrypt.hash(password, SALT_ROUNDS);

  // Create user
  const userId = generateId('user');
  const dbUser = createUser({
    id: userId,
    username,
    email: email.toLowerCase(),
    password_hash: passwordHash,
    is_admin: 0,
  });

  const authUser = userToAuthUser(dbUser);
  const token = generateToken(authUser);

  return { user: authUser, token };
}

/**
 * Login with email and password
 */
export async function login(
  email: string,
  password: string
): Promise<{ user: AuthUser; token: string }> {
  // Find user by email
  const dbUser = getUserByEmail(email.toLowerCase());
  if (!dbUser) {
    throw new AuthError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  // Verify password
  const passwordValid = await bcrypt.compare(password, dbUser.password_hash);
  if (!passwordValid) {
    throw new AuthError('Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const authUser = userToAuthUser(dbUser);
  const token = generateToken(authUser);

  return { user: authUser, token };
}

/**
 * Verify a JWT token and return the user
 */
export function verifyToken(token: string): AuthUser | null {
  try {
    const payload = jwt.verify(token, JWT_SECRET) as JWTPayload;
    return {
      id: payload.userId,
      username: payload.username,
      email: payload.email,
      isAdmin: payload.isAdmin,
    };
  } catch {
    return null;
  }
}

/**
 * Generate a JWT token for a user
 */
export function generateToken(user: AuthUser): string {
  const payload: Omit<JWTPayload, 'iat' | 'exp'> = {
    userId: user.id,
    email: user.email,
    username: user.username,
    isAdmin: user.isAdmin,
  };
  const options: SignOptions = { expiresIn: JWT_EXPIRES_IN };
  return jwt.sign(payload, JWT_SECRET, options);
}

/**
 * Get user from database by ID (refreshes from DB)
 */
export function getUserFromDB(userId: string): AuthUser | null {
  const dbUser = getUserById(userId);
  if (!dbUser) return null;
  return userToAuthUser(dbUser);
}

// ============ Middleware ============

/**
 * Express middleware to require authentication
 * Adds `req.user` if authenticated
 */
export function authMiddleware(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void {
  // Get token from Authorization header
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required', code: 'NO_TOKEN' });
    return;
  }

  const token = authHeader.substring(7);
  const user = verifyToken(token);

  if (!user) {
    res.status(401).json({ error: 'Invalid or expired token', code: 'INVALID_TOKEN' });
    return;
  }

  req.user = user;
  next();
}

/**
 * Express middleware for optional authentication
 * Adds `req.user` if token is valid, but doesn't require it
 */
export function optionalAuthMiddleware(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.substring(7);
    const user = verifyToken(token);
    if (user) {
      req.user = user;
    }
  }
  next();
}

/**
 * Express middleware to require admin role
 * Must be used after authMiddleware
 */
export function adminMiddleware(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): void {
  if (!req.user) {
    res.status(401).json({ error: 'Authentication required', code: 'NO_TOKEN' });
    return;
  }

  if (!req.user.isAdmin) {
    res.status(403).json({ error: 'Admin access required', code: 'NOT_ADMIN' });
    return;
  }

  next();
}

// ============ Helper Functions ============

function userToAuthUser(dbUser: User): AuthUser {
  return {
    id: dbUser.id,
    username: dbUser.username,
    email: dbUser.email,
    isAdmin: dbUser.is_admin === 1,
  };
}

// ============ Custom Error Class ============

export class AuthError extends Error {
  code: string;

  constructor(message: string, code: string) {
    super(message);
    this.code = code;
    this.name = 'AuthError';
  }
}
