import jwt from "jsonwebtoken";
import { generateToken, authenticate, DEFAULT_JWT_SECRET } from "../src/middleware/auth";
import { Request, Response, NextFunction } from "express";

const JWT_SECRET = process.env.JWT_SECRET || DEFAULT_JWT_SECRET;

describe("auth middleware", () => {
  describe("generateToken", () => {
    it("should generate a valid JWT token", () => {
      const token = generateToken("user-123");
      expect(typeof token).toBe("string");

      const decoded = jwt.verify(token, JWT_SECRET) as { userId: string };
      expect(decoded.userId).toBe("user-123");
    });

    it("should include expiration", () => {
      const token = generateToken("user-123");
      const decoded = jwt.decode(token) as { exp: number };
      expect(decoded.exp).toBeDefined();
      expect(decoded.exp).toBeGreaterThan(Math.floor(Date.now() / 1000));
    });

    it("should generate unique tokens for different users", () => {
      const token1 = generateToken("user-1");
      const token2 = generateToken("user-2");
      expect(token1).not.toBe(token2);
    });
  });

  describe("authenticate middleware", () => {
    let req: any;
    let res: any;
    let next: NextFunction;

    beforeEach(() => {
      req = { headers: {} };
      res = {
        status: jest.fn().mockReturnThis(),
        json: jest.fn().mockReturnThis(),
      };
      next = jest.fn();
    });

    it("should return 401 if no auth header", () => {
      authenticate(req, res, next);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: "No token provided" });
      expect(next).not.toHaveBeenCalled();
    });

    it("should return 401 if auth header doesn't start with Bearer", () => {
      req.headers.authorization = "Basic abc123";
      authenticate(req, res, next);
      expect(res.status).toHaveBeenCalledWith(401);
    });

    it("should return 401 for invalid token", () => {
      req.headers.authorization = "Bearer invalid-token";
      authenticate(req, res, next);
      expect(res.status).toHaveBeenCalledWith(401);
      expect(res.json).toHaveBeenCalledWith({ error: "Invalid token" });
    });

    it("should call next and set userId for valid token", async () => {
      const token = generateToken("user-42");
      req.headers.authorization = `Bearer ${token}`;
      await authenticate(req, res, next);
      expect(next).toHaveBeenCalled();
      expect(req.userId).toBe("user-42");
    });

    it("should return 401 for expired token", () => {
      const token = jwt.sign({ userId: "user-1" }, JWT_SECRET, { expiresIn: -10 });
      req.headers.authorization = `Bearer ${token}`;
      authenticate(req, res, next);
      expect(res.status).toHaveBeenCalledWith(401);
    });
  });
});
