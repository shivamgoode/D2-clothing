import { randomUUID } from "node:crypto";
import { mkdir, unlink, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import cloudinary from "../config/cloudinary.js";

export const localMediaPrefix = "/api/media/";

const defaultLocalDirectory = fileURLToPath(new URL("../../.uploads/", import.meta.url));
const localIdPattern = /^local\/(products|stories)\/([a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}\.(?:jpg|png|webp))$/;
const imageFormats = {
  "image/jpeg": { extension: "jpg", matches: (buffer) => buffer.subarray(0, 3).toString("hex") === "ffd8ff" },
  "image/png": { extension: "png", matches: (buffer) => buffer.subarray(0, 8).toString("hex") === "89504e470d0a1a0a" },
  "image/webp": { extension: "webp", matches: (buffer) => buffer.toString("ascii", 0, 4) === "RIFF" && buffer.toString("ascii", 8, 12) === "WEBP" },
};
export const supportedImageTypes = Object.keys(imageFormats);

export class ImageStorageError extends Error {
  constructor(message, status) {
    super(message);
    this.name = "ImageStorageError";
    this.status = status;
  }
}

export function localImagePath(publicId) {
  const match = localIdPattern.exec(publicId);
  if (!match || process.env.NODE_ENV === "production") return null;
  const [, folder, filename] = match;
  const directory = process.env.D2_LOCAL_IMAGE_DIR || defaultLocalDirectory;
  return join(resolve(directory), folder, filename);
}

const localImageUrl = (publicId) => localMediaPrefix + publicId.slice("local/".length);

export function isLocalImage(image, folder) {
  return image.publicId.startsWith(`local/${folder}/`) && Boolean(localImagePath(image.publicId)) && image.url === localImageUrl(image.publicId);
}

function cloudinaryCredentialCount() {
  const { cloud_name, api_key, api_secret } = cloudinary.config();
  return [cloud_name, api_key, api_secret].filter(Boolean).length;
}

function configurationError() {
  return new ImageStorageError("Configure CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET on the server to use Cloudinary.", 503);
}

function cloudinaryError(error) {
  if ([401, 403].includes(Number(error?.http_code))) {
    return new ImageStorageError("Cloudinary rejected the server credentials. Check the cloud name, API key, and API secret.", 502);
  }
  return new ImageStorageError("Cloudinary could not process the image. Check the file or try uploading it again.", 502);
}

export async function uploadImage(file, folder) {
  const format = imageFormats[file.mimetype];
  if (!format?.matches(file.buffer)) throw new ImageStorageError("Choose a valid JPG, PNG or WebP image.", 400);

  const credentialCount = cloudinaryCredentialCount();
  if (credentialCount === 3) {
    try {
      return await new Promise((resolve, reject) => {
        const stream = cloudinary.uploader.upload_stream({
          folder: `d2/${folder}`,
          resource_type: "image",
          allowed_formats: ["jpg", "jpeg", "png", "webp"],
          transformation: [{ width: 1800, height: 2200, crop: "limit", quality: "auto", fetch_format: "auto" }],
        }, (error, result) => {
          if (error) return reject(error);
          if (!result?.secure_url || !result.public_id) return reject(new Error("Cloudinary did not return an image."));
          return resolve({ url: result.secure_url, publicId: result.public_id });
        });
        stream.once("error", reject);
        stream.end(file.buffer);
      });
    } catch (error) {
      throw cloudinaryError(error);
    }
  }

  const publicId = `local/${folder}/${randomUUID()}.${format.extension}`;
  const path = localImagePath(publicId);
  if (!path || credentialCount > 0) throw configurationError();
  try {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, file.buffer, { flag: "wx" });
  } catch (error) {
    if (error.code !== "EEXIST") await unlink(path).catch(() => {});
    if (error.code === "ENOSPC") throw new ImageStorageError("Local image storage is full. Free some disk space and try again.", 503);
    throw new ImageStorageError("The server could not save the image locally. Check the storage folder permissions and try again.", 503);
  }
  return { url: localImageUrl(publicId), publicId };
}

export async function deleteImage(publicId) {
  if (publicId.startsWith("local/")) {
    const path = localImagePath(publicId);
    if (!path) return false;
    try {
      await unlink(path);
      return true;
    } catch (error) {
      if (error.code === "ENOENT") return false;
      throw error;
    }
  }
  if (cloudinaryCredentialCount() < 3) throw configurationError();
  try {
    const result = await cloudinary.uploader.destroy(publicId, { resource_type: "image" });
    return result.result === "ok";
  } catch (error) {
    throw cloudinaryError(error);
  }
}
