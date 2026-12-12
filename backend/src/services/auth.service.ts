import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { ConflictError } from '../errors/AppError';
import { IUserRepository, UserRecord } from '../repositories/user.repository';

const BCRYPT_COST = 10;

export interface UserDto {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  createdAt: Date;
}

export interface AuthResult {
  user: UserDto;
  token: string;
}

export interface RegisterParams {
  name: string;
  email: string;
  password: string;
}

/**
 * Handles user registration, credential verification, and JWT issuance.
 */
export class AuthService {
  constructor(
    private readonly userRepository: IUserRepository,
    private readonly jwtSecret: string,
    private readonly jwtExpiresIn: string,
  ) {}

  /**
   * Registers a new standard USER account, enforcing lowercase unique emails and bcrypt hashing.
   */
  async register(params: RegisterParams): Promise<AuthResult> {
    const normalizedEmail = params.email.trim().toLowerCase();
    const normalizedName = params.name.trim();

    const existing = await this.userRepository.findByEmail(normalizedEmail);
    if (existing) {
      throw new ConflictError('An account with this email already exists', 'DUPLICATE_EMAIL');
    }

    const passwordHash = await bcrypt.hash(params.password, BCRYPT_COST);
    const created = await this.userRepository.create({
      name: normalizedName,
      email: normalizedEmail,
      passwordHash,
    });

    const token = this.signToken(created);
    return {
      user: this.toUserDto(created),
      token,
    };
  }

  private signToken(user: UserRecord): string {
    return jwt.sign(
      { sub: user.id, role: user.role },
      this.jwtSecret,
      { expiresIn: this.jwtExpiresIn as jwt.SignOptions['expiresIn'] },
    );
  }

  private toUserDto(user: UserRecord): UserDto {
    return {
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      createdAt: user.createdAt,
    };
  }
}
