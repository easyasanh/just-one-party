import React, { useState } from 'react';
import { Tv, Smartphone, Sparkles } from 'lucide-react';
import HostView from './components/HostView';
import PlayerView from './components/PlayerView';
import LangToggle from './components/LangToggle';
import {
  TRANSLATIONS,
  getInitialLang,
  persistLang,
} from './i18n/translations';

function parseUrlParams() {
  if (typeof window === 'undefined') return {};
  const params = new URLSearchParams(window.location.search);
  return {
    host: params.get('host') === '1' || params.get('host') === 'true',
    room: (params.get('room') || '').toUpperCase().trim(),
    pid: (params.get('pid') || '').trim(),
    name: (params.get('name') || '').trim(),
    color: (params.get('color') || '').trim(),
    fromLobby: params.get('from') === 'lobby',
  };
}

export default function App() {
  const [urlInfo] = useState(() => parseUrlParams());
  const [lang, setLang] = useState(() => getInitialLang());

  const [role, setRole] = useState(() => {
    if (urlInfo.host) return 'host';
    if (urlInfo.room) return 'player';
    return 'landing';
  });

  const handleLangChange = (nextLang) => {
    setLang(nextLang);
    persistLang(nextLang);
  };

  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;

  if (role === 'host') {
    return (
      <HostView
        initialRoomCode={urlInfo.room}
        fromLobby={urlInfo.fromLobby}
        lang={lang}
        onLangChange={handleLangChange}
        onBack={() => {
          if (window.location.search) {
            window.history.replaceState({}, '', window.location.pathname);
          }
          setRole('landing');
        }}
      />
    );
  }

  if (role === 'player') {
    return (
      <PlayerView
        initialRoomCode={urlInfo.room}
        initialPid={urlInfo.pid}
        initialName={urlInfo.name}
        initialColor={urlInfo.color}
        fromLobby={urlInfo.fromLobby}
        lang={lang}
        onLangChange={handleLangChange}
        onBack={() => {
          if (window.location.search) {
            window.history.replaceState({}, '', window.location.pathname);
          }
          setRole('landing');
        }}
      />
    );
  }

  return (
    <div className="landing">
      <div className="landing-top-bar">
        <LangToggle lang={lang} onChange={handleLangChange} />
      </div>

      <div className="landing-hero">
        <div className="brand-badge">
          <Sparkles size={15} /> {t.badge}
        </div>
        <h1 className="landing-title">{t.appTitle}</h1>
        <p className="landing-sub">{t.landingSub}</p>

        {/* Decorative mini easel preview */}
        <div className="landing-easel-strip" aria-hidden="true">
          <div className="mini-easel">❄️ {lang === 'fr' ? 'Hiver' : 'Winter'}</div>
          <div className="mini-easel cancelled">
            <span>{lang === 'fr' ? 'Blanc' : 'White'}</span>
          </div>
          <div className="mini-easel">⛷️ {lang === 'fr' ? 'Ski' : 'Ski'}</div>
        </div>

        <div className="landing-cards">
          <button
            type="button"
            className="mode-card"
            onClick={() => setRole('host')}
          >
            <div className="mode-icon">
              <Tv size={28} />
            </div>
            <h2>{t.hostTitle}</h2>
            <p>{t.hostDesc}</p>
          </button>

          <button
            type="button"
            className="mode-card secondary"
            onClick={() => setRole('player')}
          >
            <div className="mode-icon">
              <Smartphone size={28} />
            </div>
            <h2>{t.joinTitle}</h2>
            <p>{t.joinDesc}</p>
          </button>
        </div>
      </div>
    </div>
  );
}
