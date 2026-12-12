import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { UserRole } from '@prisma/client';
import { ConflictError, UnauthorizedError } from '../errors/AppError';
import { IUserRepository, UserRecord } from '../repositories/user.repository';

const BCRYPT_COST = 10;
// Pre-computed dummy bcrypt hash (cost 10) used when an email is unknown so timing stays uniform.
const DUMMY_BCRYPT_HASH = '$2b$10$CwTycUXWue0Thq9StjUM0uJ8d2P0fB7p3T4H4hT1C2q9zT7xZ6K9m';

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

export interface LoginParams {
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

  /**
   * Authenticates a user by email and password, returning identical errors for unknown emails
   * and wrong passwords while performing constant-time bcrypt verification.
   */
  async login(params: LoginParams): Promise<AuthResult> {
    const normalizedEmail = params.email.trim().toLowerCase();
    const user = await this.userRepository.findByEmail(normalizedEmail);

    const hashToCompare = user ? user.passwordHash : DUMMY_BCRYPT_HASH;
    const isPasswordValid = await bcrypt.compare(params.password, hashToCompare);

    if (!user || !isPasswordValid) {
      throw new UnauthorizedError('Invalid credentials', 'INVALID_CREDENTIALS');
    }

    return {
      user: this.toUserDto(user),
      token: this.signToken(user),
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
