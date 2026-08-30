import { Request, Response, NextFunction } from "express";

export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction) {
  console.error(`[ERROR] ${err.message}`, err.stack);

  if (err.message.includes("Unique constraint")) {
    return res.status(409).json({ error: "Resource already exists" });
  }

  if (err.message.includes("Record to update not found") || err.message.includes("Record to delete not found")) {
    return res.status(404).json({ error: "Resource not found" });
  }

  if (err.message.includes("Foreign key constraint")) {
    return res.status(400).json({ error: "Invalid reference" });
  }

  return res.status(500).json({ error: "Internal server error" });
}

export function notFoundHandler(_req: Request, res: Response) {
  res.status(404).json({ error: "Endpoint not found" });
}
