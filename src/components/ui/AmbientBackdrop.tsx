import React, { useEffect, useRef, useState } from 'react';
import type { AppearanceSettings, EffectiveTheme } from '../../types/settings.ts';
import { isWallpaperActive } from '../../utils/appearanceEngine.ts';

interface AmbientBackdropProps {
  settings: AppearanceSettings;
  effectiveTheme?: EffectiveTheme;
}

/**
 * Unified GPU-Composited Ambient Backdrop & Custom Wallpaper Layer.
 *
 * - Uses only GPU-composited `transform` and `opacity` keyframes.
 * - Automatically pauses all animations when `document.hidden` is true (zero idle GPU burn).
 * - Respects OS `prefers-reduced-motion` and explicit `motion === 'off'`.
 * - Updates star-grid pointer spotlight via direct CSS custom properties (zero React re-renders).
 */
export const AmbientBackdrop: React.FC<AmbientBackdropProps> = ({
  settings,
  effectiveTheme = 'dark',
}) => {
  const isLight = effectiveTheme === 'light';
  const rootRef = useRef<HTMLDivElement>(null);
  const [isDocumentHidden, setIsDocumentHidden] = useState<boolean>(
    () => typeof document !== 'undefined' && document.hidden
  );

  useEffect(() => {
    const handleVisibility = () => {
      setIsDocumentHidden(document.hidden);
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, []);

  const showWallpaper = isWallpaperActive(settings);
  const enablePointerGlow =
    !showWallpaper &&
    settings.presetId === 'star-grid' &&
    settings.motion !== 'off' &&
    !isDocumentHidden;

  useEffect(() => {
    if (!enablePointerGlow) return;
    let rafId = 0;
    let pendingX = 0;
    let pendingY = 0;

    const handlePointerMove = (e: PointerEvent) => {
      pendingX = e.clientX;
      pendingY = e.clientY;
      if (rafId !== 0) return;
      rafId = window.requestAnimationFrame(() => {
        rafId = 0;
        const el = rootRef.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) return;
        const relX = Math.round(pendingX - rect.left);
        const relY = Math.round(pendingY - rect.top);
        el.style.setProperty('--mx', `${relX}px`);
        el.style.setProperty('--my', `${relY}px`);
      });
    };

    window.addEventListener('pointermove', handlePointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', handlePointerMove);
      if (rafId !== 0) window.cancelAnimationFrame(rafId);
    };
  }, [enablePointerGlow]);

  const intensityScale =
    settings.motion === 'vivid' ? 1.28 : settings.motion === 'off' ? 0.85 : 1;

  return (
    <div
      ref={rootRef}
      aria-hidden="true"
      data-ambient-preset={showWallpaper ? 'wallpaper' : settings.presetId}
      data-ambient-motion={settings.motion}
      data-ambient-paused={isDocumentHidden ? 'true' : 'false'}
      className="absolute inset-0 pointer-events-none overflow-hidden z-0 select-none"
    >
      {showWallpaper ? (
        <>
          <img
            src={settings.imageUrl}
            alt=""
            style={{
              filter: settings.blur > 0 ? `blur(${settings.blur}px)` : undefined,
              transform: settings.blur > 0 ? 'scale(1.06)' : undefined,
            }}
            className="h-full w-full object-cover transition-[filter,transform] duration-200"
          />
          <div
            style={{
              backgroundColor: isLight
                ? `rgba(247, 249, 252, ${Math.min(0.92, Math.max(0.55, settings.overlayDarkness + 0.25))})`
                : `rgba(14, 18, 24, ${settings.overlayDarkness})`,
            }}
            className="absolute inset-0 transition-colors duration-150"
          />
          <div
            style={{
              backgroundImage: isLight
                ? 'radial-gradient(ellipse 92% 84% at 50% 42%, transparent 36%, rgba(228, 235, 245, 0.42) 100%)'
                : 'radial-gradient(ellipse 92% 84% at 50% 42%, transparent 36%, rgba(10, 14, 20, 0.44) 100%)',
            }}
            className="absolute inset-0"
          />
        </>
      ) : settings.presetId === 'obsidian-still' ? (
        <div
          style={{
            backgroundColor: isLight ? '#f4f7fb' : '#1c2127',
            backgroundImage: isLight
              ? 'radial-gradient(ellipse 85% 44% at 50% -12%, rgba(37, 120, 212, 0.08) 0%, rgba(37, 120, 212, 0.02) 45%, transparent 75%)'
              : 'radial-gradient(ellipse 85% 44% at 50% -12%, rgba(116, 174, 236, 0.07) 0%, rgba(116, 174, 236, 0.018) 45%, transparent 75%)',
          }}
          className="absolute inset-0"
        />
      ) : settings.presetId === 'star-grid' ? (
        <div
          style={{
            background: isLight
              ? 'linear-gradient(168deg, #f6f8fc 0%, #eef2f8 56%, #f4f7fb 100%)'
              : 'linear-gradient(168deg, #151a22 0%, #1a2029 56%, #141920 100%)',
          }}
          className="absolute inset-0"
        >
          {/* 22px architectural precision dot matrix softened at edges */}
          <div
            style={{
              backgroundImage: isLight
                ? 'radial-gradient(rgba(37, 120, 212, 0.14) 1px, transparent 1px)'
                : 'radial-gradient(rgba(198, 222, 248, 0.115) 1px, transparent 1px)',
              backgroundSize: '22px 22px',
              maskImage:
                'radial-gradient(ellipse 88% 82% at 52% 40%, black 34%, transparent 100%)',
              WebkitMaskImage:
                'radial-gradient(ellipse 88% 82% at 52% 40%, black 34%, transparent 100%)',
              opacity: Math.min(1, 0.85 * intensityScale),
            }}
            className="absolute inset-0"
          />

          {/* Subtle celestial pivot compass arc watermark */}
          <svg
            viewBox="0 0 600 600"
            className="absolute -top-24 -right-24 w-orb h-orb opacity-60"
            fill="none"
          >
            <circle
              cx="340"
              cy="260"
              r="140"
              stroke={isLight ? 'rgba(37, 120, 212, 0.10)' : 'rgba(162, 206, 252, 0.065)'}
              strokeWidth="1"
            />
            <circle
              cx="340"
              cy="260"
              r="210"
              stroke={isLight ? 'rgba(37, 120, 212, 0.07)' : 'rgba(162, 206, 252, 0.045)'}
              strokeWidth="1"
              strokeDasharray="4 8"
            />
            <circle
              cx="340"
              cy="260"
              r="280"
              stroke={isLight ? 'rgba(37, 120, 212, 0.05)' : 'rgba(162, 206, 252, 0.032)'}
              strokeWidth="1"
            />
          </svg>

          {/* Soft pointer-tracking atmospheric spotlight */}
          <div
            style={{
              backgroundImage: isLight
                ? 'radial-gradient(460px circle at var(--mx, 62%) var(--my, 28%), rgba(37, 120, 212, 0.10) 0%, rgba(37, 120, 212, 0.03) 44%, transparent 72%)'
                : 'radial-gradient(460px circle at var(--mx, 62%) var(--my, 28%), rgba(74, 158, 245, 0.14) 0%, rgba(56, 134, 212, 0.04) 44%, transparent 72%)',
              opacity: Math.min(1, 0.9 * intensityScale),
            }}
            className="absolute inset-0"
          />
        </div>
      ) : settings.presetId === 'arctic-aurora' ? (
        <div
          style={{
            background: isLight
              ? 'linear-gradient(170deg, #f3f8fb 0%, #eef4fa 54%, #f7f9fc 100%)'
              : 'linear-gradient(170deg, #131820 0%, #192029 54%, #141921 100%)',
          }}
          className="absolute inset-0"
        >
          <div
            style={{
              opacity: Math.min(1, 0.92 * intensityScale),
            }}
            className="absolute inset-0"
          >
            <div
              style={{
                background: isLight
                  ? 'radial-gradient(ellipse 68% 42% at 28% 8%, rgba(33, 158, 136, 0.14) 0%, rgba(33, 158, 136, 0.03) 50%, transparent 76%)'
                  : 'radial-gradient(ellipse 68% 42% at 28% 8%, rgba(46, 182, 156, 0.18) 0%, rgba(46, 182, 156, 0.04) 50%, transparent 76%)',
              }}
              className="vk-ambient-aurora absolute -inset-x-[12%] -top-[10%] h-[68%]"
            />
            <div
              style={{
                background: isLight
                  ? 'radial-gradient(ellipse 62% 40% at 76% 12%, rgba(37, 120, 212, 0.14) 0%, rgba(37, 120, 212, 0.04) 48%, transparent 74%)'
                  : 'radial-gradient(ellipse 62% 40% at 76% 12%, rgba(62, 146, 238, 0.19) 0%, rgba(54, 128, 216, 0.05) 48%, transparent 74%)',
              }}
              className="vk-ambient-orb-a absolute -inset-x-[10%] -top-[8%] h-[66%]"
            />
          </div>
          <div
            style={{
              background: isLight
                ? 'linear-gradient(180deg, transparent 42%, rgba(244, 247, 252, 0.65) 100%)'
                : 'linear-gradient(180deg, transparent 42%, rgba(18, 23, 30, 0.65) 100%)',
            }}
            className="absolute inset-0"
          />
        </div>
      ) : (
        /* Default S1: celestial-mist (天枢星雾) */
        <div
          style={{
            background: isLight
              ? 'linear-gradient(160deg, #f5f8fc 0%, #edf2f9 52%, #f6f9fd 100%)'
              : 'linear-gradient(160deg, #151a22 0%, #1b222c 52%, #151b23 100%)',
          }}
          className="absolute inset-0"
        >
          <div
            style={{
              opacity: Math.min(1, 0.95 * intensityScale),
            }}
            className="absolute inset-0"
          >
            {/* Primary upper-right ice-sapphire atmospheric orb */}
            <div
              style={{
                background: isLight
                  ? 'radial-gradient(circle at 50% 50%, rgba(37, 120, 212, 0.14) 0%, rgba(37, 120, 212, 0.045) 42%, transparent 72%)'
                  : 'radial-gradient(circle at 50% 50%, rgba(66, 154, 244, 0.19) 0%, rgba(52, 126, 212, 0.065) 42%, transparent 72%)',
              }}
              className="vk-ambient-orb-a absolute -top-[24%] -right-[10%] w-[64%] h-[78%]"
            />

            {/* Secondary lower-left deep steel-cyan atmospheric orb */}
            <div
              style={{
                background: isLight
                  ? 'radial-gradient(circle at 50% 50%, rgba(36, 148, 174, 0.11) 0%, rgba(36, 148, 174, 0.03) 44%, transparent 72%)'
                  : 'radial-gradient(circle at 50% 50%, rgba(44, 152, 178, 0.145) 0%, rgba(34, 118, 144, 0.045) 44%, transparent 72%)',
              }}
              className="vk-ambient-orb-b absolute -bottom-[26%] -left-[12%] w-[60%] h-[76%]"
            />
          </div>

          {/* Zenith hairline skylight & subtle outer framing vignette */}
          <div
            style={{
              backgroundImage: isLight
                ? 'radial-gradient(ellipse 84% 36% at 50% -10%, rgba(37, 120, 212, 0.08) 0%, transparent 72%)'
                : 'radial-gradient(ellipse 84% 36% at 50% -10%, rgba(168, 210, 255, 0.085) 0%, transparent 72%)',
            }}
            className="absolute inset-0"
          />
        </div>
      )}
    </div>
  );
};
