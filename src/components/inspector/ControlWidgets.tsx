import type {
  ActionControlSpec,
  ColorControlSpec,
  SegmentedControlSpec,
  SliderControlSpec,
  ToggleControlSpec,
  Vec2ControlSpec,
  Vec2Value,
} from '@engine/core/inspector';
import { Button } from '@ui-sdk/react/button';
import {
  ColorPicker,
  ColorPickerArea,
  ColorPickerAreaThumb,
  ColorPickerEyeDropper,
  ColorPickerInput,
  ColorPickerSlider,
  ColorPickerSliderThumb,
  ColorPickerSwatches,
  ColorPickerSwatchItem,
} from '@ui-sdk/react/color-picker';
import { Popover, PopoverContent, PopoverTrigger } from '@ui-sdk/react/popover';
import {
  SegmentedControl,
  SegmentedControlIndicator,
  SegmentedControlItem,
} from '@ui-sdk/react/segmented-control';
import {
  Slider,
  SliderControl,
  SliderIndicator,
  SliderThumb,
  SliderTrack,
} from '@ui-sdk/react/slider';
import { Switch, SwitchThumb } from '@ui-sdk/react/switch';
import { Pipette } from 'lucide-react';
import { type PointerEvent as ReactPointerEvent, useRef, useState } from 'react';

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

function snapStep(value: number, min: number, step: number): number {
  const snapped = Math.round((value - min) / step) * step + min;
  const decimals = Math.max(0, (step.toString().split('.')[1] ?? '').length);
  return Number(snapped.toFixed(decimals));
}

function formatNumber(value: number, step: number, precision?: number): string {
  const decimals =
    precision !== undefined ? precision : Math.min(4, (step.toString().split('.')[1] ?? '').length);
  return value.toFixed(decimals);
}

/* -------------------------------------------------------------------------- */
/* 1. Precision Slider (@ui-sdk/react/slider + scrub readout, zero dot noise) */
/* -------------------------------------------------------------------------- */

interface PrecisionSliderProps {
  spec: SliderControlSpec;
  value: number;
  defaultValue: number;
  modified: boolean;
  accentColor: string;
  onChange: (next: number) => void;
}

export function PrecisionSlider({
  spec,
  value,
  defaultValue,
  modified,
  accentColor,
  onChange,
}: PrecisionSliderProps) {
  const [scrubbing, setScrubbing] = useState(false);
  const scrubStartRef = useRef<{ x: number; startVal: number } | null>(null);
  const step = spec.step ?? (spec.max - spec.min) / 100;

  const handleReadoutDown = (event: ReactPointerEvent<HTMLButtonElement>) => {
    if (event.detail >= 2) {
      onChange(defaultValue);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    scrubStartRef.current = { x: event.clientX, startVal: value };
    setScrubbing(true);
  };

  const handleReadoutMove = (event: ReactPointerEvent<HTMLButtonElement>) => {
    const start = scrubStartRef.current;
    if (!start) return;
    const dx = event.clientX - start.x;
    const span = spec.max - spec.min;
    const sensitivity = event.shiftKey ? 0.0008 : 0.0045;
    const activeStep = event.shiftKey ? step * 0.1 : step;
    const next = clamp(
      snapStep(start.startVal + dx * span * sensitivity, spec.min, activeStep),
      spec.min,
      spec.max,
    );
    onChange(next);
  };

  const handleReadoutUp = (event: ReactPointerEvent<HTMLButtonElement>) => {
    scrubStartRef.current = null;
    setScrubbing(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return (
    <div className="group select-none py-1.5">
      <div className="mb-1 flex h-5 items-center justify-between gap-2">
        <button
          type="button"
          onDoubleClick={() => onChange(defaultValue)}
          className="cursor-default truncate text-left text-[11.5px] font-medium text-[#98a2b3] transition-colors group-hover:text-[#dde3ed]"
        >
          {spec.label}
        </button>

        <button
          type="button"
          onPointerDown={handleReadoutDown}
          onPointerMove={handleReadoutMove}
          onPointerUp={handleReadoutUp}
          onPointerCancel={handleReadoutUp}
          className={`cursor-ew-resize rounded px-1 py-0.5 font-mono text-[11px] tabular-nums transition-colors ${
            scrubbing ? 'bg-white/[0.12] text-white' : 'hover:bg-white/[0.06]'
          }`}
          style={{ color: scrubbing ? '#ffffff' : modified ? accentColor : '#d5dce8' }}
        >
          {formatNumber(value, step, spec.precision)}
          {spec.unit && <span className="ml-0.5 text-[#666f80]">{spec.unit}</span>}
        </button>
      </div>

      <Slider
        value={value}
        min={spec.min}
        max={spec.max}
        step={step}
        largeStep={step * 10}
        onValueChange={(next) => {
          if (typeof next === 'number') onChange(next);
        }}
        className="w-full"
      >
        <SliderControl
          onDoubleClick={() => onChange(defaultValue)}
          className="relative flex h-7 w-full cursor-pointer items-center touch-none md:h-4"
        >
          <SliderTrack className="relative h-[3px] w-full rounded-full bg-white/[0.12] md:h-[2px] md:bg-white/[0.1]">
            <SliderIndicator
              className="h-full rounded-full"
              style={{
                background: `linear-gradient(90deg, ${accentColor}70 0%, ${accentColor} 100%)`,
              }}
            />
            <SliderThumb
              aria-label={spec.label}
              className="h-4 w-4 rounded-full bg-[#f4f7fc] shadow-[0_0_0_2px_rgba(9,11,16,0.9),0_1px_5px_rgba(0,0,0,0.7)] transition-transform duration-150 group-hover:scale-110 data-dragging:scale-125 md:h-[11px] md:w-[11px]"
            />
          </SliderTrack>
        </SliderControl>
      </Slider>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 2. Precision Switch (@ui-sdk/react/switch)                                 */
/* -------------------------------------------------------------------------- */

interface PrecisionToggleProps {
  spec: ToggleControlSpec;
  value: boolean;
  accentColor: string;
  onChange: (next: boolean) => void;
}

export function PrecisionToggle({ spec, value, accentColor, onChange }: PrecisionToggleProps) {
  return (
    <div className="flex items-center justify-between gap-3 py-2 md:py-1.5">
      <div className="min-w-0">
        <div className="text-[12px] font-medium text-[#a4aebf] md:text-[11.5px]">{spec.label}</div>
        {spec.hint && <div className="mt-0.5 text-[10px] text-[#606878]">{spec.hint}</div>}
      </div>

      <Switch
        checked={value}
        onCheckedChange={onChange}
        aria-label={spec.label}
        className="relative inline-flex h-[22px] w-10 shrink-0 cursor-pointer items-center rounded-full border border-white/[0.12] bg-white/[0.06] transition-colors duration-150 focus-visible:outline-1 focus-visible:outline-white/40 md:h-[18px] md:w-8"
        style={
          value
            ? { backgroundColor: `${accentColor}48`, borderColor: `${accentColor}99` }
            : undefined
        }
      >
        <SwitchThumb
          className="pointer-events-none block h-4 w-4 translate-x-[2px] rounded-full bg-[#8690a2] transition-transform duration-150 data-checked:translate-x-[20px] data-checked:bg-white md:h-3 md:w-3 md:data-checked:translate-x-[16px]"
          style={value ? { boxShadow: `0 0 8px ${accentColor}` } : undefined}
        />
      </Switch>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 3. Precision Segmented Control (@ui-sdk/react/segmented-control)           */
/* -------------------------------------------------------------------------- */

interface PrecisionSegmentedProps {
  spec: SegmentedControlSpec;
  value: string;
  onChange: (next: string) => void;
}

export function PrecisionSegmented({ spec, value, onChange }: PrecisionSegmentedProps) {
  return (
    <div className="py-1.5">
      <div className="mb-1.5 text-[11.5px] font-medium text-[#98a2b3]">{spec.label}</div>
      <SegmentedControl
        value={value}
        onValueChange={(next) => {
          if (next) onChange(next);
        }}
        aria-label={spec.label}
        className="grid w-full grid-flow-col auto-cols-fr rounded-lg border border-white/[0.07] bg-black/40 p-0.5"
      >
        <SegmentedControlIndicator className="rounded-[6px] bg-white/[0.12] shadow-[inset_0_1px_0_rgba(255,255,255,0.14)]" />
        {spec.options.map((opt) => (
          <SegmentedControlItem
            key={opt.value}
            value={opt.value}
            className="relative z-10 cursor-pointer rounded-[6px] px-2 py-1 text-center text-[11px] font-medium text-[#7e8798] transition-colors hover:text-[#cfd6e3] data-checked:text-white"
          >
            {opt.label}
          </SegmentedControlItem>
        ))}
      </SegmentedControl>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 4. Studio 2D HSV Color Picker (@ui-sdk/react/color-picker + popover)       */
/* -------------------------------------------------------------------------- */

interface PrecisionColorProps {
  spec: ColorControlSpec;
  value: string;
  onChange: (next: string) => void;
}

export function PrecisionColor({ spec, value, onChange }: PrecisionColorProps) {
  return (
    <div className="flex items-center justify-between gap-2 py-1.5">
      <span className="truncate text-[11.5px] font-medium text-[#98a2b3]">{spec.label}</span>

      <div className="flex shrink-0 items-center gap-1.5">
        {spec.swatches?.map((swatch) => {
          const active = swatch.toLowerCase() === value.toLowerCase();
          return (
            <button
              key={swatch}
              type="button"
              onClick={() => onChange(swatch)}
              aria-label={`Select color ${swatch}`}
              className={`h-3.5 w-3.5 cursor-pointer rounded-full border transition-transform duration-150 hover:scale-110 ${
                active ? 'scale-110 border-white' : 'border-white/20'
              }`}
              style={{ backgroundColor: swatch }}
            />
          );
        })}

        <Popover>
          <PopoverTrigger
            aria-label={`Edit ${spec.label}`}
            className="flex cursor-pointer items-center gap-1.5 rounded-md border border-white/[0.09] bg-white/[0.03] px-1.5 py-0.5 font-mono text-[10px] text-[#dce2ec] transition-colors hover:border-white/20 hover:bg-white/[0.06] data-open:border-white/30"
          >
            <span
              className="h-2.5 w-2.5 rounded-[3px] border border-white/25"
              style={{ backgroundColor: value }}
            />
            <span>{value.toUpperCase()}</span>
          </PopoverTrigger>

          <PopoverContent
            side="left"
            align="center"
            sideOffset={12}
            aria-label={`${spec.label} color picker`}
            className="z-50 w-[236px] rounded-xl border border-white/[0.1] bg-[#0b0d12]/96 p-3 shadow-[0_24px_56px_rgba(0,0,0,0.78)] backdrop-blur-2xl"
          >
            <ColorPicker
              aria-label={spec.label}
              value={value}
              space="hsv"
              format="hex"
              onValueChange={(next) => {
                if (typeof next === 'string' && next.startsWith('#')) {
                  onChange(next);
                }
              }}
              className="space-y-2.5"
            >
              <ColorPickerArea className="h-32 w-full cursor-crosshair overflow-hidden rounded-lg border border-white/[0.1]">
                <ColorPickerAreaThumb className="h-3.5 w-3.5 rounded-full border-2 border-white shadow-[0_1px_6px_rgba(0,0,0,0.85)]" />
              </ColorPickerArea>

              <ColorPickerSlider
                channel="hue"
                className="h-2.5 w-full cursor-pointer rounded-full border border-white/[0.1]"
              >
                <ColorPickerSliderThumb className="h-3.5 w-3.5 rounded-full border-2 border-white shadow-[0_1px_6px_rgba(0,0,0,0.85)]" />
              </ColorPickerSlider>

              <div className="flex items-center gap-1.5">
                <ColorPickerInput
                  aria-label="Hex value"
                  className="w-full rounded-md border border-white/[0.09] bg-black/50 px-2 py-1 font-mono text-[11px] uppercase text-[#eef1f6] focus:border-white/30 focus:outline-none"
                />
                <ColorPickerEyeDropper
                  aria-label="Pick color from screen"
                  className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-md border border-white/[0.09] bg-white/[0.04] text-[#9aa4b4] transition-colors hover:bg-white/[0.1] hover:text-white"
                >
                  <Pipette className="h-3.5 w-3.5" />
                </ColorPickerEyeDropper>
              </div>

              {spec.swatches && spec.swatches.length > 0 && (
                <ColorPickerSwatches className="flex flex-wrap gap-1.5 border-t border-white/[0.07] pt-2">
                  {spec.swatches.map((swatch) => (
                    <ColorPickerSwatchItem
                      key={swatch}
                      value={swatch}
                      className="h-5 w-5 cursor-pointer rounded-md border border-white/15 transition-transform hover:scale-105 data-selected:border-white"
                      style={{ backgroundColor: swatch }}
                    />
                  ))}
                </ColorPickerSwatches>
              )}
            </ColorPicker>
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 5. Calibrated 2D Optical Vector Pad                                        */
/* -------------------------------------------------------------------------- */

interface PrecisionVec2PadProps {
  spec: Vec2ControlSpec;
  value: Vec2Value;
  defaultValue: Vec2Value;
  accentColor: string;
  onChange: (next: Vec2Value) => void;
}

export function PrecisionVec2Pad({
  spec,
  value,
  defaultValue,
  accentColor,
  onChange,
}: PrecisionVec2PadProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const step = spec.step ?? 0.05;

  const rx = clamp((value.x - spec.minX) / Math.max(spec.maxX - spec.minX, 1e-6), 0, 1);
  const ry = clamp((value.y - spec.minY) / Math.max(spec.maxY - spec.minY, 1e-6), 0, 1);

  const updatePoint = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const nx = clamp((clientX - rect.left) / Math.max(rect.width, 1), 0, 1);
    const ny = clamp(1 - (clientY - rect.top) / Math.max(rect.height, 1), 0, 1);

    const x = clamp(
      snapStep(spec.minX + nx * (spec.maxX - spec.minX), spec.minX, step),
      spec.minX,
      spec.maxX,
    );
    const y = clamp(
      snapStep(spec.minY + ny * (spec.maxY - spec.minY), spec.minY, step),
      spec.minY,
      spec.maxY,
    );
    onChange({ x, y });
  };

  return (
    <div className="select-none py-1.5">
      <div className="mb-1.5 flex h-5 items-center justify-between">
        <span className="text-[11.5px] font-medium text-[#98a2b3]">{spec.label}</span>
        <span className="font-mono text-[10px] text-[#7c8596] tabular-nums">
          {spec.xLabel ?? 'X'} {value.x.toFixed(2)} · {spec.yLabel ?? 'Y'} {value.y.toFixed(2)}
        </span>
      </div>

      <div
        ref={padRef}
        role="application"
        aria-label={spec.label}
        onPointerDown={(event) => {
          event.preventDefault();
          event.currentTarget.setPointerCapture(event.pointerId);
          setDragging(true);
          updatePoint(event.clientX, event.clientY);
        }}
        onPointerMove={(event) => {
          if (!dragging) return;
          updatePoint(event.clientX, event.clientY);
        }}
        onPointerUp={(event) => {
          setDragging(false);
          if (event.currentTarget.hasPointerCapture(event.pointerId)) {
            event.currentTarget.releasePointerCapture(event.pointerId);
          }
        }}
        onDoubleClick={() => onChange(defaultValue)}
        className="relative h-20 w-full cursor-crosshair overflow-hidden rounded-lg border border-white/[0.08] bg-black/45 touch-none"
      >
        <div className="pointer-events-none absolute inset-x-0 top-1/2 h-px bg-white/[0.06]" />
        <div className="pointer-events-none absolute inset-y-0 left-1/2 w-px bg-white/[0.06]" />
        <div className="pointer-events-none absolute inset-3 rounded-full border border-dashed border-white/[0.05]" />

        <div
          className="pointer-events-none absolute inset-y-0 w-px opacity-35"
          style={{ left: `${rx * 100}%`, backgroundColor: accentColor }}
        />
        <div
          className="pointer-events-none absolute inset-x-0 h-px opacity-35"
          style={{ top: `${(1 - ry) * 100}%`, backgroundColor: accentColor }}
        />

        <div
          className="pointer-events-none absolute h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white"
          style={{
            left: `${rx * 100}%`,
            top: `${(1 - ry) * 100}%`,
            backgroundColor: accentColor,
            boxShadow: `0 0 10px ${accentColor}`,
          }}
        />
      </div>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* 6. Action Trigger (@ui-sdk/react/button)                                   */
/* -------------------------------------------------------------------------- */

interface PrecisionActionProps {
  spec: ActionControlSpec;
  accentColor: string;
}

export function PrecisionAction({ spec, accentColor }: PrecisionActionProps) {
  const isAccent = spec.tone === 'accent';
  return (
    <Button
      onClick={spec.onClick}
      className={`mt-1.5 flex w-full cursor-pointer items-center justify-between rounded-lg border px-2.5 py-1.5 text-[11.5px] font-medium transition-colors active:scale-[0.99] ${
        isAccent
          ? 'text-white'
          : 'border-white/[0.09] bg-white/[0.03] text-[#d8dee9] hover:border-white/[0.16] hover:bg-white/[0.07] hover:text-white'
      }`}
      style={
        isAccent
          ? {
              borderColor: `${accentColor}66`,
              backgroundColor: `${accentColor}22`,
            }
          : undefined
      }
    >
      <span>{spec.label}</span>
      {spec.hint && <span className="font-mono text-[10px] text-[#6d7687]">{spec.hint}</span>}
    </Button>
  );
}
