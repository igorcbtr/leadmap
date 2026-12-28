// Вызов Gemini: только на сервере. Ключ не попадает ни в ответы, ни в журнал.
import { GoogleGenAI } from '@google/genai';
import { z } from 'zod';
import type { Repo } from '../db/repo.ts';
import { costUsd } from './prices.ts';
import type { AiStatus } from './types.ts';

export type AiFailure = 'noKey' | 'limit' | 'rate' | 'timeout' | 'refused' | 'invalid' | 'error';

export type AiResult<T> = { ok: true; data: T } | { ok: false; reason: AiFailure };

/** Потолок ответа вместе с размышлениями и оценка подсказки: по ним деньги резервируются до вызова. */
const MAX_OUTPUT_TOKENS = 4000;
const INPUT_RESERVE_TOKENS = 4000;

export interface WriterOptions {
  apiKey: string;
  model: string;
  repo: Repo;
  /** Только для тестов: поддельный сервер. */
  baseUrl?: string;
  timeoutMs?: number;
  now?: () => Date;
}

export function createWriter({ apiKey, model, repo, baseUrl, timeoutMs = 25_000, now = () => new Date() }: WriterOptions) {
  const client = apiKey ? new GoogleGenAI({ apiKey, vertexai: false, httpOptions: baseUrl ? { baseUrl } : undefined }) : null;

  return {
    status(): AiStatus {
      return { available: !!client, model, spentUsd: repo.spent(now().toISOString().slice(0, 7)) };
    },

    async write<T>(prompt: { system: string; input: string }, schema: z.ZodType<T>, limitUsd: number): Promise<AiResult<T>> {
      if (!client) return { ok: false, reason: 'noKey' };
      const at = now().toISOString();
      const day = at.slice(0, 10);
      const reserve = costUsd(model, day, INPUT_RESERVE_TOKENS, MAX_OUTPUT_TOKENS);
      if (repo.spent(at.slice(0, 7)) + reserve > limitUsd) return { ok: false, reason: 'limit' };
      // Запись до вызова: параллельные запросы видят уже занятую сумму.
      const row = { inputTokens: 0, outputTokens: 0, thoughtTokens: 0, costUsd: reserve, outcome: 'pending' };
      const id = repo.addUsage({ at, model, ...row });
      try {
        const reply = await client.interactions.create(
          {
            model,
            input: prompt.input,
            system_instruction: prompt.system,
            response_format: { type: 'text', mime_type: 'application/json', schema: z.toJSONSchema(schema) },
            generation_config: { max_output_tokens: MAX_OUTPUT_TOKENS, thinking_level: 'low' },
            // Не хранить запрос у Google и не продолжать длинный ответ новыми оплачиваемыми вызовами.
            store: false,
            automatic_continuation: false,
          },
          { timeout: timeoutMs, maxRetries: 0 },
        );
        const usage = reply.usage ?? {};
        const input = usage.total_input_tokens ?? INPUT_RESERVE_TOKENS;
        const output = usage.total_output_tokens ?? MAX_OUTPUT_TOKENS;
        const thought = usage.total_thought_tokens ?? 0;
        const spent = { inputTokens: input, outputTokens: output, thoughtTokens: thought, costUsd: costUsd(model, day, input, output + thought) };
        const done = <R extends AiResult<T>>(outcome: string, result: R) => {
          repo.updateUsage(id, { ...spent, outcome });
          return result;
        };
        if (reply.status !== 'completed' || !reply.output_text) return done('refused', { ok: false, reason: 'refused' });
        let json: unknown;
        try {
          json = JSON.parse(reply.output_text);
        } catch {
          return done('invalid', { ok: false, reason: 'invalid' });
        }
        const parsed = schema.safeParse(json);
        return parsed.success ? done('ok', { ok: true, data: parsed.data }) : done('invalid', { ok: false, reason: 'invalid' });
      } catch (error) {
        const { name, status, statusCode } = error as { name?: string; status?: number; statusCode?: number };
        const code = status ?? statusCode;
        const reason: AiFailure = code === 429 ? 'rate' : /timeout|abort/i.test(name ?? '') ? 'timeout' : 'error';
        // Отказ с кодом ответа не оплачивается. После таймаута это неизвестно: резерв остаётся.
        repo.updateUsage(id, { ...row, costUsd: code ? 0 : reserve, outcome: reason });
        // Сам объект ошибки не выводим: в нём могут быть заголовки запроса с ключом.
        console.error('Gemini:', name, code ?? '');
        return { ok: false, reason };
      }
    },
  };
}

export type Writer = ReturnType<typeof createWriter>;
