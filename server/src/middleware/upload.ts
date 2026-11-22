import multer from "multer";
import fs from "fs";
import path from "path";
import { RequestHandler } from "express";
import { v2 as cloudinary } from "cloudinary";
import { v4 as uuidv4 } from "uuid";

// Single source of truth for the upload directory (multer writes here and
// index.ts serves /uploads from here). Created at boot: fresh deploys have
// no uploads/ folder (empty dirs aren't tracked by git) and without this
// every file write fails with ENOENT → 500 on all uploads.
export const uploadDir = path.join(__dirname, "../../uploads");
fs.mkdirSync(uploadDir, { recursive: true });

const storage = multer.diskStorage({
  destination: (_req, _file, cb) => {
    cb(null, uploadDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname);
    cb(null, `${uuidv4()}${ext}`);
  },
});

const fileFilter = (
  _req: any,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback
) => {
  const allowedTypes = [
    "image/jpeg",
    "image/png",
    "image/gif",
    "image/webp",
    "image/heic",
    "image/heif",
    "video/mp4",
    "video/webm",
    "video/quicktime",
    // Android cameras record .3gp by default on many devices, plus the
    // common share-sheet formats below. Missing these rejected video
    // attachments with "File type not allowed" — the "videos can't be
    // shared" defect.
    "video/3gpp",
    "video/3gpp2",
    "video/x-matroska",
    "video/x-msvideo",
    "video/mpeg",
    "audio/mpeg",
    "audio/ogg",
    "audio/wav",
    "audio/webm",
    "audio/mp4",
    "audio/aac",
    "audio/x-m4a",
    "application/pdf",
    "application/zip",
    "text/plain",
  ];
  const mimeType = (file.mimetype || "").split(";")[0].toLowerCase();
  const extension = path.extname(file.originalname).slice(1).toLowerCase();
  const videoExtensions = new Set(["mp4", "m4v", "mov", "webm", "3gp", "3gpp", "3g2", "mkv", "avi", "mpeg", "mpg"]);
  const imageExtensions = new Set(["jpg", "jpeg", "png", "webp", "gif", "heic", "heif"]);
  const extensionMatchesMedia = videoExtensions.has(extension) || imageExtensions.has(extension);
  if (allowedTypes.includes(mimeType) || extensionMatchesMedia) {
    cb(null, true);
  } else {
    cb(new Error("File type not allowed"));
  }
};

const multerUpload = multer({
  storage,
  fileFilter,
  limits: { fileSize: 50 * 1024 * 1024 },
});

interface CloudFile {
  secureUrl: string;
  publicId: string;
  resourceType: string;
}

const cloudFiles = new WeakMap<Express.Multer.File, CloudFile>();

function configureCloudinary(): boolean {
  const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
  const apiKey = process.env.CLOUDINARY_API_KEY;
  const apiSecret = process.env.CLOUDINARY_API_SECRET;
  const configuredCount = [cloudName, apiKey, apiSecret].filter(Boolean).length;

  if (configuredCount === 0) return false;
  if (configuredCount !== 3) {
    throw new Error("Cloudinary storage requires CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET.");
  }

  cloudinary.config({ cloud_name: cloudName, api_key: apiKey, api_secret: apiSecret, secure: true });
  return true;
}

function removeLocalFile(file: Express.Multer.File): void {
  void fs.promises.unlink(file.path).catch((error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") console.error("Could not remove temporary upload:", error);
  });
}

export function getUploadedFileUrl(file: Express.Multer.File): string {
  return cloudFiles.get(file)?.secureUrl || `/uploads/${file.filename}`;
}

export const upload = {
  single(fieldName: string): RequestHandler {
    const parseSingle = multerUpload.single(fieldName);
    return (req, res, next) => {
      parseSingle(req, res, (parseError) => {
        if (parseError) return next(parseError);
        const file = req.file;
        if (!file) return next();

        let hasCloudinaryStorage: boolean;
        try {
          hasCloudinaryStorage = configureCloudinary();
        } catch (error) {
          removeLocalFile(file);
          return next(error);
        }

        if (!hasCloudinaryStorage) {
          if (process.env.NODE_ENV === "production") {
            removeLocalFile(file);
            return res.status(503).json({
              error: "Persistent media storage is not configured. Please contact the administrator.",
            });
          }
          return next();
        }

        void cloudinary.uploader
          .upload(file.path, { resource_type: "auto", folder: "flopram" })
          .then((result) => {
            cloudFiles.set(file, {
              secureUrl: result.secure_url,
              publicId: result.public_id,
              resourceType: result.resource_type,
            });
            res.once("finish", () => {
              removeLocalFile(file);
              if (res.statusCode >= 400) {
                void cloudinary.uploader
                  .destroy(result.public_id, { resource_type: result.resource_type })
                  .catch((error) => console.error("Could not remove rejected Cloudinary upload:", error));
              }
            });
            next();
          })
          .catch((error) => {
            removeLocalFile(file);
            next(error);
          });
      });
    };
  },
};
