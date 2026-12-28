'use client';

import { useRef, useState } from 'react';
import { useI18n } from './i18n.tsx';
import type { Area } from '@/lib/types.ts';
import { api } from './api.ts';
import { useReady } from './useReady.ts';

/** Поиск места только по нажатию «Найти»: подсказок при наборе нет, этого требуют правила Nominatim. */
export function SearchBar({ demo, onPick }: { demo: boolean; onPick: (area: Area) => void }) {
  const { t } = useI18n();
  const [choices, setChoices] = useState<Area[]>([]);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  // Поле неуправляемое: набранное до загрузки кода страницы остаётся в нём.
  const input = useRef<HTMLInputElement>(null);
  const ready = useReady();

  function pick(area: Area) {
    setChoices([]);
    onPick(area);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const query = input.current!.value;
    if (busy || query.trim().length < 2) return;
    setBusy(true);
    setChoices([]);
    setMessage('');
    try {
      const { areas } = await api<{ areas: Area[] }>('/api/geocode', { body: { query } });
      if (!areas.length) setMessage(t.search.nothing);
      // Вокзал или остановку вместо района сами не выбираем: пусть пользователь решит.
      else if (areas.length === 1 && !areas[0].transport) pick(areas[0]);
      else setChoices(areas);
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="search"
      onKeyDown={(e) => {
        if (e.key !== 'Escape' || !(choices.length || message)) return;
        e.stopPropagation();
        setChoices([]);
        setMessage('');
        input.current?.focus();
      }}
    >
      <form role="search" method="post" onSubmit={submit}>
        <label htmlFor="place" className="sr-only">
          {t.search.label}
        </label>
        <input
          id="place"
          ref={input}
          placeholder={demo ? t.search.demoPlaceholder : t.search.placeholder}
          autoComplete="off"
          enterKeyHint="search"
          maxLength={200}
        />
        <button className="primary" disabled={!ready || busy}>
          {t.search.submit}
        </button>
      </form>
      <div role="status" className={busy || message ? 'popover' : 'sr-only'}>
        {busy ? t.search.searching : message}
      </div>
      {choices.length > 0 && (
        <div className="popover">
          <p id="choose">{t.search.choose}</p>
          <ul aria-labelledby="choose">
            {choices.map((area, i) => (
              <li key={area.id}>
                <button type="button" autoFocus={i === 0} onClick={() => pick(area)}>
                  {(demo && t.demo.areas[area.id]) || area.name}
                </button>
              </li>
            ))}
          </ul>
          {!demo && <p className="muted small">{t.search.attribution}</p>}
        </div>
      )}
    </div>
  );
}
