import { MutableRefObject, useEffect, useRef, useState } from 'react';
import { Sparkles, X } from 'lucide-react';
import {
  CELESTIAL_BODIES,
  CelestialBodyId,
  HoverAnchorState,
} from '../config/celestialBodies';
import {
  CardOpticalState,
  computeCardOpticalState,
  getFinishTiltConfig,
  NEUTRAL_OPTICAL_STATE,
} from '../utils/cardTilt';

interface CelestialHoverCardProps {
  activeBodyId: CelestialBodyId | null;
  pinnedBodyId: CelestialBodyId | null;
  anchorRef: MutableRefObject<HoverAnchorState>;
  uiHidden: boolean;
  onPinCard: (bodyId: CelestialBodyId) => void;
  onUnpinCard: () => void;
  onCloseSideCard: () => void;
}

// Base card geometry at 1.0 scale (center-focus showcase size: 340 x 453, exact 3:4 ratio)
const BASE_CARD_WIDTH = 340;
const BASE_CARD_HEIGHT = Math.round((BASE_CARD_WIDTH * 4) / 3); // 453
// Side-following scale (~240 x 320px, zoom-invariant)
const HOVER_SCALE = 240 / BASE_CARD_WIDTH;
const CENTER_SCALE = 1;
const VIEWPORT_PADDING = 16;
const ANCHOR_GAP = 16;

function lerp(current: number, target: number, alpha: number): number {
  return current + (target - current) * alpha;
}

export function CelestialHoverCard({
  activeBodyId,
  pinnedBodyId,
  anchorRef,
  uiHidden,
  onPinCard,
  onUnpinCard,
  onCloseSideCard,
}: CelestialHoverCardProps) {
  const effectiveBodyId = pinnedBodyId ?? activeBodyId;
  const isPinned = pinnedBodyId !== null;

  const [renderedBodyId, setRenderedBodyId] = useState<CelestialBodyId | null>(
    effectiveBodyId,
  );
  const [isVisible, setIsVisible] = useState(false);
  const [isCardHovered, setIsCardHovered] = useState(false);
  const [imgError, setImgError] = useState(false);

  const positionerRef = useRef<HTMLDivElement>(null);
  const cardShellRef = useRef<HTMLElement>(null);
  const haloRef = useRef<HTMLDivElement>(null);

  const isPinnedRef = useRef(isPinned);
  isPinnedRef.current = isPinned;

  const isCardHoveredRef = useRef(false);
  const pointerPosRef = useRef({ x: 0, y: 0, active: false });
  const currentMotionRef = useRef({
    x: 0,
    y: 0,
    scale: HOVER_SCALE,
    initialized: false,
  });

  const targetOpticalRef = useRef<CardOpticalState>(NEUTRAL_OPTICAL_STATE);
  const currentOpticalRef = useRef<CardOpticalState>(NEUTRAL_OPTICAL_STATE);
  const prefersReducedMotionRef = useRef(false);

  useEffect(() => {
    setImgError(false);
  }, [renderedBodyId]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    prefersReducedMotionRef.current = mq.matches;
    const handleChange = (e: MediaQueryListEvent) => {
      prefersReducedMotionRef.current = e.matches;
    };
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  // ESC cleanly closes either the center-focused card or an open side card
  useEffect(() => {
    if (!effectiveBodyId) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (isPinned) {
          onUnpinCard();
        } else {
          onCloseSideCard();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [effectiveBodyId, isPinned, onCloseSideCard, onUnpinCard]);

  // Global pointer tracking for smooth optical prism/sheen response even as cursor approaches
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      pointerPosRef.current.x = e.clientX;
      pointerPosRef.current.y = e.clientY;
      pointerPosRef.current.active = true;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
    };
  }, []);

  // Coordinate smooth enter/exit transitions
  useEffect(() => {
    if (effectiveBodyId && (!uiHidden || isPinned)) {
      const switchedBody = renderedBodyId !== effectiveBodyId;
      setRenderedBodyId(effectiveBodyId);
      if (switchedBody && !isPinned) {
        currentMotionRef.current.initialized = false;
      }
      const raf = window.requestAnimationFrame(() => {
        setIsVisible(true);
      });
      return () => window.cancelAnimationFrame(raf);
    }

    setIsVisible(false);
    setIsCardHovered(false);
    isCardHoveredRef.current = false;
    const timeout = window.setTimeout(() => {
      setRenderedBodyId(null);
      currentMotionRef.current.initialized = false;
      currentOpticalRef.current = NEUTRAL_OPTICAL_STATE;
      targetOpticalRef.current = NEUTRAL_OPTICAL_STATE;
    }, 180);
    return () => window.clearTimeout(timeout);
  }, [effectiveBodyId, uiHidden, isPinned, renderedBodyId]);

  // Unified 60fps loop:
  // 1) Continuously follows orbiting planet in hover mode (never stops even when cursor is on card!)
  // 2) Smoothly glides & expands into viewport center when clicked (pinned)
  // 3) Runs the exact ExhibitionCard prism optical physics (3D tilt, specular glare, prism foil, floating text/media parallax)
  useEffect(() => {
    if (!renderedBodyId) return;

    let rafId = 0;
    let lastTime = performance.now();
    const tiltConfig = getFinishTiltConfig('prism');

    const applyOpticalVars = (
      state: CardOpticalState,
      engaged: boolean,
    ) => {
      const el = cardShellRef.current;
      if (!el) return;

      const hoverScaleBoost =
        engaged && !prefersReducedMotionRef.current ? 1.022 : 1;
      const liftY = engaged && !prefersReducedMotionRef.current ? -6 : 0;

      el.style.transform = `translate3d(0, ${liftY}px, 0) rotateX(${state.rotateX}deg) rotateY(${state.rotateY}deg) scale3d(${hoverScaleBoost}, ${hoverScaleBoost}, 1)`;
      el.style.boxShadow = `${state.shadowX}px ${state.shadowY}px ${
        engaged ? 54 : 34
      }px -14px rgba(0, 0, 0, ${
        engaged ? 0.8 : 0.64
      }), 0 1px 0 rgba(255, 255, 255, 0.06) inset`;

      el.style.setProperty('--pointer-x', `${state.pointerXPercent}%`);
      el.style.setProperty('--pointer-y', `${state.pointerYPercent}%`);
      el.style.setProperty('--media-x', `${state.mediaX}px`);
      el.style.setProperty('--media-y', `${state.mediaY}px`);
      el.style.setProperty(
        '--media-scale',
        engaged && !prefersReducedMotionRef.current ? '1.07' : '1.01',
      );
      el.style.setProperty('--fg-x', `${state.foregroundX}px`);
      el.style.setProperty('--fg-y', `${state.foregroundY}px`);
      el.style.setProperty('--foil-angle', `${state.foilAngleDeg}deg`);
      el.style.setProperty('--foil-pos-x', `${state.foilPosX}%`);
      el.style.setProperty('--foil-pos-y', `${state.foilPosY}%`);

      const halo = haloRef.current;
      if (halo) {
        const haloX = state.normX * 26;
        const haloY = state.normY * 22;
        const haloScale = engaged ? 1.06 : 0.94;
        halo.style.transform = `translate3d(${haloX}px, ${haloY}px, 0) scale(${haloScale})`;
        halo.style.opacity = engaged ? '0.92' : '0.42';
      }
    };

    const tick = (now: number) => {
      const dt = Math.min(Math.max((now - lastTime) / 1000, 0.001), 0.08);
      lastTime = now;

      const posEl = positionerRef.current;
      const shellEl = cardShellRef.current;

      if (posEl && shellEl) {
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const pinned = isPinnedRef.current;
        const targetScale = pinned ? CENTER_SCALE : HOVER_SCALE;
        const visualW = BASE_CARD_WIDTH * targetScale;
        const visualH = BASE_CARD_HEIGHT * targetScale;

        let targetX = (vw - visualW) * 0.5;
        let targetY = (vh - visualH) * 0.5;

        if (!pinned) {
          const anchor = anchorRef.current;
          if (anchor.visible) {
            const offset =
              Math.min(Math.max(anchor.screenRadius, 14), 108) + ANCHOR_GAP;
            const placeRight =
              anchor.screenX + offset + visualW + VIEWPORT_PADDING <= vw;
            const rawX = placeRight
              ? anchor.screenX + offset
              : anchor.screenX - offset - visualW;
            const rawY = anchor.screenY - visualH * 0.48;

            targetX = Math.min(
              Math.max(rawX, VIEWPORT_PADDING),
              Math.max(VIEWPORT_PADDING, vw - visualW - VIEWPORT_PADDING),
            );
            targetY = Math.min(
              Math.max(rawY, VIEWPORT_PADDING),
              Math.max(VIEWPORT_PADDING, vh - visualH - VIEWPORT_PADDING),
            );
          } else if (currentMotionRef.current.initialized) {
            targetX = currentMotionRef.current.x;
            targetY = currentMotionRef.current.y;
          }
        }

        if (!currentMotionRef.current.initialized) {
          currentMotionRef.current.x = targetX;
          currentMotionRef.current.y = targetY;
          currentMotionRef.current.scale = targetScale;
          currentMotionRef.current.initialized = true;
        } else {
          // Frame-rate-independent exponential damping for responsive orbit follow & center glide
          const posAlpha = 1 - Math.exp(-(pinned ? 10.5 : 15) * dt);
          const scaleAlpha = 1 - Math.exp(-11 * dt);
          currentMotionRef.current.x = lerp(
            currentMotionRef.current.x,
            targetX,
            posAlpha,
          );
          currentMotionRef.current.y = lerp(
            currentMotionRef.current.y,
            targetY,
            posAlpha,
          );
          currentMotionRef.current.scale = lerp(
            currentMotionRef.current.scale,
            targetScale,
            scaleAlpha,
          );
        }

        posEl.style.transform = `translate3d(${currentMotionRef.current.x.toFixed(
          1,
        )}px, ${currentMotionRef.current.y.toFixed(1)}px, 0) scale(${currentMotionRef.current.scale.toFixed(
          4,
        )})`;

        // Update optical state from pointer coordinates relative to live card bounds
        const engaged = isCardHoveredRef.current || !pinned;
        if (pointerPosRef.current.active && engaged) {
          const rect = shellEl.getBoundingClientRect();
          if (rect.width > 0 && rect.height > 0) {
            const localX = pointerPosRef.current.x - rect.left;
            const localY = pointerPosRef.current.y - rect.top;
            targetOpticalRef.current = computeCardOpticalState(
              localX,
              localY,
              rect.width,
              rect.height,
              {
                ...tiltConfig,
                reducedMotion: prefersReducedMotionRef.current,
              },
            );
          }
        } else {
          targetOpticalRef.current = NEUTRAL_OPTICAL_STATE;
        }

        const cur = currentOpticalRef.current;
        const tgt = targetOpticalRef.current;
        const optAlpha = 1 - Math.exp(-(engaged ? 9.5 : 7) * dt);

        const next: CardOpticalState = {
          normX: lerp(cur.normX, tgt.normX, optAlpha),
          normY: lerp(cur.normY, tgt.normY, optAlpha),
          pointerXPercent: lerp(
            cur.pointerXPercent,
            tgt.pointerXPercent,
            optAlpha,
          ),
          pointerYPercent: lerp(
            cur.pointerYPercent,
            tgt.pointerYPercent,
            optAlpha,
          ),
          rotateX: lerp(cur.rotateX, tgt.rotateX, optAlpha),
          rotateY: lerp(cur.rotateY, tgt.rotateY, optAlpha),
          mediaX: lerp(cur.mediaX, tgt.mediaX, optAlpha),
          mediaY: lerp(cur.mediaY, tgt.mediaY, optAlpha),
          foregroundX: lerp(cur.foregroundX, tgt.foregroundX, optAlpha),
          foregroundY: lerp(cur.foregroundY, tgt.foregroundY, optAlpha),
          shadowX: lerp(cur.shadowX, tgt.shadowX, optAlpha),
          shadowY: lerp(cur.shadowY, tgt.shadowY, optAlpha),
          foilAngleDeg: lerp(cur.foilAngleDeg, tgt.foilAngleDeg, optAlpha),
          foilPosX: lerp(cur.foilPosX, tgt.foilPosX, optAlpha),
          foilPosY: lerp(cur.foilPosY, tgt.foilPosY, optAlpha),
          edgeIntensity: lerp(cur.edgeIntensity, tgt.edgeIntensity, optAlpha),
        };

        currentOpticalRef.current = next;
        applyOpticalVars(next, isCardHoveredRef.current || !pinned);
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [renderedBodyId, anchorRef]);

  if (!renderedBodyId) return null;

  const info = CELESTIAL_BODIES[renderedBodyId];
  const isEngaged = isCardHovered || !isPinned;

  return (
    <>
      {/* Transparent click-outside layer when card is centered (keeps background 3D solar system untouched) */}
      {isPinned && (
        <div
          aria-hidden="true"
          data-testid="celestial-card-backdrop"
          className="fixed inset-0 z-30"
          onClick={onUnpinCard}
        />
      )}

      {/* Zoom-invariant positioner (top-left origin so GPU scale + translate3d stays exact) */}
      <div
        ref={positionerRef}
        className={`fixed top-0 left-0 will-change-transform ${
          isPinned ? 'z-40' : 'z-[36]'
        }`}
        style={{
          width: `${BASE_CARD_WIDTH}px`,
          height: `${BASE_CARD_HEIGHT}px`,
          transformOrigin: 'top left',
          pointerEvents: isVisible ? 'auto' : 'none',
        }}
        data-testid="celestial-hover-card"
        data-body-id={info.id}
        data-pinned={isPinned ? 'true' : 'false'}
        onPointerEnter={() => {
          isCardHoveredRef.current = true;
          setIsCardHovered(true);
        }}
        onPointerLeave={() => {
          isCardHoveredRef.current = false;
          setIsCardHovered(false);
        }}
        onClick={(e) => {
          e.stopPropagation();
          if (!isPinned) {
            onPinCard(info.id);
          }
        }}
      >
        {/* Smooth entry/exit scale + opacity wrapper */}
        <div
          className="relative h-full w-full card-stage-perspective"
          style={{
            opacity: isVisible ? 1 : 0,
            transform: isVisible ? 'scale(1)' : 'scale(0.94)',
            transition:
              'opacity 180ms cubic-bezier(0.23, 1, 0.32, 1), transform 200ms cubic-bezier(0.23, 1, 0.32, 1)',
          }}
        >
          {/* Ambient Museum Bloom Halo Behind Card */}
          <div
            ref={haloRef}
            aria-hidden="true"
            className="pointer-events-none absolute -inset-8 rounded-[44px] blur-3xl transition-opacity duration-500 ease-out"
            style={{ background: info.haloColor, opacity: 0.42 }}
          />

          {/* Interactive 3D Exhibition Card Shell (3:4 vertical, outer 24px / 1px rim -> inner 23px) */}
          <article
            ref={cardShellRef}
            data-testid="exhibition-card"
            data-hovered={isEngaged ? 'true' : 'false'}
            data-effect="prism"
            style={
              {
                '--rim-primary': info.rimPrimary,
                '--rim-secondary': info.rimSecondary,
                '--sheen-core': info.sheenCore,
                '--sheen-mid': info.sheenMid,
              } as React.CSSProperties
            }
            className={`group relative h-full w-full aspect-[3/4] rounded-[24px] p-[1px] card-3d-shell select-none ${
              isPinned ? 'cursor-default' : 'cursor-pointer'
            }`}
          >
            {/* Dynamic cursor-tracking illuminated edge border */}
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-0 rounded-[24px] card-rim-border transition-opacity duration-300 ${
                isEngaged ? 'opacity-100' : 'opacity-50'
              }`}
            />

            {/* Static subtle fallback rim */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 rounded-[24px] border border-white/12"
            />

            {/* Inner Card Surface */}
            <div className="relative h-full w-full overflow-hidden rounded-[23px] bg-[#0D1119] card-inner-bevel">
              {/* Full-Bleed High-Res 3:4 Celestial Artwork with Opposite Depth Parallax */}
              <div className="pointer-events-none absolute inset-0 overflow-hidden bg-gradient-to-b from-[#172133] via-[#0F1522] to-[#090B10]">
                {!imgError ? (
                  <img
                    src={info.imageSrc}
                    alt={`${info.nameKo} (${info.nameEn}) 고화질 천체 아트워크`}
                    onError={() => setImgError(true)}
                    className="pointer-events-none h-full w-full object-cover card-depth-media"
                  />
                ) : (
                  <div className="flex h-full w-full flex-col items-center justify-center gap-3 p-8 text-center">
                    <Sparkles
                      className="h-7 w-7 text-[#E8B872]/80"
                      aria-hidden="true"
                    />
                    <p className="font-card-display text-3xl text-[#F3F1EC]">
                      {info.nameEn}
                    </p>
                  </div>
                )}
              </div>

              {/* Measured luminance scrim ensuring crisp text legibility over space photography */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#07090F]/95 via-[#07090F]/38 to-[#07090F]/14 transition-opacity duration-300"
              />

              {/* Top delicate vignette for clean header metadata legibility */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#07090F]/70 to-transparent"
              />

              {/* Optical Specular Glare Layer */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 card-specular-sheen transition-opacity duration-300 ${
                  isEngaged ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {/* Iridescent Prism Foil Refraction Layer */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 card-prism-foil transition-opacity duration-350 ${
                  isEngaged ? 'opacity-95' : 'opacity-0'
                }`}
              />

              {/* Subtle archival texture micro-grid visible under specular light */}
              <div
                aria-hidden="true"
                className={`pointer-events-none absolute inset-0 card-fine-grain transition-opacity duration-350 ${
                  isEngaged ? 'opacity-25' : 'opacity-0'
                }`}
              />

              {/* Card Content Layer */}
              <div className="relative z-20 flex h-full flex-col justify-between p-5">
                {/* Top Metadata Row + Close Button when Centered */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 pt-1 text-[11px] tracking-[0.04em] text-[#E6E2D8]/85">
                    <span
                      className="font-mono-num font-medium"
                      style={{ color: info.accentColor }}
                    >
                      {info.edition}
                    </span>
                    <span aria-hidden="true" className="text-white/35">
                      ·
                    </span>
                    <span>{info.category}</span>
                  </div>

                  {isPinned ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onUnpinCard();
                      }}
                      aria-label="카드 닫기"
                      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/20 bg-[#090B10]/65 text-[#EAE6DD] transition-colors duration-200 hover:border-white/45 hover:bg-[#090B10]/90 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white cursor-pointer"
                    >
                      <X className="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  ) : (
                    <span className="rounded-full border border-white/15 bg-[#090B10]/45 px-2 py-0.5 text-[10px] text-[#E8E4DC]/80 backdrop-blur-sm">
                      클릭하여 확대
                    </span>
                  )}
                </div>

                {/* Bottom Editorial Typography & Floating Parallax Layer */}
                <div className="card-depth-foreground">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {info.tags.map((tag) => (
                      <span
                        key={tag}
                        className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-[#090B10]/55 px-2 py-0.5 text-[10.5px] text-[#E6E2D8]/90 backdrop-blur-sm"
                      >
                        <span
                          aria-hidden="true"
                          className="h-1.5 w-1.5 rounded-full"
                          style={{ backgroundColor: info.accentColor }}
                        />
                        {tag}
                      </span>
                    ))}
                  </div>

                  <h2 className="mt-2 font-card-display text-[2.45rem] leading-[0.98] font-semibold tracking-[-0.01em] text-[#FAF8F4]">
                    {info.nameEn}
                  </h2>

                  <p className="mt-1 text-[14.5px] font-medium tracking-[-0.01em] text-[#E8E4DC]/95">
                    {info.nameKo}
                  </p>

                  <p className="mt-2 text-[12.5px] leading-[1.55] text-[#D7D4CC]/88">
                    {info.description}
                  </p>

                  {/* Animated hairline rule that draws across on hover */}
                  <div className="mt-3.5 h-px w-full overflow-hidden bg-white/12">
                    <div
                      aria-hidden="true"
                      className={`h-full w-full origin-left transition-transform duration-400 ease-out ${
                        isEngaged ? 'scale-x-100' : 'scale-x-[0.22]'
                      }`}
                      style={{
                        background: `linear-gradient(to right, ${info.accentColor}, rgba(255,255,255,0.65), transparent)`,
                      }}
                    />
                  </div>

                  {/* Footer Astronomical Specs Strip */}
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {info.stats.map((stat) => (
                      <div key={stat.label} className="min-w-0">
                        <div className="text-[10px] tracking-wide text-[#CFCBC1]/70">
                          {stat.label}
                        </div>
                        <div className="font-mono-num mt-0.5 truncate text-[11.5px] font-medium text-[#FAF8F4]">
                          {stat.value}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </article>
        </div>
      </div>
    </>
  );
}
