'use client';

import { useRef, useState } from 'react';
import type { Client } from '@/lib/crm/model.ts';
import { ru } from '@/lib/i18n/ru.ts';
import { renderFlyer } from '@/lib/outreach/flyer.ts';
import { defaultLang } from '@/lib/outreach/templates.ts';
import { LANGS, TEXT_KINDS, type Lang, type OutreachText, type TextKind } from '@/lib/outreach/types.ts';
import type { Crm } from './useCrm.ts';

export function TextsPanel({ crm, client }: { crm: Crm; client: Client }) {
  const [kind, setKind] = useState<TextKind>('message');
  const [lang, setLang] = useState<Lang>(() => defaultLang(client.lead.address.country));
  const [text, setText] = useState<(OutreachText & { kind: TextKind; lang: Lang }) | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const frame = useRef<HTMLIFrameElement>(null);
  const { sender } = crm.settings;

  async function make(useAi: boolean) {
    setBusy(true);
    setMessage('');
    try {
      setText({ ...(await crm.generate(client, kind, lang, useAi)), kind, lang });
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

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
          <select value={kind} onChange={(e) => setKind(e.target.value as TextKind)}>
            {TEXT_KINDS.map((k) => (
              <option key={k} value={k}>
                {ru.texts.kinds[k]}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          {ru.texts.lang}
          <select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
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
      </div>
      <p className="muted small">{crm.demo ? ru.texts.demo : crm.ai?.available ? ru.texts.privacy : ru.texts.noKey}</p>
      {!sender.phone && !sender.email && !sender.link && <p className="muted small">{ru.texts.noContacts}</p>}
      <p role="status" className="small">
        {message}
      </p>

      {text && (
        <>
          <p className="small" role="status">
            <strong>{text.source === 'gemini' ? ru.texts.byAi(crm.ai?.model ?? '') : ru.texts.byTemplate}</strong> {text.notice}
          </p>
          <label className="field">
            {ru.texts.headline}
            <input value={text.headline} onChange={(e) => setText({ ...text, headline: e.target.value })} />
          </label>
          <label className="field">
            {ru.texts.body}
            <textarea value={text.body} onChange={(e) => setText({ ...text, body: e.target.value })} rows={10} />
          </label>
          <div className="actions">
            <button type="button" onClick={copy}>
              {ru.texts.copy}
            </button>
            {text.kind === 'flyer' && (
              <button type="button" onClick={() => frame.current?.contentWindow?.print()}>
                {ru.texts.print}
              </button>
            )}
          </div>
          {text.kind === 'flyer' && (
            // Без allow-scripts: нужен только доступ, чтобы открыть окно печати.
            <iframe ref={frame} className="flyer" title={ru.texts.preview} sandbox="allow-same-origin allow-modals" srcDoc={renderFlyer(text, sender, text.lang)} />
          )}
        </>
      )}
    </div>
  );
}
