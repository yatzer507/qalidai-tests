import { z } from 'zod';

export const LoginResponseSchema = z.object({
  id: z.number().int(),
  username: z.string(),
  email: z.email(),
  accessToken: z.string().min(10),
  refreshToken: z.string().min(10),
});

export const AuthUserSchema = z.object({
  id: z.number().int(),
  username: z.string(),
  email: z.email(),
  firstName: z.string(),
  lastName: z.string(),
});

export type LoginResponse = z.infer<typeof LoginResponseSchema>;
