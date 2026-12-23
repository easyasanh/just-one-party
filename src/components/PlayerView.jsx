import React, { useEffect, useRef, useState } from 'react';
import {
  Send,
  CheckCircle2,
  XCircle,
  SkipForward,
  EyeOff,
  Wifi,
  WifiOff,
  ArrowLeft,
  Sparkles,
  Trophy,
  Lock,
} from 'lucide-react';
import {
  ClientNetwork,
  generatePlayerId,
  loadSession,
  saveSession,
  clearSession,
} from '../net/clientNet';
import { PLAYER_COLORS, validateClue } from '../game/engine';
import { validateAndTranslateClue, getClueTextForLang } from '../game/dictionary';
import { TRANSLATIONS, getTeamRank } from '../i18n/translations';
import LangToggle from './LangToggle';
import EaselCard from './EaselCard';

export default function PlayerView({
  initialRoomCode = '',
  initialPid = '',
  initialName = '',
  initialColor = '',
  fromLobby = false,
  lang,
  onLangChange,
  onBack,
}) {
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;

  const saved = loadSession();
  const autoJoinReady = Boolean(
    fromLobby && initialRoomCode && initialPid && initialName
  );

  const [roomCode, setRoomCode] = useState(
    (initialRoomCode || saved?.roomCode || '').toUpperCase()
  );
  const [name, setName] = useState(initialName || saved?.name || '');
  const [color, setColor] = useState(
    initialColor ||
      saved?.color ||
      PLAYER_COLORS[Math.floor(Math.random() * PLAYER_COLORS.length)]
  );
  const [playerId] = useState(
    () => initialPid || saved?.playerId || generatePlayerId()
  );

  const [joined, setJoined] = useState(autoJoinReady);
  const [status, setStatus] = useState(autoJoinReady ? 'connecting' : 'idle');
  const [view, setView] = useState(null);
  const [kicked, setKicked] = useState(false);

  // Local inputs
  const [clueInput, setClueInput] = useState('');
  const [clueError, setClueError] = useState(null);
  const [checkingDict, setCheckingDict] = useState(false);
  const [guessInput, setGuessInput] = useState('');

  const netRef = useRef(null);
  const lastRoundRef = useRef(0);
  const langRef = useRef(lang);
  langRef.current = lang;

  // Reset local inputs when round changes
  useEffect(() => {
    if (!view) return;
    if (view.roundNumber !== lastRoundRef.current) {
      lastRoundRef.current = view.roundNumber;
      setClueInput(view.myClue?.text || '');
      setClueError(null);
      setGuessInput('');
    }
  }, [view]);

  // Connect when joined
  useEffect(() => {
    if (!joined) return;
    const cleanRoom = roomCode.toUpperCase().trim();
    const cleanName = name.trim();
    if (!cleanRoom || !cleanName) return;

    saveSession({
      roomCode: cleanRoom,
      playerId,
      name: cleanName,
      color,
    });

    const net = new ClientNetwork({
      roomCode: cleanRoom,
      playerId,
      name: cleanName,
      color,
      fromLobby,
      onStatusChange: (s) => setStatus(s),
      onState: (nextState) => setView(nextState),
      onKicked: () => {
        setKicked(true);
        setJoined(false);
        setView(null);
      },
      onReturnLobby: (msg) => {
        if (window.location.search.includes('embed=1') || window.parent !== window) {
          window.parent.postMessage({ type: 'HARIZ_RETURN_LOBBY' }, '*');
          return;
        }
        const base = msg?.lobbyUrl || 'https://boardroomarcade.com';
        const targetRoom = msg?.roomCode || cleanRoom;
        const url = `${base}/?room=${encodeURIComponent(
          targetRoom
        )}&pid=${encodeURIComponent(playerId)}&name=${encodeURIComponent(
          cleanName
        )}&color=${encodeURIComponent(color)}&lang=${encodeURIComponent(langRef.current)}`;
        window.location.href = url;
      },
    });

    netRef.current = net;
    return () => {
      net.destroy();
      netRef.current = null;
    };
  }, [joined, roomCode, playerId, name, color, fromLobby]);

  const handleJoinSubmit = (e) => {
    e.preventDefault();
    if (!roomCode.trim() || !name.trim()) return;
    setKicked(false);
    setJoined(true);
  };

  const handleLeave = () => {
    netRef.current?.destroy();
    clearSession();
    setJoined(false);
    setView(null);
    setStatus('idle');
    onBack?.();
  };

  const handleClueSubmit = async (e) => {
    e.preventDefault();
    if (checkingDict) return;
    const check = validateClue(clueInput, view?.currentWord);
    if (!check.ok) {
      setClueError(t[check.errorKey] || t.errEmpty);
      return;
    }
    setCheckingDict(true);
    setClueError(null);
    const dictRes = await validateAndTranslateClue(check.value, lang);
    setCheckingDict(false);

    if (!dictRes.ok) {
      setClueError(
        lang === 'fr'
          ? 'Mot introuvable dans le dictionnaire (FR/EN) !'
          : 'Word not found in a real English or French dictionary!'
      );
      return;
    }

    netRef.current?.sendAction('SUBMIT_CLUE', {
      text: dictRes.text,
      textEn: dictRes.textEn,
      textFr: dictRes.textFr,
      sourceLang: dictRes.sourceLang,
    });
  };

  const handleGuessSubmit = (e) => {
    e.preventDefault();
    const trimmed = guessInput.trim();
    if (!trimmed) return;
    netRef.current?.sendAction('SUBMIT_GUESS', { text: trimmed });
  };

  const getWordText = (wordObj) => {
    if (!wordObj) return '';
    return lang === 'fr' ? wordObj.fr : wordObj.en;
  };
  const getAltWordText = (wordObj) => {
    if (!wordObj) return '';
    return lang === 'fr' ? `EN: ${wordObj.en}` : `FR: ${wordObj.fr}`;
  };

  // === JOIN FORM ===
  if (!joined) {
    return (
      <div className="phone-shell">
        <header className="phone-header">
          <button type="button" className="btn-ghost" onClick={onBack}>
            <ArrowLeft size={16} /> {t.backToMenu}
          </button>
          <LangToggle lang={lang} onChange={onLangChange} compact />
        </header>

        <main className="phone-card-wrap">
          <div className="brand-badge">
            <Sparkles size={14} /> {t.appTitle}
          </div>

          {kicked && <div className="error-banner">{t.kickedMsg}</div>}

          <form className="join-form" onSubmit={handleJoinSubmit}>
            <div className="field">
              <label>{t.enterRoomCode}</label>
              <input
                type="text"
                value={roomCode}
                onChange={(e) =>
                  setRoomCode(e.target.value.toUpperCase().slice(0, 4))
                }
                placeholder="ABCD"
                maxLength={4}
                autoCapitalize="characters"
                autoComplete="off"
                className="input-code"
                required
              />
            </div>

            <div className="field">
              <label>{t.yourName}</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value.slice(0, 18))}
                placeholder=""
                maxLength={18}
                autoComplete="off"
                required
              />
            </div>

            <div className="field">
              <label>{t.pickColor}</label>
              <div className="color-picker">
                {PLAYER_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`color-swatch ${color === c ? 'selected' : ''}`}
                    style={{ background: c }}
                    onClick={() => setColor(c)}
                    aria-label={c}
                  />
                ))}
              </div>
            </div>

            <button
              type="submit"
              className="btn-primary btn-full"
              disabled={roomCode.trim().length < 4 || !name.trim()}
            >
              {t.joinRoom}
            </button>
          </form>
        </main>
      </div>
    );
  }

  // === CONNECTED / CONNECTING SHELL ===
  return (
    <div className="phone-shell">
      <header className="phone-header">
        <div className="phone-identity">
          <span className="author-dot" style={{ background: color }} />
          <span className="phone-name">{name}</span>
          <span className="phone-room-tag">{roomCode}</span>
        </div>

        <div className="phone-header-right">
          <span
            className={`conn-dot ${status === 'connected' ? 'ok' : 'warn'}`}
            title={status}
          >
            {status === 'connected' ? <Wifi size={14} /> : <WifiOff size={14} />}
          </span>
          <LangToggle lang={lang} onChange={onLangChange} compact />
        </div>
      </header>

      {/* Connecting / Error states */}
      {status === 'not_found' ? (
        <main className="phone-center">
          <div className="phone-notice-card">
            <p>{t.roomNotFound}</p>
            <div className="phone-notice-actions">
              <button
                type="button"
                className="btn-primary"
                onClick={() => netRef.current?.reconnect()}
              >
                {t.tryAgain}
              </button>
              <button type="button" className="btn-ghost" onClick={handleLeave}>
                {t.backToMenu}
              </button>
            </div>
          </div>
        </main>
      ) : !view ? (
        <main className="phone-center">
          <div className="pulse-circle" />
          <p className="muted-text">{t.connecting}</p>
        </main>
      ) : (
        <main className="phone-body">
          {/* Score Mini-Bar during game */}
          {view.phase !== 'LOBBY' && (
            <div className="phone-mini-bar">
              <span>
                <Trophy size={14} /> {view.score}/{view.totalCards}
              </span>
              <span>
                {t.cardsLeft}: <strong>{view.cardsRemaining}</strong>
              </span>
            </div>
          )}

          {/* === PHONE: LOBBY === */}
          {view.phase === 'LOBBY' && (
            <div className="phone-center-card">
              <div
                className="big-avatar"
                style={{ background: color }}
              >
                {name.slice(0, 1).toUpperCase()}
              </div>
              <h2>{t.inLobbyTitle}</h2>
              <p className="muted-text">{t.inLobbySub}</p>
              <div className="lobby-count-pill">
                {view.players.length} {t.players}
              </div>
            </div>
          )}

          {/* === PHONE: CLUE PHASE === */}
          {view.phase === 'CLUE' && view.isGuesser && (
            <div className="phone-center-card guesser-card">
              <div className="guesser-icon-ring">
                <EyeOff size={34} />
              </div>
              <h2>{t.youAreGuesser}</h2>
              <p className="muted-text">{t.guesserWaitClues}</p>
              <div className="progress-pill">
                {view.submittedCount} / {view.totalClueGivers} {t.cluesProgress}
              </div>
            </div>
          )}

          {view.phase === 'CLUE' && !view.isGuesser && (
            <div className="phone-clue-stage">
              <div className="mystery-card">
                <span className="mystery-label">{t.yourMysteryWord}</span>
                <div className="mystery-word-big">
                  {getWordText(view.currentWord)}
                </div>
                <div className="mystery-word-alt">
                  {getAltWordText(view.currentWord)}
                </div>
              </div>

              <form className="clue-form" onSubmit={handleClueSubmit}>
                <label>{t.writeOneWord}</label>
                <input
                  type="text"
                  value={clueInput}
                  onChange={(e) => {
                    setClueInput(e.target.value);
                    if (clueError) setClueError(null);
                  }}
                  placeholder={t.cluePlaceholder}
                  maxLength={28}
                  autoComplete="off"
                  autoCorrect="off"
                  className="input-clue"
                />
                {clueError && <div className="field-error">{clueError}</div>}

                <button type="submit" className="btn-primary btn-full" disabled={checkingDict}>
                  <Send size={18} />
                  <span>
                    {checkingDict
                      ? lang === 'fr'
                        ? 'Vérification...'
                        : 'Checking dictionary...'
                      : view.myClue
                      ? t.updateClue
                      : t.submitClue}
                  </span>
                </button>
              </form>

              {view.myClue && (
                <div className="locked-pill">
                  <Lock size={15} />
                  <span>
                    <strong>{view.myClue.text}</strong> — {t.clueLocked}
                  </span>
                </div>
              )}

              <div className="phone-progress-footer">
                {view.submittedCount} / {view.totalClueGivers} {t.cluesProgress}
              </div>
            </div>
          )}

          {/* === PHONE: DUPLICATE CHECK === */}
          {view.phase === 'DUPLICATE_CHECK' && view.isGuesser && (
            <div className="phone-center-card warning-card">
              <div className="guesser-icon-ring warning">
                <EyeOff size={34} />
              </div>
              <h2>{t.lookAwayBanner}</h2>
              <p>{t.guesserWaitCheck}</p>
            </div>
          )}

          {view.phase === 'DUPLICATE_CHECK' && !view.isGuesser && (
            <div className="phone-dup-stage">
              <div className="phone-word-strip">
                <span>{t.yourMysteryWord}:</span>
                <strong>{getWordText(view.currentWord)}</strong>
              </div>
              <div className="phone-section-head">
                <h3>{t.duplicateCheckPhoneTitle}</h3>
                <p>{t.duplicateCheckPhoneSub}</p>
              </div>

              <div className="phone-easel-list">
                {view.visibleClues.map((clue, idx) => (
                  <EaselCard
                    key={clue.playerId}
                    playerName={clue.playerName}
                    playerColor={clue.playerColor}
                    text={getClueTextForLang(clue, lang)}
                    cancelled={clue.cancelled}
                    autoCancelled={clue.autoCancelled}
                    interactive
                    size="sm"
                    delayIndex={idx}
                    onClick={() =>
                      netRef.current?.sendAction('TOGGLE_CANCEL_CLUE', {
                        targetPlayerId: clue.playerId,
                      })
                    }
                    t={t}
                  />
                ))}
              </div>

              <button
                type="button"
                className="btn-primary btn-full"
                style={{ marginTop: '0.75rem' }}
                onClick={() => netRef.current?.sendAction('REVEAL_CLUES')}
              >
                <span>{t.revealToGuesser}</span>
              </button>
            </div>
          )}

          {/* === PHONE: GUESS PHASE === */}
          {view.phase === 'GUESS' && view.isGuesser && (
            <div className="phone-guess-stage">
              <h2 className="phone-stage-title">{t.guessPhaseTitle}</h2>

              {view.visibleClues.length === 0 ? (
                <div className="empty-clues-box sm">
                  <h3>{t.noSurvivingClues}</h3>
                  <p>{t.allCluesCancelledHint}</p>
                </div>
              ) : (
                <div className="phone-easel-list">
                  {view.visibleClues.map((clue, idx) => (
                    <EaselCard
                      key={clue.playerId}
                      playerName={clue.playerName}
                      playerColor={clue.playerColor}
                      text={getClueTextForLang(clue, lang)}
                      size="sm"
                      delayIndex={idx}
                      t={t}
                    />
                  ))}
                </div>
              )}

              <form className="clue-form" onSubmit={handleGuessSubmit}>
                <label>{t.typeYourGuess}</label>
                <div className="guess-input-row">
                  <input
                    type="text"
                    value={guessInput}
                    onChange={(e) => setGuessInput(e.target.value)}
                    placeholder={t.guessPlaceholder}
                    maxLength={50}
                    autoComplete="off"
                  />
                  <button
                    type="submit"
                    className="btn-primary"
                    disabled={!guessInput.trim()}
                  >
                    <Send size={18} />
                  </button>
                </div>
              </form>

              {view.guesserGuess && (
                <div className="locked-pill">
                  <span>
                    {t.guesserTypedGuess} <strong>“{view.guesserGuess}”</strong>
                  </span>
                </div>
              )}

              <button
                type="button"
                className="btn-pass-phone"
                onClick={() => netRef.current?.sendAction('PASS_ROUND')}
              >
                <SkipForward size={18} />
                <span>{t.passRoundPhone}</span>
              </button>
            </div>
          )}

          {view.phase === 'GUESS' && !view.isGuesser && (
            <div className="phone-judge-stage">
              <div className="phone-word-strip">
                <span>{t.yourMysteryWord}:</span>
                <strong>{getWordText(view.currentWord)}</strong>
              </div>

              {view.guesserGuess ? (
                <div className="phone-guess-callout">
                  <span>
                    {view.guesser?.name}:
                  </span>
                  <strong>“{view.guesserGuess}”</strong>
                </div>
              ) : (
                <p className="muted-text center-sm">{t.waitingForGuess}</p>
              )}

              <div className="phone-judge-box">
                <div className="judge-label">{t.judgeOnPhone}</div>
                <button
                  type="button"
                  className="btn-judge btn-correct btn-full"
                  onClick={() =>
                    netRef.current?.sendAction('JUDGE_ROUND', {
                      outcome: 'correct',
                    })
                  }
                >
                  <CheckCircle2 size={20} />
                  <span>{t.correctBtn}</span>
                </button>
                <button
                  type="button"
                  className="btn-judge btn-pass btn-full"
                  onClick={() =>
                    netRef.current?.sendAction('JUDGE_ROUND', {
                      outcome: 'pass',
                    })
                  }
                >
                  <SkipForward size={20} />
                  <span>{t.passBtn}</span>
                </button>
                <button
                  type="button"
                  className="btn-judge btn-wrong btn-full"
                  onClick={() =>
                    netRef.current?.sendAction('JUDGE_ROUND', {
                      outcome: 'wrong',
                    })
                  }
                >
                  <XCircle size={20} />
                  <span>{t.wrongBtn}</span>
                </button>
              </div>
            </div>
          )}

          {/* === PHONE: ROUND RESULT === */}
          {view.phase === 'ROUND_RESULT' && (
            <div className="phone-center-card">
              <div className={`result-outcome-badge outcome-${view.lastOutcome}`}>
                {view.lastOutcome === 'correct'
                  ? t.correctBanner
                  : view.lastOutcome === 'pass'
                  ? t.passBanner
                  : t.wrongBanner}
              </div>
              <div className="mystery-label">{t.mysteryWordWas}</div>
              <div className="phone-result-word">
                {getWordText(view.currentWord)}
              </div>
              <div className="mystery-word-alt">
                {getAltWordText(view.currentWord)}
              </div>
              <p className="muted-text">
                {view.lastOutcome === 'correct'
                  ? t.correctDesc
                  : view.lastOutcome === 'pass'
                  ? t.passDesc
                  : t.wrongDesc}
              </p>
            </div>
          )}

          {/* === PHONE: GAME OVER === */}
          {view.phase === 'GAME_OVER' && (() => {
            const rank = getTeamRank(view.score, view.totalCards, lang);
            return (
              <div className="phone-center-card">
                <div className="gameover-emoji">{rank.emoji}</div>
                <h2>{rank.title}</h2>
                <div className="gameover-score-pill sm">
                  <strong>
                    {view.score} / {view.totalCards}
                  </strong>
                </div>
                <p className="muted-text">{rank.sub}</p>
              </div>
            );
          })()}
        </main>
      )}
    </div>
  );
}
