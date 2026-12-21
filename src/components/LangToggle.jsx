import React from 'react';

export default function LangToggle({ lang, onChange, compact = false }) {
  return (
    <div
      className={`lang-toggle ${compact ? 'compact' : ''}`}
      role="group"
      aria-label="Language"
    >
      <button
        type="button"
        className={`lang-btn ${lang === 'en' ? 'active' : ''}`}
        onClick={() => onChange('en')}
      >
        EN
      </button>
      <button
        type="button"
        className={`lang-btn ${lang === 'fr' ? 'active' : ''}`}
        onClick={() => onChange('fr')}
      >
        FR
      </button>
    </div>
  );
}
