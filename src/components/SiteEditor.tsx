'use client';

import { useImperativeHandle, useState, type Ref } from 'react';
import type { Client } from '@/lib/crm/model.ts';
import { useI18n } from './i18n.tsx';
import { defaultLang } from '@/lib/outreach/templates.ts';
import { LANGS, type Lang } from '@/lib/outreach/types.ts';
import { renderSite, siteFileName } from '@/lib/site/render.ts';
import { SITE_TEMPLATES, siteDraft, type SiteDraft } from '@/lib/site/schema.ts';
import type { Flush } from './flush.ts';
import type { Crm } from './useCrm.ts';

export function SiteEditor({ crm, client, ref }: { crm: Crm; client: Client; ref?: Ref<Flush> }) {
  const { t } = useI18n();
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
      setMessage(t.site.invalid);
      return false;
    }
    try {
      await crm.patch(client.id, { draft: parsed.data });
      setMessage(t.crm.savedNow);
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
    if (!parsed.success) return setMessage(t.site.invalid);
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
          {t.site.lang}
          <select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
            {LANGS.map((l) => (
              <option key={l} value={l}>
                {t.texts.langs[l]}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => make(false)}>
          {draft ? t.site.again : t.site.template}
        </button>
        {crm.ai?.available && (
          <button type="button" disabled={busy} onClick={() => make(true)}>
            {busy ? t.texts.writing : t.site.ai}
          </button>
        )}
        {client.prevDraft && (
          <button type="button" disabled={busy} onClick={restore}>
            {t.site.restore}
          </button>
        )}
      </div>
      <p className="muted small">{draft ? t.site.againHint : t.site.hint}</p>
      <p role="status" className="small">
        {message}
      </p>

      {draft && (
        <>
          <p className="small">
            <strong>{draft.source === 'gemini' ? t.site.byAi : t.texts.byTemplate}</strong>
          </p>
          <fieldset disabled={busy} onBlur={() => void save()}>
            <legend>{t.site.design}</legend>
            <div className="filter-row">
              {SITE_TEMPLATES.map((design) => (
                <label key={design} className="check">
                  <input
                    type="radio"
                    name="site-template"
                    checked={draft.template === design}
                    onChange={() => {
                      edit({ template: design });
                      void save({ ...draft, template: design });
                    }}
                  />
                  {t.site.templates[design]}
                </label>
              ))}
            </div>
          </fieldset>
          <fieldset className="site-fields" disabled={busy} onBlur={() => void save()}>
            <legend>{t.site.textsTitle}</legend>
            <label className="field">
              {t.site.headline}
              <input value={draft.headline} maxLength={90} onChange={(e) => edit({ headline: e.target.value })} />
            </label>
            <label className="field">
              {t.site.subheadline}
              <input value={draft.subheadline} maxLength={200} onChange={(e) => edit({ subheadline: e.target.value })} />
            </label>
            <label className="field">
              {t.site.about}
              <textarea value={draft.about} maxLength={900} rows={3} onChange={(e) => edit({ about: e.target.value })} />
            </label>
            {draft.services.map((service, i) => (
              <div key={i} className="service">
                <label className="field">
                  {t.site.sectionTitle(i + 1)}
                  <input value={service.title} maxLength={60} onChange={(e) => editService(i, { title: e.target.value })} />
                </label>
                <label className="field">
                  {t.site.sectionText(i + 1)}
                  <textarea value={service.text} maxLength={240} rows={2} onChange={(e) => editService(i, { text: e.target.value })} />
                </label>
                <button type="button" className="link" onClick={() => edit({ services: draft.services.filter((_, n) => n !== i) })}>
                  {t.site.removeSection(i + 1)}
                </button>
              </div>
            ))}
            {draft.services.length < 6 && (
              <button type="button" onClick={() => edit({ services: [...draft.services, { title: t.site.newSection, text: '' }] })}>
                {t.site.addSection}
              </button>
            )}
            <label className="field">
              {t.site.cta}
              <input value={draft.cta} maxLength={40} onChange={(e) => edit({ cta: e.target.value })} />
            </label>
          </fieldset>

          <div className="actions">
            <button type="button" disabled={busy} onClick={() => void save()}>
              {t.site.save}
            </button>
            <button type="button" className="primary" onClick={download}>
              {t.site.export}
            </button>
          </div>
          <div className="actions" role="group" aria-label={t.site.previewSize}>
            <button type="button" aria-pressed={narrow} onClick={() => setNarrow(true)}>
              {t.site.phone}
            </button>
            <button type="button" aria-pressed={!narrow} onClick={() => setNarrow(false)}>
              {t.site.computer}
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
  const { t } = useI18n();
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
        title={t.site.preview}
        sandbox=""
        srcDoc={html}
        style={narrow ? undefined : { width: DESKTOP, height: 560 / scale, transform: `scale(${scale})` }}
      />
    </div>
  );
}
