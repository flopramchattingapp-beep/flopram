import { Request } from 'express';
import multer from 'multer';

declare global {
  namespace Express {
    interface Request {
      headers: any;
      user?: {
        id: string;
        email: string;
        username?: string;
      };
      userId?: string;
      isAdmin?: boolean;
      file?: Express.Multer.File;
    }
    namespace Multer {
      interface File {
        fieldname: string;
        originalname: string;
        encoding: string;
        mimetype: string;
        size: number;
        buffer: Buffer;
        destination: string;
        filename: string;
        path: string;
      }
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
