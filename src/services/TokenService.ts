import { createHash, randomUUID } from 'crypto';
import mongoose from 'mongoose';
import { IRefreshSession, IUser, RefreshSession, User } from '../models';
import { UserStatus } from '../types/enums';
import {
  AppError,
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
} from '../utils';

export interface IssuedTokens {
  accessToken: string;
  refreshToken: string;
  refreshExpiresAt: Date;
}

export interface ClientInfo {
  ipAddress?: string;
  userAgent?: string;
}

const clientFields = (client: ClientInfo): ClientInfo => ({
  ipAddress: client.ipAddress,
  userAgent: client.userAgent?.slice(0, 500),
});

const hashTokenId = (tokenId: string): string =>
  createHash('sha256').update(tokenId).digest('hex');

const signTokens = (user: IUser, sessionId: string, tokenId: string): IssuedTokens => {
  const userId = user._id.toString();
  const refreshToken = generateRefreshToken({
    userId,
    tokenVersion: user.tokenVersion,
    sessionId,
    tokenId,
  });

  return {
    accessToken: generateAccessToken({
      userId,
      email: user.email,
      role: user.role,
      tokenVersion: user.tokenVersion,
      sessionId,
    }),
    refreshToken,
    refreshExpiresAt: new Date(verifyRefreshToken(refreshToken).exp * 1000),
  };
};

export class TokenService {
  /** Start a new session after login or registration. */
  static async startSession(user: IUser, client: ClientInfo): Promise<IssuedTokens> {
    const sessionId = new mongoose.Types.ObjectId();
    const tokenId = randomUUID();
    const tokens = signTokens(user, sessionId.toString(), tokenId);

    await RefreshSession.create({
      _id: sessionId,
      userId: user._id,
      currentTokenHash: hashTokenId(tokenId),
      expiresAt: tokens.refreshExpiresAt,
      ...clientFields(client),
    });

    return tokens;
  }

  /** Exchange a refresh token for a new pair. Each refresh token works once. */
  static async rotate(
    token: string,
    client: ClientInfo
  ): Promise<{ user: IUser; tokens: IssuedTokens }> {
    let decoded;
    try {
      decoded = verifyRefreshToken(token);
    } catch {
      throw AppError.unauthorized('Invalid or expired refresh token');
    }

    // Tokens issued before rotation existed carry no session
    if (!decoded.sessionId || !decoded.tokenId) {
      throw AppError.unauthorized('Invalid or expired refresh token');
    }

    const user = await User.findById(decoded.userId);
    if (!user) {
      throw AppError.unauthorized('User not found');
    }
    if (user.status === UserStatus.INACTIVE) {
      throw AppError.forbidden('Your account has been deactivated');
    }
    if (user.tokenVersion !== decoded.tokenVersion) {
      throw AppError.unauthorized('Token has been revoked');
    }

    const nextTokenId = randomUUID();
    const tokens = signTokens(user, decoded.sessionId, nextTokenId);

    const rotated = await RefreshSession.findOneAndUpdate(
      {
        _id: decoded.sessionId,
        currentTokenHash: hashTokenId(decoded.tokenId),
        revokedAt: null,
      },
      {
        currentTokenHash: hashTokenId(nextTokenId),
        expiresAt: tokens.refreshExpiresAt,
        ...clientFields(client),
      }
    );

    if (!rotated) {
      // The signature is valid but this is not the newest token: it was already
      // used, so someone may hold a stolen copy. End the whole session.
      await RefreshSession.updateOne(
        { _id: decoded.sessionId, revokedAt: null },
        { revokedAt: new Date() }
      );
      throw AppError.unauthorized('Token has been revoked');
    }

    return { user, tokens };
  }

  static async isActive(sessionId: string): Promise<boolean> {
    return (await RefreshSession.exists({ _id: sessionId, revokedAt: null })) !== null;
  }

  static async listActive(userId: string): Promise<IRefreshSession[]> {
    return RefreshSession.find({
      userId,
      revokedAt: null,
      expiresAt: { $gt: new Date() },
    }).sort({ updatedAt: -1 });
  }

  /** End one session of this user. Returns false if there is no such session. */
  static async end(userId: string, sessionId: string): Promise<boolean> {
    const result = await RefreshSession.updateOne(
      { _id: sessionId, userId, revokedAt: null },
      { revokedAt: new Date() }
    );
    return result.modifiedCount === 1;
  }

  /** End every session of this user, optionally keeping one. */
  static async endAll(userId: string, exceptSessionId?: string): Promise<number> {
    const result = await RefreshSession.updateMany(
      {
        userId,
        revokedAt: null,
        ...(exceptSessionId && { _id: { $ne: exceptSessionId } }),
      },
      { revokedAt: new Date() }
    );
    return result.modifiedCount;
  }
}
