# Gemini API: сверено 28.12.2026

Документация переехала с ai.google.dev на aistudio.google.com/docs (прочитаны models, structured-output, pricing,
rate-limits, libraries).

- SDK: `@google/genai` (`import { GoogleGenAI } from "@google/genai"`). Старый `@google/generativeai` устарел.
- Ответ по схеме: `client.interactions.create({ model, input, response_format: { type: 'text',
  mime_type: 'application/json', schema } })`, текст в `interaction.output_text`. Дальше обязательно разбор через Zod.
- REST: `POST https://generativelanguage.googleapis.com/v1beta/interactions`, заголовки `x-goog-api-key` и
  `Api-Revision: 2026-05-20`.
- Стабильные модели: `gemini-3.8-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite`, `gemini-3.1-flash-lite`.
- `gemini-3.8-flash`: есть бесплатный уровень, данные на нём идут на улучшение продуктов Google; на платном нет.
  Платно за 1 млн токенов: вход $0,75, выход $3,75 до 31.12.2026; с 01.01.2027 $1,50 и $7,50 (выход вместе с
  размышлениями).
- Лимиты считаются на проект (RPM, TPM, RPD). Превышение лимита расходов: 429 `RESOURCE_EXHAUSTED`.

Не найдено: бесплатные лимиты для этих моделей в числах (смотреть в AI Studio), даты отключения моделей, код ошибки
именно для RPM/RPD. Перед кодом сверить форму вызова с типами установленной версии пакета.
