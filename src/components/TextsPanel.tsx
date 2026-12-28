'use client';

import { useImperativeHandle, useRef, useState, type Ref } from 'react';
import { textKey, type Client, type TextEntry, type TextRef } from '@/lib/crm/model.ts';
import { ru } from '@/lib/i18n/ru.ts';
import { renderFlyer } from '@/lib/outreach/flyer.ts';
import { defaultLang } from '@/lib/outreach/templates.ts';
import { LANGS, TEXT_KINDS, type Lang, type TextKind } from '@/lib/outreach/types.ts';
import type { Flush } from './flush.ts';
import type { Crm } from './useCrm.ts';

export function TextsPanel({ crm, client, ref }: { crm: Crm; client: Client; ref?: Ref<Flush> }) {
  const [shown, setShown] = useState<TextRef>(() => client.lastText ?? { kind: 'message', lang: defaultLang(client.lead.address.country) });
  /** Набранное, но ещё не сохранённое. */
  const [edits, setEdits] = useState<Record<string, { headline: string; body: string }>>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [notice, setNotice] = useState('');
  const frame = useRef<HTMLIFrameElement>(null);
  const { sender } = crm.settings;
  const key = textKey(shown);
  const saved: TextEntry | undefined = client.texts?.[key];
  const text = saved && { ...saved, ...edits[key] };

  async function save(): Promise<boolean> {
    const edit = edits[key];
    if (!edit) return true;
    try {
      await crm.patch(client.id, { text: { ...shown, ...edit } });
      // Пока шёл запрос, могли набрать дальше: такое остаётся несохранённым.
      setEdits((all) => {
        if (all[key] !== edit) return all;
        const { [key]: _done, ...rest } = all;
        void _done;
        return rest;
      });
      return true;
    } catch (e) {
      setMessage((e as Error).message);
      return false;
    }
  }

  useImperativeHandle(ref, () => ({ flush: save }));

  const edit = (change: Partial<{ headline: string; body: string }>) =>
    setEdits((all) => ({ ...all, [key]: { headline: text!.headline, body: text!.body, ...change } }));

  const show = (change: Partial<TextRef>) => {
    void save();
    setShown({ ...shown, ...change });
    setNotice('');
    setMessage('');
  };

  /** Новый или прежний вариант вместо показанного: сначала сохраняются правки. */
  async function replace(action: () => Promise<string | void>) {
    setBusy(true);
    try {
      if (!(await save())) return;
      setMessage('');
      setNotice((await action()) ?? '');
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const make = (useAi: boolean) => replace(() => crm.generate(client, shown.kind, shown.lang, useAi));
  const restore = () => replace(() => crm.patch(client.id, { restoreText: shown }));

  async function copy() {
    try {
      await navigator.clipboard.writeText(`${text!.headline}\n\n${text!.body}`);
      setMessage(ru.texts.copied);
    } catch {
      setMessage(ru.texts.copyFailed);
    }
  }

  return (
    <div className="texts">
      <div className="pair">
        <label className="field">
          {ru.texts.kind}
          <select value={shown.kind} disabled={busy} onChange={(e) => show({ kind: e.target.value as TextKind })}>
            {TEXT_KINDS.map((k) => (
              <option key={k} value={k}>
                {ru.texts.kinds[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {ru.texts.lang}
          <select value={shown.lang} disabled={busy} onChange={(e) => show({ lang: e.target.value as Lang })}>
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {ru.texts.langs[l]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => make(false)}>
          {ru.texts.template}
        </button>
        {crm.ai?.available && (
          <button type="button" className="primary" disabled={busy} onClick={() => make(true)}>
            {busy ? ru.texts.writing : ru.texts.ai}
          </button>
        )}
        {saved?.prev && (
          <button type="button" disabled={busy} onClick={restore}>
            {ru.texts.restore}
          </button>
        )}
      </div>
      <p className="muted small">{crm.demo ? ru.texts.demo : crm.ai?.available ? ru.texts.privacy : ru.texts.noKey}</p>
      {!sender.phone && !sender.email && !sender.link && <p className="muted small">{ru.texts.noContacts}</p>}
      <p role="status" className="small">
        {message}
      </p>

      {text && (
        <>
          <p className="small" role="status">
            <strong>{text.source === 'gemini' ? ru.texts.byAi(crm.ai?.model ?? '') : ru.texts.byTemplate}</strong> {notice}
          </p>
          <label className="field">
            {ru.texts.headline}
            <input value={text.headline} maxLength={200} disabled={busy} onChange={(e) => edit({ headline: e.target.value })} onBlur={() => void save()} />
          </label>
          <label className="field">
            {ru.texts.body}
            <textarea value={text.body} maxLength={6000} disabled={busy} onChange={(e) => edit({ body: e.target.value })} onBlur={() => void save()} rows={10} />
          </label>
          <div className="actions">
            <button type="button" onClick={copy}>
              {ru.texts.copy}
            </button>
            {shown.kind === 'flyer' && (
              <button type="button" onClick={() => frame.current?.contentWindow?.print()}>
                {ru.texts.print}
              </button>
            )}
          </div>
          {shown.kind === 'flyer' && (
            // Без allow-scripts: нужен только доступ, чтобы открыть окно печати.
            <iframe ref={frame} className="flyer" title={ru.texts.preview} sandbox="allow-same-origin allow-modals" srcDoc={renderFlyer(text, sender, shown.lang)} />
          )}
        </>
      )}
    </div>
  );
}
