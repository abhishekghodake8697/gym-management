'use client';

import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { Check, Palette } from 'lucide-react';
import {
  computeMenuCoords,
  isTriggerClippedInScrollHost,
  type MenuCoords,
} from '@/components/ui/GlassDropdown';
import {
  applyGradientPreset,
  getActiveGradientPreset,
  GRADIENT_PRESETS,
  type GradientPresetId,
  subscribeGradientPreset,
} from '@/lib/client/gradients';

const getServerGradient = (): GradientPresetId => 'default';

export function GradientPicker({ compact = true }: { compact?: boolean }) {
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);

  const activeId = useSyncExternalStore(
    subscribeGradientPreset,
    getActiveGradientPreset,
    getServerGradient
  );
  const activePreset =
    GRADIENT_PRESETS.find((p) => p.id === activeId) ?? GRADIENT_PRESETS[0];

  useEffect(() => {
    if (!open) return;

    function updatePosition() {
      if (!triggerRef.current) return;
      if (isTriggerClippedInScrollHost(triggerRef.current)) {
        setOpen(false);
        return;
      }
      const estHeight = GRADIENT_PRESETS.length * 46 + 40;
      setCoords(computeMenuCoords(triggerRef.current, estHeight, 210, true));
    }

    updatePosition();

    function handlePointerDown(event: MouseEvent | TouchEvent) {
      const target = event.target as Node | null;
      if (!target) return;
      if (
        triggerRef.current?.contains(target) ||
        menuRef.current?.contains(target)
      ) {
        return;
      }
      setOpen(false);
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setOpen(false);
        triggerRef.current?.focus();
      }
    }

    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [open]);

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={`Background colour (${activePreset.label})`}
        title={`Background: ${activePreset.label}`}
        onClick={() => setOpen((prev) => !prev)}
        className={`btn-glass inline-flex items-center justify-center gap-1.5 transition ${
          compact
            ? 'h-8 px-2 xl:h-9 xl:px-2.5'
            : 'px-3.5 py-2 text-sm font-medium'
        } ${
          open ? '!border-[#7aeacf]/55 !bg-white/12' : '!border-white/12 !bg-white/6 hover:!bg-white/11'
        }`}
      >
        <span
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/25"
          style={{
            backgroundImage: `linear-gradient(135deg, ${activePreset.swatchFrom}, ${activePreset.swatchTo})`,
          }}
        />
        {!compact ? <span>Background</span> : null}
      </button>

      {open && coords && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label="Background colour options"
              style={{
                position: 'fixed',
                top: `${coords.top}px`,
                left: `${coords.left}px`,
                width: `${coords.width}px`,
                maxHeight: `${coords.maxHeight}px`,
              }}
              className="z-[100] overflow-y-auto rounded-2xl border border-white/12 bg-[#14192c]/95 p-1.5 shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
            >
              <div className="flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                <Palette className="h-3.5 w-3.5 text-slate-400" />
                Background glow
              </div>
              {GRADIENT_PRESETS.map((preset) => {
                const isSelected = preset.id === activeId;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    role="menuitemradio"
                    aria-checked={isSelected}
                    onClick={() => {
                      applyGradientPreset(preset.id);
                      setOpen(false);
                    }}
                    className={`flex w-full items-center justify-between gap-2.5 rounded-xl px-3 py-2 text-left text-sm transition ${
                      isSelected
                        ? 'bg-[#7aeacf]/14 font-medium text-[#7aeacf]'
                        : 'text-slate-100 hover:bg-white/[0.06]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5">
                      <span
                        aria-hidden="true"
                        className="h-4 w-4 shrink-0 rounded-full border border-white/25"
                        style={{
                          backgroundImage: `linear-gradient(135deg, ${preset.swatchFrom}, ${preset.swatchTo})`,
                        }}
                      />
                      <span>{preset.label}</span>
                    </span>
                    {isSelected ? (
                      <Check className="h-4 w-4 shrink-0 text-[#7aeacf]" />
                    ) : null}
                  </button>
                );
              })}
            </div>,
            document.body
          )
        : null}
    </>
  );
}

export function MobileGradientSwatches() {
  const activeId = useSyncExternalStore(
    subscribeGradientPreset,
    getActiveGradientPreset,
    getServerGradient
  );

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 px-3.5 py-2.5">
      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-300">
        <Palette className="h-3.5 w-3.5 text-slate-400" />
        Background glow
      </div>
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        {GRADIENT_PRESETS.map((preset) => {
          const isSelected = preset.id === activeId;
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyGradientPreset(preset.id)}
              aria-label={preset.label}
              title={preset.label}
              aria-pressed={isSelected}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                isSelected
                  ? 'border-[#7aeacf]/55 bg-[#7aeacf]/14 font-medium text-[#7aeacf]'
                  : 'border-white/10 bg-white/5 text-slate-300 hover:border-white/20 hover:text-white'
              }`}
            >
              <span
                aria-hidden="true"
                className="h-3 w-3 rounded-full border border-white/25"
                style={{
                  backgroundImage: `linear-gradient(135deg, ${preset.swatchFrom}, ${preset.swatchTo})`,
                }}
              />
              <span>{preset.label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
