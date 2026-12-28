'use client';

// Вводная подсказка демо: что это и что нажать. Закрытая больше не открывается сама, вернуть можно меткой «Демо».
import Link from 'next/link';
import { useState, useSyncExternalStore } from 'react';
import { useI18n } from './i18n.tsx';
import { resetDemo } from './useCrm.ts';

const KEY = 'leadmap.demo.intro';

function seen() {
  try {
    return localStorage.getItem(KEY) === 'closed';
  } catch {
    return false;
  }
}

export function useIntro(demo: boolean) {
  // На сервере подсказка закрыта: что было раньше, знает только браузер.
  const closedBefore = useSyncExternalStore(() => () => {}, seen, () => true);
  const [chosen, setChosen] = useState<boolean | null>(null);
  const open = demo && (chosen ?? !closedBefore);
  const toggle = () => {
    try {
      localStorage.setItem(KEY, open ? 'closed' : 'open');
    } catch {
      // Хранилище запрещено: выбор не запомнится.
    }
    setChosen(!open);
  };
  return { open, toggle };
}

export function DemoIntro({ onClose, onClients, onExample }: { onClose: () => void; onClients: () => void; onExample?: () => void }) {
  const { t } = useI18n();
  const [asking, setAsking] = useState(false);
  return (
    <aside className="intro" id="demo-intro" aria-labelledby="intro-title">
      <div>
        <h2 id="intro-title">{t.demo.introTitle}</h2>
        <p>
          {t.demo.intro} <Link href="/about">{t.attribution.about}</Link>
        </p>
        <ol>
          {t.demo.steps.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </div>
      <div className="actions">
        {onExample && (
          <button type="button" className="primary" onClick={onExample}>
            {t.demo.openExample}
          </button>
        )}
        <button type="button" onClick={onClients}>
          {t.demo.showClients}
        </button>
        {asking ? (
          <>
            <span className="small">{t.demo.resetWarn}</span>
            <button type="button" className="danger" onClick={resetDemo}>
              {t.demo.resetConfirm}
            </button>
            <button type="button" onClick={() => setAsking(false)}>
              {t.backup.no}
            </button>
          </>
        ) : (
          <button type="button" onClick={() => setAsking(true)}>
            {t.demo.reset}
          </button>
        )}
        <button type="button" onClick={onClose}>
          {t.demo.dismiss}
        </button>
      </div>
    </aside>
  );
}
