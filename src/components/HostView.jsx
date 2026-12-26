import React, { useEffect, useRef, useState, useCallback } from 'react';
import QRCode from 'qrcode';
import {
  Play,
  Users,
  EyeOff,
  Eye,
  CheckCircle2,
  XCircle,
  SkipForward,
  Trophy,
  RotateCcw,
  ArrowLeft,
  Volume2,
  VolumeX,
  Sparkles,
  Trash2,
  Layers,
  AlertTriangle,
} from 'lucide-react';
import {
  HostNetwork,
  generateRoomCode,
  loadLobbyLaunchSettings,
} from '../net/hostNet';
import {
  createInitialState,
  applyAction,
  buildPlayerView,
  getActiveGuesser,
  getClueGivers,
} from '../game/engine';
import { getClueTextForLang } from '../game/dictionary';
import { TRANSLATIONS, getTeamRank } from '../i18n/translations';
import {
  playCluePop,
  playRevealFlip,
  playCorrect,
  playPass,
  playWrong,
  playCancelStamp,
} from '../audio/sfx';
import LangToggle from './LangToggle';
import EaselCard from './EaselCard';

const CARD_OPTIONS = [8, 10, 13, 15];
const DIFF_OPTIONS = ['all', 'easy', 'medium'];

export default function HostView({
  initialRoomCode,
  fromLobby = false,
  lang,
  onLangChange,
  onBack,
}) {
  const t = TRANSLATIONS[lang] || TRANSLATIONS.en;
  const [roomCode] = useState(
    () => (initialRoomCode || '').toUpperCase().trim() || generateRoomCode()
  );
  const [state, setState] = useState(() => createInitialState(roomCode));
  const [qrUrl, setQrUrl] = useState('');
  const [netError, setNetError] = useState(null);
  const [soundOn, setSoundOn] = useState(true);
  const [returning, setReturning] = useState(false);

  const netRef = useRef(null);
  const stateRef = useRef(state);
  const soundOnRef = useRef(soundOn);
  stateRef.current = state;
  soundOnRef.current = soundOn;

  const joinLink =
    typeof window !== 'undefined'
      ? `${window.location.origin}${window.location.pathname}?room=${roomCode}&lang=${lang}`
      : '';

  // Generate QR code for join URL
  useEffect(() => {
    if (!joinLink) return;
    QRCode.toDataURL(joinLink, {
      width: 240,
      margin: 2,
      color: { dark: '#0b0f1e', light: '#faf5ea' },
    })
      .then(setQrUrl)
      .catch(() => {});
  }, [joinLink]);

  // Load settings from lobbies/${roomCode}/launch if launched from hariz.co.uk lobby
  useEffect(() => {
    if (!fromLobby) return;
    let active = true;
    loadLobbyLaunchSettings(roomCode).then((launchSettings) => {
      if (!active || !launchSettings) return;
      setState((prev) =>
        applyAction(prev, {
          type: 'UPDATE_SETTINGS',
          totalCards: launchSettings.totalCards,
          difficulty: launchSettings.difficulty,
        })
      );
    });
    return () => {
      active = false;
    };
  }, [fromLobby, roomCode]);

  // Broadcast personalized spoiler-free view to every player whenever state changes
  useEffect(() => {
    const net = netRef.current;
    if (!net) return;
    for (const p of state.players) {
      const view = buildPlayerView(state, p.id);
      net.sendToPlayer(p.id, { type: 'STATE', state: view, ts: Date.now() });
    }
  }, [state]);

  const dispatch = useCallback((action) => {
    setState((prev) => applyAction(prev, action));
  }, []);

  // Initialize HostNetwork
  useEffect(() => {
    const net = new HostNetwork({
      roomCode,
      onReady: () => setNetError(null),
      onError: (err) => setNetError(err?.message || 'Connection error'),
      onPlayerMessage: (playerId, msg) => {
        if (msg.type === 'JOIN') {
          dispatch({
            type: 'JOIN',
            playerId,
            name: msg.name,
            color: msg.color,
          });
          // Send immediate snapshot to reconnecting player
          setTimeout(() => {
            const view = buildPlayerView(stateRef.current, playerId);
            net.sendToPlayer(playerId, {
              type: 'STATE',
              state: view,
              ts: Date.now(),
            });
          }, 60);
        } else if (msg.type === 'ACTION') {
          const { action, payload = {} } = msg;
          if (action === 'SUBMIT_CLUE') {
            if (soundOnRef.current) playCluePop();
            dispatch({
              type: 'SUBMIT_CLUE',
              playerId,
              text: payload.text,
              textEn: payload.textEn,
              textFr: payload.textFr,
              sourceLang: payload.sourceLang,
            });
          } else if (action === 'TOGGLE_CANCEL_CLUE') {
            if (soundOnRef.current) playCancelStamp();
            dispatch({
              type: 'TOGGLE_CANCEL_CLUE',
              targetPlayerId: payload.targetPlayerId,
            });
          } else if (action === 'SUBMIT_GUESS') {
            dispatch({ type: 'SUBMIT_GUESS', playerId, text: payload.text });
          } else if (action === 'PASS_ROUND') {
            if (soundOnRef.current) playPass();
            dispatch({ type: 'JUDGE_ROUND', outcome: 'pass' });
          } else if (action === 'REVEAL_CLUES') {
            if (soundOnRef.current) playRevealFlip();
            dispatch({ type: 'REVEAL_CLUES' });
          } else if (action === 'JUDGE_ROUND') {
            const outcome = payload.outcome;
            if (soundOnRef.current) {
              if (outcome === 'correct') playCorrect();
              else if (outcome === 'pass') playPass();
              else if (outcome === 'wrong') playWrong();
            }
            dispatch({ type: 'JUDGE_ROUND', outcome });
          }
        }
      },
      onPlayerDisconnect: (playerId) => {
        dispatch({ type: 'DISCONNECT', playerId });
      },
    });

    netRef.current = net;
    return () => {
      net.destroy();
      netRef.current = null;
    };
  }, [roomCode, dispatch]);

  const handleBackToLobby = async () => {
    if (fromLobby) {
      setReturning(true);
      const net = netRef.current;
      const pids = state.players.map((p) => p.id);
      if (net) {
        await net.sendReturnToLobby(pids, 'https://boardroomarcade.com');
      }
      if (window.self !== window.top) {
        window.parent.postMessage({ type: 'HARIZ_RETURN_LOBBY' }, '*');
        return;
      }
      window.location.href = `https://boardroomarcade.com/?host=1&room=${roomCode}&lang=${lang}`;
    } else {
      onBack?.();
    }
  };

  const handleKick = (playerId) => {
    netRef.current?.kickPlayer(playerId);
    dispatch({ type: 'KICK', playerId });
  };

  const handleStartDuplicateCheck = () => {
    if (soundOn) playRevealFlip();
    dispatch({ type: 'START_DUPLICATE_CHECK' });
  };

  const handleToggleCancel = (targetPlayerId) => {
    if (soundOn) playCancelStamp();
    dispatch({ type: 'TOGGLE_CANCEL_CLUE', targetPlayerId });
  };

  const handleRevealClues = () => {
    if (soundOn) playRevealFlip();
    dispatch({ type: 'REVEAL_CLUES' });
  };

  const handleJudge = (outcome) => {
    if (soundOn) {
      if (outcome === 'correct') playCorrect();
      else if (outcome === 'pass') playPass();
      else playWrong();
    }
    dispatch({ type: 'JUDGE_ROUND', outcome });
  };

  const guesser = getActiveGuesser(state);
  const clueGivers = getClueGivers(state);
  const allClues = Object.values(state.clues || {});
  const survivingClues = allClues.filter((c) => !c.cancelled);
  const cancelledCount = allClues.length - survivingClues.length;
  const allSubmitted =
    clueGivers.length > 0 &&
    clueGivers.every((cg) => Boolean(state.clues[cg.id]));
  const totalCards = state.deck.length || state.settings.totalCards;

  const getWordText = (wordObj) => {
    if (!wordObj) return '';
    return lang === 'fr' ? wordObj.fr : wordObj.en;
  };
  const getAltWordText = (wordObj) => {
    if (!wordObj) return '';
    return lang === 'fr' ? `EN: ${wordObj.en}` : `FR: ${wordObj.fr}`;
  };

  return (
    <div className="host-shell">
      {/* Top TV Header */}
      <header className="host-header">
        <div className="host-header-left">
          <button
            type="button"
            className="btn-ghost"
            onClick={handleBackToLobby}
            disabled={returning}
          >
            <ArrowLeft size={17} />
            <span>{fromLobby ? t.backToLobby : t.backToMenu}</span>
          </button>
          <div className="room-pill">
            <span className="room-pill-label">{t.roomCode}</span>
            <span className="room-pill-code">{roomCode}</span>
          </div>
        </div>

        <div className="host-header-center">
          {state.phase !== 'LOBBY' && (
            <div className="scoreboard-pills">
              <div className="stat-pill score-pill">
                <Trophy size={16} />
                <span>
                  {t.score}: <strong>{state.score}</strong> / {totalCards}
                </span>
              </div>
              <div className="stat-pill deck-pill">
                <Layers size={16} />
                <span>
                  {t.cardsLeft}: <strong>{state.cardsRemaining}</strong>
                </span>
              </div>
            </div>
          )}
        </div>

        <div className="host-header-right">
          <button
            type="button"
            className="btn-icon"
            onClick={() => setSoundOn((v) => !v)}
            title={soundOn ? t.soundOn : t.soundOff}
          >
            {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
          </button>
          <LangToggle lang={lang} onChange={onLangChange} />
        </div>
      </header>

      {netError && (
        <div className="error-banner">
          <AlertTriangle size={16} /> {netError}
        </div>
      )}

      {/* === PHASE: LOBBY === */}
      {state.phase === 'LOBBY' && (
        <main className="host-lobby">
          <div className="lobby-left">
            <div className="brand-badge">
              <Sparkles size={15} /> {t.badge}
            </div>
            <h1 className="lobby-title">{t.appTitle}</h1>

            <div className="qr-card">
              {qrUrl && (
                <img src={qrUrl} alt="Join QR Code" className="qr-image" />
              )}
              <div className="qr-meta">
                <div className="qr-label">{t.scanToJoin}</div>
                <div className="qr-code-big">{roomCode}</div>
                <div className="qr-url">
                  {typeof window !== 'undefined' ? window.location.host : ''}
                </div>
              </div>
            </div>

            {/* Settings Panel */}
            <div className="settings-panel">
              <div className="settings-group">
                <label>{t.totalCards}</label>
                <div className="seg-buttons">
                  {CARD_OPTIONS.map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`seg-btn ${
                        state.settings.totalCards === n ? 'active' : ''
                      }`}
                      onClick={() =>
                        dispatch({ type: 'UPDATE_SETTINGS', totalCards: n })
                      }
                    >
                      {n}
                    </button>
                  ))}
                </div>
              </div>

              <div className="settings-group">
                <label>{t.difficulty}</label>
                <div className="seg-buttons">
                  {DIFF_OPTIONS.map((d) => (
                    <button
                      key={d}
                      type="button"
                      className={`seg-btn ${
                        state.settings.difficulty === d ? 'active' : ''
                      }`}
                      onClick={() =>
                        dispatch({ type: 'UPDATE_SETTINGS', difficulty: d })
                      }
                    >
                      {d === 'all'
                        ? t.diffAll
                        : d === 'easy'
                        ? t.diffEasy
                        : t.diffMedium}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>

          <div className="lobby-right">
            <div className="players-header">
              <h2>
                <Users size={20} /> {t.players} ({state.players.length})
              </h2>
            </div>

            {state.players.length === 0 ? (
              <div className="empty-players">
                <div className="pulse-circle" />
                <p>{t.waitingForPlayers}</p>
              </div>
            ) : (
              <div className="players-grid">
                {state.players.map((p) => (
                  <div
                    key={p.id}
                    className={`player-chip ${!p.connected ? 'offline' : ''}`}
                    style={{ '--p-color': p.color }}
                  >
                    <div
                      className="player-avatar"
                      style={{ background: p.color }}
                    >
                      {p.name.slice(0, 1).toUpperCase()}
                    </div>
                    <div className="player-chip-info">
                      <div className="player-chip-name">{p.name}</div>
                      {!p.connected && (
                        <div className="player-chip-sub">{t.offline}</div>
                      )}
                    </div>
                    <button
                      type="button"
                      className="kick-btn"
                      onClick={() => handleKick(p.id)}
                      title={t.kick}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="lobby-start-area">
              {state.players.length < 2 && (
                <p className="hint-text">{t.needTwoPlayers}</p>
              )}
              <button
                type="button"
                className="btn-primary btn-xl"
                disabled={state.players.length < 2}
                onClick={() => dispatch({ type: 'START_GAME' })}
              >
                <Play size={22} fill="currentColor" />
                <span>{t.startGame}</span>
              </button>
            </div>
          </div>
        </main>
      )}

      {/* === PHASE: CLUE (Spoiler-Free TV) === */}
      {state.phase === 'CLUE' && (
        <main className="host-stage">
          <div className="stage-banner">
            <div className="guesser-callout" style={{ '--p-color': guesser?.color }}>
              <span className="callout-label">{t.guesser}</span>
              <span className="callout-name">
                <span
                  className="author-dot"
                  style={{ background: guesser?.color }}
                />
                {guesser?.name}
              </span>
            </div>
            <div className="stage-heading">
              <h1>{t.cluePhaseTitle}</h1>
              <p>{t.cluePhaseSub}</p>
            </div>
            <div className="progress-badge">
              {allClues.length} / {clueGivers.length}
            </div>
          </div>

          <div className="easel-grid">
            {clueGivers.map((cg) => (
              <EaselCard
                key={cg.id}
                faceDown
                playerName={cg.name}
                playerColor={cg.color}
                submitted={Boolean(state.clues[cg.id])}
                size="md"
                t={t}
              />
            ))}
          </div>

          <div className="stage-footer">
            <button
              type="button"
              className={`btn-primary btn-xl ${allSubmitted ? 'pulse-glow' : ''}`}
              disabled={allClues.length === 0}
              onClick={handleStartDuplicateCheck}
            >
              <EyeOff size={22} />
              <span>
                {allSubmitted ? t.guesserLookAwayBtn : t.checkCluesEarly}
              </span>
            </button>
          </div>
        </main>
      )}

      {/* === PHASE: DUPLICATE CHECK (Spoiler-Free Main Screen — Hint-Givers Review on Phones!) === */}
      {state.phase === 'DUPLICATE_CHECK' && (
        <main className="host-stage">
          <div className="stage-banner">
            <div className="guesser-callout" style={{ '--p-color': guesser?.color }}>
              <span className="callout-label">{t.guesser}</span>
              <span className="callout-name">
                <span
                  className="author-dot"
                  style={{ background: guesser?.color }}
                />
                {guesser?.name}
              </span>
            </div>
            <div className="stage-heading">
              <h1>{t.duplicateCheckPhoneTitle || 'Checking for Duplicates'}</h1>
              <p>
                {lang === 'fr'
                  ? 'Les donneurs d’indices valident ou annulent les doublons sur leurs téléphones.'
                  : 'Hint-givers are cancelling or allowing duplicate clues on their phones.'}
              </p>
            </div>
            <div className="progress-badge">
              {survivingClues.length} / {allClues.length}
            </div>
          </div>

          <div className="easel-grid">
            {allClues.map((clue) => (
              <EaselCard
                key={clue.playerId}
                faceDown
                playerName={clue.playerName}
                playerColor={clue.playerColor}
                submitted={!clue.cancelled}
                size="md"
                t={t}
              />
            ))}
          </div>

          <div className="stage-footer">
            <div className="surviving-summary">
              {survivingClues.length === 0
                ? t.noSurvivingClues
                : survivingClues.length === 1
                ? t.survivingClueOne
                : `${survivingClues.length} ${t.survivingClues}`}
            </div>
            <button
              type="button"
              className="btn-primary btn-xl"
              onClick={handleRevealClues}
            >
              <Eye size={22} />
              <span>{t.revealToGuesser}</span>
            </button>
          </div>
        </main>
      )}

      {/* === PHASE: GUESS === */}
      {state.phase === 'GUESS' && (
        <main className="host-stage">
          <div className="stage-banner">
            <div className="guesser-callout" style={{ '--p-color': guesser?.color }}>
              <span className="callout-label">{t.guesser}</span>
              <span className="callout-name">
                <span
                  className="author-dot"
                  style={{ background: guesser?.color }}
                />
                {guesser?.name}
              </span>
            </div>
            <div className="stage-heading">
              <h1>{t.guessPhaseTitle}</h1>
              <p>{t.guessPhaseSub}</p>
            </div>
            {cancelledCount > 0 && (
              <div className="cancelled-pill">
                {cancelledCount} {t.cancelledCount}
              </div>
            )}
          </div>

          {survivingClues.length === 0 ? (
            <div className="empty-clues-box">
              <h2>{t.noSurvivingClues}</h2>
              <p>{t.allCluesCancelledHint}</p>
            </div>
          ) : (
            <div className="easel-grid easel-grid-lg">
              {survivingClues.map((clue, idx) => (
                <EaselCard
                  key={clue.playerId}
                  playerName={clue.playerName}
                  playerColor={clue.playerColor}
                  text={getClueTextForLang(clue, lang)}
                  size="lg"
                  delayIndex={idx}
                  t={t}
                />
              ))}
            </div>
          )}

          {/* Live Guess Box */}
          <div className="live-guess-bar">
            {state.guesserGuess ? (
              <div className="typed-guess-display">
                <span className="typed-guess-label">{t.guesserTypedGuess}</span>
                <span className="typed-guess-value">“{state.guesserGuess}”</span>
              </div>
            ) : (
              <div className="waiting-guess-text">{t.waitingForGuess}</div>
            )}
          </div>

          <div className="judge-bar">
            <button
              type="button"
              className="btn-judge btn-correct"
              onClick={() => handleJudge('correct')}
            >
              <CheckCircle2 size={22} />
              <span>{t.correctBtn}</span>
            </button>
            <button
              type="button"
              className="btn-judge btn-pass"
              onClick={() => handleJudge('pass')}
            >
              <SkipForward size={22} />
              <span>{t.passBtn}</span>
            </button>
            <button
              type="button"
              className="btn-judge btn-wrong"
              onClick={() => handleJudge('wrong')}
            >
              <XCircle size={22} />
              <span>{t.wrongBtn}</span>
            </button>
          </div>
        </main>
      )}

      {/* === PHASE: ROUND RESULT === */}
      {state.phase === 'ROUND_RESULT' && (
        <main className="host-stage">
          <div className={`result-hero outcome-${state.lastOutcome}`}>
            <div className="result-outcome-badge">
              {state.lastOutcome === 'correct'
                ? t.correctBanner
                : state.lastOutcome === 'pass'
                ? t.passBanner
                : t.wrongBanner}
            </div>
            <div className="result-word-label">{t.mysteryWordWas}</div>
            <div className="result-word-big">
              {getWordText(state.currentWord)}
            </div>
            <div className="result-word-alt">
              {getAltWordText(state.currentWord)}
            </div>
            <p className="result-desc">
              {state.lastOutcome === 'correct'
                ? t.correctDesc
                : state.lastOutcome === 'pass'
                ? t.passDesc
                : t.wrongDesc}
            </p>
          </div>

          <div className="easel-grid easel-grid-compact">
            {allClues.map((clue, idx) => (
              <EaselCard
                key={clue.playerId}
                playerName={clue.playerName}
                playerColor={clue.playerColor}
                text={getClueTextForLang(clue, lang)}
                cancelled={clue.cancelled}
                autoCancelled={clue.autoCancelled}
                size="sm"
                delayIndex={idx}
                t={t}
              />
            ))}
          </div>

          <div className="stage-footer">
            <button
              type="button"
              className="btn-primary btn-xl"
              onClick={() => dispatch({ type: 'NEXT_ROUND' })}
            >
              <span>
                {state.cardsRemaining > 0 ? t.nextRound : t.seeFinalScore}
              </span>
              <SkipForward size={22} />
            </button>
          </div>
        </main>
      )}

      {/* === PHASE: GAME OVER === */}
      {state.phase === 'GAME_OVER' && (() => {
        const rank = getTeamRank(state.score, totalCards, lang);
        return (
          <main className="host-gameover">
            <div className="gameover-hero">
              <div className="gameover-emoji">{rank.emoji}</div>
              <div className="gameover-kicker">{t.gameOverTitle}</div>
              <h1 className="gameover-rank">{rank.title}</h1>
              <p className="gameover-sub">{rank.sub}</p>
              <div className="gameover-score-pill">
                <span>{t.finalTeamScore}</span>
                <strong>
                  {state.score} / {totalCards}
                </strong>
              </div>
              <div className="gameover-actions">
                <button
                  type="button"
                  className="btn-primary btn-xl"
                  onClick={() => dispatch({ type: 'PLAY_AGAIN' })}
                >
                  <RotateCcw size={20} />
                  <span>{t.playAgain}</span>
                </button>
                <button
                  type="button"
                  className="btn-secondary btn-xl"
                  onClick={handleBackToLobby}
                  disabled={returning}
                >
                  <ArrowLeft size={20} />
                  <span>{fromLobby ? t.backToLobby : t.backToMenu}</span>
                </button>
              </div>
            </div>

            <div className="recap-section">
              <h3>{t.roundRecap}</h3>
              <div className="recap-list">
                {state.history.map((item) => (
                  <div
                    key={item.roundNumber}
                    className={`recap-row outcome-${item.outcome}`}
                  >
                    <span className="recap-num">#{item.roundNumber}</span>
                    <div className="recap-word">
                      <strong>{getWordText(item.word)}</strong>
                      <span className="recap-word-alt">
                        {lang === 'fr' ? item.word?.en : item.word?.fr}
                      </span>
                    </div>
                    <div className="recap-guesser">
                      <span
                        className="author-dot"
                        style={{ background: item.guesserColor }}
                      />
                      {item.guesserName}
                    </div>
                    <div className="recap-clues">
                      {item.clues.length === 0 ? (
                        <span className="muted-sm">{t.noCluesSubmitted}</span>
                      ) : (
                        item.clues.map((c) => (
                          <span
                            key={c.playerId}
                            className={`recap-clue-tag ${
                              c.cancelled ? 'cancelled' : ''
                            }`}
                          >
                            {getClueTextForLang(c, lang)}
                          </span>
                        ))
                      )}
                    </div>
                    <span className={`recap-badge outcome-${item.outcome}`}>
                      {item.outcome === 'correct'
                        ? '✓'
                        : item.outcome === 'pass'
                        ? '→'
                        : '✕'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </main>
        );
      })()}
    </div>
  );
}
