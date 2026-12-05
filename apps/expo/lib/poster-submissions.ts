// "Eigenes Plakat einreichen": a real flyer for an event, uploaded from the event page.
// It only goes live after an admin approves it (web /admin/dashboard/events/poster), then it
// replaces the current image (often an AI flyer for crawled events).
import * as FileSystem from 'expo-file-system/legacy';
import { decode } from 'base64-arraybuffer';
import { supabase } from '@/lib/supabase';

const CONTENT_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
  heif: 'image/heif',
};

export async function submitEventPoster(input: {
  eventId: string;
  imageUri: string;
  walletAddress: string | null;
}): Promise<void> {
  const base64 = await FileSystem.readAsStringAsync(input.imageUri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  const ext = (input.imageUri.split('.').pop() ?? 'jpg').toLowerCase().split('?')[0];
  const path = `poster-submissions/${input.eventId}/${Date.now()}-${Math.random().toString(36).slice(2)}.${
    CONTENT_TYPES[ext] ? ext : 'jpg'
  }`;
  const { error: uploadError } = await supabase.storage.from('images').upload(path, decode(base64), {
    contentType: CONTENT_TYPES[ext] ?? 'image/jpeg',
    upsert: false,
  });
  if (uploadError) throw uploadError;
  const imageUrl = supabase.storage.from('images').getPublicUrl(path).data.publicUrl;

  const { error } = await supabase.from('event_poster_submissions').insert({
    event_id: input.eventId,
    image_url: imageUrl,
    submitted_by: input.walletAddress,
  });
  if (error) throw error;
}
