/** Encrypted photo bytes, used when PHOTO_STORAGE=database. */
import { Schema, model } from 'mongoose';

const photoBlobSchema = new Schema({
  key: { type: String, required: true, unique: true },
  data: { type: String, required: true }, // AES-256-GCM encrypted, same format as on disk
});

export const PhotoBlob = model('PhotoBlob', photoBlobSchema);
