import { buildWordDeck } from '../data/words.js';

export const PLAYER_COLORS = [
  '#38bdf8', // sky
  '#a78bfa', // violet
  '#f472b6', // pink
  '#fb923c', // orange
  '#34d399', // emerald
  '#facc15', // yellow
  '#f87171', // coral
  '#2dd4bf', // teal
];

export const DEFAULT_SETTINGS = {
  totalCards: 13,
  difficulty: 'all',
};

export function normalizeWord(text) {
  return String(text || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '');
}

export function validateClue(rawText, mysteryWord) {
  const trimmed = String(rawText || '').trim();
  if (!trimmed) {
    return { ok: false, errorKey: 'errEmpty' };
  }
  if (/\s/.test(trimmed)) {
    return { ok: false, errorKey: 'errMultiWord' };
  }
  const normClue = normalizeWord(trimmed);
  if (!normClue) {
    return { ok: false, errorKey: 'errEmpty' };
  }
  if (mysteryWord) {
    const normEn = normalizeWord(mysteryWord.en);
    const normFr = normalizeWord(mysteryWord.fr);
    if (normClue === normEn || normClue === normFr) {
      return { ok: false, errorKey: 'errSameWord' };
    }
  }
  return { ok: true, value: trimmed };
}

export function autoDetectDuplicates(cluesMap) {
  const entries = Object.entries(cluesMap || {});
  const counts = {};
  const addKey = (k) => {
    if (!k) return;
    counts[k] = (counts[k] || 0) + 1;
  };
  for (const [, clue] of entries) {
    // Count unique normalized keys per clue (handles cross-language duplicates like dog/chien!)
    const keys = new Set(
      [clue.text, clue.textEn, clue.textFr].map(normalizeWord).filter(Boolean)
    );
    keys.forEach(addKey);
  }

  const next = {};
  for (const [pid, clue] of entries) {
    const keys = [clue.text, clue.textEn, clue.textFr].map(normalizeWord).filter(Boolean);
    const norm = normalizeWord(clue.text);
    const isDup = keys.some((k) => counts[k] > 1);
    next[pid] = {
      ...clue,
      normalized: norm,
      autoCancelled: isDup,
      cancelled: isDup,
    };
  }
  return next;
}

export function createInitialState(roomCode, initialSettings = null) {
  const mergedSettings = {
    totalCards: [8, 10, 13, 15].includes(Number(initialSettings?.totalCards))
      ? Number(initialSettings.totalCards)
      : DEFAULT_SETTINGS.totalCards,
    difficulty: ['all', 'easy', 'medium'].includes(initialSettings?.difficulty)
      ? initialSettings.difficulty
      : DEFAULT_SETTINGS.difficulty,
  };

  return {
    roomCode,
    phase: 'LOBBY', // LOBBY | CLUE | DUPLICATE_CHECK | GUESS | ROUND_RESULT | GAME_OVER
    settings: mergedSettings,
    players: [], // { id, name, color, connected }
    deck: [],
    deckIndex: 0,
    cardsRemaining: mergedSettings.totalCards,
    score: 0,
    roundNumber: 0,
    guesserIndex: 0,
    currentWord: null,
    clues: {}, // { [playerId]: { playerId, playerName, playerColor, text, normalized, autoCancelled, cancelled, submittedAt } }
    guesserGuess: '',
    lastOutcome: null, // 'correct' | 'pass' | 'wrong'
    history: [], // { roundNumber, word, guesserName, outcome, guess, clues: [...] }
  };
}

export function getActiveGuesser(state) {
  if (!state.players.length) return null;
  const idx = state.guesserIndex % state.players.length;
  return state.players[idx];
}

export function getClueGivers(state) {
  const guesser = getActiveGuesser(state);
  if (!guesser) return [];
  return state.players.filter((p) => p.id !== guesser.id);
}

function startNextCard(state, nextGuesserIndex) {
  const nextWord = state.deck[state.deckIndex];
  if (!nextWord || state.cardsRemaining <= 0) {
    return {
      ...state,
      phase: 'GAME_OVER',
      currentWord: null,
    };
  }

  return {
    ...state,
    phase: 'CLUE',
    roundNumber: state.roundNumber + 1,
    guesserIndex: nextGuesserIndex % Math.max(1, state.players.length),
    currentWord: nextWord,
    clues: {},
    guesserGuess: '',
    lastOutcome: null,
  };
}

export function applyAction(state, action) {
  switch (action.type) {
    case 'JOIN': {
      const { playerId, name, color } = action;
      if (!playerId) return state;
      const existing = state.players.find((p) => p.id === playerId);
      if (existing) {
        return {
          ...state,
          players: state.players.map((p) =>
            p.id === playerId
              ? {
                  ...p,
                  name: name || p.name,
                  color: color || p.color,
                  connected: true,
                }
              : p
          ),
        };
      }
      const assignedColor =
        color || PLAYER_COLORS[state.players.length % PLAYER_COLORS.length];
      return {
        ...state,
        players: [
          ...state.players,
          {
            id: playerId,
            name: (name || 'Player').trim().slice(0, 18),
            color: assignedColor,
            connected: true,
          },
        ],
      };
    }

    case 'DISCONNECT': {
      const { playerId } = action;
      return {
        ...state,
        players: state.players.map((p) =>
          p.id === playerId ? { ...p, connected: false } : p
        ),
      };
    }

    case 'KICK': {
      const { playerId } = action;
      const remaining = state.players.filter((p) => p.id !== playerId);
      const nextClues = { ...state.clues };
      delete nextClues[playerId];
      return {
        ...state,
        players: remaining,
        clues: nextClues,
        guesserIndex: remaining.length ? state.guesserIndex % remaining.length : 0,
      };
    }

    case 'UPDATE_SETTINGS': {
      const nextSettings = {
        ...state.settings,
        ...(action.totalCards !== undefined
          ? { totalCards: Number(action.totalCards) }
          : {}),
        ...(action.difficulty !== undefined
          ? { difficulty: action.difficulty }
          : {}),
      };
      return {
        ...state,
        settings: nextSettings,
        cardsRemaining:
          state.phase === 'LOBBY' ? nextSettings.totalCards : state.cardsRemaining,
      };
    }

    case 'START_GAME': {
      if (state.players.length < 2) return state;
      const deck = buildWordDeck(
        state.settings.difficulty,
        state.settings.totalCards
      );
      const fresh = {
        ...state,
        deck,
        deckIndex: 0,
        cardsRemaining: deck.length,
        score: 0,
        roundNumber: 0,
        history: [],
        lastOutcome: null,
      };
      return startNextCard(fresh, 0);
    }

    case 'SUBMIT_CLUE': {
      if (state.phase !== 'CLUE') return state;
      const { playerId, text, textEn, textFr, sourceLang } = action;
      const guesser = getActiveGuesser(state);
      if (guesser && guesser.id === playerId) return state;
      const player = state.players.find((p) => p.id === playerId);
      if (!player) return state;

      const check = validateClue(text, state.currentWord);
      if (!check.ok) return state;

      return {
        ...state,
        clues: {
          ...state.clues,
          [playerId]: {
            playerId,
            playerName: player.name,
            playerColor: player.color,
            text: check.value,
            textEn: textEn || check.value,
            textFr: textFr || check.value,
            sourceLang: sourceLang || 'en',
            normalized: normalizeWord(check.value),
            autoCancelled: false,
            cancelled: false,
            submittedAt: Date.now(),
          },
        },
      };
    }

    case 'START_DUPLICATE_CHECK': {
      if (state.phase !== 'CLUE') return state;
      const checkedClues = autoDetectDuplicates(state.clues);
      return {
        ...state,
        phase: 'DUPLICATE_CHECK',
        clues: checkedClues,
      };
    }

    case 'TOGGLE_CANCEL_CLUE': {
      if (state.phase !== 'DUPLICATE_CHECK') return state;
      const { targetPlayerId } = action;
      const clue = state.clues[targetPlayerId];
      if (!clue) return state;
      return {
        ...state,
        clues: {
          ...state.clues,
          [targetPlayerId]: {
            ...clue,
            cancelled: !clue.cancelled,
          },
        },
      };
    }

    case 'REVEAL_CLUES': {
      if (state.phase !== 'DUPLICATE_CHECK') return state;
      return {
        ...state,
        phase: 'GUESS',
      };
    }

    case 'SUBMIT_GUESS': {
      if (state.phase !== 'GUESS') return state;
      const guesser = getActiveGuesser(state);
      if (!guesser || action.playerId !== guesser.id) return state;
      return {
        ...state,
        guesserGuess: String(action.text || '').trim().slice(0, 60),
      };
    }

    case 'JUDGE_ROUND': {
      if (state.phase !== 'GUESS') return state;
      const { outcome } = action; // 'correct' | 'pass' | 'wrong'
      if (!['correct', 'pass', 'wrong'].includes(outcome)) return state;

      const guesser = getActiveGuesser(state);
      // Cards consumed: 1 for current card, +1 extra card on 'wrong' (if any remain)
      const extraPenalty = outcome === 'wrong' && state.cardsRemaining > 1 ? 1 : 0;
      const cardsUsed = 1 + extraPenalty;
      const nextRemaining = Math.max(0, state.cardsRemaining - cardsUsed);
      const nextDeckIndex = state.deckIndex + cardsUsed;
      const nextScore = outcome === 'correct' ? state.score + 1 : state.score;

      const record = {
        roundNumber: state.roundNumber,
        word: state.currentWord,
        guesserName: guesser?.name || '',
        guesserColor: guesser?.color || '#38bdf8',
        outcome,
        guess: state.guesserGuess || '',
        clues: Object.values(state.clues),
      };

      return {
        ...state,
        phase: 'ROUND_RESULT',
        score: nextScore,
        cardsRemaining: nextRemaining,
        deckIndex: nextDeckIndex,
        lastOutcome: outcome,
        history: [...state.history, record],
      };
    }

    case 'NEXT_ROUND': {
      if (state.phase !== 'ROUND_RESULT') return state;
      return startNextCard(state, state.guesserIndex + 1);
    }

    case 'PLAY_AGAIN': {
      if (state.players.length < 2) {
        return {
          ...state,
          phase: 'LOBBY',
          currentWord: null,
          clues: {},
          guesserGuess: '',
          lastOutcome: null,
          history: [],
          score: 0,
          roundNumber: 0,
          cardsRemaining: state.settings.totalCards,
        };
      }
      const deck = buildWordDeck(
        state.settings.difficulty,
        state.settings.totalCards
      );
      const fresh = {
        ...state,
        deck,
        deckIndex: 0,
        cardsRemaining: deck.length,
        score: 0,
        roundNumber: 0,
        history: [],
        lastOutcome: null,
      };
      return startNextCard(fresh, (state.guesserIndex + 1) % state.players.length);
    }

    default:
      return state;
  }
}

/**
 * Build a strictly spoiler-free state snapshot for an individual phone.
 * - Guesser NEVER sees `currentWord` during CLUE, DUPLICATE_CHECK, or GUESS.
 * - Guesser NEVER sees clues during CLUE or DUPLICATE_CHECK.
 * - Guesser ONLY sees non-cancelled clues during GUESS.
 */
export function buildPlayerView(state, playerId) {
  const guesser = getActiveGuesser(state);
  const isGuesser = Boolean(guesser && guesser.id === playerId);
  const clueGivers = getClueGivers(state);
  const allClues = Object.values(state.clues || {});
  const submittedCount = allClues.length;
  const totalClueGivers = clueGivers.length;

  const canSeeWord =
    state.phase === 'ROUND_RESULT' ||
    state.phase === 'GAME_OVER' ||
    (!isGuesser &&
      (state.phase === 'CLUE' ||
        state.phase === 'DUPLICATE_CHECK' ||
        state.phase === 'GUESS'));

  let visibleClues = [];
  if (state.phase === 'DUPLICATE_CHECK' && !isGuesser) {
    visibleClues = allClues;
  } else if (state.phase === 'GUESS') {
    visibleClues = isGuesser
      ? allClues.filter((c) => !c.cancelled)
      : allClues;
  } else if (state.phase === 'ROUND_RESULT') {
    visibleClues = allClues;
  }

  const cancelledCount = allClues.filter((c) => c.cancelled).length;
  const myClue = state.clues?.[playerId] || null;

  return {
    roomCode: state.roomCode,
    phase: state.phase,
    settings: state.settings,
    players: state.players,
    score: state.score,
    cardsRemaining: state.cardsRemaining,
    totalCards: state.deck.length || state.settings.totalCards,
    roundNumber: state.roundNumber,
    guesser: guesser
      ? { id: guesser.id, name: guesser.name, color: guesser.color }
      : null,
    isGuesser,
    submittedCount,
    totalClueGivers,
    currentWord: canSeeWord ? state.currentWord : null,
    myClue: myClue ? { text: myClue.text, cancelled: myClue.cancelled } : null,
    visibleClues,
    cancelledCount,
    guesserGuess: state.guesserGuess || '',
    lastOutcome: state.lastOutcome,
    history: state.phase === 'GAME_OVER' ? state.history : [],
  };
}
