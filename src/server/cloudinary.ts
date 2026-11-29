import 'server-only';
import { v2 as cloudinary } from 'cloudinary';
import { cloudinaryEnv } from './env';

export function cloudinaryClient() {
  const env = cloudinaryEnv();
  cloudinary.config({
    cloud_name: env.CLOUDINARY_CLOUD_NAME,
    api_key: env.CLOUDINARY_API_KEY,
    api_secret: env.CLOUDINARY_API_SECRET,
    secure: true,
  });
  return { sdk: cloudinary, env };
}
