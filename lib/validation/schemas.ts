import { z } from 'zod';
import { ITEM_CATEGORIES } from '@/lib/config/constants';

const optionalUrl = z.preprocess(
  (v) => (typeof v === 'string' && v.trim() === '' ? null : v),
  z.string().url().optional().nullable(),
);

/** Input validation schema for creating a Lost or Found report. */
export const CreateItemSchema = z.object({
  type: z.enum(['lost', 'found']),
  title: z.string().min(2).max(140),
  description: z.string().min(8).max(2000),
  category: z.enum(ITEM_CATEGORIES),
  location_text: z.string().min(2).max(240),
  kept_location: z.string().max(240).optional().nullable(),
  lat: z.number().min(-90).max(90).optional().nullable(),
  lng: z.number().min(-180).max(180).optional().nullable(),
  event_time: z.string().min(4),
  image_url: optionalUrl,
  image_path: z.string().max(300).optional().nullable(),
  private_details: z.string().max(1500).optional().nullable(),
});
export type CreateItemInput = z.infer<typeof CreateItemSchema>;

/** Input validation schema for submitting ownership verification answers. */
export const SubmitAnswersSchema = z.object({
  answers: z
    .array(
      z.object({
        questionId: z.string().min(1),
        answer: z.string().min(1).max(600),
      }),
    )
    .min(1),
});
export type SubmitAnswersInput = z.infer<typeof SubmitAnswersSchema>;

/** Input validation schema for updating handover schedule, chat, or QR redemption. */
export const UpdateHandoverSchema = z.object({
  action: z.enum(['schedule', 'chat', 'confirm', 'redeem_qr']),
  method: z.enum(['pickup', 'chat']).optional(),
  location: z.string().min(2).max(240).optional(),
  scheduled_at: z.string().optional(),
  message: z.string().min(1).max(600).optional(),
  qrCode: z.string().min(4).max(200).optional(),
});
export type UpdateHandoverInput = z.infer<typeof UpdateHandoverSchema>;

/** Input validation schema for marking notifications as read. */
export const MarkNotificationReadSchema = z.object({
  id: z.string().uuid().optional(),
  all: z.boolean().optional(),
});
export type MarkNotificationReadInput = z.infer<typeof MarkNotificationReadSchema>;

/** Input validation schema for staff admin match status overrides. */
export const AdminOverrideSchema = z.object({
  matchId: z.string().uuid(),
  status: z.enum(['candidate', 'verifying', 'verified', 'rejected', 'returned', 'closed']),
});
export type AdminOverrideInput = z.infer<typeof AdminOverrideSchema>;
