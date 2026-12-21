import React from 'react';
import { Check, Ban, RotateCcw } from 'lucide-react';

/**
 * Signature Just One white/cream easel card.
 * Modes:
 *  - faceDown: shows player avatar & Ready/Thinking status (spoiler-free CLUE phase)
 *  - reveal: shows big crisp clue text with 3D flip-in animation (GUESS / DUPLICATE_CHECK / ROUND_RESULT)
 */
export default function EaselCard({
  playerName,
  playerColor = '#38bdf8',
  text = '',
  faceDown = false,
  submitted = false,
  cancelled = false,
  autoCancelled = false,
  interactive = false,
  size = 'md', // 'sm' | 'md' | 'lg'
  delayIndex = 0,
  onClick,
  t,
}) {
  if (faceDown) {
    return (
      <div
        className={`easel-card face-down ${submitted ? 'is-ready' : 'is-thinking'} size-${size}`}
        style={{ '--player-color': playerColor }}
      >
        <div className="easel-top-bar" />
        <div className="easel-face-down-body">
          <div
            className={`easel-status-ring ${submitted ? 'ready' : ''}`}
            style={{ borderColor: submitted ? '#34d399' : playerColor }}
          >
            {submitted ? (
              <Check size={28} strokeWidth={3} />
            ) : (
              <span className="thinking-dots">•••</span>
            )}
          </div>
          <div className="easel-status-label">
            {submitted ? t.clueSubmitted : t.clueThinking}
          </div>
        </div>
        <div className="easel-author">
          <span className="author-dot" style={{ background: playerColor }} />
          <span className="author-name">{playerName}</span>
        </div>
        <div className="easel-stand" />
      </div>
    );
  }

  const Tag = interactive ? 'button' : 'div';

  return (
    <Tag
      type={interactive ? 'button' : undefined}
      onClick={interactive ? onClick : undefined}
      className={[
        'easel-card',
        'face-up',
        `size-${size}`,
        cancelled ? 'is-cancelled' : '',
        interactive ? 'is-interactive' : '',
      ]
        .filter(Boolean)
        .join(' ')}
      style={{
        '--player-color': playerColor,
        '--flip-delay': `${delayIndex * 90}ms`,
      }}
    >
      <div className="easel-top-bar" />

      <div className="easel-paper">
        {autoCancelled && cancelled && (
          <span className="easel-auto-badge">{t.autoDuplicate}</span>
        )}

        <div className="easel-word">{text}</div>

        {cancelled && (
          <div className="easel-stamp" aria-label={t.cancelledStamp}>
            {t.cancelledStamp}
          </div>
        )}

        {interactive && (
          <div className="easel-action-hint">
            {cancelled ? (
              <>
                <RotateCcw size={13} /> {t.tapToRestore}
              </>
            ) : (
              <>
                <Ban size={13} /> {t.tapToCancel}
              </>
            )}
          </div>
        )}
      </div>

      <div className="easel-author">
        <span className="author-dot" style={{ background: playerColor }} />
        <span className="author-name">{playerName}</span>
      </div>
      <div className="easel-stand" />
    </Tag>
  );
}
