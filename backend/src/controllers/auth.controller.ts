import { Request, Response } from 'express';
import { AuthService } from '../services/auth.service';
import { registerSchema } from '../validation/auth.validation';

/**
 * HTTP controller for authentication endpoints.
 */
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  register = async (req: Request, res: Response): Promise<void> => {
    const parsed = registerSchema.parse(req.body);
    const result = await this.authService.register(parsed);
    res.status(201).json(result);
  };
}
