import { v2 as cloudinary } from "cloudinary";

const credentials = {
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME?.trim(),
  api_key: process.env.CLOUDINARY_API_KEY?.trim(),
  api_secret: process.env.CLOUDINARY_API_SECRET?.trim(),
};

cloudinary.config({
  ...Object.fromEntries(Object.entries(credentials).filter(([, value]) => value)),
  secure: true,
});

export default cloudinary;
