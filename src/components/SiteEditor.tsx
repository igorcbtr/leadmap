'use client';

import { useImperativeHandle, useState, type Ref } from 'react';
import type { Client } from '@/lib/crm/model.ts';
import { ru } from '@/lib/i18n/ru.ts';
import { defaultLang } from '@/lib/outreach/templates.ts';
import { LANGS, type Lang } from '@/lib/outreach/types.ts';
import { renderSite, siteFileName } from '@/lib/site/render.ts';
import { SITE_TEMPLATES, siteDraft, type SiteDraft } from '@/lib/site/schema.ts';
import type { Flush } from './flush.ts';
import type { Crm } from './useCrm.ts';

export function SiteEditor({ crm, client, ref }: { crm: Crm; client: Client; ref?: Ref<Flush> }) {
  const [draft, setDraft] = useState<SiteDraft | null>(client.draft);
  // Черновик мог прийти с сервера уже после открытия окна: берём его, если здесь ничего не набрано.
  const stored = JSON.stringify(client.draft);
  const [seen, setSeen] = useState(stored);
  if (stored !== seen) {
    setSeen(stored);
    if (JSON.stringify(draft) === seen) setDraft(client.draft);
  }
  const [lang, setLang] = useState<Lang>(() => client.draft?.lang ?? defaultLang(client.lead.address.country));
  const [narrow, setNarrow] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const edit = (change: Partial<SiteDraft>) => draft && setDraft({ ...draft, ...change });

  /** Сохраняет правки. false: сохранить не получилось, причина показана. */
  async function save(next = draft): Promise<boolean> {
    if (!next || JSON.stringify(next) === JSON.stringify(client.draft)) return true;
    const parsed = siteDraft.safeParse(next);
    if (!parsed.success) {
      setMessage(ru.site.invalid);
      return false;
    }
    try {
      await crm.patch(client.id, { draft: parsed.data });
      setMessage(ru.crm.savedNow);
      return true;
    } catch (e) {
      setMessage((e as Error).message);
      return false;
    }
  }

  useImperativeHandle(ref, () => ({ flush: () => save() }));

  /** Сначала сохраняются правки: новый черновик не должен обогнать их на сервере. */
  async function replace(action: () => Promise<void>) {
    setBusy(true);
    try {
      if (!(await save())) return;
      setMessage('');
      await action();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const make = (useAi: boolean) =>
    replace(async () => {
      const result = await crm.makeDraft(client, lang, useAi);
      setDraft(result.draft);
      setMessage(result.notice ?? '');
    });

  const restore = () =>
    replace(async () => {
      const previous = client.prevDraft!;
      await crm.patch(client.id, { restoreDraft: true });
      setDraft(previous);
    });

  function download() {
    const parsed = siteDraft.safeParse(draft);
    if (!parsed.success) return setMessage(ru.site.invalid);
    void save();
    const url = URL.createObjectURL(new Blob([renderSite(parsed.data, client.lead)], { type: 'text/html;charset=utf-8' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = siteFileName(client.lead.name);
    a.click();
    URL.revokeObjectURL(url);
  }

  const editService = (i: number, change: Partial<SiteDraft['services'][number]>) =>
    edit({ services: draft!.services.map((s, n) => (n === i ? { ...s, ...change } : s)) });

  return (
    <div className="texts">
      <div className="pair">
        <label className="field">
          {ru.site.lang}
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
          {draft ? ru.site.again : ru.site.template}
        </button>
        {crm.ai?.available && (
          <button type="button" disabled={busy} onClick={() => make(true)}>
            {busy ? ru.texts.writing : ru.site.ai}
          </button>
        )}
        {client.prevDraft && (
          <button type="button" disabled={busy} onClick={restore}>
            {ru.site.restore}
          </button>
        )}
      </div>
      <p className="muted small">{draft ? ru.site.againHint : ru.site.hint}</p>
      <p role="status" className="small">
        {message}
      </p>

      {draft && (
        <>
          <p className="small">
            <strong>{draft.source === 'gemini' ? ru.site.byAi : ru.texts.byTemplate}</strong>
          </p>
          <fieldset disabled={busy} onBlur={() => void save()}>
            <legend>{ru.site.design}</legend>
            <div className="filter-row">
              {SITE_TEMPLATES.map((t) => (
                <label key={t} className="check">
                  <input
                    type="radio"
                    name="site-template"
                    checked={draft.template === t}
                    onChange={() => {
                      edit({ template: t });
                      void save({ ...draft, template: t });
                    }}
                  />
                  {ru.site.templates[t]}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="site-fields" disabled={busy} onBlur={() => void save()}>
            <legend>{ru.site.textsTitle}</legend>
            <label className="field">
              {ru.site.headline}
              <input value={draft.headline} maxLength={90} onChange={(e) => edit({ headline: e.target.value })} />
            </label>
            <label className="field">
              {ru.site.subheadline}
              <input value={draft.subheadline} maxLength={200} onChange={(e) => edit({ subheadline: e.target.value })} />
            </label>
            <label className="field">
              {ru.site.about}
              <textarea value={draft.about} maxLength={900} rows={3} onChange={(e) => edit({ about: e.target.value })} />
            </label>
            {draft.services.map((service, i) => (
              <div key={i} className="service">
                <label className="field">
                  {ru.site.sectionTitle(i + 1)}
                  <input value={service.title} maxLength={60} onChange={(e) => editService(i, { title: e.target.value })} />
                </label>
                <label className="field">
                  {ru.site.sectionText(i + 1)}
                  <textarea value={service.text} maxLength={240} rows={2} onChange={(e) => editService(i, { text: e.target.value })} />
                </label>
                <button type="button" className="link" onClick={() => edit({ services: draft.services.filter((_, n) => n !== i) })}>
                  {ru.site.removeSection(i + 1)}
                </button>
              </div>
            ))}
            {draft.services.length < 6 && (
              <button type="button" onClick={() => edit({ services: [...draft.services, { title: ru.site.newSection, text: '' }] })}>
                {ru.site.addSection}
              </button>
            )}
            <label className="field">
              {ru.site.cta}
              <input value={draft.cta} maxLength={40} onChange={(e) => edit({ cta: e.target.value })} />
            </label>
          </fieldset>

          <div className="actions">
            <button type="button" disabled={busy} onClick={() => void save()}>
              {ru.site.save}
            </button>
            <button type="button" className="primary" onClick={download}>
              {ru.site.export}
            </button>
          </div>
          <div className="actions" role="group" aria-label={ru.site.previewSize}>
            <button type="button" aria-pressed={narrow} onClick={() => setNarrow(true)}>
              {ru.site.phone}
            </button>
            <button type="button" aria-pressed={!narrow} onClick={() => setNarrow(false)}>
              {ru.site.computer}
            </button>
          </div>
          <Preview html={renderSite(draft, client.lead)} narrow={narrow} />
        </>
      )}
    </div>
  );
}

const DESKTOP = 1200;

/** Изолированный предпросмотр: пустой sandbox. «Компьютер» это страница 1200 px, уменьшенная до ширины окна. */
function Preview({ html, narrow }: { html: string; narrow: boolean }) {
  const [width, setWidth] = useState(0);
  const measure = (el: HTMLDivElement | null) => {
    if (!el) return;
    const observer = new ResizeObserver(() => setWidth(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  };
  const scale = narrow || !width ? 1 : Math.min(1, width / DESKTOP);
  return (
    <div ref={measure} className={narrow ? 'preview narrow' : 'preview'}>
      <iframe
        title={ru.site.preview}
        sandbox=""
        srcDoc={html}
        style={narrow ? undefined : { width: DESKTOP, height: 560 / scale, transform: `scale(${scale})` }}
      />
    </div>
  );
}
