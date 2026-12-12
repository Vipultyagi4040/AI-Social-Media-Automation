import bcrypt from 'bcryptjs';
import { ConflictError, UnauthorizedError } from '../lib/errors.js';
import { signAuthToken } from '../middleware/auth.js';
import { userRepository } from '../repositories/userRepository.js';

export const authService = {
  async register(email: string, password: string, name?: string) {
    const existing = await userRepository.findByEmail(email);
    if (existing) {
      throw new ConflictError('An account with this email already exists');
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const derivedName = name?.trim() || email.split('@')[0] || 'Marketer';
    const user = await userRepository.create({
      email,
      passwordHash,
      name: derivedName,
    });

    const token = signAuthToken({
      sub: user.id,
      email: user.email,
      name: user.name,
    });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        createdAt: user.createdAt.toISOString(),
      },
    };
  },

  async login(email: string, password: string) {
    const user = await userRepository.findByEmail(email);
    if (!user) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const valid = await bcrypt.compare(password, user.passwordHash);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password');
    }

    const token = signAuthToken({
      sub: user.id,
      email: user.email,
      name: user.name,
    });

    return {
      token,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        createdAt: user.createdAt.toISOString(),
      },
    };
  },

  async getCurrentUser(userId: string) {
    const user = await userRepository.findById(userId);
    if (!user) {
      throw new UnauthorizedError('User session no longer valid');
    }
    return {
      ...user,
      createdAt: user.createdAt.toISOString(),
    };
  },
};
