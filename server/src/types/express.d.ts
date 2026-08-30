import { Request } from 'express';

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        username?: string;
      };
      userId?: string;
      isAdmin?: boolean;
      file?: Express.Multer.File;
    }
  }
}

export interface AuthRequest extends Request {
  user?: {
    id: string;
    email: string;
    username?: string;
  };
  userId?: string;
  isAdmin?: boolean;
  file?: Express.Multer.File;
  ip?: string;
  params: any;
  query: any;
  body: any;
}
