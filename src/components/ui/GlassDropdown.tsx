'use client';

import React, { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check } from 'lucide-react';

export interface DropdownOption<T extends string = string> {
  value: T;
  label: string;
  description?: string;
}

export interface MenuCoords {
  top: number;
  left: number;
  width: number;
  maxHeight: number;
  alignRight?: boolean;
}

export function isTriggerClippedInScrollHost(triggerEl: HTMLElement): boolean {
  const scrollHost = triggerEl.closest('[data-scroll-container="protected"]');
  if (!scrollHost) return false;
  const triggerRect = triggerEl.getBoundingClientRect();
  const hostRect = scrollHost.getBoundingClientRect();
  return triggerRect.bottom <= hostRect.top || triggerRect.top >= hostRect.bottom;
}

export function computeMenuCoords(
  triggerEl: HTMLElement,
  estimatedHeight: number,
  minWidth: number,
  alignRight: boolean
): MenuCoords {
  const rect = triggerEl.getBoundingClientRect();
  const viewportH = window.innerHeight;
  const viewportW = window.innerWidth;
  const gap = 8;

  const spaceBelow = viewportH - rect.bottom - gap - 12;
  const spaceAbove = rect.top - gap - 12;
  const openAbove = spaceBelow < Math.min(estimatedHeight, 220) && spaceAbove > spaceBelow;

  const width = Math.max(rect.width, minWidth);
  let left = alignRight ? rect.right - width : rect.left;
  left = Math.max(12, Math.min(left, viewportW - width - 12));

  const availableHeight = openAbove ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(160, Math.min(340, availableHeight));
  const actualHeight = Math.min(estimatedHeight, maxHeight);
  const top = openAbove ? Math.max(12, rect.top - gap - actualHeight) : rect.bottom + gap;

  return { top, left, width, maxHeight, alignRight };
}

interface GlassSelectProps<T extends string> {
  id?: string;
  ariaLabel?: string;
  value: T | '';
  placeholder?: string;
  options: readonly DropdownOption<T>[];
  onChange: (value: T) => void;
  error?: boolean;
  disabled?: boolean;
  triggerClassName?: string;
  menuMinWidth?: number;
  alignRight?: boolean;
}

export function GlassSelect<T extends string>({
  id,
  ariaLabel,
  value,
  placeholder = 'Select',
  options,
  onChange,
  error = false,
  disabled = false,
  triggerClassName = '',
  menuMinWidth = 0,
  alignRight = false,
}: GlassSelectProps<T>) {
  const listboxId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);

  const selectedOption = options.find((opt) => opt.value === value);

  useEffect(() => {
    if (!open) return;

    function updatePosition() {
      if (!triggerRef.current) return;
      if (isTriggerClippedInScrollHost(triggerRef.current)) {
        setOpen(false);
        return;
      }
      const hasDescriptions = options.some((o) => Boolean(o.description));
      const estRowHeight = hasDescriptions ? 54 : 42;
      const estimatedHeight = Math.min(340, options.length * estRowHeight + 16);
      setCoords(
        computeMenuCoords(
          triggerRef.current,
          estimatedHeight,
          menuMinWidth,
          alignRight
        )
      );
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
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setHighlightedIndex((prev) =>
          prev < options.length - 1 ? prev + 1 : 0
        );
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setHighlightedIndex((prev) =>
          prev > 0 ? prev - 1 : options.length - 1
        );
      } else if (event.key === 'Enter' && highlightedIndex >= 0) {
        event.preventDefault();
        const opt = options[highlightedIndex];
        if (opt) {
          onChange(opt.value);
          setOpen(false);
          triggerRef.current?.focus();
        }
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
  }, [open, options, menuMinWidth, alignRight, highlightedIndex, onChange]);

  function toggleOpen() {
    if (disabled) return;
    if (!open) {
      const currentIdx = options.findIndex((opt) => opt.value === value);
      setHighlightedIndex(currentIdx >= 0 ? currentIdx : 0);
      if (triggerRef.current) {
        const hasDescriptions = options.some((o) => Boolean(o.description));
        const estRowHeight = hasDescriptions ? 54 : 42;
        const estimatedHeight = Math.min(340, options.length * estRowHeight + 16);
        setCoords(
          computeMenuCoords(
            triggerRef.current,
            estimatedHeight,
            menuMinWidth,
            alignRight
          )
        );
      }
      setOpen(true);
    } else {
      setOpen(false);
    }
  }

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        disabled={disabled}
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? listboxId : undefined}
        onClick={toggleOpen}
        className={`flex w-full items-center justify-between gap-2.5 rounded-xl border px-3.5 py-2.5 text-left text-sm transition focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 ${
          error
            ? 'border-rose-400/65 bg-[#0a0e1c]/75 text-slate-100'
            : open
            ? 'border-[#7aeacf]/75 bg-[#0b1021]/90 text-white shadow-[0_0_0_3px_rgba(122,234,207,0.14)]'
            : 'border-white/12 bg-[#0a0e1c]/70 text-slate-100 hover:border-white/22 hover:bg-[#0c1224]/85'
        } ${triggerClassName}`}
      >
        <span
          className={`truncate ${
            selectedOption ? 'text-slate-100' : 'text-slate-400'
          }`}
        >
          {selectedOption ? selectedOption.label : placeholder}
        </span>
        <span
          aria-hidden="true"
          className="shrink-0 text-[9px] leading-none text-slate-300"
        >
          {open ? '▲' : '▼'}
        </span>
      </button>

      {open && coords && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              id={listboxId}
              role="listbox"
              aria-label={ariaLabel}
              style={{
                position: 'fixed',
                top: `${coords.top}px`,
                left: `${coords.left}px`,
                width: `${coords.width}px`,
                maxHeight: `${coords.maxHeight}px`,
              }}
              className="z-[100] overflow-y-auto rounded-2xl border border-white/12 bg-[#14192c]/95 p-1.5 shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
            >
              {options.map((option, index) => {
                const isSelected = option.value === value;
                const isHighlighted = index === highlightedIndex;
                return (
                  <button
                    key={option.value}
                    type="button"
                    role="option"
                    aria-selected={isSelected}
                    onMouseEnter={() => setHighlightedIndex(index)}
                    onClick={() => {
                      onChange(option.value);
                      setOpen(false);
                      triggerRef.current?.focus();
                    }}
                    className={`flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2 text-left transition ${
                      isSelected
                        ? 'bg-[#7aeacf]/14 text-[#7aeacf]'
                        : isHighlighted
                        ? 'bg-white/[0.07] text-white'
                        : 'text-slate-100 hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-sm font-medium leading-snug">
                        {option.label}
                      </div>
                      {option.description ? (
                        <div
                          className={`mt-0.5 truncate text-xs ${
                            isSelected ? 'text-[#7aeacf]/75' : 'text-slate-400'
                          }`}
                        >
                          {option.description}
                        </div>
                      ) : null}
                    </div>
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

export interface ActionMenuItem {
  id: string;
  label: string;
  destructive?: boolean;
  disabled?: boolean;
  onSelect: () => void;
}

interface GlassActionMenuProps {
  label?: string;
  ariaLabel?: string;
  icon?: React.ReactNode;
  triggerClassName?: string;
  items: readonly ActionMenuItem[];
  menuWidth?: number;
}

export function GlassActionMenu({
  label = 'Actions',
  ariaLabel = 'Client actions',
  icon,
  triggerClassName = '',
  items,
  menuWidth = 224,
}: GlassActionMenuProps) {
  const menuId = useId();
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [open, setOpen] = useState(false);
  const [coords, setCoords] = useState<MenuCoords | null>(null);

  useEffect(() => {
    if (!open) return;

    function updatePosition() {
      if (!triggerRef.current) return;
      if (isTriggerClippedInScrollHost(triggerRef.current)) {
        setOpen(false);
        return;
      }
      const estHeight = Math.min(340, items.length * 42 + 16);
      setCoords(computeMenuCoords(triggerRef.current, estHeight, menuWidth, true));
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
  }, [open, items.length, menuWidth]);

  function toggleOpen() {
    if (!open && triggerRef.current) {
      const estHeight = Math.min(340, items.length * 42 + 16);
      setCoords(computeMenuCoords(triggerRef.current, estHeight, menuWidth, true));
    }
    setOpen((prev) => !prev);
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={ariaLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={toggleOpen}
        className={`inline-flex items-center justify-between gap-2 rounded-xl border px-3.5 py-1.5 text-xs font-medium transition focus:outline-none ${
          open
            ? 'border-[#7aeacf]/75 bg-[#0b1021]/90 text-white shadow-[0_0_0_3px_rgba(122,234,207,0.14)]'
            : 'border-white/13 bg-white/[0.065] text-slate-100 hover:border-white/24 hover:bg-white/[0.11]'
        } ${triggerClassName}`}
      >
        <span className="inline-flex items-center gap-1.5">
          {icon}
          <span>{label}</span>
        </span>
        <span aria-hidden="true" className="text-[8px] leading-none text-slate-300">
          {open ? '▲' : '▼'}
        </span>
      </button>

      {open && coords && typeof document !== 'undefined'
        ? createPortal(
            <div
              ref={menuRef}
              id={menuId}
              role="menu"
              aria-label={ariaLabel}
              style={{
                position: 'fixed',
                top: `${coords.top}px`,
                left: `${coords.left}px`,
                width: `${coords.width}px`,
                maxHeight: `${coords.maxHeight}px`,
              }}
              className="z-[100] overflow-y-auto rounded-2xl border border-white/12 bg-[#14192c]/95 p-1.5 shadow-[0_24px_60px_rgba(0,0,0,0.65)] backdrop-blur-2xl"
            >
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  role="menuitem"
                  disabled={item.disabled}
                  onClick={() => {
                    if (item.disabled) return;
                    setOpen(false);
                    item.onSelect();
                  }}
                  className={`flex w-full items-center rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition disabled:cursor-not-allowed disabled:opacity-40 ${
                    item.destructive
                      ? 'text-rose-300 hover:bg-rose-500/12'
                      : 'text-slate-100 hover:bg-white/[0.07]'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>,
            document.body
          )
        : null}
    </>
  );
}
