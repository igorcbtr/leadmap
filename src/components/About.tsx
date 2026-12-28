'use client';

import Link from 'next/link';
import { SOURCES } from '@/lib/sources/attribution.ts';
import { LangToggle, useI18n } from './i18n.tsx';
import { Logo } from './Logo.tsx';
import { ThemeToggle } from './ThemeToggle.tsx';

export default function About() {
  const { t } = useI18n();
  const { about } = t;
  return (
    <main className="about">
      <header>
        <Logo />
        <div className="topbar-actions">
          <LangToggle />
          <ThemeToggle />
        </div>
      </header>
      <p>
        <Link href="/">{about.back}</Link>
      </p>
      <h1>{about.title}</h1>
      <p>{about.lead}</p>
      {about.sections.map((section) => (
        <section key={section.title}>
          <h2>{section.title}</h2>
          <ul>
            {section.items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </section>
      ))}
      <section>
        <h2>{about.measuresTitle}</h2>
        <p className="muted">{about.measuresNote}</p>
        <ul>
          {about.measures.map(([date, text]) => (
            <li key={text}>
              <span className="muted">{date}.</span> {text}
            </li>
          ))}
        </ul>
      </section>
      <section>
        <h2>{about.sourcesTitle}</h2>
        <ul>
          {SOURCES.map((source) => (
            <li key={source.name}>
              <a href={source.url} target="_blank" rel="noopener noreferrer">
                {source.name}
              </a>
              : {source.license}
            </li>
          ))}
        </ul>
      </section>
    </main>
  );
}
