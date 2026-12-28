import { z } from 'zod';
import { LANGS, TEXT_KINDS } from '../outreach/types.ts';
import { siteDraft } from '../site/schema.ts';
import { STAGES } from './model.ts';

const date = z.iso.date();
const textRef = { kind: z.enum(TEXT_KINDS), lang: z.enum(LANGS) };

export const patchSchema = z.strictObject({
  stage: z.enum(STAGES).optional(),
  notes: z.string().max(5000).optional(),
  nextDate: date.nullable().optional(),
  nextText: z.string().max(300).optional(),
  doNotContact: z.boolean().optional(),
  consent: z.strictObject({ date, how: z.string().trim().min(1).max(300) }).nullable().optional(),
  notifiedAt: date.nullable().optional(),
  override: z.string().max(30).optional(),
  draft: siteDraft.nullable().optional(),
  restoreDraft: z.literal(true).optional(),
  text: z.strictObject({ ...textRef, headline: z.string().max(200), body: z.string().max(6000) }).optional(),
  restoreText: z.strictObject(textRef).optional(),
});

const httpsOrEmpty = z.string().trim().max(200).refine((v) => !v || /^https:\/\/[^\s"'<>]+\.[^\s"'<>]+$/i.test(v));

export const settingsSchema = z.strictObject({
  sender: z.strictObject({
    name: z.string().trim().max(80),
    phone: z.string().trim().max(30).regex(/^[+\d\s()-]*$/),
    email: z.union([z.literal(''), z.email().max(120)]),
    link: httpsOrEmpty,
  }),
  aiLimitUsd: z.number().min(0).max(1000),
});
