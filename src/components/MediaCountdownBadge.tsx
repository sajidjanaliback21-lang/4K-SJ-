import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { Clock, Flame, Hourglass, Trash2, Sparkles, Lock, Play } from 'lucide-react';

interface MediaCountdownBadgeProps {
  expiresAt?: string | null;
  className?: string;
  size?: 'sm' | 'md' | 'lg';
  showUrgencyPulse?: boolean;
  mode?: 'expiry' | 'upcoming';
  onComplete?: () => void;
}

export interface TimeLeft {
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  totalMs: number;
  isExpired: boolean;
}

export function isItemUpcoming(item?: { release_at?: string | null } | null): boolean {
  if (!item?.release_at) return false;
  try {
    const releaseTime = new Date(item.release_at).getTime();
    return !isNaN(releaseTime) && releaseTime > Date.now();
  } catch {
    return false;
  }
}

export function calculateTimeRemaining(expiresAt?: string | null): TimeLeft | null {
  if (!expiresAt) return null;

  try {
    const expiryTime = new Date(expiresAt).getTime();
    if (isNaN(expiryTime)) return null;

    const now = Date.now();
    const diff = expiryTime - now;

    if (diff <= 0) {
      return {
        days: 0,
        hours: 0,
        minutes: 0,
        seconds: 0,
        totalMs: 0,
        isExpired: true
      };
    }

    const days = Math.floor(diff / (1000 * 60 * 60 * 24));
    const hours = Math.floor((diff % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60));
    const minutes = Math.floor((diff % (1000 * 60 * 60)) / (1000 * 60));
    const seconds = Math.floor((diff % (1000 * 60)) / 1000);

    return {
      days,
      hours,
      minutes,
      seconds,
      totalMs: diff,
      isExpired: false
    };
  } catch (e) {
    return null;
  }
}

// Compact Animated Digit Cell
const AnimatedDigitCell: React.FC<{
  val: string | number;
  unit: string;
  isUrgent?: boolean;
  isCritical?: boolean;
  isUpcoming?: boolean;
  isLarge?: boolean;
}> = ({ val, unit, isUrgent, isCritical, isUpcoming, isLarge = false }) => {
  const displayVal = typeof val === 'number' ? val.toString().padStart(2, '0') : val;

  const styleConfig = isUpcoming
    ? isCritical
      ? {
          bg: 'from-emerald-500/25 to-teal-950/80 border-emerald-400/55 shadow-[0_0_10px_rgba(16,185,129,0.4)]',
          numText: 'text-emerald-100 drop-shadow-[0_0_6px_rgba(16,185,129,0.8)]',
          unitText: 'text-emerald-300 font-extrabold',
        }
      : {
          bg: 'from-violet-500/25 to-indigo-950/80 border-violet-400/50 shadow-[0_0_10px_rgba(139,92,246,0.35)]',
          numText: 'text-violet-100 drop-shadow-[0_0_6px_rgba(167,139,250,0.8)]',
          unitText: 'text-violet-300 font-extrabold',
        }
    : isCritical
    ? {
        bg: 'from-rose-500/25 to-red-950/70 border-rose-500/50 shadow-[0_0_8px_rgba(244,63,94,0.35)]',
        numText: 'text-rose-100 drop-shadow-[0_0_6px_rgba(244,63,94,0.8)]',
        unitText: 'text-rose-400 font-extrabold',
      }
    : isUrgent
    ? {
        bg: 'from-amber-500/25 to-orange-950/70 border-amber-500/50 shadow-[0_0_8px_rgba(245,158,11,0.35)]',
        numText: 'text-amber-100 drop-shadow-[0_0_6px_rgba(245,158,11,0.8)]',
        unitText: 'text-amber-400 font-extrabold',
      }
    : {
        bg: 'from-cyan-500/20 to-blue-950/70 border-cyan-500/40 shadow-[0_0_8px_rgba(6,182,212,0.3)]',
        numText: 'text-cyan-100 drop-shadow-[0_0_6px_rgba(6,182,212,0.8)]',
        unitText: 'text-cyan-300 font-extrabold',
      };

  return (
    <div
      className={`flex flex-col items-center justify-center rounded-md bg-gradient-to-b ${styleConfig.bg} border backdrop-blur-md relative overflow-hidden ${
        isLarge ? 'min-w-[44px] sm:min-w-[52px] px-2.5 py-1.5' : 'min-w-[21px] sm:min-w-[23px] px-0.5 sm:px-1 py-0.5'
      }`}
    >
      {/* Top reflection highlight */}
      <div className="absolute top-0 inset-x-0 h-[1px] bg-white/40 pointer-events-none" />

      {/* Animated Number Flip */}
      <div className={`relative flex items-center justify-center overflow-hidden leading-none ${isLarge ? 'h-[20px] sm:h-[22px]' : 'h-[11px] sm:h-[12px]'}`}>
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.span
            key={displayVal}
            initial={{ y: -6, opacity: 0, scale: 0.85 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 6, opacity: 0, scale: 0.85 }}
            transition={{ duration: 0.2, ease: "easeOut" }}
            className={`font-mono font-black tracking-tight leading-none ${isLarge ? 'text-base sm:text-lg' : 'text-[8.5px] sm:text-[9.5px]'} ${styleConfig.numText}`}
          >
            {displayVal}
          </motion.span>
        </AnimatePresence>
      </div>

      {/* Micro Unit Label */}
      <span className={`uppercase tracking-tighter leading-none mt-0.5 ${isLarge ? 'text-[8px]' : 'text-[5.5px] sm:text-[6px]'} ${styleConfig.unitText}`}>
        {unit}
      </span>
    </div>
  );
};

export const MediaCountdownBadge: React.FC<MediaCountdownBadgeProps> = ({
  expiresAt,
  className = '',
  size = 'sm',
  showUrgencyPulse = true,
  mode = 'expiry',
  onComplete
}) => {
  const isUpcoming = mode === 'upcoming';
  const [timeLeft, setTimeLeft] = useState<TimeLeft | null>(() => calculateTimeRemaining(expiresAt));
  const completedRef = useRef(false);

  useEffect(() => {
    completedRef.current = false;
    if (!expiresAt) {
      setTimeLeft(null);
      return;
    }

    const initial = calculateTimeRemaining(expiresAt);
    setTimeLeft(initial);
    if (initial?.isExpired) {
      if (!completedRef.current) {
        completedRef.current = true;
        onComplete?.();
      }
      return;
    }

    const interval = setInterval(() => {
      const remaining = calculateTimeRemaining(expiresAt);
      setTimeLeft(remaining);
      if (remaining?.isExpired) {
        clearInterval(interval);
        if (!completedRef.current) {
          completedRef.current = true;
          onComplete?.();
        }
      }
    }, 1000);

    return () => clearInterval(interval);
  }, [expiresAt, onComplete]);

  if (!timeLeft || !expiresAt) return null;

  if (timeLeft.isExpired) {
    if (isUpcoming) {
      return (
        <div className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-950/90 backdrop-blur-xl border border-emerald-400/60 text-emerald-300 text-[9px] font-black uppercase tracking-wider shadow-[0_0_15px_rgba(16,185,129,0.45)] ${className}`}>
          <Play size={10} className="text-emerald-300 fill-emerald-300 shrink-0" />
          <span>Available Now</span>
        </div>
      );
    }
    return (
      <div className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg bg-black/90 backdrop-blur-xl border border-rose-500/60 text-rose-300 text-[8px] font-black uppercase tracking-wider shadow-[0_0_15px_rgba(244,63,94,0.5)] ${className}`}>
        <Trash2 size={10} className="text-rose-400 animate-pulse shrink-0" />
        <span>Deleted / Expired</span>
      </div>
    );
  }

  // Determine urgency tier
  const isCritical = isUpcoming
    ? timeLeft.days === 0 && timeLeft.hours < 1 // under 1 hour until release: glowing emerald
    : timeLeft.days === 0 && timeLeft.hours < 6; // under 6 hours until delete: glowing neon red
  const isUrgent = !isUpcoming && timeLeft.days === 0 && timeLeft.hours < 24; // under 24 hours: intense amber flame

  const d = timeLeft.days;
  const h = timeLeft.hours;
  const m = timeLeft.minutes;
  const s = timeLeft.seconds;

  // Outer Wrapper Neon Glow Styles
  const wrapperStyle = isUpcoming
    ? isCritical
      ? 'border-emerald-400/60 shadow-[0_4px_20px_rgba(16,185,129,0.4)]'
      : 'border-violet-400/55 shadow-[0_4px_20px_rgba(139,92,246,0.38)]'
    : isCritical
    ? 'border-rose-500/50 shadow-[0_4px_16px_rgba(244,63,94,0.35)]'
    : isUrgent
    ? 'border-amber-500/50 shadow-[0_4px_16px_rgba(245,158,11,0.35)]'
    : 'border-cyan-500/40 shadow-[0_4px_16px_rgba(6,182,212,0.35)]';

  const glowDotColor = isUpcoming
    ? isCritical
      ? 'bg-emerald-400'
      : 'bg-violet-400'
    : isCritical
    ? 'bg-rose-400'
    : isUrgent
    ? 'bg-amber-400'
    : 'bg-cyan-400';

  // LARGE HERO/MODAL DISPLAY
  if (size === 'lg') {
    return (
      <div className={`p-3.5 sm:p-4 rounded-2xl bg-black/90 backdrop-blur-2xl border ${wrapperStyle} flex flex-col gap-3 ${className}`}>
        <div className="flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-2">
            {isUpcoming ? (
              isCritical ? (
                <Sparkles size={15} className="text-emerald-400 animate-pulse" />
              ) : (
                <Lock size={15} className="text-violet-400" />
              )
            ) : isCritical ? (
              <Flame size={13} className="text-rose-400 animate-bounce" />
            ) : isUrgent ? (
              <Hourglass size={13} className="text-amber-400 animate-spin" style={{ animationDuration: '6s' }} />
            ) : (
              <Trash2 size={13} className="text-cyan-400" />
            )}
            <span className="text-[11px] sm:text-xs font-black uppercase tracking-wider text-white">
              {isUpcoming
                ? isCritical
                  ? 'Unlocking Very Soon!'
                  : 'Available to Watch In'
                : isCritical
                ? 'Deleting in Final Hours'
                : isUrgent
                ? 'Deleting Soon'
                : 'Auto Delete Countdown'}
            </span>
          </div>
          <span className={`flex items-center gap-1.5 text-[9px] font-mono font-bold uppercase ${isUpcoming ? (isCritical ? 'text-emerald-300' : 'text-violet-300') : 'text-white/50'}`}>
            {showUrgencyPulse && <span className={`w-1.5 h-1.5 rounded-full ${glowDotColor} animate-ping`} />}
            {isUpcoming ? 'UPCOMING' : 'AUTO-DELETE'}
          </span>
        </div>

        {/* Digital Clock Large */}
        <div className="flex items-center justify-center gap-1.5 sm:gap-2">
          {d > 0 && (
            <>
              <AnimatedDigitCell val={d} unit="Days" isUrgent={isUrgent} isCritical={isCritical} isUpcoming={isUpcoming} isLarge />
              <span className="text-white/40 font-black text-sm animate-pulse">:</span>
            </>
          )}
          <AnimatedDigitCell val={h} unit="Hrs" isUrgent={isUrgent} isCritical={isCritical} isUpcoming={isUpcoming} isLarge />
          <span className="text-white/40 font-black text-sm animate-pulse">:</span>
          <AnimatedDigitCell val={m} unit="Min" isUrgent={isUrgent} isCritical={isCritical} isUpcoming={isUpcoming} isLarge />
          <span className="text-white/40 font-black text-sm animate-pulse">:</span>
          <AnimatedDigitCell val={s} unit="Sec" isUrgent={isUrgent} isCritical={isCritical} isUpcoming={isUpcoming} isLarge />
        </div>

        {isUpcoming && (
          <div className="text-center text-[11px] text-white/60 font-medium">
            Release time:{' '}
            <strong className="text-white font-mono">
              {new Date(expiresAt).toLocaleString()}
            </strong>
          </div>
        )}
      </div>
    );
  }

  // ULTRA SLEEK COMPACT CARD DOCK (Guaranteed not to block movie poster or face)
  return (
    <div
      className={`inline-flex flex-col items-center gap-0.5 p-1 sm:p-1.5 rounded-xl bg-black/85 backdrop-blur-xl border ${wrapperStyle} transition-all duration-300 pointer-events-none select-none max-w-[130px] sm:max-w-[145px] ${className}`}
      title={
        isUpcoming
          ? `Watch in: ${d > 0 ? `${d}d ` : ''}${h}h ${m}m ${s}s`
          : `Auto delete in: ${d > 0 ? `${d}d ` : ''}${h}h ${m}m ${s}s`
      }
    >
      {/* Top Header */}
      <div className="flex items-center justify-between w-full px-0.5 gap-1">
        <div className="flex items-center gap-1 truncate">
          {showUrgencyPulse && <span className={`w-1.5 h-1.5 rounded-full ${glowDotColor} animate-ping shrink-0`} />}
          <span
            className={`text-[7px] sm:text-[7.5px] font-black tracking-wider uppercase truncate ${
              isUpcoming
                ? isCritical
                  ? 'text-emerald-300 font-extrabold'
                  : 'text-violet-300 font-extrabold'
                : isCritical
                ? 'text-rose-300 font-extrabold'
                : isUrgent
                ? 'text-amber-300'
                : 'text-cyan-300'
            }`}
          >
            {isUpcoming
              ? isCritical
                ? 'LIVE SOON'
                : 'COMING IN'
              : isCritical
              ? 'DELETING SOON'
              : 'DELETES IN'}
          </span>
        </div>
        {isUpcoming ? (
          isCritical ? (
            <Sparkles size={8} className="text-emerald-400 animate-pulse shrink-0" />
          ) : (
            <Lock size={8} className="text-violet-400 shrink-0" />
          )
        ) : isCritical ? (
          <Flame size={8} className="text-rose-400 animate-bounce shrink-0" />
        ) : isUrgent ? (
          <Hourglass size={8} className="text-amber-400 animate-spin shrink-0" style={{ animationDuration: '6s' }} />
        ) : (
          <Clock size={8} className="text-cyan-400 shrink-0" />
        )}
      </div>

      {/* Micro Animated Segments: DAY | HRS | MIN | SEC */}
      <div className="flex items-center gap-0.5 sm:gap-1">
        {d > 0 && (
          <>
            <AnimatedDigitCell val={d} unit="D" isUrgent={isUrgent} isCritical={isCritical} isUpcoming={isUpcoming} />
            <span className="text-white/30 font-black text-[7px] sm:text-[8px] pb-1 leading-none animate-pulse">:</span>
          </>
        )}
        <AnimatedDigitCell val={h} unit="H" isUrgent={isUrgent} isCritical={isCritical} isUpcoming={isUpcoming} />
        <span className="text-white/30 font-black text-[7px] sm:text-[8px] pb-1 leading-none animate-pulse">:</span>
        <AnimatedDigitCell val={m} unit="M" isUrgent={isUrgent} isCritical={isCritical} isUpcoming={isUpcoming} />
        <span className="text-white/30 font-black text-[7px] sm:text-[8px] pb-1 leading-none animate-pulse">:</span>
        <AnimatedDigitCell val={s} unit="S" isUrgent={isUrgent} isCritical={isCritical} isUpcoming={isUpcoming} />
      </div>
    </div>
  );
};

export default MediaCountdownBadge;
