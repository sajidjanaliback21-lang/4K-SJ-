import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  ArrowLeft,
  Check,
  Copy,
  Play, 
  Download, 
  Search, 
  LogIn, 
  LogOut, 
  Lock,
  Unlock,
  Shield,
  Film, 
  Tv, 
  Clapperboard,
  Zap,
  Gift,
  X, 
  ChevronRight, 
  Info,
  ExternalLink,
  Loader2,
  AlertCircle,
  Home,
  User,
  TrendingUp,
  Clock,
  LayoutGrid,
  Star,
  Trophy,
  Crown,
  MessageCircle,
  Pencil,
  Settings,
  Share2,
  Heart,
  Plus,
  Youtube,
  Radio,
  GripVertical,
  Trash2,
  Globe,
  ChevronDown,
  MapPin,
  Sparkles,
  Compass,
  MessageSquarePlus,
  Send,
  CheckCircle2,
  Clock3,
  AlertTriangle,
  ListPlus,
  Inbox,
  Eye,
  EyeOff,
  Phone,
  ShieldCheck,
  RefreshCw,
  HelpCircle,
  Upload,
  FileText,
  Menu,
  Layers,
  List
} from 'lucide-react';
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';
import { xtreamApi, DEFAULT_CREDENTIALS, isSelfAppHost } from './lib/api';
import { playlistStorage, SearchIndexItem } from './lib/playlistStorage';
import { XtreamCredentials, Category, Stream, Series, LiveStream, ContinueWatchingItem, AppDownloadItem } from './types';
import axios from 'axios';
import VideoPlayer from './components/VideoPlayer';
import ContinueWatchingRow from './components/ContinueWatchingRow';
import AdminPanelModal from './components/AdminPanelModal';
import IntroLoading from './components/IntroLoading';
import DownloadAppsModal from './components/DownloadAppsModal';
import FloatingDownloadSticker from './components/FloatingDownloadSticker';
import { MediaCountdownBadge, calculateTimeRemaining, isItemUpcoming } from './components/MediaCountdownBadge';
import { db, auth } from './firebase';
import { doc, onSnapshot, setDoc, getDoc, getDocFromServer, collection, addDoc, deleteDoc, query, orderBy, updateDoc, where, writeBatch, limit } from 'firebase/firestore';
import { signInWithPopup, GoogleAuthProvider, onAuthStateChanged, signInAnonymously } from 'firebase/auth';
import { fetchTmdbDetails, TmdbDetails, fetchTrendingMovies, fetchTrendingSeries, TmdbTrendingItem, cleanMediaTitle, fetchTmdbDetailsById, getStoredTmdbDetails, getStoredTmdbDetailsById, getLanguageTags, getLanguageBadge, TRENDING_REGIONS, TrendingRegion, OTT_PLATFORMS, OttPlatform, fetchPlatformMedia, searchTmdbItems, resolveEpisodeInfo, fetchTmdbAllSeasonsEpisodes, getStoredTmdbSeasonEpisodes } from './lib/tmdb';
import { getActiveVideoProxy } from './lib/streamProxy';

const RegionFlag = ({ code, className = "w-5 h-3.5" }: { code: string; className?: string }) => {
  if (code === 'ALL') {
    return (
      <span className={`inline-flex items-center justify-center rounded bg-gradient-to-tr from-cyan-600 via-blue-600 to-indigo-600 text-white shadow-sm border border-white/20 shrink-0 ${className}`}>
        <Globe size={11} className="text-white" />
      </span>
    );
  }
  const iso = code.toLowerCase();
  return (
    <img
      src={`https://flagcdn.com/w80/${iso}.png`}
      srcSet={`https://flagcdn.com/w160/${iso}.png 2x`}
      alt={code}
      className={`object-cover rounded-[3px] shadow-sm border border-white/25 shrink-0 ${className}`}
      loading="lazy"
    />
  );
};

const getMediaPosterUrl = (item: any): string => {
  if (!item) return '';
  if (typeof item === 'string') return item;
  return item.posterUrl || item.poster_url || item.stream_icon || item.cover || item.poster_path || '';
};

const getYouTubeTrailerInfo = (rawUrl?: string | null): { embedUrl: string; watchUrl: string } | null => {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return null;
    }

    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    let videoId: string | null = null;

    if (host === 'youtu.be') {
      videoId = parsed.pathname.split('/').filter(Boolean)[0] || null;
    } else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'youtube-nocookie.com') {
      if (parsed.pathname.startsWith('/embed/')) {
        videoId = parsed.pathname.split('/embed/')[1]?.split('/')[0] || null;
      } else if (parsed.pathname.startsWith('/shorts/')) {
        videoId = parsed.pathname.split('/shorts/')[1]?.split('/')[0] || null;
      } else if (parsed.pathname === '/watch') {
        videoId = parsed.searchParams.get('v');
      }
    }

    if (videoId && /^[a-zA-Z0-9_-]{6,20}$/.test(videoId)) {
      return {
        embedUrl: `https://www.youtube.com/embed/${videoId}?autoplay=1&rel=0&modestbranding=1&playsinline=1`,
        watchUrl: `https://www.youtube.com/watch?v=${videoId}`,
      };
    }

    return {
      embedUrl: parsed.toString(),
      watchUrl: parsed.toString(),
    };
  } catch {
    return null;
  }
};

const MediaPosterImage = ({ 
  src, 
  alt, 
  className = "w-14 h-20 object-cover rounded-xl bg-slate-800 shrink-0 border border-white/10 shadow-md",
  type = "movie"
}: { 
  src?: string; 
  alt?: string; 
  className?: string;
  type?: string;
}) => {
  const [imgError, setImgError] = useState(false);
  const posterSrc = src || '';
  
  if (!posterSrc || imgError || posterSrc.includes('photo-1489599849927-2ee91cede3ba')) {
    return (
      <div className={cn("flex flex-col items-center justify-center bg-gradient-to-br from-slate-900 via-slate-800 to-zinc-900 text-amber-400 p-2 text-center select-none border border-white/10 shadow-md shrink-0 overflow-hidden", className)}>
        {type === 'tv' ? <Tv size={22} className="text-amber-400/80 mb-1 shrink-0" /> : <Film size={22} className="text-amber-400/80 mb-1 shrink-0" />}
        <span className="text-[9px] font-extrabold uppercase text-white/70 line-clamp-2 leading-tight tracking-tighter">{alt || 'Poster'}</span>
      </div>
    );
  }

  return (
    <img 
      src={posterSrc} 
      alt={alt || 'Poster'} 
      className={className}
      onError={() => setImgError(true)}
    />
  );
};


enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId: string | undefined;
    email: string | null | undefined;
    emailVerified: boolean | undefined;
    isAnonymous: boolean | undefined;
    tenantId: string | null | undefined;
    providerInfo: {
      providerId: string;
      displayName: string | null;
      email: string | null;
      photoUrl: string | null;
    }[];
  }
}

function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData.map(provider => ({
        providerId: provider.providerId,
        displayName: provider.displayName,
        email: provider.email,
        photoUrl: provider.photoURL
      })) || []
    },
    operationType,
    path
  }
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

const AVATARS = [
  {
    id: 'cinephile',
    name: 'Cinephile Red',
    render: () => (
      <svg viewBox="0 0 100 100" className="w-full h-full object-cover rounded-full" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="48" fill="url(#cinephile-grad)" stroke="#00D1FF" strokeWidth="2.5" />
        {/* Face skin */}
        <path d="M28 48 C28 66, 72 66, 72 48 C72 38, 28 38, 28 48Z" fill="#FFE082" />
        {/* Cool hair/cap */}
        <path d="M22 44 Q50 20 78 44 C82 32, 18 32, 22 44Z" fill="#FF1744" />
        <circle cx="50" cy="24" r="5" fill="#FFFFFF" />
        {/* Retro 3D glasses */}
        <rect x="29" y="44" width="18" height="10" rx="3" fill="#00E5FF" stroke="#1A1A1A" strokeWidth="2.5" />
        <rect x="53" y="44" width="18" height="10" rx="3" fill="#FF1744" stroke="#1A1A1A" strokeWidth="2.5" />
        <rect x="47" y="47" width="6" height="3" fill="#1A1A1A" />
        {/* Mouth */}
        <path d="M43 62 Q50 67 57 62" stroke="#1A1A1A" strokeWidth="3" strokeLinecap="round" fill="none" />
        <defs>
          <linearGradient id="cinephile-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0B132B" />
            <stop offset="100%" stopColor="#3A506B" />
          </linearGradient>
        </defs>
      </svg>
    )
  },
  {
    id: 'geek',
    name: 'Cyber Geek',
    render: () => (
      <svg viewBox="0 0 100 100" className="w-full h-full object-cover rounded-full" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="48" fill="url(#geek-grad)" stroke="#14B8A6" strokeWidth="2.5" />
        {/* Skin */}
        <path d="M28 50 C28 68, 72 68, 72 50 C72 40, 28 40, 28 50Z" fill="#FFD54F" />
        {/* Cap with glowing emblem */}
        <path d="M22 45 Q50 22 78 45 C82 35, 18 35, 22 45Z" fill="#1E293B" />
        <rect x="42" y="32" width="16" height="6" rx="2" fill="#5EEAD4" />
        {/* Futuristic visor/glasses */}
        <rect x="25" y="43" width="50" height="10" rx="4" fill="#14B8A6" stroke="#0F172A" strokeWidth="2" opacity="0.9" />
        <line x1="25" y1="48" x2="75" y2="48" stroke="#CCFBF1" strokeWidth="1" />
        {/* Mouth */}
        <path d="M45 61 H55" stroke="#0F172A" strokeWidth="3" strokeLinecap="round" />
        <defs>
          <linearGradient id="geek-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0B1622" />
            <stop offset="100%" stopColor="#115E59" />
          </linearGradient>
        </defs>
      </svg>
    )
  },
  {
    id: 'retro',
    name: 'Synthwave DJ',
    render: () => (
      <svg viewBox="0 0 100 100" className="w-full h-full object-cover rounded-full" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="48" fill="url(#retro-grad)" stroke="#EC4899" strokeWidth="2.5" />
        {/* Skin */}
        <path d="M28 48 C28 66, 72 66, 72 48 C72 38, 28 38, 28 48Z" fill="#FFE082" />
        {/* Cool Hair */}
        <path d="M20 45 C15 30, 85 30, 80 45 C84 20, 16 20, 20 45Z" fill="#EC4899" />
        {/* Retro DJ Sunglasses */}
        <path d="M25 43 H75 V51 H25 Z" fill="#F43F5E" stroke="#1E1B4B" strokeWidth="2.5" />
        <line x1="25" y1="47" x2="75" y2="47" stroke="#FEF08A" strokeWidth="1.5" />
        {/* DJ Headphones */}
        <path d="M18 40 Q50 12 82 40" stroke="#06B6D4" strokeWidth="5.5" strokeLinecap="round" fill="none" />
        <rect x="13" y="38" width="8" height="16" rx="3" fill="#06B6D4" />
        <rect x="79" y="38" width="8" height="16" rx="3" fill="#06B6D4" />
        {/* Mouth */}
        <path d="M43 60 Q50 65 57 60" stroke="#111" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        <defs>
          <linearGradient id="retro-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#311042" />
            <stop offset="100%" stopColor="#831843" />
          </linearGradient>
        </defs>
      </svg>
    )
  },
  {
    id: 'captain',
    name: 'Visor Captain',
    render: () => (
      <svg viewBox="0 0 100 100" className="w-full h-full object-cover rounded-full" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="48" fill="url(#captain-grad)" stroke="#3B82F6" strokeWidth="2.5" />
        {/* Skin */}
        <path d="M28 48 C28 66, 72 66, 72 48 C72 38, 28 38, 28 48Z" fill="#FFCC80" />
        {/* Cap */}
        <path d="M15 42 H85 L78 28 H22 Z" fill="#1E3A8A" />
        <rect x="25" y="36" width="50" height="6" fill="#F59E0B" />
        <circle cx="50" cy="33" r="4.5" fill="#EF4444" />
        {/* Futuristic Vision Shield/Glasses */}
        <path d="M27 45 H73 L71 54 H29 Z" fill="#3B82F6" stroke="#1E1B4B" strokeWidth="2" opacity="0.95" />
        <circle cx="37" cy="49" r="2.5" fill="#FFE082" />
        <circle cx="63" cy="49" r="2.5" fill="#FFE082" />
        {/* Captain Beard */}
        <path d="M30 58 Q50 78 70 58 Q50 65 30 58Z" fill="#0F172A" />
        {/* Smirk */}
        <path d="M44 58 Q50 62 56 58" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" fill="none" />
        <defs>
          <linearGradient id="captain-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#0B132E" />
            <stop offset="100%" stopColor="#1E293B" />
          </linearGradient>
        </defs>
      </svg>
    )
  },
  {
    id: 'star',
    name: 'VIP Star',
    render: () => (
      <svg viewBox="0 0 100 100" className="w-full h-full object-cover rounded-full" fill="none" xmlns="http://www.w3.org/2000/svg">
        <circle cx="50" cy="50" r="48" fill="url(#star-grad)" stroke="#FBBF24" strokeWidth="2.5" />
        {/* Skin */}
        <path d="M28 48 C28 66, 72 66, 72 48 C72 38, 28 38, 28 48Z" fill="#FFE082" />
        {/* Crown/Golden Hair */}
        <path d="M20 40 L35 25 L50 38 L65 25 L80 40 C85 30, 15 30, 20 40Z" fill="#FBBF24" />
        {/* Golden Crown Gems */}
        <circle cx="35" cy="25" r="3" fill="#EF4444" />
        <circle cx="50" cy="38" r="3" fill="#3B82F6" />
        <circle cx="65" cy="25" r="3" fill="#EF4444" />
        {/* Star-shaped cool glasses */}
        <path d="M24 46 L30 40 L38 46 L35 54 L27 54 Z" fill="#EF4444" stroke="#111" strokeWidth="1.5" />
        <path d="M62 46 L68 40 L76 46 L73 54 L65 54 Z" fill="#EF4444" stroke="#111" strokeWidth="1.5" />
        <line x1="38" y1="46" x2="62" y2="46" stroke="#111" strokeWidth="2" />
        {/* Smile */}
        <path d="M42 61 Q50 67 58 61" stroke="#111" strokeWidth="2.5" strokeLinecap="round" fill="none" />
        <defs>
          <linearGradient id="star-grad" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#1E1B4B" />
            <stop offset="100%" stopColor="#431407" />
          </linearGradient>
        </defs>
      </svg>
    )
  }
];

const renderAvatar = (avatarId: string, customAvatar: string | null) => {
  if (customAvatar) {
    return (
      <img 
        src={customAvatar} 
        alt="Avatar" 
        className="w-full h-full object-cover rounded-full" 
        referrerPolicy="no-referrer"
      />
    );
  }
  const avatarObj = AVATARS.find(a => a.id === avatarId) || AVATARS[0];
  return avatarObj.render();
};

const StylishTitle = ({ 
  rawName, 
  activeTmdbDetails, 
  isSeries = false,
  fallbackRating,
  episodeCount
}: { 
  rawName: string; 
  activeTmdbDetails: TmdbDetails | null; 
  isSeries?: boolean; 
  fallbackRating?: string | number;
  episodeCount?: number;
}) => {
  const { title: cleanedLocalTitle } = cleanMediaTitle(rawName);
  const officialTitle = activeTmdbDetails?.title || cleanedLocalTitle || rawName;
  const tags = getLanguageTags(rawName);
  const [logoError, setLogoError] = useState(false);

  const ratingVal = activeTmdbDetails?.rating || fallbackRating;
  const runtimeVal = activeTmdbDetails?.runtime;

  const formatRuntime = (minutes?: number) => {
    if (!minutes) return null;
    if (minutes < 60) return `${minutes}m`;
    const hrs = Math.floor(minutes / 60);
    const mins = minutes % 60;
    return mins > 0 ? `${hrs}h ${mins}m` : `${hrs}h`;
  };

  return (
    <div className="flex flex-col lg:flex-row lg:items-center gap-4 lg:gap-6 flex-wrap select-none w-full items-start">
      {/* Official TMDB Synchronized Title Logo or Text */}
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 flex-wrap items-start">
        {activeTmdbDetails?.logo_url && !logoError ? (
          <motion.img
            src={activeTmdbDetails.logo_url}
            alt={officialTitle}
            className="max-h-16 sm:max-h-24 md:max-h-32 lg:max-h-36 xl:max-h-40 w-auto max-w-[280px] sm:max-w-[380px] md:max-w-[550px] object-contain object-left drop-shadow-[0_6px_20px_rgba(0,0,0,0.9)] select-none self-start"
            onError={() => setLogoError(true)}
            initial={{ opacity: 0, scale: 0.95 }}
            animate={{ opacity: 1, scale: 1 }}
            transition={{ duration: 0.3 }}
            referrerPolicy="no-referrer"
          />
        ) : (
          <h2 className="text-2xl sm:text-3xl md:text-5xl font-display font-extrabold tracking-tight bg-gradient-to-r from-white via-slate-100 to-cyan-100 bg-clip-text text-transparent drop-shadow-[0_2px_12px_rgba(6,182,212,0.15)] leading-tight">
            {officialTitle}
          </h2>
        )}

        {/* Rating and Runtime right next to/below the logo */}
        {(ratingVal || isSeries || (!isSeries && runtimeVal)) && (
          <div className="flex items-center gap-2 text-xs sm:text-sm font-semibold text-slate-300 bg-black/40 backdrop-blur-md px-3 py-1.5 rounded-full border border-white/10 w-fit shrink-0">
            {ratingVal && (
              <span className="flex items-center gap-1 text-amber-400">
                <Star size={13} className="fill-amber-400 text-amber-400" />
                <span>{ratingVal}</span>
              </span>
            )}
            {ratingVal && (isSeries || (!isSeries && runtimeVal)) && <span className="text-white/20">|</span>}
            {isSeries ? (
              <span className="flex items-center gap-1 text-[#00D1FF]">
                <Tv size={13} />
                <span>{episodeCount ? `Total Episodes: ${episodeCount}` : 'Episodes: Live Feed'}</span>
              </span>
            ) : (
              runtimeVal && (
                <span className="flex items-center gap-1 text-cyan-400">
                  <Clock size={13} />
                  <span>{formatRuntime(runtimeVal)}</span>
                </span>
              )
            )}
          </div>
        )}
      </div>
      
      {/* Beautiful Language Badges */}
      {tags.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap pt-0.5 lg:pt-0">
          {tags.map((tag, idx) => {
            const cleanText = tag.replace(/[()\[\]]/g, '').trim();
            return (
              <span 
                key={idx} 
                className="px-2 md:px-2.5 py-1 bg-gradient-to-r from-cyan-500/10 to-cyan-500/5 hover:from-cyan-500/20 hover:to-cyan-500/10 text-cyan-400 border border-cyan-500/30 text-[9px] md:text-xs font-bold uppercase tracking-wider rounded-md transition-all duration-300 select-none shadow-[0_0_12px_rgba(6,182,212,0.15)] hover:border-cyan-500/50"
              >
                {cleanText}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
};

const renderStylishTitle = (
  rawName: string, 
  activeTmdbDetails: TmdbDetails | null, 
  isSeries: boolean = false,
  fallbackRating?: string | number,
  episodeCount?: number
) => {
  return (
    <StylishTitle 
      rawName={rawName} 
      activeTmdbDetails={activeTmdbDetails} 
      isSeries={isSeries} 
      fallbackRating={fallbackRating} 
      episodeCount={episodeCount}
    />
  );
};

function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const parseKeysFromUrl = (url: string) => {
  if (!url) return { base: '', keys: '' };
  const pipeIdx = url.indexOf('|');
  if (pipeIdx !== -1) {
    const base = url.substring(0, pipeIdx);
    const drmStr = url.substring(pipeIdx + 1);
    const params = new URLSearchParams(drmStr);
    const license = params.get('drmLicense') || params.get('license') || '';
    return { base, keys: license };
  }
  const questionIdx = url.indexOf('?');
  if (questionIdx !== -1) {
    const base = url.substring(0, questionIdx);
    const searchStr = url.substring(questionIdx + 1);
    if (searchStr.includes('drmScheme') || searchStr.includes('drmLicense')) {
      const params = new URLSearchParams(searchStr);
      const license = params.get('drmLicense') || params.get('license') || '';
      return { base, keys: license };
    }
  }
  return { base: url, keys: '' };
};

const buildUrlWithKeys = (base: string, keys: string) => {
  const trimmedBase = base.trim();
  const trimmedKeys = keys.trim();
  if (!trimmedKeys) return trimmedBase;
  const cleanBase = parseKeysFromUrl(trimmedBase).base;
  return `${cleanBase}|drmScheme=clearkey&drmLicense=${trimmedKeys}`;
};

const extractIframeSrc = (input: string): string | null => {
  if (!input) return null;
  const trimmed = input.trim();
  if (/^https?:\/\/[^\s]+$/i.test(trimmed)) {
    return trimmed;
  }
  const match = trimmed.match(/<iframe[^>]+src=["']([^"']+)["']/i);
  return match ? match[1].trim() : null;
};

const renderBrandName = (name: string) => {
  const separators = ['•', '·', '•', '*', '-'];
  let sepFound = '';
  for (const s of separators) {
    if (name.includes(s)) {
      sepFound = s;
      break;
    }
  }

  if (sepFound) {
    const parts = name.split(sepFound);
    return (
      <>
        <span className="text-cyan-400">{parts[0]}</span>
        <span className="text-white/40 font-normal mx-0.5">{sepFound}</span>
        <span className="text-white">{parts.slice(1).join(sepFound)}</span>
      </>
    );
  }

  if (name.includes(' ')) {
    const parts = name.split(' ');
    return (
      <>
        <span className="text-cyan-400">{parts[0]}</span>
        <span className="text-white font-normal mx-1"> </span>
        <span className="text-white">{parts.slice(1).join(' ')}</span>
      </>
    );
  }

  if (name.length > 3) {
    const splitIndex = Math.min(2, Math.floor(name.length / 2));
    return (
      <>
        <span className="text-cyan-400">{name.substring(0, splitIndex)}</span>
        <span className="text-white">{name.substring(splitIndex)}</span>
      </>
    );
  }

  return <span className="text-cyan-400">{name}</span>;
};

const getResellerKey = () => {
  if (typeof window === 'undefined') return '';
  
  // Helper to check if a key is the main platform default
  const isMainPlatformKey = (k: string) => {
    const clean = k.toLowerCase().trim();
    return clean === 'sj' || clean === 'www' || clean === '4kott' || clean === 'sj.4kott.online' || clean === '4kott.online';
  };

  // 1. Try standard URL query params
  let urlParams = new URLSearchParams(window.location.search);
  let ref = urlParams.get('ref') || urlParams.get('reseller');
  if (ref) {
    const key = ref.toLowerCase().trim();
    if (!isMainPlatformKey(key)) return key;
  }

  // 2. Try hash query params
  const hash = window.location.hash;
  if (hash && hash.includes('?')) {
    const hashSearch = hash.split('?')[1];
    urlParams = new URLSearchParams(hashSearch);
    ref = urlParams.get('ref') || urlParams.get('reseller');
    if (ref) {
      const key = ref.toLowerCase().trim();
      if (!isMainPlatformKey(key)) return key;
    }
  }

  // 3. Try document.referrer (crucial for iframes e.g. Hugging Face spaces embeds)
  try {
    if (document.referrer) {
      const refUrl = new URL(document.referrer);
      const refFromReferrer = refUrl.searchParams.get('ref') || refUrl.searchParams.get('reseller');
      if (refFromReferrer) {
        const key = refFromReferrer.toLowerCase().trim();
        if (!isMainPlatformKey(key)) return key;
      }
    }
  } catch (e) {
    // Ignore URL parse errors
  }

  // 4. Try hostname for custom domains
  const hostname = window.location.hostname ? window.location.hostname.toLowerCase().trim() : '';
  if (!hostname) return '';
  
  if (
    hostname.includes('run.app') || 
    hostname.includes('hf.space') || 
    hostname.includes('github.io') || 
    hostname.includes('vercel.app') ||
    hostname.includes('workers.dev') ||
    hostname.includes('pages.dev') ||
    hostname.includes('netlify.app') ||
    hostname.includes('onrender.com') ||
    hostname.includes('localhost') || 
    hostname.includes('127.0.0.1')
  ) {
    return '';
  }

  const cleanHost = hostname.startsWith('www.') ? hostname.slice(4) : hostname;
  if (isMainPlatformKey(cleanHost)) {
    return '';
  }

  return cleanHost;
};

const guessBrandNameFromKey = (key: string): string => {
  if (!key) return "4K•SJ";
  const lowerKey = key.toLowerCase().trim();
  if (lowerKey === 'sj' || lowerKey === '4kott' || lowerKey === 'sj.4kott.online' || lowerKey === '4kott.online') {
    return "4K•SJ";
  }

  let mainKey = key;
  if (mainKey.includes('.')) {
    mainKey = mainKey.split('.')[0];
  }

  if (mainKey.toLowerCase() === 'sj' || mainKey.toLowerCase() === '4kott') {
    return "4K•SJ";
  }

  let guessed = mainKey.replace(/[-_]/g, ' ').toUpperCase();
  if (guessed.endsWith("STORE") && guessed.length > 5 && !guessed.includes(" ")) {
    guessed = guessed.replace("STORE", " STORE");
  }
  return guessed;
};

const findActiveReseller = (list: any[]) => {
  if (!list || list.length === 0) return null;
  if (typeof window === 'undefined') return null;

  const key = getResellerKey();
  if (!key) return null;

  const currentHost = window.location.hostname ? window.location.hostname.toLowerCase().trim() : '';
  const cleanHost = currentHost.startsWith('www.') ? currentHost.slice(4) : currentHost;
  const hostFirstPart = cleanHost ? cleanHost.split('.')[0] : '';

  let referrerHost = '';
  try {
    if (document.referrer) {
      referrerHost = new URL(document.referrer).hostname.toLowerCase().trim();
      if (referrerHost.startsWith('www.')) referrerHost = referrerHost.slice(4);
    }
  } catch (e) {
    // Ignore URL parse error
  }

  const cleanSubdomainStr = (s: any) => {
    if (!s) return '';
    return String(s)
      .toLowerCase()
      .trim()
      .replace(/^https?:\/\//, '')
      .replace(/\/.*$/, '')
      .replace(/^www\./, '');
  };

  const normalizedList = list.filter(r => r && r.subdomain).map(r => ({
    ...r,
    cleanSubdomain: cleanSubdomainStr(r.subdomain)
  }));

  // PRIORITY 1: Exact Match on full domain / ref parameter / clean host / referrer
  let matched = normalizedList.find(r => 
    (key && r.cleanSubdomain === key) ||
    (cleanHost && r.cleanSubdomain === cleanHost) ||
    (referrerHost && r.cleanSubdomain === referrerHost)
  );
  if (matched) return matched;

  // PRIORITY 2: Exact Domain Suffix / Parent Domain Match
  const suffixMatches = normalizedList.filter(r => 
    r.cleanSubdomain.includes('.') && (
      (cleanHost && (cleanHost === r.cleanSubdomain || cleanHost.endsWith('.' + r.cleanSubdomain))) ||
      (key && (key === r.cleanSubdomain || key.endsWith('.' + r.cleanSubdomain)))
    )
  );
  if (suffixMatches.length > 0) {
    suffixMatches.sort((a, b) => b.cleanSubdomain.length - a.cleanSubdomain.length);
    return suffixMatches[0];
  }

  // PRIORITY 3: First Subdomain Label Exact Match
  if (hostFirstPart && hostFirstPart !== 'sj' && hostFirstPart !== 'www' && hostFirstPart !== '4kott') {
    matched = normalizedList.find(r => r.cleanSubdomain === hostFirstPart);
    if (matched) return matched;
  }
  if (key && key.includes('.')) {
    const keyFirstPart = key.split('.')[0];
    if (keyFirstPart && keyFirstPart !== 'sj' && keyFirstPart !== 'www' && keyFirstPart !== '4kott') {
      matched = normalizedList.find(r => r.cleanSubdomain === keyFirstPart);
      if (matched) return matched;
    }
  }

  // PRIORITY 4: Partial Substring Inclusion (Sorted by longest subdomain keyword first)
  const sortedList = [...normalizedList].sort((a, b) => b.cleanSubdomain.length - a.cleanSubdomain.length);
  matched = sortedList.find(r => {
    if (key && (key.includes(r.cleanSubdomain) || r.cleanSubdomain.includes(key))) return true;
    if (cleanHost && (cleanHost.includes(r.cleanSubdomain) || r.cleanSubdomain.includes(cleanHost))) return true;
    return false;
  });

  return matched || null;
};

export default function App() {
  // Reseller states
  const [resellers, setResellers] = useState<any[]>([]);
  const [activeReseller, setActiveReseller] = useState<any | null>(() => {
    if (typeof window === 'undefined') return null;
    const key = getResellerKey();
    if (!key) return null;
    try {
      const cached = localStorage.getItem(`cached_reseller_${key}`);
      return cached ? JSON.parse(cached) : null;
    } catch (e) {
      return null;
    }
  });
  const [isResellersLoading, setIsResellersLoading] = useState(true);
  
  const [newReseller, setNewReseller] = useState({
    subdomain: '',
    brand_name: '',
    tagline: '',
    whatsapp_number: '',
    whatsapp_group_link: '',
    whatsapp_channel_link: '',
    logo_url: '',
    server_url: '',
    download_url: '',
    app_link: '',
    password: '',
    license_type: '1 Year'
  });
  const [editingResellerId, setEditingResellerId] = useState<string | null>(null);

  const [isEditingResellerProfile, setIsEditingResellerProfile] = useState(false);
  const [tempResellerSettings, setTempResellerSettings] = useState({
    tagline: '',
    whatsapp_number: '',
    whatsapp_group_link: '',
    whatsapp_channel_link: '',
    server_url: '',
    download_url: '',
    proxy_url: '',
    app_link: '',
    logo_url: '',
    brand_name: ''
  });

  const [loggedInReseller, setLoggedInReseller] = useState<any | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const saved = localStorage.getItem('logged_in_reseller');
      return saved ? JSON.parse(saved) : null;
    } catch (e) {
      return null;
    }
  });
  const [showResellerModal, setShowResellerModal] = useState(false);

  const [creds, setCreds] = useState<XtreamCredentials>(() => {
    const saved = localStorage.getItem('iptv_creds');
    const loggedIn = localStorage.getItem('iptv_logged_in') === 'true';
    if (loggedIn && saved) {
      try {
        const parsed = JSON.parse(saved);
        if (parsed) {
          if (!parsed.host || isSelfAppHost(parsed.host)) {
            parsed.host = 'https://4kott.online';
          }
          if (parsed.host && parsed.host.includes(':8443')) {
            parsed.host = parsed.host.replace(/:8443(?=[\/?#]|$)/g, '');
          }
          localStorage.setItem('iptv_creds', JSON.stringify(parsed));
        }
        return parsed;
      } catch (e) {
        return DEFAULT_CREDENTIALS;
      }
    }
    return DEFAULT_CREDENTIALS;
  });
  const [isLoggedIn, setIsLoggedIn] = useState(() => {
    return localStorage.getItem('iptv_logged_in') === 'true';
  });
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const [userInfo, setUserInfo] = useState<any>(null);
  const [serverInfo, setServerInfo] = useState<any>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const saved = localStorage.getItem('iptv_server_info');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && parsed.url && typeof parsed.url === 'string') {
          parsed.url = parsed.url.replace(/:8443(?=[\/?#]|$)/g, '');
        }
        return parsed;
      }
      return null;
    } catch (e) {
      return null;
    }
  });
  const [favorites, setFavorites] = useState<any[]>([]);
  const [profileData, setProfileData] = useState<any>({
    avatarId: 'cinephile',
    customAvatar: null
  });
  const [activeTab, setActiveTab] = useState<'home' | 'movies' | 'series' | 'live' | 'free' | 'search'>('home');
  const [previousTab, setPreviousTab] = useState<'home' | 'movies' | 'series' | 'live' | 'free'>('home');
  const [activeFreeTab, setActiveFreeTab] = useState<'menu' | 'movies' | 'series' | 'live_events'>('menu');
  const [movieCategories, setMovieCategories] = useState<Category[]>([]);
  const [seriesCategories, setSeriesCategories] = useState<Category[]>([]);
  const [liveCategories, setLiveCategories] = useState<Category[]>([]);
  const [selectedMovieCategory, setSelectedMovieCategory] = useState<string>('0');
  const [selectedSeriesCategory, setSelectedSeriesCategory] = useState<string>('0');
  const [selectedLiveCategory, setSelectedLiveCategory] = useState<string>('0');
  const [categorySearchQuery, setCategorySearchQuery] = useState('');
  const [inCategorySearchQuery, setInCategorySearchQuery] = useState('');
  const [isMobileCategoriesOpen, setIsMobileCategoriesOpen] = useState(false);
  const [isMobileLiveDrawerOpen, setIsMobileLiveDrawerOpen] = useState(false);
  const [mobileLiveCatSearch, setMobileLiveCatSearch] = useState('');
  const [mobileLiveChannelSearch, setMobileLiveChannelSearch] = useState('');
  const [liveChannelViewMode, setLiveChannelViewMode] = useState<'grid' | 'cards' | 'compact'>(() => {
    const saved = localStorage.getItem('live_channel_view_mode');
    return (saved as 'grid' | 'cards' | 'compact') || 'grid';
  });

  const handleSetLiveChannelViewMode = (mode: 'grid' | 'cards' | 'compact') => {
    setLiveChannelViewMode(mode);
    localStorage.setItem('live_channel_view_mode', mode);
  };
  const [movieItems, setMovieItems] = useState<Stream[]>([]);
  const [seriesItems, setSeriesItems] = useState<Series[]>([]);
  const [liveItems, setLiveItems] = useState<LiveStream[]>([]);
  const [allLiveChannels, setAllLiveChannels] = useState<LiveStream[]>([]);
  const [totalMovieCount, setTotalMovieCount] = useState(0);
  const [totalSeriesCount, setTotalSeriesCount] = useState(0);
  const [totalLiveCount, setTotalLiveCount] = useState(0);
  const loadedMovieCategoryRef = React.useRef<string | null>(null);
  const loadedSeriesCategoryRef = React.useRef<string | null>(null);
  const [movieCatHasMore, setMovieCatHasMore] = useState<boolean>(true);
  const [seriesCatHasMore, setSeriesCatHasMore] = useState<boolean>(true);
  const loadingMoreMoviesRef = React.useRef<boolean>(false);
  const loadingMoreSeriesRef = React.useRef<boolean>(false);
  const [homeData, setHomeData] = useState<{
    popularMovies: any[],
    popularSeries: any[]
  }>(() => {
    const saved = localStorage.getItem('iptv_home_cache');
    return saved ? JSON.parse(saved) : { popularMovies: [], popularSeries: [] };
  });
  const [loadingHome, setLoadingHome] = useState(false);
  const [loadingMovies, setLoadingMovies] = useState(false);
  const [loadingSeries, setLoadingSeries] = useState(false);
  const [loadingLive, setLoadingLive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [executedSearchQuery, setExecutedSearchQuery] = useState('');
  const [globalSearchIndex, setGlobalSearchIndex] = useState<SearchIndexItem[]>([]);
  const [fullLibraryMovies, setFullLibraryMovies] = useState<SearchIndexItem[]>([]);
  const [fullLibrarySeries, setFullLibrarySeries] = useState<SearchIndexItem[]>([]);
  const [categoryMovieCounts, setCategoryMovieCounts] = useState<Record<string, number>>({});
  const [categorySeriesCounts, setCategorySeriesCounts] = useState<Record<string, number>>({});
  const [enrichedSearchPosters, setEnrichedSearchPosters] = useState<Record<string, any>>({});
  const [isSyncingLibrary, setIsSyncingLibrary] = useState(false);
  const [isSearchIndexLoading, setIsSearchIndexLoading] = useState(false);
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [searchingOnServer, setSearchingOnServer] = useState(false);
  const [selectedItem, setSelectedItem] = useState<Stream | Series | null>(null);
  const [seriesInfo, setSeriesInfo] = useState<any>(null);
  const [movieInfo, setMovieInfo] = useState<any>(null);
  const [tmdbDetails, setTmdbDetails] = useState<TmdbDetails | null>(null);
  const [tmdbEpisodesMap, setTmdbEpisodesMap] = useState<Record<string, Record<number, any>>>({});
  const [loadingTmdb, setLoadingTmdb] = useState(false);
  const [isSyncingDetails, setIsSyncingDetails] = useState(false);
  const [syncingItemName, setSyncingItemName] = useState("");
  const [isMinLoadPassed, setIsMinLoadPassed] = useState(true);
  const [trendingMovies, setTrendingMovies] = useState<TmdbTrendingItem[]>([]);
  const [trendingSeries, setTrendingSeries] = useState<TmdbTrendingItem[]>([]);
  const [loadingTrending, setLoadingTrending] = useState(false);
  const [selectedTrendingRegion, setSelectedTrendingRegion] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('trending_region') || 'IN';
    }
    return 'IN';
  });
  const [showRegionModal, setShowRegionModal] = useState<boolean>(false);
  const [regionSearchQuery, setRegionSearchQuery] = useState<string>('');

  const currentRegionObj = useMemo(() => {
    return TRENDING_REGIONS.find(r => r.code === selectedTrendingRegion) || TRENDING_REGIONS[0];
  }, [selectedTrendingRegion]);

  const filteredTrendingRegions = useMemo(() => {
    const q = regionSearchQuery.toLowerCase().trim();
    if (!q) return TRENDING_REGIONS;
    return TRENDING_REGIONS.filter(r => 
      r.name.toLowerCase().includes(q) ||
      r.code.toLowerCase().includes(q) ||
      r.subtitle.toLowerCase().includes(q)
    );
  }, [regionSearchQuery]);

  // Studios & OTT Platforms State
  const [selectedPlatform, setSelectedPlatform] = useState<OttPlatform | null>(null);
  const [platformMediaType, setPlatformMediaType] = useState<'all' | 'movie' | 'tv'>('all');
  const [platformSortBy, setPlatformSortBy] = useState<string>('popularity.desc');
  const [platformGenreId, setPlatformGenreId] = useState<number | null>(null);
  const [platformSearchQuery, setPlatformSearchQuery] = useState<string>('');
  const [platformItems, setPlatformItems] = useState<TmdbTrendingItem[]>([]);
  const [loadingPlatformMedia, setLoadingPlatformMedia] = useState<boolean>(false);
  const [platformPage, setPlatformPage] = useState<number>(1);
  const [hasMorePlatformMedia, setHasMorePlatformMedia] = useState<boolean>(true);
  const [loadingMorePlatformMedia, setLoadingMorePlatformMedia] = useState<boolean>(false);

  useEffect(() => {
    if (!selectedPlatform) return;
    let isCancelled = false;
    setLoadingPlatformMedia(true);
    setPlatformPage(1);
    setHasMorePlatformMedia(true);

    // Fetch pages 1, 2, and 3 in parallel to return a rich initial catalog (~60+ titles)
    Promise.all([
      fetchPlatformMedia(selectedPlatform, platformMediaType, platformSortBy, platformGenreId || undefined, selectedTrendingRegion, 1),
      fetchPlatformMedia(selectedPlatform, platformMediaType, platformSortBy, platformGenreId || undefined, selectedTrendingRegion, 2),
      fetchPlatformMedia(selectedPlatform, platformMediaType, platformSortBy, platformGenreId || undefined, selectedTrendingRegion, 3),
    ]).then(([p1, p2, p3]) => {
      if (!isCancelled) {
        const combined = [...p1, ...p2, ...p3];
        const uniqueItems = Array.from(new Map(combined.map(item => [item.id, item])).values());
        setPlatformItems(uniqueItems);
        setLoadingPlatformMedia(false);
        if (p1.length === 0 && p2.length === 0 && p3.length === 0) {
          setHasMorePlatformMedia(false);
        }
      }
    }).catch(err => {
      console.error("Error loading platform items:", err);
      if (!isCancelled) setLoadingPlatformMedia(false);
    });

    return () => { isCancelled = true; };
  }, [selectedPlatform, platformMediaType, platformSortBy, platformGenreId, selectedTrendingRegion]);

  const [searchedTmdbPlatformResults, setSearchedTmdbPlatformResults] = useState<TmdbTrendingItem[]>([]);
  const [isSearchingPlatformTmdb, setIsSearchingPlatformTmdb] = useState<boolean>(false);

  useEffect(() => {
    if (!selectedPlatform || !platformSearchQuery.trim() || platformSearchQuery.trim().length < 2) {
      setSearchedTmdbPlatformResults([]);
      setIsSearchingPlatformTmdb(false);
      return;
    }

    let isCancelled = false;
    setIsSearchingPlatformTmdb(true);

    const timer = setTimeout(() => {
      searchTmdbItems(platformSearchQuery, platformMediaType)
        .then(results => {
          if (!isCancelled) {
            setSearchedTmdbPlatformResults(results);
            setIsSearchingPlatformTmdb(false);
          }
        })
        .catch(err => {
          console.error("Error searching platform TMDB:", err);
          if (!isCancelled) setIsSearchingPlatformTmdb(false);
        });
    }, 300);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [selectedPlatform, platformSearchQuery, platformMediaType]);

  const handleLoadMorePlatformMedia = async () => {
    if (!selectedPlatform || loadingMorePlatformMedia || !hasMorePlatformMedia) return;
    setLoadingMorePlatformMedia(true);
    const nextPageStart = platformPage + 3;

    try {
      const [p1, p2, p3] = await Promise.all([
        fetchPlatformMedia(selectedPlatform, platformMediaType, platformSortBy, platformGenreId || undefined, selectedTrendingRegion, nextPageStart),
        fetchPlatformMedia(selectedPlatform, platformMediaType, platformSortBy, platformGenreId || undefined, selectedTrendingRegion, nextPageStart + 1),
        fetchPlatformMedia(selectedPlatform, platformMediaType, platformSortBy, platformGenreId || undefined, selectedTrendingRegion, nextPageStart + 2),
      ]);

      const newBatch = [...p1, ...p2, ...p3];
      if (newBatch.length === 0) {
        setHasMorePlatformMedia(false);
      } else {
        setPlatformItems((prev) => {
          const map = new Map(prev.map(item => [item.id, item]));
          newBatch.forEach(item => map.set(item.id, item));
          return Array.from(map.values());
        });
        setPlatformPage(nextPageStart);
      }
    } catch (err) {
      console.error("Error loading more platform media:", err);
    } finally {
      setLoadingMorePlatformMedia(false);
    }
  };

  const [trendingSelectorData, setTrendingSelectorData] = useState<{
    show: boolean;
    title: string;
    items: any[];
    isSeries: boolean;
  } | null>(null);

  const [selectedSeason, setSelectedSeason] = useState<string | null>(null);
  const [loadingInfo, setLoadingInfo] = useState(false);
  const [loginError, setLoginError] = useState('');
  const [downloading, setDownloading] = useState<string | null>(null);
  const [playingLiveStream, setPlayingLiveStream] = useState<LiveStream | null>(null);
  const [liveSearchQuery, setLiveSearchQuery] = useState('');
  const [showDownloadConfirm, setShowDownloadConfirm] = useState(false);
  const [showRefreshConfirm, setShowRefreshConfirm] = useState(false);
  const [isRefreshingContent, setIsRefreshingContent] = useState(false);
  const [lastDataUpdatedTime, setLastDataUpdatedTime] = useState<Date>(new Date());
  const [pendingDownload, setPendingDownload] = useState<{item: any, episodeId?: string, episodeExt?: string} | null>(null);
  const [selectedFreeMovie, setSelectedFreeMovie] = useState<any>(null);
  const [selectedFreeSeries, setSelectedFreeSeries] = useState<any>(null);
  const [playingFreeMovie, setPlayingFreeMovie] = useState<any | null>(null);
  const [playingFreeSeries, setPlayingFreeSeries] = useState<any | null>(null);
  const [freeMovies, setFreeMovies] = useState<any[]>([]);
  const [freeSeries, setFreeSeries] = useState<any[]>([]);
  const [isMoviesLoading, setIsMoviesLoading] = useState(true);
  const [isSeriesLoading, setIsSeriesLoading] = useState(true);
  const [editingMovieId, setEditingMovieId] = useState<string | null>(null);
  const [editingSeriesId, setEditingSeriesId] = useState<string | null>(null);

  const [selectedLiveEvent, setSelectedLiveEvent] = useState<any>(null);
  const [playingLiveEvent, setPlayingLiveEvent] = useState<any | null>(null);
  const [selectedLiveEventChannel, setSelectedLiveEventChannel] = useState<any | null>(null);
  const [liveEvents, setLiveEvents] = useState<any[]>([]);
  const [isLiveEventsLoading, setIsLiveEventsLoading] = useState(true);
  const [editingLiveEventId, setEditingLiveEventId] = useState<string | null>(null);

  // Smart tick to auto-unlock upcoming movies/series (and auto-hide expired ones) at the exact scheduled timestamp without 1s root polling
  const [releaseTick, setReleaseTick] = useState(0);
  const handleUpcomingComplete = useCallback(() => {
    setReleaseTick((t) => t + 1);
  }, []);

  useEffect(() => {
    const now = Date.now();
    const upcomingTimestamps: number[] = [];
    for (const item of [...freeMovies, ...freeSeries]) {
      if (item?.release_at) {
        const ts = new Date(item.release_at).getTime();
        if (!isNaN(ts) && ts > now) upcomingTimestamps.push(ts);
      }
      if (item?.expires_at) {
        const ts = new Date(item.expires_at).getTime();
        if (!isNaN(ts) && ts > now) upcomingTimestamps.push(ts);
      }
    }
    if (upcomingTimestamps.length === 0) return;
    const nextTs = Math.min(...upcomingTimestamps);
    const delay = Math.min(Math.max(nextTs - now + 250, 250), 2147483000);
    const timer = setTimeout(() => setReleaseTick((t) => t + 1), delay);
    return () => clearTimeout(timer);
  }, [freeMovies, freeSeries, releaseTick]);

  // Helper to check if a media item's timer has expired
  const isItemExpired = (item: any) => {
    if (!item?.expires_at) return false;
    try {
      const expTime = new Date(item.expires_at).getTime();
      return !isNaN(expTime) && expTime <= Date.now();
    } catch {
      return false;
    }
  };

  // Computed lists filtered for resellers and filtered out expired content (hidden automatically when timer hits zero)
  // Upcoming items (release_at in the future) REMAIN visible so users can see the countdown!
  const displayedFreeMovies = freeMovies
    .filter((movie: any) => (!getResellerKey() || movie.available_for_resellers !== false) && !isItemExpired(movie));
  const displayedFreeSeries = freeSeries
    .filter((series: any) => (!getResellerKey() || series.available_for_resellers !== false) && !isItemExpired(series));
  const displayedLiveEvents = liveEvents.filter((item: any) => !getResellerKey() || item.available_for_resellers !== false);
  const [activeLiveChannelIndex, setActiveLiveChannelIndex] = useState<number>(0);
  const [newLiveEvent, setNewLiveEvent] = useState<{
    name: string;
    poster_url: string;
    channels: Array<{ name: string; play_url: string; is_embed?: boolean; is_mpd?: boolean; is_webpage?: boolean; sandbox_disabled?: boolean; iframe_cropping?: boolean; show_live_viewer_count?: boolean; drm_license_url?: string }>;
    available_for_resellers?: boolean;
  }>({
    name: '',
    poster_url: '',
    channels: [{ name: 'Urdu', play_url: '', is_embed: false, is_mpd: false, is_webpage: false, sandbox_disabled: false, iframe_cropping: false, show_live_viewer_count: false }],
    available_for_resellers: true
  });

  const [newFreeMovie, setNewFreeMovie] = useState({ tmdb_id: '', name: '', poster_url: '', play_url: '', download_url: '', is_embed: false, is_webpage: false, iframe_cropping: false, show_live_viewer_count: false, password: '', available_for_resellers: true });
  const [newFreeSeries, setNewFreeSeries] = useState({ 
    tmdb_id: '', 
    name: '', 
    poster_url: '', 
    play_url: '', 
    download_url: '', 
    playlist_url: '', 
    is_embed: false, 
    is_webpage: false, 
    iframe_cropping: false,
    show_live_viewer_count: false,
    password: '', 
    available_for_resellers: true,
    episodes: [] as Array<{ id: string, season: string, episode_num: string, title: string, play_url: string, download_url?: string }>
  });
  const [manualEpisodeInput, setManualEpisodeInput] = useState({ season: '1', episode_num: '1', title: '', play_url: '', download_url: '' });
  const [passwordProtectedItem, setPasswordProtectedItem] = useState<{ item: any; type: 'movie' | 'series'; callback: () => void } | null>(null);
  const [enteredPassword, setEnteredPassword] = useState('');
  const [passwordError, setPasswordError] = useState(false);
  const [isFetchingTmdb, setIsFetchingTmdb] = useState(false);
  const [freeSeriesEpisodesMap, setFreeSeriesEpisodesMap] = useState<Record<string, any[]> | null>(null);
  const [selectedFreeSeason, setSelectedFreeSeason] = useState<string | null>(null);
  const [freeCopiedId, setFreeCopiedId] = useState<string | null>(null);
  const [playingFreeEpisode, setPlayingFreeEpisode] = useState<any>(null);
  const [freeSeriesActiveUrl, setFreeSeriesActiveUrl] = useState<string>('');
  const [isM3uLoading, setIsM3uLoading] = useState(false);
  const [m3uUploadSuccessMsg, setM3uUploadSuccessMsg] = useState<string | null>(null);
  const [showFreeDownloadModal, setShowFreeDownloadModal] = useState(false);
  const [freeDownloadModalEpisodes, setFreeDownloadModalEpisodes] = useState<any[]>([]);
  const [isFreeDownloadLoading, setIsFreeDownloadLoading] = useState(false);
  const [playingTrailerUrl, setPlayingTrailerUrl] = useState<string | null>(null);
  const [isAdminLoggedIn, setIsAdminLoggedIn] = useState(false);
  const [showAdminLogin, setShowAdminLogin] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [appSettings, setAppSettings] = useState({
    free_movies_enabled: true,
    free_series_enabled: true,
    live_events_enabled: true,
    anti_popup_enabled: true,
    free_movies_title: 'FREE CINEMA',
    free_series_title: 'WEB SERIES',
    live_events_title: 'LIVE EVENTS',
    default_server_url: '',
    default_download_url: '',
    default_app_download_url: '',
    default_proxy_url: 'https://lb3.hdsj.store:2053/?url=',
    whatsapp_group_link: 'https://chat.whatsapp.com/I1UPXfxwMDR6XhG1DNg2lE',
    whatsapp_channel_link: 'https://whatsapp.com/channel/0029Vb31L8R1CYoUoJAC8A28'
  });
  const [newAppSettings, setNewAppSettings] = useState(appSettings);

  // Items explicitly pinned to the Home Page Free Section (Movies, Web Series, Live TV)
  const homeFeaturedFreeItems: Array<{ kind: 'movie' | 'series' | 'live_event'; key: string; data: any }> = [
    ...(appSettings.free_movies_enabled !== false
      ? displayedFreeMovies
          .filter((m: any) => m.featured_on_home === true)
          .map((m: any) => ({ kind: 'movie' as const, key: `home_fm_${m.id}`, data: m }))
      : []),
    ...(appSettings.free_series_enabled !== false
      ? displayedFreeSeries
          .filter((s: any) => s.featured_on_home === true)
          .map((s: any) => ({ kind: 'series' as const, key: `home_fs_${s.id}`, data: s }))
      : []),
    ...(appSettings.live_events_enabled !== false
      ? displayedLiveEvents
          .filter((e: any) => e.featured_on_home === true)
          .map((e: any) => ({ kind: 'live_event' as const, key: `home_le_${e.id}`, data: e }))
      : [])
  ];
  const [isAntiPopupActive, setIsAntiPopupActive] = useState(() => {
    const saved = localStorage.getItem('anti_popup_enabled');
    return saved !== 'false';
  });

  // Continue Watching state and persistence
  const [continueWatchingList, setContinueWatchingList] = useState<ContinueWatchingItem[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const savedUserKey = creds.username ? `cw_${creds.username}` : 'cw_guest';
      const saved = localStorage.getItem(savedUserKey) || localStorage.getItem('continue_watching_list');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  const [webPlayerResumeTime, setWebPlayerResumeTime] = useState<number | undefined>(undefined);
  const [freeMovieResumeTime, setFreeMovieResumeTime] = useState<number | undefined>(undefined);
  const [freeSeriesResumeTime, setFreeSeriesResumeTime] = useState<number | undefined>(undefined);

  useEffect(() => {
    try {
      const userKey = creds.username ? `cw_${creds.username}` : 'cw_guest';
      const saved = localStorage.getItem(userKey) || (creds.username ? localStorage.getItem('cw_guest') : null) || localStorage.getItem('continue_watching_list');
      if (saved) {
        setContinueWatchingList(JSON.parse(saved));
      } else {
        setContinueWatchingList([]);
      }
    } catch (e) {
      setContinueWatchingList([]);
    }
  }, [creds.username]);

  const saveContinueWatching = (updatedList: ContinueWatchingItem[]) => {
    setContinueWatchingList(updatedList);
    try {
      const userKey = creds.username ? `cw_${creds.username}` : 'cw_guest';
      localStorage.setItem(userKey, JSON.stringify(updatedList));
      localStorage.setItem('continue_watching_list', JSON.stringify(updatedList));
    } catch (e) {
      console.error('Failed to persist continue watching', e);
    }
  };

  const updatePlaybackProgress = (
    id: string,
    type: 'movie' | 'series' | 'free_movie' | 'free_series',
    title: string,
    currentTime: number,
    duration: number,
    extra?: {
      subtitle?: string;
      poster_url?: string;
      backdrop_url?: string;
      itemData?: any;
      episodeId?: string;
      episodeExt?: string;
      episodeNum?: number | string;
      seasonNum?: string;
      episodeTitle?: string;
      playUrl?: string;
    }
  ) => {
    if (!duration || duration <= 0 || currentTime <= 3) return;
    const percentage = Math.min(100, Math.max(0, (currentTime / duration) * 100));

    setContinueWatchingList((prev) => {
      const filtered = prev.filter((item) => item.id !== id);
      if (percentage >= 96) {
        saveContinueWatching(filtered);
        return filtered;
      }

      const existing = prev.find((item) => item.id === id);
      const newItem: ContinueWatchingItem = {
        id,
        type,
        title,
        subtitle: extra?.subtitle || existing?.subtitle,
        poster_url: extra?.poster_url || existing?.poster_url,
        backdrop_url: extra?.backdrop_url || existing?.backdrop_url,
        currentTime,
        duration,
        percentage,
        lastWatched: Date.now(),
        itemData: extra?.itemData !== undefined ? extra.itemData : (existing?.itemData || {}),
        episodeId: extra?.episodeId || existing?.episodeId,
        episodeExt: extra?.episodeExt || existing?.episodeExt,
        episodeNum: extra?.episodeNum || existing?.episodeNum,
        seasonNum: extra?.seasonNum || existing?.seasonNum,
        episodeTitle: extra?.episodeTitle || existing?.episodeTitle,
        playUrl: extra?.playUrl || existing?.playUrl
      };

      const updated = [newItem, ...filtered].slice(0, 30);
      try {
        const userKey = creds.username ? `cw_${creds.username}` : 'cw_guest';
        localStorage.setItem(userKey, JSON.stringify(updated));
        localStorage.setItem('continue_watching_list', JSON.stringify(updated));
      } catch (e) {}
      return updated;
    });
  };

  const handleRemoveContinueWatching = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const filtered = continueWatchingList.filter((item) => item.id !== id);
    saveContinueWatching(filtered);
  };

  const handleClearContinueWatching = () => {
    saveContinueWatching([]);
  };

  const handleResumeContinueWatching = async (cwItem: ContinueWatchingItem) => {
    if (cwItem.type === 'movie') {
      if (!isLoggedIn) {
        setShowLoginModal(true);
        return;
      }
      setSelectedItem(cwItem.itemData);
      setWebPlayerResumeTime(cwItem.currentTime);
      handleAction('web_play', cwItem.itemData);
    } else if (cwItem.type === 'series') {
      if (!isLoggedIn) {
        setShowLoginModal(true);
        return;
      }
      setSelectedItem(cwItem.itemData);
      setWebPlayerResumeTime(cwItem.currentTime);
      if (cwItem.seasonNum) {
        setSelectedSeason(cwItem.seasonNum);
      }
      handleAction('web_play', cwItem.itemData, cwItem.episodeId, cwItem.episodeExt);
    } else if (cwItem.type === 'free_movie') {
      setFreeMovieResumeTime(cwItem.currentTime);
      setSelectedFreeMovie(cwItem.itemData);
      setPlayingFreeMovie(cwItem.itemData);
    } else if (cwItem.type === 'free_series') {
      setFreeSeriesResumeTime(cwItem.currentTime);
      setSelectedFreeSeries(cwItem.itemData);
      setPlayingFreeSeries(cwItem.itemData);
    }
  };

  const [streamingMode, setStreamingMode] = useState<'A' | 'B'>(() => {
    if (typeof window === 'undefined') return 'B';
    const saved = localStorage.getItem('iptv_streaming_mode');
    return (saved === 'A' || saved === 'B') ? saved : 'B';
  });

  // Reactive reseller helper values
  const currentBrandName = activeReseller?.brand_name || (getResellerKey() ? guessBrandNameFromKey(getResellerKey()) : "4K•SJ");
  const currentTagline = activeReseller?.tagline || (getResellerKey() ? "Loading Premium Experience..." : "Premium Experience");
  
  const getStreamingHost = () => {
    // 1. If active reseller has configured a custom server_url, prioritize it directly without forced ports
    if (activeReseller?.server_url && activeReseller.server_url.trim() !== '' && activeReseller.server_url !== 'N/A' && !isSelfAppHost(activeReseller.server_url)) {
      let rUrl = activeReseller.server_url.trim();
      if (!rUrl.startsWith('http://') && !rUrl.startsWith('https://')) {
        rUrl = `https://${rUrl}`;
      }
      return rUrl.replace(/\/$/, '').replace(/:8443(?=[\/?#]|$)/g, '');
    }

    // 2. If appSettings has a default server URL set globally by admin, prioritize it for instant live updates
    if (appSettings.default_server_url && appSettings.default_server_url.trim() !== '' && appSettings.default_server_url !== 'N/A' && !isSelfAppHost(appSettings.default_server_url)) {
      let sUrl = appSettings.default_server_url.trim();
      if (!sUrl.startsWith('http://') && !sUrl.startsWith('https://')) {
        sUrl = `https://${sUrl}`;
      }
      return sUrl.replace(/\/$/, '').replace(/:8443(?=[\/?#]|$)/g, '');
    }

    if (streamingMode === 'B') {
      if (serverInfo) {
        let url = serverInfo.url;
        if (url) {
          // Clean up URL
          if (!url.startsWith('http://') && !url.startsWith('https://')) {
            url = `https://${url}`;
          } else if (url.startsWith('http://')) {
            url = url.replace('http://', 'https://');
          }
          // Remove trailing slash and strip :8443
          url = url.replace(/\/$/, '').replace(/:8443(?=[\/?#]|$)/g, '');
          
          // Only append explicit custom port if it is NOT 8443, 443, or 80
          if (serverInfo.https_port && serverInfo.https_port !== '443' && serverInfo.https_port !== '80' && serverInfo.https_port !== '8443' && !url.includes(':', 6)) {
            url = `${url}:${serverInfo.https_port}`;
          }
          return url;
        }
      }
    }
    const fallback = activeReseller?.server_url || appSettings.default_server_url || "https://4kott.online";
    return fallback.replace(/\/$/, '').replace(/:8443(?=[\/?#]|$)/g, '');
  };

  const getActiveVideoProxy = useCallback(() => {
    const resellerProxy = activeReseller?.proxy_url?.trim();
    if (resellerProxy && resellerProxy !== 'N/A') {
      return resellerProxy.endsWith('=') ? resellerProxy : (resellerProxy.includes('?') ? `${resellerProxy}&url=` : `${resellerProxy}?url=`);
    }
    const defaultProxy = appSettings.default_proxy_url?.trim();
    if (defaultProxy && defaultProxy !== 'N/A') {
      return defaultProxy.endsWith('=') ? defaultProxy : (defaultProxy.includes('?') ? `${defaultProxy}&url=` : `${defaultProxy}?url=`);
    }
    return 'https://lb3.hdsj.store:2053/?url=';
  }, [activeReseller?.proxy_url, appSettings.default_proxy_url]);

  const currentServerHost = getStreamingHost();
  
  const resellerKey = getResellerKey();
  const isResellerDomain = Boolean(resellerKey);

  // If visiting a reseller domain/subdomain/ref:
  // 1. WhatsApp Number: ONLY use activeReseller.whatsapp_number if set and not 'N/A'. Otherwise strictly empty '' (NEVER show admin number 923161611304).
  // 2. WhatsApp Group: ONLY use activeReseller.whatsapp_group_link if set and not 'N/A'. Otherwise strictly empty '' (NEVER show admin group link).
  // 3. WhatsApp Channel: ONLY use activeReseller.whatsapp_channel_link if set and not 'N/A'. Otherwise strictly empty '' (NEVER show admin channel link).
  // 4. App Link: ONLY use activeReseller.app_link if set. Otherwise strictly empty ''.
  const currentWhatsappNumber = (activeReseller && activeReseller.whatsapp_number && activeReseller.whatsapp_number.trim() !== '' && activeReseller.whatsapp_number !== 'N/A')
    ? activeReseller.whatsapp_number.trim()
    : (isResellerDomain ? '' : "923161611304");

  const currentWhatsappGroupLink = (activeReseller && activeReseller.whatsapp_group_link && activeReseller.whatsapp_group_link.trim() !== '' && activeReseller.whatsapp_group_link !== 'N/A')
    ? activeReseller.whatsapp_group_link.trim()
    : (isResellerDomain ? '' : (appSettings.whatsapp_group_link && appSettings.whatsapp_group_link.trim() !== '' && appSettings.whatsapp_group_link !== 'N/A' ? appSettings.whatsapp_group_link : "https://chat.whatsapp.com/I1UPXfxwMDR6XhG1DNg2lE"));

  const currentWhatsappChannelLink = (activeReseller && activeReseller.whatsapp_channel_link && activeReseller.whatsapp_channel_link.trim() !== '' && activeReseller.whatsapp_channel_link !== 'N/A')
    ? activeReseller.whatsapp_channel_link.trim()
    : (isResellerDomain ? '' : (appSettings.whatsapp_channel_link && appSettings.whatsapp_channel_link.trim() !== '' && appSettings.whatsapp_channel_link !== 'N/A' ? appSettings.whatsapp_channel_link : "https://whatsapp.com/channel/0029Vb31L8R1CYoUoJAC8A28"));

  const currentAppLink = activeReseller
    ? (activeReseller.app_link && activeReseller.app_link.trim() !== '' ? activeReseller.app_link.trim() : '')
    : (isResellerDomain ? '' : (appSettings.default_app_download_url || ''));

  const getResellerAdjustedUrl = (url: string, action: string = 'play') => {
    if (!url) return '';
    
    let adjustedUrl = url.replace(/:8443(?=[\/?#]|$)/g, '');
    
    if (action === 'download') {
      // Use Download Server custom host if configured
      const resellerDownloadHost = activeReseller?.download_url ? activeReseller.download_url.replace(/\/$/, '') : null;
      const defaultDownloadHost = appSettings.default_download_url ? appSettings.default_download_url.replace(/\/$/, '') : null;
      
      const targetHost = resellerDownloadHost || defaultDownloadHost;
      
      if (targetHost) {
        // Replace standard IPTV play hosts with the custom download host
        adjustedUrl = adjustedUrl
          .replace(/https?:\/\/60fpssj-60fps10\.hf\.space/g, targetHost)
          .replace(/https?:\/\/4ksjpun-lbff\.hf\.space/g, targetHost)
          .replace(/https?:\/\/4kott\.online/g, targetHost);
          
        if (appSettings.default_server_url) {
          const cleanedCustomDefault = appSettings.default_server_url.replace(/\/$/, '');
          const escapedCustomDefault = cleanedCustomDefault.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
          const regex = new RegExp(escapedCustomDefault, 'g');
          adjustedUrl = adjustedUrl.replace(regex, targetHost);
        }
        
        if (activeReseller?.server_url) {
          const cleanedResellerServer = activeReseller.server_url.replace(/\/$/, '');
          const escapedResellerServer = cleanedResellerServer.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
          const regex = new RegExp(escapedResellerServer, 'g');
          adjustedUrl = adjustedUrl.replace(regex, targetHost);
        }
        return adjustedUrl;
      }
    }
    
    // Play or fallback download action: use Server play URL
    if (activeReseller?.server_url) {
      const resellerHost = activeReseller.server_url.replace(/\/$/, ''); // strip trailing slash
      adjustedUrl = adjustedUrl
        .replace(/https?:\/\/60fpssj-60fps10\.hf\.space/g, resellerHost)
        .replace(/https?:\/\/4ksjpun-lbff\.hf\.space/g, resellerHost)
        .replace(/https?:\/\/4kott\.online/g, resellerHost);
        
      if (appSettings.default_server_url) {
        const cleanedCustomDefault = appSettings.default_server_url.replace(/\/$/, '');
        const escapedCustomDefault = cleanedCustomDefault.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
        const regex = new RegExp(escapedCustomDefault, 'g');
        adjustedUrl = adjustedUrl.replace(regex, resellerHost);
      }
      return adjustedUrl;
    }
    
    // If not a reseller, but custom default server URL is set, adjust hardcoded URLs to use the custom default server
    if (appSettings.default_server_url) {
      const customDefault = appSettings.default_server_url.replace(/\/$/, '');
      adjustedUrl = adjustedUrl
        .replace(/https?:\/\/60fpssj-60fps10\.hf\.space/g, customDefault)
        .replace(/https?:\/\/4ksjpun-lbff\.hf\.space/g, customDefault)
        .replace(/https?:\/\/4kott\.online/g, customDefault);
    }
    
    return adjustedUrl;
  };

  useEffect(() => {
    if (typeof window !== 'undefined') {
      (window as any).activeResellerBrandName = activeReseller?.brand_name || '';
      (window as any).activeResellerServerUrl = activeReseller?.server_url || '';
    }
  }, [activeReseller]);

  // Real-time Firestore Sync for Resellers
  useEffect(() => {
    const q = query(collection(db, 'resellers'));
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const list: any[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() });
      });
      setResellers(list);
      setIsResellersLoading(false);

      // Determine the active reseller
      const matched = findActiveReseller(list);
      const resellerKey = getResellerKey();

      // Sync loggedInReseller with latest Firestore database state
      if (typeof window !== 'undefined') {
        try {
          const savedStr = localStorage.getItem('logged_in_reseller');
          if (savedStr) {
            const parsed = JSON.parse(savedStr);
            if (parsed && parsed.id) {
              const latestInDb = list.find(r => r.id === parsed.id);
              if (latestInDb) {
                setLoggedInReseller(latestInDb);
                localStorage.setItem('logged_in_reseller', JSON.stringify(latestInDb));
              }
            }
          }
        } catch (e) {
          // ignore parsing error
        }
      }
      
      if (matched) {
        setActiveReseller(matched);
        if (typeof window !== 'undefined') {
          (window as any).activeResellerServerUrl = matched.server_url || '';
          (window as any).activeResellerProxyUrl = matched.proxy_url || '';
          (window as any).activeResellerBrandName = matched.brand_name || '';
          if (resellerKey) {
            localStorage.setItem(`cached_reseller_${resellerKey}`, JSON.stringify(matched));
          }
        }
      } else {
        setActiveReseller(null);
        if (typeof window !== 'undefined') {
          (window as any).activeResellerServerUrl = '';
          (window as any).activeResellerProxyUrl = '';
          (window as any).activeResellerBrandName = '';
          if (resellerKey) {
            localStorage.removeItem(`cached_reseller_${resellerKey}`);
          }
        }
      }
    }, (error) => {
      console.error("Firestore Error (Resellers):", error);
      setIsResellersLoading(false);
      handleFirestoreError(error, OperationType.GET, 'resellers');
    });

    return () => unsubscribe();
  }, []);

  // Track traffic when active reseller is detected
  useEffect(() => {
    if (activeReseller && activeReseller.id) {
      trackResellerVisit(activeReseller);
    }
  }, [activeReseller?.id]);

  useEffect(() => {
    const handleStorage = () => {
      setIsAntiPopupActive(localStorage.getItem('anti_popup_enabled') !== 'false');
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  const toggleAntiPopup = () => {
    const next = !isAntiPopupActive;
    localStorage.setItem('anti_popup_enabled', next ? 'true' : 'false');
    setIsAntiPopupActive(next);
    window.dispatchEvent(new Event('storage'));
  };
  const [showWebPlayer, setShowWebPlayer] = useState(false);
  const [webPlayUrl, setWebPlayUrl] = useState('');
  const [webPlayTitle, setWebPlayTitle] = useState('');
  const [playingEpisode, setPlayingEpisode] = useState<any>(null);

  const trailerInfo = useMemo(() => getYouTubeTrailerInfo(playingTrailerUrl), [playingTrailerUrl]);

  const handleOpenTrailer = useCallback((rawUrl?: string | null) => {
    const info = getYouTubeTrailerInfo(rawUrl);
    if (!info) {
      setPlayingTrailerUrl(null);
      return;
    }
    setPlayingTrailerUrl(info.watchUrl);
  }, []);

  const isAnyOverlayActive = Boolean(
    selectedItem ||
    selectedFreeMovie ||
    selectedFreeSeries ||
    selectedLiveEvent ||
    showWebPlayer ||
    trailerInfo ||
    showDownloadConfirm ||
    showRegionModal ||
    showRefreshConfirm ||
    trendingSelectorData?.show ||
    isSyncingDetails ||
    passwordProtectedItem ||
    showAdminLogin ||
    showFreeDownloadModal ||
    isMobileLiveDrawerOpen
  );

  useEffect(() => {
    if (isAnyOverlayActive) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isAnyOverlayActive]);

  const handleCloseWebPlayer = () => {
    setShowWebPlayer(false);
    setPlayingEpisode(null);
    setWebPlayerResumeTime(undefined);
  };

  const handlePlayLivePopup = (channel: any) => {
    const liveUrl = `${currentServerHost}/live/${creds.username}/${creds.password}/${channel.stream_id}.m3u8`;
    setSelectedItem(null); // Ensure NO movie/series details modal opens for live channels!
    setIsSyncingDetails(false);
    setWebPlayUrl(liveUrl);
    setWebPlayTitle(channel.name || 'Live Channel');
    setPlayingEpisode(null);
    setShowWebPlayer(true);
    trackMediaPlayback(channel, 'live_event', channel.name || 'Live Channel');
  };

  const getNextEpisode = (currentEp: any) => {
    if (!currentEp || !seriesInfo || !seriesInfo.episodes) return null;
    const currentSeason = currentEp.season || selectedSeason;
    if (!currentSeason) return null;

    const currentSeasonEps = seriesInfo.episodes[currentSeason];
    if (!currentSeasonEps) return null;

    // Find current episode index in currentSeasonEps
    const currentIndex = currentSeasonEps.findIndex(
      (ep: any) => String(ep.id) === String(currentEp.id)
    );

    if (currentIndex !== -1 && currentIndex < currentSeasonEps.length - 1) {
      return {
        episode: currentSeasonEps[currentIndex + 1],
        season: currentSeason
      };
    }

    // Try next season
    const seasons = Object.keys(seriesInfo.episodes).sort((a, b) => Number(a) - Number(b));
    const currentSeasonIdx = seasons.indexOf(currentSeason);
    if (currentSeasonIdx !== -1 && currentSeasonIdx < seasons.length - 1) {
      const nextSeason = seasons[currentSeasonIdx + 1];
      const nextSeasonEps = seriesInfo.episodes[nextSeason];
      if (nextSeasonEps && nextSeasonEps.length > 0) {
        return {
          episode: nextSeasonEps[0],
          season: nextSeason
        };
      }
    }

    return null;
  };

  const handlePlayNextEpisode = () => {
    const nextEpInfo = getNextEpisode(playingEpisode);
    if (nextEpInfo) {
      const { episode, season } = nextEpInfo;
      if (season !== selectedSeason) {
        setSelectedSeason(season);
      }
      handleAction('web_play', selectedItem, episode.id, episode.container_extension);
    }
  };

  const handleSelectEpisode = (episode: any, seasonNum: string) => {
    if (seasonNum !== selectedSeason) {
      setSelectedSeason(seasonNum);
    }
    handleAction('web_play', selectedItem, episode.id, episode.container_extension);
  };

  const handlePlayFullSeries = () => {
    if (!seriesInfo || !seriesInfo.episodes) return;
    
    // Sort seasons numerically
    const seasons = Object.keys(seriesInfo.episodes).sort((a, b) => Number(a) - Number(b));
    if (seasons.length === 0) return;
    
    // Use selected season if it has episodes, otherwise resort to first season
    const targetSeason = (selectedSeason && seriesInfo.episodes[selectedSeason]?.length > 0)
      ? selectedSeason
      : seasons[0];
      
    const episodes = seriesInfo.episodes[targetSeason];
    if (episodes && episodes.length > 0) {
      const firstEp = episodes[0];
      if (targetSeason !== selectedSeason) {
        setSelectedSeason(targetSeason);
      }
      handleAction('web_play', selectedItem, firstEp.id, firstEp.container_extension);
    }
  };

  // Helper to determine if the bottom navigation should be hidden
  const shouldHideNav = !!(
    selectedItem || 
    selectedFreeMovie || 
    selectedFreeSeries || 
    selectedLiveEvent ||
    playingLiveEvent ||
    selectedPlatform ||
    showWebPlayer ||
    showLoginModal ||
    showAdminLogin ||
    showDownloadConfirm ||
    showProfileModal ||
    isMobileCategoriesOpen
  );
  const [activeAdminTab, setActiveAdminTab] = useState<'app' | 'free_movies' | 'free_series' | 'live_events' | 'analytics' | 'resellers' | 'requests'>('app');
  
  // Media Requests State
  const [mediaRequests, setMediaRequests] = useState<any[]>([]);
  const [showRequestModal, setShowRequestModal] = useState<boolean>(false);
  const [requestTab, setRequestTab] = useState<'new' | 'my'>('new');

  const [requestSearchQuery, setRequestSearchQuery] = useState<string>('');
  const [requestMediaType, setRequestMediaType] = useState<'all' | 'movie' | 'tv'>('all');
  const [requestTmdbResults, setRequestTmdbResults] = useState<TmdbTrendingItem[]>([]);
  const [isSearchingRequestTmdb, setIsSearchingRequestTmdb] = useState<boolean>(false);
  const [selectedRequestItem, setSelectedRequestItem] = useState<TmdbTrendingItem | null>(null);
  const [requestLocalMatches, setRequestLocalMatches] = useState<any[]>([]);
  const [requestCategoryNotice, setRequestCategoryNotice] = useState<{ message: string; suggestType: 'movie' | 'tv' } | null>(null);
  const [requestSubmitting, setRequestSubmitting] = useState<boolean>(false);
  const [requestSuccessMessage, setRequestSuccessMessage] = useState<string>('');
  
  // App Downloads State
  const [appDownloads, setAppDownloads] = useState<AppDownloadItem[]>([]);
  const [isDownloadAppsModalOpen, setIsDownloadAppsModalOpen] = useState<boolean>(false);

  // Analytics State Hooks
  const [userActivities, setUserActivities] = useState<any[]>([]);
  const [mediaStats, setMediaStats] = useState<any[]>([]);
  const [playbackLogs, setPlaybackLogs] = useState<any[]>([]);
  const [resellerVisits, setResellerVisits] = useState<any[]>([]);
  const [analyticsLoading, setAnalyticsLoading] = useState(false);
  const [analyticsSearchQuery, setAnalyticsSearchQuery] = useState('');
  const [analyticsCategoryFilter, setAnalyticsCategoryFilter] = useState<'all' | 'movie' | 'series' | 'live_event'>('all');
  const [analyticsSubTab, setAnalyticsSubTab] = useState<'users' | 'media'>('media');

  // Reseller Traffic Tracking
  const trackResellerVisit = async (reseller: any) => {
    if (!reseller || !reseller.id) return;
    if (typeof window === 'undefined') return;

    const todayStr = new Date().toISOString().split('T')[0];
    const visitSessionKey = `reseller_visit_${reseller.id}_${todayStr}`;
    if (sessionStorage.getItem(visitSessionKey)) {
      return; // Already recorded for this session today
    }

    try {
      sessionStorage.setItem(visitSessionKey, 'true');
      const visitDocRef = doc(db, 'reseller_visits', reseller.id);
      const snap = await getDoc(visitDocRef).catch(() => null);

      let totalVisits = 1;
      let todayVisits = 1;

      if (snap && snap.exists()) {
        const data = snap.data();
        totalVisits = (Number(data.totalVisits) || 0) + 1;
        if (data.todayDate === todayStr) {
          todayVisits = (Number(data.todayVisits) || 0) + 1;
        } else {
          todayVisits = 1; // Brand new day
        }
      }

      await setDoc(visitDocRef, {
        resellerId: reseller.id,
        subdomain: reseller.subdomain || '',
        brand_name: reseller.brand_name || 'Reseller Portal',
        totalVisits,
        todayVisits,
        todayDate: todayStr,
        lastVisit: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }, { merge: true });

      console.log(`[ResellerTraffic] Tracked visit for ${reseller.brand_name} (${reseller.subdomain}) - Today: ${todayVisits}, Total: ${totalVisits}`);
    } catch (e) {
      console.warn("[ResellerTraffic] Failed to track visit:", e);
    }
  };

  // Analytics Tracking Functions
  const trackUserActivity = async (username: string) => {
    if (!username) return;
    const lowerUsername = username.toLowerCase();
    console.log("[Analytics] Tracking user activity for:", lowerUsername);
    try {
      const userDocRef = doc(db, 'user_activity', lowerUsername);
      const docSnap = await getDoc(userDocRef).catch((e) => {
        console.warn("[Analytics] Offline cache fallback for user activity:", e);
        return null;
      });
      
      let loginCount = 1;
      let firstActive = new Date().toISOString();
      
      if (docSnap && docSnap.exists()) {
        const data = docSnap.data();
        loginCount = (data.loginCount || 0) + 1;
        firstActive = data.firstActive || firstActive;
      }
      
      await setDoc(userDocRef, {
        username: lowerUsername,
        lastLogin: new Date().toISOString(),
        loginCount,
        firstActive,
        updatedAt: new Date().toISOString()
      }, { merge: true });
      console.log("[Analytics] Successfully saved login activity for:", lowerUsername);
    } catch (error) {
      console.error("Analytics Error (trackUserActivity):", error);
    }
  };

  const trackMediaPlayback = async (
    item: any, 
    category: 'movie' | 'series' | 'live_event', 
    channelName?: string
  ) => {
    if (!item) return;
    
    const username = (creds && creds.username) ? creds.username.toLowerCase() : 'anonymous';
    const itemId = String(item.id || item.stream_id || item.series_id || item.channelId || 'unknown_item');
    let itemName = item.name || item.title || 'Unknown Title';
    
    if (category === 'live_event' && channelName) {
      itemName = `${itemName} (${channelName})`;
    } else if (category === 'series' && channelName) {
      itemName = `${itemName} (${channelName})`;
    }
    
    const statId = `${category}_${itemId}`;
    console.log("[Analytics] Recording playback for:", itemName, "under ID:", statId, "by user:", username);
    
    try {
      // 1. Log Click
      await addDoc(collection(db, 'playback_logs'), {
        username,
        itemId,
        itemName,
        category,
        channelName: channelName || null,
        timestamp: new Date().toISOString()
      }).catch(err => console.error("[Analytics] Error logging click to playback_logs:", err));

      // 2. Increment stats
      const statsDocRef = doc(db, 'playback_stats', statId);
      const docSnap = await getDoc(statsDocRef).catch((e) => {
        console.warn("[Analytics] Offline cache/read fallback for stats:", e);
        return null;
      });
      
      let totalPlays = 1;
      let usersMap: Record<string, boolean> = {};
      
      if (docSnap && docSnap.exists()) {
        const data = docSnap.data();
        totalPlays = (data.totalPlays || 0) + 1;
        usersMap = data.users || {};
      }
      
      usersMap[username] = true;
      
      await setDoc(statsDocRef, {
        itemId,
        itemName,
        category,
        totalPlays,
        users: usersMap,
        lastPlayed: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      }, { merge: true });
      console.log("[Analytics] Successfully saved statistics increment for:", itemName);
    } catch (error) {
      console.error("Analytics Error (trackMediaPlayback):", error);
    }
  };

  // Real-time Firestore Sync for Analytics data
  useEffect(() => {
    if (!isAdminLoggedIn) return;
    
    setAnalyticsLoading(true);
    // 1. User activities query
    const userActQuery = query(collection(db, 'user_activity'), orderBy('lastLogin', 'desc'));
    const unsubscribeUsers = onSnapshot(userActQuery, (snapshot) => {
      const list = snapshot.docs.map(doc => doc.data());
      setUserActivities(list);
    }, (err) => {
      console.error("Error loading user activities", err);
    });

    // 2. Playback/media stats query
    const statsQuery = query(collection(db, 'playback_stats'), orderBy('totalPlays', 'desc'));
    const unsubscribeStats = onSnapshot(statsQuery, (snapshot) => {
      const list = snapshot.docs.map(doc => doc.data());
      setMediaStats(list);
      setAnalyticsLoading(false);
    }, (err) => {
      console.error("Error loading playback stats", err);
      setAnalyticsLoading(false);
    });

    // 3. Playback logs query (recent 150 items)
    const logsQuery = query(collection(db, 'playback_logs'), orderBy('timestamp', 'desc'), limit(150));
    const unsubscribeLogs = onSnapshot(logsQuery, (snapshot) => {
      const list = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setPlaybackLogs(list);
    }, (err) => {
      console.error("Error loading playback logs", err);
    });

    // 4. Reseller visits query
    const visitsQuery = collection(db, 'reseller_visits');
    const unsubscribeVisits = onSnapshot(visitsQuery, (snapshot) => {
      const list = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setResellerVisits(list);
    }, (err) => {
      console.error("Error loading reseller visits", err);
    });

    return () => {
      if (unsubscribeUsers) unsubscribeUsers();
      if (unsubscribeStats) unsubscribeStats();
      if (unsubscribeLogs) unsubscribeLogs();
      if (unsubscribeVisits) unsubscribeVisits();
    };
  }, [isAdminLoggedIn]);
  const [currentUser, setCurrentUser] = useState<any>(null);
  const [showIntro, setShowIntro] = useState(() => {
    return localStorage.getItem('has_seen_intro') !== 'true';
  });
  const [introProgress, setIntroProgress] = useState(0);
  const [visibleCount, setVisibleCount] = useState(40);
  const loadMoreRef = React.useRef<HTMLDivElement>(null);

  // Firebase Auth Listener
  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setCurrentUser(user);
    });
    return () => unsubscribe();
  }, []);

  // Firestore Connection Test
  useEffect(() => {
    const testConnection = async () => {
      try {
        await getDoc(doc(db, 'settings', 'app'));
        console.log("Firestore Connection Test: Success");
      } catch (error) {
        if (error instanceof Error && error.message.includes('the client is offline')) {
          console.warn("Firestore Connection Test: Using offline local cache");
        } else {
          console.warn("Firestore Connection Test: Cache-enabled or offline mode", error);
        }
      }
    };
    testConnection();
  }, []);

  // Real-time Firestore Sync for App Settings
  useEffect(() => {
    const appDocRef = doc(db, 'settings', 'app');
    const unsubscribe = onSnapshot(appDocRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        const updated = {
          free_movies_enabled: data.free_movies_enabled ?? true,
          free_series_enabled: data.free_series_enabled ?? true,
          live_events_enabled: data.live_events_enabled ?? true,
          anti_popup_enabled: data.anti_popup_enabled ?? true,
          free_movies_title: data.free_movies_title || 'FREE CINEMA',
          free_series_title: (data.free_series_title && data.free_series_title !== 'FREE BINGE') ? data.free_series_title : 'WEB SERIES',
          live_events_title: data.live_events_title || 'LIVE EVENTS',
          default_server_url: data.default_server_url || '',
          default_download_url: data.default_download_url || '',
          default_app_download_url: data.default_app_download_url || '',
          default_proxy_url: data.default_proxy_url || 'https://lb3.hdsj.store:2053/?url=',
          whatsapp_group_link: data.whatsapp_group_link !== undefined ? data.whatsapp_group_link : 'https://chat.whatsapp.com/I1UPXfxwMDR6XhG1DNg2lE',
          whatsapp_channel_link: data.whatsapp_channel_link !== undefined ? data.whatsapp_channel_link : 'https://whatsapp.com/channel/0029Vb31L8R1CYoUoJAC8A28'
        };
        setAppSettings(updated);
        setNewAppSettings(updated);
        if (typeof window !== 'undefined') {
          (window as any).appSettingsDefaultServerUrl = updated.default_server_url || '';
          (window as any).appSettingsDefaultProxyUrl = updated.default_proxy_url || 'https://lb3.hdsj.store:2053/?url=';
        }
      }
    }, (error) => {
      console.error("Firestore Error (App Settings):", error);
    });

    return () => unsubscribe();
  }, []);

  // Real-time Dynamic Server & Proxy Auto-Sync for Logged-In Users
  // When an admin updates server URL or video proxy URL, this effect immediately updates
  // credentials, serverInfo, and window properties so current active users get the changes instantly.
  useEffect(() => {
    const liveServer = (activeReseller?.server_url && activeReseller.server_url.trim() !== '' && activeReseller.server_url !== 'N/A' && !isSelfAppHost(activeReseller.server_url))
      ? activeReseller.server_url.trim()
      : (appSettings.default_server_url && appSettings.default_server_url.trim() !== '' && appSettings.default_server_url !== 'N/A' && !isSelfAppHost(appSettings.default_server_url)
          ? appSettings.default_server_url.trim()
          : 'https://4kott.online');

    let cleanLiveServer = liveServer;
    if (!cleanLiveServer.startsWith('http://') && !cleanLiveServer.startsWith('https://')) {
      cleanLiveServer = `https://${cleanLiveServer}`;
    }
    cleanLiveServer = cleanLiveServer.replace(/\/$/, '').replace(/:8443(?=[\/?#]|$)/g, '');

    const currentProxy = getActiveVideoProxy();

    if (typeof window !== 'undefined') {
      (window as any).activeServerUrl = cleanLiveServer;
      (window as any).appSettingsDefaultServerUrl = appSettings.default_server_url || '';
      (window as any).activeVideoProxyUrl = currentProxy;
    }

    if (creds && creds.host && creds.host !== cleanLiveServer) {
      console.log(`[Auto-Sync] Live Server URL updated: ${cleanLiveServer} (was ${creds.host}). Syncing active session...`);
      const updatedCreds = {
        ...creds,
        host: cleanLiveServer
      };
      setCreds(updatedCreds);
      try {
        localStorage.setItem('iptv_creds', JSON.stringify(updatedCreds));
      } catch (e) {}

      setServerInfo((prev: any) => {
        const rawDomain = cleanLiveServer.replace(/^https?:\/\//, '');
        const updated = prev ? { ...prev, url: rawDomain } : { url: rawDomain, https_port: '' };
        try {
          localStorage.setItem('iptv_server_info', JSON.stringify(updated));
        } catch (e) {}
        return updated;
      });

      // Clear any previous 404 or connection error
      setError(null);
    }
  }, [activeReseller?.server_url, appSettings.default_server_url, appSettings.default_proxy_url, activeReseller?.proxy_url, getActiveVideoProxy]);

  // Real-time Firestore Sync for Free Movies
  useEffect(() => {
    const freeMoviesRef = collection(db, 'free_movies');
    const q = query(freeMoviesRef, orderBy('createdAt', 'desc'));
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const movies = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setFreeMovies(movies);
      setIsMoviesLoading(false);
    }, (error) => {
      console.error("Firestore Error (Free Movies):", error);
      setIsMoviesLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Real-time Firestore Sync for Free Web Series
  useEffect(() => {
    const freeSeriesRef = collection(db, 'free_series');
    const q = query(freeSeriesRef, orderBy('createdAt', 'desc'));
    
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const series = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setFreeSeries(series);
      setIsSeriesLoading(false);
    }, (error) => {
      console.error("Firestore Error (Free Series):", error);
      setIsSeriesLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Real-time Firestore Sync for Live Events
  useEffect(() => {
    const liveEventsRef = collection(db, 'live_events');
    const q = query(liveEventsRef, orderBy('createdAt', 'desc'));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const dbEvents = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setLiveEvents(dbEvents);
      setIsLiveEventsLoading(false);
    }, (error) => {
      console.error("Firestore Error (Live Events):", error);
      setIsLiveEventsLoading(false);
    });

    return () => unsubscribe();
  }, []);

  // Real-time Firestore Sync for Media Requests
  useEffect(() => {
    const mediaRequestsRef = collection(db, 'media_requests');
    const q = query(mediaRequestsRef, orderBy('createdAt', 'desc'));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
      setMediaRequests(docs);
    }, (error) => {
      console.error("Firestore Error (Media Requests):", error);
    });

    return () => unsubscribe();
  }, []);

  // Real-time Firestore Sync for App Downloads
  useEffect(() => {
    const appsRef = collection(db, 'app_downloads');
    const unsubscribe = onSnapshot(appsRef, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })) as AppDownloadItem[];
      setAppDownloads(docs);
    }, (error) => {
      console.error("Firestore Error (App Downloads):", error);
    });

    return () => unsubscribe();
  }, []);

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanPassword = (adminPassword || '').trim();
    if (cleanPassword === 'sajid122') {
      setIsAdminLoggedIn(true);
      setLoggedInReseller(null);
      setShowResellerModal(false);
      if (typeof window !== 'undefined') {
        localStorage.removeItem('logged_in_reseller');
      }
      setShowAdminLogin(false);
      setAdminPassword('');
    } else {
      // Find matching reseller by password
      const matchedReseller = resellers.find(r => r.password && r.password.trim() !== '' && r.password.trim() === cleanPassword);
      if (matchedReseller) {
        setLoggedInReseller(matchedReseller);
        setShowResellerModal(true);
        setIsAdminLoggedIn(false);
        if (typeof window !== 'undefined') {
          localStorage.setItem('logged_in_reseller', JSON.stringify(matchedReseller));
        }
        setShowAdminLogin(false);
        setAdminPassword('');
      } else {
        alert('Invalid password');
      }
    }
  };

  const handleUpdateUrl = async () => {
    try {
      if (activeAdminTab === 'app') {
        const docRef = doc(db, 'settings', 'app');
        await setDoc(docRef, { ...newAppSettings, updatedAt: new Date().toISOString() });
        alert("App Settings Updated Globally!");
        return;
      }
    } catch (err: any) {
      console.error("Update failed", err);
      alert(`Failed to update. Error: ${err.message}`);
    }
  };

  // Fetch series or movie info when a series or movie is selected
  useEffect(() => {
    if (selectedItem) {
      if ('series_id' in selectedItem || (selectedItem as any).stream_type === 'series') {
        const seriesId = String((selectedItem as any).series_id || (selectedItem as any).stream_id || '');
        const fetchInfo = async () => {
          setLoadingInfo(true);
          try {
            const info = seriesId ? await xtreamApi.getSeriesInfo(creds, seriesId) : null;
            if (info && (info.episodes || info.seasons || info.info)) {
              setSeriesInfo(info);
              const epKeys = info.episodes && typeof info.episodes === 'object' ? Object.keys(info.episodes) : [];
              const matchingSeason = info.seasons?.find((s: any) => epKeys.includes(String(s.season_number)));
              if (matchingSeason) {
                setSelectedSeason(String(matchingSeason.season_number));
              } else if (epKeys.length > 0) {
                setSelectedSeason(epKeys[0]);
              } else if (info.seasons && info.seasons.length > 0) {
                setSelectedSeason(String(info.seasons[0].season_number));
              }
            } else {
              setSeriesInfo(null);
            }
          } catch (err) {
            console.warn("Could not fetch series info from provider, using fallback:", err);
            setSeriesInfo(null);
          } finally {
            setLoadingInfo(false);
          }
        };
        fetchInfo();
        setMovieInfo(null);
      } else if ('stream_id' in selectedItem && (selectedItem as any).stream_type !== 'live') {
        const fetchInfo = async () => {
          setLoadingInfo(true);
          try {
            const info = await xtreamApi.getMovieInfo(creds, (selectedItem as any).stream_id);
            if (info && (info.info || info.movie_data)) {
              setMovieInfo(info);
            } else {
              setMovieInfo({
                info: {
                  name: (selectedItem as any).name,
                  plot: (selectedItem as any).plot || '',
                  cast: (selectedItem as any).cast || '',
                  genre: (selectedItem as any).genre || '',
                  rating: (selectedItem as any).rating || '',
                }
              });
            }
          } catch (err) {
            console.warn("Could not fetch movie info from provider, using fallback:", err);
            setMovieInfo({
              info: {
                name: (selectedItem as any).name,
                plot: (selectedItem as any).plot || '',
                cast: (selectedItem as any).cast || '',
                genre: (selectedItem as any).genre || '',
                rating: (selectedItem as any).rating || '',
              }
            });
          } finally {
            setLoadingInfo(false);
          }
        };
        fetchInfo();
        setSeriesInfo(null);
        setSelectedSeason(null);
      } else {
        setSeriesInfo(null);
        setMovieInfo(null);
        setSelectedSeason(null);
      }
    } else {
      setSeriesInfo(null);
      setMovieInfo(null);
      setSelectedSeason(null);
    }
  }, [selectedItem, creds]);

  // Fetch TMDB metadata on selectedItem, selectedFreeMovie, or selectedFreeSeries change
  useEffect(() => {
    const activeItem = selectedItem || selectedFreeMovie || selectedFreeSeries;
    if (activeItem) {
      const isSeries = !!selectedFreeSeries || (selectedItem && 'series_id' in selectedItem);
      const isLive = selectedItem && 'stream_type' in selectedItem && (selectedItem as any).stream_type === 'live';
      
      if (isLive) {
        setTmdbDetails(null);
        return;
      }

      // Check synchronous cache first to avoid state layout flicker
      let preFetchedDetails = null;
      if (activeItem && 'tmdb_id' in activeItem && activeItem.tmdb_id) {
        preFetchedDetails = getStoredTmdbDetailsById(activeItem.tmdb_id, isSeries);
      } else {
        preFetchedDetails = getStoredTmdbDetails(activeItem.name, isSeries);
      }

      if (preFetchedDetails) {
        setTmdbDetails(preFetchedDetails);
        setLoadingTmdb(false);
        return;
      }

      const fetchTmdb = async () => {
        setLoadingTmdb(true);
        try {
          let details = null;
          if (activeItem && 'tmdb_id' in activeItem && activeItem.tmdb_id) {
            details = await fetchTmdbDetailsById(activeItem.tmdb_id, isSeries);
          } else {
            details = await fetchTmdbDetails(activeItem.name, isSeries);
          }
          setTmdbDetails(details);
        } catch (err) {
          console.error("Failed to fetch TMDB details:", err);
          setTmdbDetails(null);
        } finally {
          setLoadingTmdb(false);
        }
      };
      fetchTmdb();
    } else {
      setTmdbDetails(null);
      setTmdbEpisodesMap({});
    }
  }, [selectedItem, selectedFreeMovie, selectedFreeSeries]);

  // Synchronize TMDB episode titles for Web Series & Free Series
  useEffect(() => {
    const activeItem = selectedItem || selectedFreeSeries;
    const isSeries = !!selectedFreeSeries || (selectedItem && 'series_id' in selectedItem);
    
    if (isSeries && tmdbDetails?.id) {
      const tvId = tmdbDetails.id;
      
      // If tmdbDetails has known seasons, use them to restrict requests to only existing TMDB seasons!
      const validTmdbSeasons: number[] = [];
      if (tmdbDetails.seasons && Array.isArray(tmdbDetails.seasons)) {
        for (const s of tmdbDetails.seasons) {
          const num = typeof s.season_number === 'number' ? s.season_number : parseInt(s.season_number, 10);
          if (!isNaN(num)) validTmdbSeasons.push(num);
        }
      }

      // Determine all season numbers candidate list
      const seasonsToFetch: (string | number)[] = [];
      if (selectedSeason) seasonsToFetch.push(selectedSeason);
      if (selectedFreeSeason) seasonsToFetch.push(selectedFreeSeason);
      if (seriesInfo?.episodes) {
        seasonsToFetch.push(...Object.keys(seriesInfo.episodes));
      }
      if (freeSeriesEpisodesMap) {
        seasonsToFetch.push(...Object.keys(freeSeriesEpisodesMap));
      }
      if (validTmdbSeasons.length > 0) {
        seasonsToFetch.push(...validTmdbSeasons);
      }
      if (seasonsToFetch.length === 0) seasonsToFetch.push(1);

      const uniqueSeasonNums = Array.from(new Set(
        seasonsToFetch
          .map(s => parseInt(String(s).replace(/\D/g, ''), 10))
          .filter((n): n is number => !isNaN(n) && (validTmdbSeasons.length === 0 || validTmdbSeasons.includes(n)))
      ));

      // Synchronously populate from local storage first to prevent UI pop-in
      const initialMap: Record<string, Record<number, any>> = {};
      for (const sNum of uniqueSeasonNums) {
        const sStr = String(sNum);
        const cached = getStoredTmdbSeasonEpisodes(tvId, sStr);
        if (cached && Object.keys(cached).length > 0) {
          initialMap[sStr] = cached;
          if (sNum < 10) initialMap[`0${sNum}`] = cached;
        }
      }
      if (Object.keys(initialMap).length > 0) {
        setTmdbEpisodesMap(prev => ({ ...prev, ...initialMap }));
      }

      // Asynchronously fetch fresh season episode data from TMDB
      if (uniqueSeasonNums.length > 0) {
        fetchTmdbAllSeasonsEpisodes(tvId, uniqueSeasonNums, validTmdbSeasons.length > 0 ? validTmdbSeasons : undefined)
          .then((resMap) => {
            if (resMap && Object.keys(resMap).length > 0) {
              setTmdbEpisodesMap(prev => ({ ...prev, ...resMap }));
            }
          })
          .catch((err) => {
            console.warn('Error synchronizing TMDB season episodes:', err);
          });
      }
    }
  }, [selectedItem, selectedFreeSeries, tmdbDetails, selectedSeason, selectedFreeSeason, seriesInfo, freeSeriesEpisodesMap]);

  // Listen for Escape key to close the trailer overlay player
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setPlayingTrailerUrl(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // Synchronize favorites from Firestore
  useEffect(() => {
    if (!isLoggedIn || !creds || !creds.username) {
      setFavorites([]);
      return;
    }

    const favoritesRef = collection(db, 'favorites');
    const q = query(favoritesRef, where('username', '==', creds.username.toLowerCase()));

    const unsubscribe = onSnapshot(q, (snapshot) => {
      const docs = snapshot.docs.map(doc => ({
        id: doc.id,
        ...doc.data()
      }));
      setFavorites(docs);
    }, (error) => {
      console.error("Error subscribing to favorites:", error);
    });

    return () => unsubscribe();
  }, [isLoggedIn, creds]);

  // Synchronize user profile from Firestore
  useEffect(() => {
    if (!isLoggedIn || !creds || !creds.username) {
      setProfileData({ avatarId: 'cinephile', customAvatar: null });
      return;
    }

    const profileRef = doc(db, 'user_profiles', creds.username.toLowerCase());
    const unsubscribe = onSnapshot(profileRef, (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setProfileData({
          avatarId: data.avatarId || 'cinephile',
          customAvatar: data.customAvatar || null,
          username: data.username || creds.username
        });
      } else {
        setProfileData({ avatarId: 'cinephile', customAvatar: null });
      }
    }, (error) => {
      console.error("Error subscribing to profile details:", error);
    });

    return () => unsubscribe();
  }, [isLoggedIn, creds]);

  const updateProfile = async (avatarId: string, customAvatar: string | null) => {
    if (!isLoggedIn || !creds || !creds.username) return;
    try {
      const docRef = doc(db, 'user_profiles', creds.username.toLowerCase());
      await setDoc(docRef, {
        username: creds.username.toLowerCase(),
        avatarId,
        customAvatar,
        updatedAt: new Date().toISOString()
      }, { merge: true });
    } catch (e) {
      console.error("Failed to update profile:", e);
    }
  };

  const handleCustomAvatarUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 800 * 1024) { // limit to ~800KB for firestore document safety
      alert("Image is too large. Please select an image smaller than 800 KB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = async (uploadEvent) => {
      const base64 = uploadEvent.target?.result as string;
      if (base64) {
        await updateProfile('custom', base64);
      }
    };
    reader.onerror = (error) => {
      console.error("Error reading file:", error);
    };
    reader.readAsDataURL(file);
  };

  const [error, setError] = useState<string | null>(null);
  const isInitialMount = React.useRef(true);

  // Rule 2 & 5: Lazy Loading for UI on Initial Load
  // Only call API for Categories + Top 100 'Recently Added' Items with posters & metadata
  // Homepage renders instantly!
  useEffect(() => {
    const wasInitial = isInitialMount.current;
    const credsPrefix = `${creds?.host || ''}|${creds?.username || ''}`;
    const initData = async () => {
      setLoadingHome(true);
      setError(null);
      setIntroProgress(10);

      try {
        // Fast-Path: Instant hydration from IndexedDB cache if available
        let cachedCategories: any = null;
        let cachedRecent: any = null;
        try {
          cachedCategories = await playlistStorage.getStoredCategories();
          cachedRecent = await playlistStorage.getStoredRecentlyAdded();
          const cachedLib = await playlistStorage.getFullLibrary();

          // Immediately hydrate real library counts & search index from IndexedDB
          if (cachedLib) {
            if (cachedLib.totalMovies > 0) setTotalMovieCount(cachedLib.totalMovies);
            if (cachedLib.totalSeries > 0) setTotalSeriesCount(cachedLib.totalSeries);
            if (cachedLib.movies?.length > 0) setFullLibraryMovies(cachedLib.movies);
            if (cachedLib.series?.length > 0) setFullLibrarySeries(cachedLib.series);

            const mCounts: Record<string, number> = {};
            cachedLib.movies.forEach(m => {
              const cId = String(m.category_id || '0');
              mCounts[cId] = (mCounts[cId] || 0) + 1;
            });
            setCategoryMovieCounts(mCounts);

            const sCounts: Record<string, number> = {};
            cachedLib.series.forEach(s => {
              const cId = String(s.category_id || '0');
              sCounts[cId] = (sCounts[cId] || 0) + 1;
            });
            setCategorySeriesCounts(sCounts);
          }

          if (cachedCategories && (cachedCategories.movieCategories?.length || cachedCategories.seriesCategories?.length)) {
            if (cachedCategories.movieCategories?.length) setMovieCategories(cachedCategories.movieCategories);
            if (cachedCategories.seriesCategories?.length) setSeriesCategories(cachedCategories.seriesCategories);
            if (cachedCategories.liveCategories?.length) setLiveCategories(cachedCategories.liveCategories);
          }

          if (wasInitial && cachedRecent && (cachedRecent.movies?.length || cachedRecent.series?.length)) {
            if (cachedRecent.movies?.length) {
              setMovieItems(cachedRecent.movies);
              loadedMovieCategoryRef.current = `${credsPrefix}|0`;
              setMovieCatHasMore(true);
            }
            if (cachedRecent.series?.length) {
              setSeriesItems(cachedRecent.series);
              loadedSeriesCategoryRef.current = `${credsPrefix}|0`;
              setSeriesCatHasMore(true);
            }
            const homePopular = {
              popularMovies: (cachedRecent.movies || []).slice(0, 30),
              popularSeries: (cachedRecent.series || []).slice(0, 30)
            };
            setHomeData(homePopular);
            setIntroProgress(85);
            setTimeout(() => {
              setIntroProgress(100);
              setLoadingHome(false);
            }, 300);
          }
        } catch (cErr) {
          console.warn("[Init] Cache hydration notice:", cErr);
        }

        // 1. Verify credentials
        try {
          const loginRes = await xtreamApi.login(creds);
          if (loginRes) {
            if (loginRes.user_info) setUserInfo(loginRes.user_info);
            if (loginRes.server_info) {
              setServerInfo(loginRes.server_info);
              localStorage.setItem('iptv_server_info', JSON.stringify(loginRes.server_info));
            }
            if (creds && creds.username) {
              const sessionKey = `tracked_session_${creds.username.toLowerCase()}`;
              if (!sessionStorage.getItem(sessionKey)) {
                trackUserActivity(creds.username);
                sessionStorage.setItem(sessionKey, 'true');
              }
            }
          }
          if (!cachedRecent) setIntroProgress(30);
        } catch (loginErr) {
          console.warn("Login verification notice:", loginErr);
        }

        // 2. Fetch Categories Only
        const [mCats, sCats, lCats] = await Promise.all([
          xtreamApi.getMovieCategories(creds),
          xtreamApi.getSeriesCategories(creds),
          xtreamApi.getLiveCategories(creds)
        ]).catch(err => {
          console.warn("Notice fetching categories:", err);
          return [[], [], []];
        });

        const fullMCats = [{ category_id: '0', category_name: 'All Movies', parent_id: 0 }, ...(mCats || [])];
        const fullSCats = [{ category_id: '0', category_name: 'All Series', parent_id: 0 }, ...(sCats || [])];
        const fullLCats = [{ category_id: '0', category_name: 'All Channels', parent_id: 0 }, ...(lCats || [])];

        setMovieCategories(fullMCats);
        setSeriesCategories(fullSCats);
        setLiveCategories(fullLCats);
        playlistStorage.saveStoredCategories({
          movieCategories: fullMCats,
          seriesCategories: fullSCats,
          liveCategories: fullLCats
        }).catch(() => {});
        if (!cachedRecent) setIntroProgress(60);

        // 3. Lazy Load Top 100 'Recently Added' Items (with posters & metadata) from HF Disk Cache
        setLoadingMovies(true);
        setLoadingSeries(true);
        const [topMovies, topSeries] = await Promise.all([
          xtreamApi.getRecentlyAdded(creds, 'movies', 100),
          xtreamApi.getRecentlyAdded(creds, 'series', 100)
        ]).catch(err => {
          console.warn("Notice fetching recently added items:", err);
          return [[], []];
        });
        setLoadingMovies(false);
        setLoadingSeries(false);

        if (Array.isArray(topMovies) && topMovies.length > 0 && selectedMovieCategory === '0') {
          setMovieItems(topMovies);
          loadedMovieCategoryRef.current = `${credsPrefix}|0`;
          setMovieCatHasMore(true);
        }
        if (Array.isArray(topSeries) && topSeries.length > 0 && selectedSeriesCategory === '0') {
          setSeriesItems(topSeries);
          loadedSeriesCategoryRef.current = `${credsPrefix}|0`;
          setSeriesCatHasMore(true);
        }

        // 4. Render Homepage Instantly with Top 100 items
        if (topMovies.length > 0 || topSeries.length > 0) {
          const homePopular = {
            popularMovies: topMovies.slice(0, 30),
            popularSeries: topSeries.slice(0, 30)
          };
          setHomeData(homePopular);
          localStorage.setItem('iptv_home_cache', JSON.stringify(homePopular));
          playlistStorage.saveStoredRecentlyAdded({
            movies: topMovies,
            series: topSeries
          }).catch(() => {});
        }

        setIntroProgress(100);
      } catch (err: any) {
        console.warn("Notice during initialization:", err?.message || err);
        setError(err.message || "Failed to connect to IPTV server.");
        setIntroProgress(100);
      } finally {
        setLoadingHome(false);
      }
    };

    initData();
    isInitialMount.current = false;
  }, [creds]);

  // Rule 1 & 2: Full Library Sync (For Search & Real Counts)
  // Fetches the COMPLETE list of VODs and Series using action=get_vod_streams & action=get_series
  // Strips all posters & heavy metadata, keeps ONLY {stream_id, name, category_id, added}
  // Stores lightweight JSON array to IndexedDB and exposes the TRUE quantities (e.g. 15,432)
  useEffect(() => {
    let isCancelled = false;
    const syncLibraryData = async () => {
      if (!creds?.username || !creds?.password) return;
      setIsSyncingLibrary(true);
      try {
        const result = await xtreamApi.syncLibrary(creds);
        if (isCancelled) return;

        if (result && (result.totalMovies > 0 || result.totalSeries > 0)) {
          setTotalMovieCount(result.totalMovies);
          setTotalSeriesCount(result.totalSeries);
          setFullLibraryMovies(result.movies);
          setFullLibrarySeries(result.series);
          setGlobalSearchIndex([...result.movies, ...result.series]);

          const mCounts: Record<string, number> = {};
          result.movies.forEach(m => {
            const cId = String(m.category_id || '0');
            mCounts[cId] = (mCounts[cId] || 0) + 1;
          });
          setCategoryMovieCounts(mCounts);

          const sCounts: Record<string, number> = {};
          result.series.forEach(s => {
            const cId = String(s.category_id || '0');
            sCounts[cId] = (sCounts[cId] || 0) + 1;
          });
          setCategorySeriesCounts(sCounts);

          await playlistStorage.saveFullLibrary(result.movies, result.series);
          console.log(`[Library-Sync] ✅ Successfully synced full library: ${result.totalMovies} movies, ${result.totalSeries} series.`);
        }
      } catch (err: any) {
        console.warn("[Library-Sync] Background sync notice:", err.message);
      } finally {
        if (!isCancelled) setIsSyncingLibrary(false);
      }
    };

    const timer = setTimeout(syncLibraryData, 800);
    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [creds]);

  const handleRetryConnection = async () => {
    setError(null);
    try {
      const appSnap = await getDoc(doc(db, 'settings', 'app'));
      if (appSnap.exists()) {
        const data = appSnap.data();
        if (data.default_server_url) {
          const fresh = data.default_server_url.trim();
          let clean = fresh.startsWith('http') ? fresh : `https://${fresh}`;
          clean = clean.replace(/\/$/, '').replace(/:8443(?=[\/?#]|$)/g, '');
          if (typeof window !== 'undefined') {
            (window as any).activeServerUrl = clean;
            (window as any).appSettingsDefaultServerUrl = clean;
          }
          if (creds && creds.host !== clean && !activeReseller?.server_url) {
            const updated = { ...creds, host: clean };
            setCreds(updated);
            try { localStorage.setItem('iptv_creds', JSON.stringify(updated)); } catch (e) {}
            return;
          }
        }
      }
    } catch (e) {
      console.warn("Direct settings fetch on retry:", e);
    }
    // Re-trigger initData with current credentials
    setCreds(prev => ({ ...prev }));
  };

  // Fetch Trending Movies & TV Series from TMDB
  useEffect(() => {
    const loadTrendingContent = async () => {
      setLoadingTrending(true);
      try {
        const [movies, series] = await Promise.all([
          fetchTrendingMovies(selectedTrendingRegion),
          fetchTrendingSeries(selectedTrendingRegion)
        ]);
        setTrendingMovies(movies);
        setTrendingSeries(series);
      } catch (err) {
        console.error("Failed to load TMDB trending content", err);
      } finally {
        setLoadingTrending(false);
      }
    };
    loadTrendingContent();
  }, [selectedTrendingRegion]);

  // Fetch Movie items when category or tab changes (lightweight paginated slice from HF disk cache)
  useEffect(() => {
    if (selectedMovieCategory === 'favorites') return;
    const targetKey = `${creds?.host || ''}|${creds?.username || ''}|${selectedMovieCategory}`;
    if (loadedMovieCategoryRef.current === targetKey && movieItems.length > 0) return;

    let isMounted = true;
    const fetchMovies = async () => {
      const isCategoryChange = loadedMovieCategoryRef.current !== targetKey;
      if (isCategoryChange || movieItems.length === 0) {
        setLoadingMovies(true);
      }
      setError(null);
      try {
        const page = await xtreamApi.getCatalogPage(creds, 'movies', selectedMovieCategory, 0, 80);
        if (!isMounted) return;
        if (Array.isArray(page.items) && page.items.length > 0) {
          setMovieItems(page.items);
          setMovieCatHasMore(!!page.hasMore);
          loadedMovieCategoryRef.current = targetKey;
        } else if (page.fromDiskCache && page.total === 0) {
          setMovieItems([]);
          setMovieCatHasMore(false);
          loadedMovieCategoryRef.current = targetKey;
        }
      } catch (err: any) {
        console.warn("Notice: could not fetch movies for category:", err?.message || err);
      } finally {
        if (isMounted) setLoadingMovies(false);
      }
    };
    fetchMovies();
    return () => { isMounted = false; };
  }, [creds, selectedMovieCategory, activeTab]);

  // Fetch Series items when category or tab changes (lightweight paginated slice from HF disk cache)
  useEffect(() => {
    if (selectedSeriesCategory === 'favorites') return;
    const targetKey = `${creds?.host || ''}|${creds?.username || ''}|${selectedSeriesCategory}`;
    if (loadedSeriesCategoryRef.current === targetKey && seriesItems.length > 0) return;

    let isMounted = true;
    const fetchSeries = async () => {
      const isCategoryChange = loadedSeriesCategoryRef.current !== targetKey;
      if (isCategoryChange || seriesItems.length === 0) {
        setLoadingSeries(true);
      }
      setError(null);
      try {
        const page = await xtreamApi.getCatalogPage(creds, 'series', selectedSeriesCategory, 0, 80);
        if (!isMounted) return;
        if (Array.isArray(page.items) && page.items.length > 0) {
          setSeriesItems(page.items);
          setSeriesCatHasMore(!!page.hasMore);
          loadedSeriesCategoryRef.current = targetKey;
        } else if (page.fromDiskCache && page.total === 0) {
          setSeriesItems([]);
          setSeriesCatHasMore(false);
          loadedSeriesCategoryRef.current = targetKey;
        }
      } catch (err: any) {
        console.warn("Notice: could not fetch series for category:", err?.message || err);
      } finally {
        if (isMounted) setLoadingSeries(false);
      }
    };
    fetchSeries();
    return () => { isMounted = false; };
  }, [creds, selectedSeriesCategory, activeTab]);

  // Fetch Live TV items when category changes or when live tab is active and items are empty
  useEffect(() => {
    if (selectedLiveCategory === 'favorites') return;
    // Only fetch if tab is live OR if it's category change
    if (activeTab !== 'live' && selectedLiveCategory === '0' && allLiveChannels.length === 0) return;

    if (selectedLiveCategory === '0' && allLiveChannels.length > 0) {
      setLiveItems(allLiveChannels);
      setTotalLiveCount(allLiveChannels.length);
      return;
    }

    if (selectedLiveCategory !== '0' && allLiveChannels.length > 0) {
      const matching = allLiveChannels.filter((c: any) => String(c.category_id) === String(selectedLiveCategory));
      if (matching.length > 0) {
        setLiveItems(matching);
        return;
      }
    }

    const fetchLive = async () => {
      setLoadingLive(true);
      setError(null);
      try {
        const data = await xtreamApi.getLiveStreams(creds, selectedLiveCategory);
        setLiveItems(data);
        if (selectedLiveCategory === '0') {
          setAllLiveChannels(data);
          setTotalLiveCount(data.length);
        }
      } catch (err: any) {
        console.warn("Notice: could not fetch live streams", err?.message || err);
      } finally {
        setLoadingLive(false);
      }
    };
    fetchLive();
  }, [creds, selectedLiveCategory, activeTab, allLiveChannels.length]);

  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [toastType, setToastType] = useState<'success' | 'info' | 'error'>('info');

  const showToast = (msg: string, type: 'success' | 'info' | 'error' = 'info') => {
    setToastMessage(msg);
    setToastType(type);
    setTimeout(() => {
      setToastMessage(null);
    }, 4000);
  };

  // Full Content Refresh Handler (Manual Trigger in user's browser)
  const handleRefreshContent = async () => {
    setShowRefreshConfirm(false);
    setIsRefreshingContent(true);
    showToast("Server se naya content refresh ho raha hai...", "info");

    try {
      // 1. Trigger server-side Hugging Face disk catalog sync first
      if (creds) {
        try {
          await xtreamApi.triggerServerCatalogRefresh(creds);
        } catch (srvErr) {
          console.warn("Server catalog refresh notice:", srvErr);
        }
      }

      // 2. Clear cached local home data & refresh categories + library
      localStorage.removeItem('iptv_home_cache');

      if (creds) {
        let mCats: Category[] = [];
        let sCats: Category[] = [];
        let lCats: Category[] = [];

        try {
          const [resMCats, resSCats, resLCats] = await Promise.all([
            xtreamApi.getMovieCategories(creds),
            xtreamApi.getSeriesCategories(creds),
            xtreamApi.getLiveCategories(creds)
          ]);
          mCats = resMCats || [];
          sCats = resSCats || [];
          lCats = resLCats || [];

          const fullMCats = [{ category_id: '0', category_name: 'All Movies', parent_id: 0 }, ...mCats];
          const fullSCats = [{ category_id: '0', category_name: 'All Series', parent_id: 0 }, ...sCats];
          const fullLCats = [{ category_id: '0', category_name: 'All Channels', parent_id: 0 }, ...lCats];

          setMovieCategories(fullMCats);
          setSeriesCategories(fullSCats);
          setLiveCategories(fullLCats);
          playlistStorage.saveStoredCategories({
            movieCategories: fullMCats,
            seriesCategories: fullSCats,
            liveCategories: fullLCats
          }).catch(() => {});
        } catch (catErr) {
          console.warn("Failed to refresh categories:", catErr);
        }

        // 3. Full Library Sync (For Search & Real Counts)
        try {
          const syncRes = await xtreamApi.syncLibrary(creds);
          if (syncRes && (syncRes.totalMovies > 0 || syncRes.totalSeries > 0)) {
            setTotalMovieCount(syncRes.totalMovies);
            setTotalSeriesCount(syncRes.totalSeries);
            setFullLibraryMovies(syncRes.movies);
            setFullLibrarySeries(syncRes.series);
            setGlobalSearchIndex([...syncRes.movies, ...syncRes.series]);

            const mCounts: Record<string, number> = {};
            syncRes.movies.forEach(m => {
              const cId = String(m.category_id || '0');
              mCounts[cId] = (mCounts[cId] || 0) + 1;
            });
            setCategoryMovieCounts(mCounts);

            const sCounts: Record<string, number> = {};
            syncRes.series.forEach(s => {
              const cId = String(s.category_id || '0');
              sCounts[cId] = (sCounts[cId] || 0) + 1;
            });
            setCategorySeriesCounts(sCounts);

            await playlistStorage.saveFullLibrary(syncRes.movies, syncRes.series);
          }
        } catch (sErr) {
          console.warn("Library sync error during refresh:", sErr);
        }

        // 4. Fetch Top 100 Recently Added (for Homepage & Initial Category View)
        let refreshedMovies: any[] = [];
        let refreshedSeries: any[] = [];
        try {
          const credsPrefix = `${creds?.host || ''}|${creds?.username || ''}`;
          const [topM, topS] = await Promise.all([
            xtreamApi.getRecentlyAdded(creds, 'movies', 100),
            xtreamApi.getRecentlyAdded(creds, 'series', 100)
          ]);
          refreshedMovies = topM || [];
          refreshedSeries = topS || [];
          if (selectedMovieCategory === '0' && refreshedMovies.length > 0) {
            setMovieItems(refreshedMovies);
            loadedMovieCategoryRef.current = `${credsPrefix}|0`;
            setMovieCatHasMore(true);
          } else if (selectedMovieCategory !== '0' && selectedMovieCategory !== 'favorites') {
            const mPage = await xtreamApi.getCatalogPage(creds, 'movies', selectedMovieCategory, 0, 80);
            if (mPage.items.length > 0) {
              setMovieItems(mPage.items);
              setMovieCatHasMore(!!mPage.hasMore);
              loadedMovieCategoryRef.current = `${credsPrefix}|${selectedMovieCategory}`;
            }
          }
          if (selectedSeriesCategory === '0' && refreshedSeries.length > 0) {
            setSeriesItems(refreshedSeries);
            loadedSeriesCategoryRef.current = `${credsPrefix}|0`;
            setSeriesCatHasMore(true);
          } else if (selectedSeriesCategory !== '0' && selectedSeriesCategory !== 'favorites') {
            const sPage = await xtreamApi.getCatalogPage(creds, 'series', selectedSeriesCategory, 0, 80);
            if (sPage.items.length > 0) {
              setSeriesItems(sPage.items);
              setSeriesCatHasMore(!!sPage.hasMore);
              loadedSeriesCategoryRef.current = `${credsPrefix}|${selectedSeriesCategory}`;
            }
          }
        } catch (recErr) {
          console.warn("Failed to fetch recently added during refresh:", recErr);
        }

        // 5. Refresh Live Streams
        let refreshedLive: LiveStream[] = [];
        try {
          setLoadingLive(true);
          const lItems = await xtreamApi.getLiveStreams(creds, '0');
          setLiveItems(lItems);
          setAllLiveChannels(lItems);
          setTotalLiveCount(lItems.length);
          refreshedLive = lItems;
        } catch (lErr) {
          console.warn("Failed to refresh live channels:", lErr);
        } finally {
          setLoadingLive(false);
        }

        // 6. Update Home Popular Data (Latest 100 items)
        if (refreshedMovies.length > 0 || refreshedSeries.length > 0) {
          const newData = {
            popularMovies: refreshedMovies.slice(0, 30),
            popularSeries: refreshedSeries.slice(0, 30)
          };
          setHomeData(newData);
          localStorage.setItem('iptv_home_cache', JSON.stringify(newData));
          playlistStorage.saveStoredRecentlyAdded({
            movies: refreshedMovies,
            series: refreshedSeries
          }).catch(() => {});
        }

        setLastDataUpdatedTime(new Date());
        showToast("Tamam data kamyabi se update ho gaya!", "success");
      }

      // 8. Refresh TMDB Trending Content
      try {
        const [movies, series] = await Promise.all([
          fetchTrendingMovies(selectedTrendingRegion),
          fetchTrendingSeries(selectedTrendingRegion)
        ]);
        setTrendingMovies(movies);
        setTrendingSeries(series);
      } catch (tErr) {
        console.warn("Failed to refresh trending content:", tErr);
      }
    } catch (err: any) {
      console.error("Manual refresh error:", err);
      showToast(err.message || "Content refresh failed.", "error");
    } finally {
      setIsRefreshingContent(false);
    }
  };

  const handleTrendingClick = (trendingItem: TmdbTrendingItem, isSeries: boolean) => {
    const cleanTarget = cleanMediaTitle(trendingItem.title).title.toLowerCase().trim();
    if (!cleanTarget) {
      showToast(`Cannot search empty title`, 'error');
      return;
    }

    showToast(`Matching "${trendingItem.title}" with IPTV Server database...`, 'info');

    // Smart precise match matching function
    const isSmartMatch = (itemName: string): boolean => {
      const cleanItemResult = cleanMediaTitle(itemName);
      const cleanTgtResult = cleanMediaTitle(trendingItem.title);

      let cleanItem = cleanItemResult.title.toLowerCase().trim();
      let cleanTgt = cleanTgtResult.title.toLowerCase().trim();

      if (!cleanItem || !cleanTgt) return false;

      // 1. Year Compatibility check (super important!)
      const itemYearStr = cleanItemResult.year;
      const tgtYearStr = trendingItem.year || cleanTgtResult.year;

      if (itemYearStr && tgtYearStr) {
        const itemY = parseInt(itemYearStr, 10);
        const tgtY = parseInt(tgtYearStr, 10);
        if (!isNaN(itemY) && !isNaN(tgtY)) {
          // If the years differ by more than 1, they are not the same movie/series
          if (Math.abs(itemY - tgtY) > 1) {
            return false;
          }
        }
      }

      // 2. Remove typical IPTV country/lang prefixes from start (e.g., "EN:", "AR_", etc.)
      const stripPrefixes = (s: string) => {
        let rs = s;
        rs = rs.replace(/^([a-z]{2,5}[:_-\s])+/gi, ' ');
        rs = rs.replace(/\s+/g, ' ').trim();
        return rs;
      };

      cleanItem = stripPrefixes(cleanItem);
      cleanTgt = stripPrefixes(cleanTgt);

      // 3. Exact matches are 100% true
      if (cleanItem === cleanTgt) return true;

      // Helper to split into words, ignoring common stop words
      const getCoreWords = (s: string): string[] => {
        const stopWords = new Set(['the', 'a', 'an', 'and', 'of', 'to', 'or', 'for', 'with', 'in', 'on', 'at', 'by', 'from', 'is']);
        return s.split(/\s+/)
          .map(w => w.replace(/[^a-z0-9]/gi, '')) // remove trailing punctuation inside word split
          .filter(w => w.length > 0 && !stopWords.has(w));
      };

      const itemWords = getCoreWords(cleanItem);
      const targetWords = getCoreWords(cleanTgt);

      if (itemWords.length === 0 || targetWords.length === 0) return false;

      // 4. Overlap checks:
      // Item words should be a subset of target words (to match things like "Pushpa 2" vs "Pushpa 2 the Rule")
      // BUT they must have extremely high coverage.
      // Specifically, we do not want to allow ANY extra core words in the item that are not in the target!
      // This prevents "System" matching "The Milk System" or "System Crasher"
      const extraWordsInItem = itemWords.filter(w => !targetWords.includes(w));

      if (extraWordsInItem.length > 0) {
        return false;
      }

      // If the item is a subset of target, ensure it covers at least 50% of target core words to filter noise
      if (itemWords.every(w => targetWords.includes(w))) {
        if (itemWords.length >= targetWords.length * 0.5) {
          return true;
        }
      }

      return false;
    };

    let matches = [];
    if (!isSeries) {
      matches = movieItems.filter(item => isSmartMatch(item.name));
    } else {
      matches = seriesItems.filter(item => isSmartMatch(item.name));
    }

    if (matches.length > 1) {
      setTimeout(() => {
        showToast(`Found ${matches.length} versions of "${trendingItem.title}"! Choose your language.`, 'success');
        setTrendingSelectorData({
          show: true,
          title: trendingItem.title,
          items: matches,
          isSeries
        });
      }, 500);
    } else if (matches.length === 1) {
      setTimeout(() => {
        showToast(`Line connected! Loading Media: ${matches[0].name}`, 'success');
        handleItemClick(matches[0]);
      }, 700);
    } else {
      setTimeout(() => {
        showToast(`No exact matchup! Go to ${isSeries ? 'Web Series' : 'Movies'} section and search manually...`, 'error');
        const cleanTitleQuery = cleanMediaTitle(trendingItem.title).title;
        setSearchQuery(cleanTitleQuery);
        setActiveTab(isSeries ? 'series' : 'movies');
      }, 1500);
    }
  };

  const selectMedia = (item: any, type: 'selectedItem' | 'free_movie' | 'free_series') => {
    setTmdbDetails(null);
    setSeriesInfo(null);
    setMovieInfo(null);
    
    setSyncingItemName(item.name || item.title || "Media");
    setIsSyncingDetails(true);
    setIsMinLoadPassed(false);
    setTimeout(() => {
      setIsMinLoadPassed(true);
    }, 1000);

    const isLive = type === 'selectedItem' && (('stream_type' in item && item.stream_type === 'live') || activeTab === 'live');
    
    if (isLive) {
      setIsSyncingDetails(false);
      setLoadingTmdb(false);
      setLoadingInfo(false);
      setSelectedItem(null);
      handlePlayLivePopup(item);
      return;
    } else if (type === 'selectedItem') {
      const normalizedItem = { ...item };
      if ((normalizedItem.stream_type === 'series' || normalizedItem.searchType === 'iptv_series') && !normalizedItem.series_id) {
        normalizedItem.series_id = normalizedItem.stream_id;
      }
      setLoadingTmdb(true);
      setLoadingInfo(true);
      setSelectedItem(normalizedItem);
    } else if (type === 'free_movie') {
      setLoadingTmdb(true);
      setLoadingInfo(false);
      setSelectedFreeMovie(item);
    } else if (type === 'free_series') {
      setLoadingTmdb(true);
      setLoadingInfo(false);
      handlePlayFreeSeries(item);
    }
  };

  const handleItemClick = (item: any) => {
    if (activeTab === 'live' || (item && ('stream_type' in item) && item.stream_type === 'live')) {
      handlePlayLivePopup(item);
      return;
    }
    selectMedia(item, 'selectedItem');
  };

  useEffect(() => {
    if (isSyncingDetails) {
      const active = selectedItem || selectedFreeMovie || selectedFreeSeries;
      if (!active) {
        setIsSyncingDetails(false);
        return;
      }
      
      const isLive = selectedItem && 'stream_type' in selectedItem && (selectedItem as any).stream_type === 'live';
      if (isLive) {
        setIsSyncingDetails(false);
        return;
      }

      const isSeries = !!selectedFreeSeries || (selectedItem && 'series_id' in selectedItem);

      // We wait for all loading flags to settle to false and minimum load time to pass
      if (!loadingInfo && !loadingTmdb && !isM3uLoading && isMinLoadPassed) {
        setIsSyncingDetails(false);
      }
    }
  }, [loadingInfo, loadingTmdb, isM3uLoading, selectedItem, selectedFreeMovie, selectedFreeSeries, isSyncingDetails, isMinLoadPassed]);

  // Request Movies & Web Series Handlers
  const handleClearRequestSearch = () => {
    setRequestSearchQuery('');
    setRequestLocalMatches([]);
    setRequestTmdbResults([]);
    setSelectedRequestItem(null);
    setRequestCategoryNotice(null);
    setRequestSuccessMessage('');
  };

  const handleSearchAndVerifyRequest = async () => {
    if (!requestSearchQuery || !requestSearchQuery.trim()) return;
    const q = requestSearchQuery.trim().toLowerCase();
    setIsSearchingRequestTmdb(true);
    setRequestLocalMatches([]);
    setRequestCategoryNotice(null);
    setSelectedRequestItem(null);
    setRequestSuccessMessage('');

    // Step 1: Collect ALL local matches across all collections
    const localMovies: any[] = [];
    const localSeries: any[] = [];

    // Search in freeMovies & movieItems
    freeMovies.forEach((fm: any) => {
      if (fm.name && fm.name.toLowerCase().includes(q)) {
        localMovies.push({ item: fm, type: 'free_movie', mediaType: 'movie' });
      }
    });
    movieItems.forEach((m: any) => {
      if (m.name && m.name.toLowerCase().includes(q)) {
        localMovies.push({ item: m, type: 'iptv_movie', mediaType: 'movie' });
      }
    });

    // Search in freeSeries & seriesItems
    freeSeries.forEach((fs: any) => {
      if (fs.name && fs.name.toLowerCase().includes(q)) {
        localSeries.push({ item: fs, type: 'free_series', mediaType: 'tv' });
      }
    });
    seriesItems.forEach((s: any) => {
      if (s.name && s.name.toLowerCase().includes(q)) {
        localSeries.push({ item: s, type: 'iptv_series', mediaType: 'tv' });
      }
    });

    // Determine relevant local matches based on requested category
    if (requestMediaType === 'movie') {
      if (localMovies.length > 0) {
        setRequestLocalMatches(localMovies);
        setRequestTmdbResults([]);
        setIsSearchingRequestTmdb(false);
        return;
      } else if (localSeries.length > 0) {
        // Mismatch: User searched Movie, but Web Series exists locally
        setRequestCategoryNotice({
          message: `Is naam se koi Movie humare collection mein exist nahi karti, lekin is naam se ${localSeries.length} Web Series available hai!`,
          suggestType: 'tv'
        });
        setRequestLocalMatches(localSeries);
        setRequestTmdbResults([]);
        setIsSearchingRequestTmdb(false);
        return;
      }
    } else if (requestMediaType === 'tv') {
      if (localSeries.length > 0) {
        setRequestLocalMatches(localSeries);
        setRequestTmdbResults([]);
        setIsSearchingRequestTmdb(false);
        return;
      } else if (localMovies.length > 0) {
        // Mismatch: User searched Web Series, but Movie exists locally
        setRequestCategoryNotice({
          message: `Is naam se koi Web Series humare collection mein exist nahi karti, lekin is naam se ${localMovies.length} Movie available hai!`,
          suggestType: 'movie'
        });
        setRequestLocalMatches(localMovies);
        setRequestTmdbResults([]);
        setIsSearchingRequestTmdb(false);
        return;
      }
    } else {
      // 'all'
      const combined = [...localMovies, ...localSeries];
      if (combined.length > 0) {
        setRequestLocalMatches(combined);
        setRequestTmdbResults([]);
        setIsSearchingRequestTmdb(false);
        return;
      }
    }

    // Step 2: Search Global System Directory if no local matches
    try {
      const results = await searchTmdbItems(q, requestMediaType);

      if (results.length > 0) {
        setRequestTmdbResults(results);
        setSelectedRequestItem(results[0]);
      } else {
        // Check if title exists under the opposite category globally
        if (requestMediaType === 'movie') {
          const oppositeResults = await searchTmdbItems(q, 'tv');
          if (oppositeResults.length > 0) {
            setRequestCategoryNotice({
              message: `Is naam se koi Movie exist nahi karti hai. Is naam se Web Series directory mein available hai.`,
              suggestType: 'tv'
            });
            setRequestTmdbResults(oppositeResults);
            setSelectedRequestItem(oppositeResults[0]);
          } else {
            setRequestTmdbResults([]);
          }
        } else if (requestMediaType === 'tv') {
          const oppositeResults = await searchTmdbItems(q, 'movie');
          if (oppositeResults.length > 0) {
            setRequestCategoryNotice({
              message: `Is naam se koi Web Series exist nahi karti hai. Is naam se Movie directory mein available hai.`,
              suggestType: 'movie'
            });
            setRequestTmdbResults(oppositeResults);
            setSelectedRequestItem(oppositeResults[0]);
          } else {
            setRequestTmdbResults([]);
          }
        } else {
          setRequestTmdbResults([]);
        }
      }
    } catch (err) {
      console.error("Error searching system directory for request:", err);
    } finally {
      setIsSearchingRequestTmdb(false);
    }
  };

  const handleSubmitRequest = async () => {
    if (!selectedRequestItem) return;
    setRequestSubmitting(true);
    setRequestSuccessMessage('');

    try {
      const uname = creds?.username || getResellerKey() || 'User';
      await addDoc(collection(db, 'media_requests'), {
        username: uname,
        tmdbId: selectedRequestItem.id,
        title: selectedRequestItem.title,
        mediaType: selectedRequestItem.media_type || 'movie',
        posterUrl: selectedRequestItem.poster_url || '',
        year: selectedRequestItem.year || '',
        status: 'pending',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });

      setRequestSuccessMessage('Aapki request successfully submit ho chuki hai! Hamari team ise jald hi add karegi.');
      setSelectedRequestItem(null);
      setRequestSearchQuery('');
      setRequestTmdbResults([]);
      setTimeout(() => {
        setRequestTab('my');
      }, 1500);
    } catch (err) {
      console.error('Error submitting media request:', err);
      alert('Failed to submit request. Please try again.');
    } finally {
      setRequestSubmitting(false);
    }
  };

  const handleReportPlaybackIssue = async (local: any) => {
    try {
      const uname = creds?.username || getResellerKey() || 'User';
      const itemTitle = local.item.name || local.item.title || requestSearchQuery || 'Unknown Title';
      await addDoc(collection(db, 'media_requests'), {
        username: uname,
        tmdbId: local.item.tmdb_id || local.item.stream_id || local.item.series_id || '',
        title: itemTitle,
        mediaType: local.mediaType || 'movie',
        posterUrl: getMediaPosterUrl(local.item),
        year: local.item.year || '',
        requestType: 'playback_issue',
        issueReported: 'Available in collection but failed to play (Broken Stream Link)',
        status: 'pending',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      });

      setRequestSuccessMessage(`"${itemTitle}" ki play na hone ki complaint submit ho gayi hai! Team ise check karke fix karegi.`);
    } catch (err) {
      console.error('Error reporting playback issue:', err);
      alert('Report submit karne mein error aaya. Kripya punah try karein.');
    }
  };

  const handleFulfillRequest = async (requestId: string) => {
    try {
      const docRef = doc(db, 'media_requests', requestId);
      await updateDoc(docRef, {
        status: 'fulfilled',
        updatedAt: new Date().toISOString()
      });
    } catch (err) {
      console.error("Error fulfilling request:", err);
      alert("Failed to update status.");
    }
  };

  const handleDeleteRequest = async (requestId: string) => {
    if (!window.confirm("Are you sure you want to delete this request?")) return;
    try {
      await deleteDoc(doc(db, 'media_requests', requestId));
    } catch (err) {
      console.error("Error deleting request:", err);
    }
  };

  const handleQuickAddRequest = (req: any) => {
    if (req.mediaType === 'tv') {
      setActiveAdminTab('free_series');
      setNewFreeSeries(prev => ({
        ...prev,
        tmdb_id: req.tmdbId ? String(req.tmdbId) : '',
        name: req.title || '',
        poster_url: req.posterUrl || ''
      }));
    } else {
      setActiveAdminTab('free_movies');
      setNewFreeMovie(prev => ({
        ...prev,
        tmdb_id: req.tmdbId ? String(req.tmdbId) : '',
        name: req.title || '',
        poster_url: req.posterUrl || ''
      }));
    }
  };

  const isItemFavorite = (item: any) => {
    if (!item) return false;
    const itemId = String('stream_id' in item ? item.stream_id : (item.series_id || (item as any).id));
    return favorites.some((fav: any) => String(fav.itemId) === itemId);
  };

  const toggleItemFavorite = async (item: any) => {
    if (!isLoggedIn || !creds || !creds.username || !item) return;

    const itemId = String('stream_id' in item ? item.stream_id : (item.series_id || (item as any).id));
    const type = 'series_id' in item ? 'series' : ('stream_type' in item && (item as any).stream_type === 'live' ? 'live' : 'movie');

    try {
      if (isItemFavorite(item)) {
        const favDoc = favorites.find((fav: any) => String(fav.itemId) === itemId && fav.type === type);
        if (favDoc && favDoc.id) {
          await deleteDoc(doc(db, 'favorites', favDoc.id));
        }
      } else {
        const newFav = {
          username: creds.username.toLowerCase(),
          itemId: itemId,
          type: type,
          itemData: item,
          addedAt: new Date().toISOString()
        };
        const safeDocId = `${creds.username.toLowerCase()}_${type}_${itemId}`.replace(/[^a-zA-Z0-9_]/g, '_');
        await setDoc(doc(db, 'favorites', safeDocId), newFav);
      }
    } catch (e) {
      console.error("Failed to toggle favorite:", e);
    }
  };

  const isFavorite = useMemo(() => isItemFavorite(selectedItem), [selectedItem, favorites]);
  const toggleFavorite = () => toggleItemFavorite(selectedItem);

  const stringToColorGradient = (str: string) => {
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = str.charCodeAt(i) + ((hash << 5) - hash);
    }
    const colors = [
      { from: 'from-amber-500/25', to: 'to-orange-500/25', border: 'border-amber-500/30', text: 'text-amber-400' },
      { from: 'from-cyan-500/25', to: 'to-blue-500/25', border: 'border-cyan-500/30', text: 'text-cyan-400' },
      { from: 'from-purple-500/25', to: 'to-indigo-500/25', border: 'border-purple-500/30', text: 'text-purple-400' },
      { from: 'from-emerald-500/25', to: 'to-teal-500/25', border: 'border-emerald-500/30', text: 'text-emerald-400' },
      { from: 'from-rose-500/25', to: 'to-pink-500/25', border: 'border-rose-500/30', text: 'text-rose-400' },
      { from: 'from-fuchsia-500/25', to: 'to-purple-500/25', border: 'border-fuchsia-500/30', text: 'text-fuchsia-400' },
    ];
    const index = Math.abs(hash) % colors.length;
    return colors[index];
  };

  const getInitials = (name: string) => {
    if (!name) return '?';
    const parts = name.trim().split(/\s+/);
    if (parts.length >= 2) {
      return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
    }
    return name.slice(0, 2).toUpperCase();
  };

  const posterUrl = useMemo<string | null>(() => {
    const activeItem = selectedItem || selectedFreeMovie || selectedFreeSeries;
    if (!activeItem) return null;
    if (tmdbDetails?.poster_url) return tmdbDetails.poster_url;
    if (selectedFreeMovie || selectedFreeSeries) return activeItem.poster_url || null;
    return ('stream_icon' in activeItem ? activeItem.stream_icon : (activeItem as Series).cover) || null;
  }, [selectedItem, selectedFreeMovie, selectedFreeSeries, tmdbDetails]);

  const backdropUrl = useMemo<string | null>(() => {
    const activeItem = selectedItem || selectedFreeMovie || selectedFreeSeries;
    if (!activeItem) return null;
    if (tmdbDetails?.backdrop_url) return tmdbDetails.backdrop_url;

    // Try seriesInfo
    if (seriesInfo) {
      const info = seriesInfo.info || {};
      if (info.backdrop_path && Array.isArray(info.backdrop_path) && info.backdrop_path.length > 0) {
        return info.backdrop_path[0] || null;
      }
      if (seriesInfo.backdrop_path && Array.isArray(seriesInfo.backdrop_path) && seriesInfo.backdrop_path.length > 0) {
        return seriesInfo.backdrop_path[0] || null;
      }
      if (typeof info.backdrop_path === 'string' && info.backdrop_path) {
        return info.backdrop_path;
      }
    }
    // Try movieInfo
    if (movieInfo) {
      const info = movieInfo.info || {};
      if (info.backdrop_path && Array.isArray(info.backdrop_path) && info.backdrop_path.length > 0) {
        return info.backdrop_path[0] || null;
      }
      if (movieInfo.backdrop_path && Array.isArray(movieInfo.backdrop_path) && movieInfo.backdrop_path.length > 0) {
        return movieInfo.backdrop_path[0] || null;
      }
      if (typeof info.backdrop_path === 'string' && info.backdrop_path) {
        return info.backdrop_path;
      }
      if (info.background_image) {
        return info.background_image;
      }
    }
    // Try activeItem properties
    if (activeItem && 'backdrop_path' in activeItem && Array.isArray((activeItem as any).backdrop_path) && (activeItem as any).backdrop_path.length > 0) {
      return (activeItem as any).backdrop_path[0] || null;
    }
    return posterUrl;
  }, [selectedItem, selectedFreeMovie, selectedFreeSeries, seriesInfo, movieInfo, posterUrl, tmdbDetails]);

  const castingList = useMemo(() => {
    if (tmdbDetails && tmdbDetails.cast && tmdbDetails.cast.length > 0) {
      return tmdbDetails.cast;
    }

    let castStr = '';
    if (seriesInfo?.info?.cast) {
      castStr = seriesInfo.info.cast;
    } else if (movieInfo?.info?.cast) {
      castStr = movieInfo.info.cast;
    } else {
      const activeItem = selectedItem || selectedFreeMovie || selectedFreeSeries;
      if (activeItem && 'cast' in activeItem && (activeItem as any).cast) {
        castStr = (activeItem as any).cast;
      }
    }
    
    if (!castStr) return [];
    
    return castStr
      .split(',')
      .map(name => name.trim())
      .filter(name => name.length > 0)
      .slice(0, 10)
      .map(name => ({
        name,
        profile_url: undefined
      }));
  }, [selectedItem, selectedFreeMovie, selectedFreeSeries, seriesInfo, movieInfo, tmdbDetails]);

  const handleSearchChange = (val: string) => {
    setSearchQuery(val);
  };

  const handleExecuteSearch = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const term = searchQuery.trim();
    if (term.length > 0) {
      setExecutedSearchQuery(term);
      if (activeTab !== 'search') {
        setPreviousTab(activeTab === 'search' ? previousTab : activeTab as any);
        setActiveTab('search');
      }
    } else {
      setExecutedSearchQuery('');
      if (activeTab === 'search') {
        setActiveTab(previousTab || 'home');
      }
    }
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    setExecutedSearchQuery('');
    if (activeTab === 'search') {
      setActiveTab(previousTab || 'home');
    }
  };

  // Auto-fetch live streams if searching and liveItems is empty
  useEffect(() => {
    if (activeTab === 'search' && liveItems.length === 0 && creds) {
      const fetchLiveForSearch = async () => {
        try {
          const data = await xtreamApi.getLiveStreams(creds, '0');
          setLiveItems(data);
          setTotalLiveCount(data.length);
        } catch (e) {
          console.warn("Failed to auto-fetch live channels for master search:", e);
        }
      };
      fetchLiveForSearch();
    }
  }, [activeTab, liveItems.length, creds]);

  const searchMoviesResults = useMemo(() => {
    const q = executedSearchQuery.trim().toLowerCase();
    if (!q) return [];

    const iptvSeen = new Set<string>();
    const results: any[] = [];

    // 1. Search in full lightweight library stored in IndexedDB (entire VOD library!)
    const searchSource = fullLibraryMovies.length > 0 ? fullLibraryMovies : globalSearchIndex.filter(i => i.stream_type === 'movie');
    for (const item of searchSource) {
      if (item.stream_type === 'movie') {
        const title = (item.name || '').toLowerCase();
        if (title.includes(q)) {
          const idStr = String(item.stream_id);
          if (!iptvSeen.has(idStr)) {
            iptvSeen.add(idStr);
            const enriched = enrichedSearchPosters[idStr];
            results.push({
              ...item,
              stream_icon: enriched?.poster || (item as any).stream_icon || '',
              poster_url: enriched?.poster || (item as any).poster_url || '',
              poster: enriched?.poster || (item as any).poster || '',
              plot: enriched?.plot || (item as any).plot || '',
              container_extension: enriched?.container_extension || (item as any).container_extension || 'mp4',
              stream_url: enriched?.stream_url || (item as any).stream_url || '',
              isFree: false,
              searchType: 'iptv_movie'
            });
          }
        }
      }
    }

    // 2. Also merge with loaded top items (which already have posters)
    (movieItems || []).forEach(m => {
      const title = (m.name || m.title || '').toLowerCase();
      if (title.includes(q)) {
        const idStr = String(m.stream_id || m.id || m.name);
        if (!iptvSeen.has(idStr)) {
          iptvSeen.add(idStr);
          results.push({ ...m, isFree: false, searchType: 'iptv_movie' });
        }
      }
    });

    (homeData?.popularMovies || []).forEach(pm => {
      const title = (pm.name || pm.title || '').toLowerCase();
      if (title.includes(q)) {
        const idStr = String(pm.stream_id || pm.id || pm.name);
        if (!iptvSeen.has(idStr)) {
          iptvSeen.add(idStr);
          results.push({ ...pm, isFree: false, searchType: 'iptv_movie' });
        }
      }
    });

    // 3. Free movies
    (displayedFreeMovies || [])
      .filter(item => {
        const title = (item.name || item.title || '').toLowerCase();
        return title.includes(q);
      })
      .forEach(item => {
        results.push({ ...item, isFree: true, searchType: 'free_movie' });
      });

    return results.slice(0, 150);
  }, [executedSearchQuery, fullLibraryMovies, globalSearchIndex, movieItems, homeData?.popularMovies, displayedFreeMovies, enrichedSearchPosters]);

  const searchSeriesResults = useMemo(() => {
    const q = executedSearchQuery.trim().toLowerCase();
    if (!q) return [];

    const iptvSeen = new Set<string>();
    const results: any[] = [];

    // 1. Search in full lightweight library stored in IndexedDB (entire Web Series library!)
    const searchSource = fullLibrarySeries.length > 0 ? fullLibrarySeries : globalSearchIndex.filter(i => i.stream_type === 'series');
    for (const item of searchSource) {
      if (item.stream_type === 'series') {
        const title = (item.name || '').toLowerCase();
        if (title.includes(q)) {
          const idStr = String(item.stream_id);
          if (!iptvSeen.has(idStr)) {
            iptvSeen.add(idStr);
            const enriched = enrichedSearchPosters[idStr];
            results.push({
              ...item,
              series_id: item.stream_id,
              cover: enriched?.poster || (item as any).cover || '',
              stream_icon: enriched?.poster || (item as any).stream_icon || '',
              poster_url: enriched?.poster || (item as any).poster_url || '',
              poster: enriched?.poster || (item as any).poster || '',
              plot: enriched?.plot || (item as any).plot || '',
              stream_url: enriched?.stream_url || (item as any).stream_url || '',
              isFree: false,
              searchType: 'iptv_series'
            });
          }
        }
      }
    }

    // 2. Also merge with loaded top items (with posters)
    (seriesItems || []).forEach(s => {
      const title = (s.name || s.title || '').toLowerCase();
      if (title.includes(q)) {
        const idStr = String(s.series_id || s.id || s.name);
        if (!iptvSeen.has(idStr)) {
          iptvSeen.add(idStr);
          results.push({ ...s, isFree: false, searchType: 'iptv_series' });
        }
      }
    });

    (homeData?.popularSeries || []).forEach(ps => {
      const title = (ps.name || ps.title || '').toLowerCase();
      if (title.includes(q)) {
        const idStr = String(ps.series_id || ps.id || ps.name);
        if (!iptvSeen.has(idStr)) {
          iptvSeen.add(idStr);
          results.push({ ...ps, isFree: false, searchType: 'iptv_series' });
        }
      }
    });

    // 3. Free series
    (displayedFreeSeries || [])
      .filter(item => {
        const title = (item.name || item.title || '').toLowerCase();
        return title.includes(q);
      })
      .forEach(item => {
        results.push({ ...item, isFree: true, searchType: 'free_series' });
      });

    return results.slice(0, 150);
  }, [executedSearchQuery, fullLibrarySeries, globalSearchIndex, seriesItems, homeData?.popularSeries, displayedFreeSeries, enrichedSearchPosters]);

  const searchLiveResults = useMemo(() => {
    const q = executedSearchQuery.trim().toLowerCase();
    if (!q) return [];

    const iptvSeen = new Set<string>();
    const results: any[] = [];

    // 1. Search in global search index (live channels)
    if (globalSearchIndex && globalSearchIndex.length > 0) {
      for (const item of globalSearchIndex) {
        if (item.stream_type === 'live') {
          const title = (item.name || '').toLowerCase();
          if (title.includes(q)) {
            const idStr = String(item.stream_id);
            if (!iptvSeen.has(idStr)) {
              iptvSeen.add(idStr);
              results.push({ ...item, isFree: false, searchType: 'iptv_live' });
            }
          }
        }
      }
    }

    (liveItems || []).forEach(l => {
      const title = (l.name || l.title || '').toLowerCase();
      if (title.includes(q)) {
        const idStr = String(l.stream_id || l.id || l.name);
        if (!iptvSeen.has(idStr)) {
          iptvSeen.add(idStr);
          results.push({ ...l, isFree: false, searchType: 'iptv_live' });
        }
      }
    });

    (displayedLiveEvents || []).forEach(item => {
      const nameMatch = (item.name || item.title || '').toLowerCase().includes(q);
      const chMatch = item.channels && item.channels.some((ch: any) => (ch.name || '').toLowerCase().includes(q));
      if (nameMatch || chMatch) {
        results.push({ ...item, isFree: true, searchType: 'free_live_event' });
      }
    });

    return results.slice(0, 150);
  }, [executedSearchQuery, globalSearchIndex, liveItems, displayedLiveEvents]);

  const handleMasterSearchItemClick = (item: any) => {
    if (item.searchType === 'iptv_movie' || item.searchType === 'iptv_series') {
      handleItemClick(item);
    } else if (item.searchType === 'free_movie') {
      handleSelectFreeMovieWithPass(item);
    } else if (item.searchType === 'free_series') {
      handleSelectFreeSeriesWithPass(item);
    } else if (item.searchType === 'iptv_live') {
      setPlayingLiveStream(item);
      setActiveTab('live');
      showToast(`Playing Live Channel: ${item.name}`, 'success');
    } else if (item.searchType === 'free_live_event') {
      setSelectedLiveEvent(item);
      showToast(`Opening Live Event: ${item.name}`, 'info');
    }
  };

  const currentItems = useMemo(() => {
    const currentSelectedCategory = activeTab === 'movies' ? selectedMovieCategory : (activeTab === 'series' ? selectedSeriesCategory : selectedLiveCategory);
    let itemsToFilter: any[] = [];
    if (isLoggedIn && currentSelectedCategory === 'favorites') {
      const typeMap = { 'movies': 'movie', 'series': 'series', 'live': 'live' };
      const currentType = typeMap[activeTab as 'movies' | 'series' | 'live'] || 'movie';
      itemsToFilter = favorites
        .filter((fav: any) => fav.type === currentType)
        .map((fav: any) => fav.itemData);
    } else if (activeTab === 'movies') {
      // In-Category Search across full library for any category
      if (inCategorySearchQuery.trim() && currentSelectedCategory !== 'favorites' && fullLibraryMovies.length > 0) {
        itemsToFilter = fullLibraryMovies;
      } else {
        itemsToFilter = movieItems;
      }
    } else if (activeTab === 'series') {
      // In-Category Search across full library for any category
      if (inCategorySearchQuery.trim() && currentSelectedCategory !== 'favorites' && fullLibrarySeries.length > 0) {
        itemsToFilter = fullLibrarySeries;
      } else {
        itemsToFilter = seriesItems;
      }
    } else {
      itemsToFilter = liveItems;
    }

    let filtered = itemsToFilter;
    if (executedSearchQuery) {
      filtered = filtered.filter((item: any) => item.name && item.name.toLowerCase().includes(executedSearchQuery.toLowerCase()));
    }
    if (inCategorySearchQuery.trim()) {
      const q = inCategorySearchQuery.trim().toLowerCase();
      filtered = filtered.filter((item: any) => {
        const nameMatch = item.name && item.name.toLowerCase().includes(q);
        if (currentSelectedCategory !== '0' && currentSelectedCategory !== 'favorites' && 'category_id' in item) {
          const catMatch = String(item.category_id) === String(currentSelectedCategory);
          return nameMatch && catMatch;
        }
        return nameMatch;
      });
    }

    // Map enriched posters for any search matches
    return filtered.slice(0, visibleCount).map((item: any) => {
      const sId = String(item.stream_id || item.series_id || item.id);
      const enriched = enrichedSearchPosters[sId];
      if (enriched && !item.stream_icon && !item.cover) {
        return {
          ...item,
          stream_icon: enriched.poster || item.stream_icon,
          cover: enriched.poster || item.cover,
          poster_url: enriched.poster || item.poster_url,
          poster: enriched.poster || item.poster
        };
      }
      return item;
    });
  }, [activeTab, movieItems, seriesItems, liveItems, fullLibraryMovies, fullLibrarySeries, enrichedSearchPosters, executedSearchQuery, inCategorySearchQuery, visibleCount, selectedMovieCategory, selectedSeriesCategory, selectedLiveCategory, favorites, isLoggedIn]);

  const hasMore = useMemo(() => {
    const currentSelectedCategory = activeTab === 'movies' ? selectedMovieCategory : (activeTab === 'series' ? selectedSeriesCategory : selectedLiveCategory);
    let itemsToFilter: any[] = [];
    if (isLoggedIn && currentSelectedCategory === 'favorites') {
      const typeMap = { 'movies': 'movie', 'series': 'series', 'live': 'live' };
      const currentType = typeMap[activeTab as 'movies' | 'series' | 'live'] || 'movie';
      itemsToFilter = favorites
        .filter((fav: any) => fav.type === currentType)
        .map((fav: any) => fav.itemData);
    } else if (activeTab === 'movies') {
      if (inCategorySearchQuery.trim() && currentSelectedCategory !== 'favorites' && fullLibraryMovies.length > 0) {
        itemsToFilter = fullLibraryMovies;
      } else {
        itemsToFilter = movieItems;
      }
    } else if (activeTab === 'series') {
      if (inCategorySearchQuery.trim() && currentSelectedCategory !== 'favorites' && fullLibrarySeries.length > 0) {
        itemsToFilter = fullLibrarySeries;
      } else {
        itemsToFilter = seriesItems;
      }
    } else {
      itemsToFilter = liveItems;
    }

    let filtered = itemsToFilter;
    if (searchQuery) {
      filtered = filtered.filter((item: any) => item.name && item.name.toLowerCase().includes(searchQuery.toLowerCase()));
    }
    if (inCategorySearchQuery.trim()) {
      const q = inCategorySearchQuery.trim().toLowerCase();
      filtered = filtered.filter((item: any) => {
        const nameMatch = item.name && item.name.toLowerCase().includes(q);
        if (currentSelectedCategory !== '0' && currentSelectedCategory !== 'favorites' && 'category_id' in item) {
          const catMatch = String(item.category_id) === String(currentSelectedCategory);
          return nameMatch && catMatch;
        }
        return nameMatch;
      });
    }
    const serverHasMore =
      !searchQuery.trim() &&
      !inCategorySearchQuery.trim() &&
      currentSelectedCategory !== 'favorites' &&
      ((activeTab === 'movies' && movieCatHasMore) || (activeTab === 'series' && seriesCatHasMore));
    return visibleCount < filtered.length || serverHasMore;
  }, [activeTab, movieItems, seriesItems, liveItems, fullLibraryMovies, fullLibrarySeries, searchQuery, inCategorySearchQuery, visibleCount, selectedMovieCategory, selectedSeriesCategory, selectedLiveCategory, favorites, isLoggedIn, movieCatHasMore, seriesCatHasMore]);

  // Rule 3: On-Demand Poster & Stream URL Enrichment for Search Matches
  // When search yields matches (top 30), ONLY THEN fetch their posters and stream URLs on demand
  useEffect(() => {
    if (!creds?.username || !creds?.password) return;

    const itemsToEnrich: Array<{ stream_id: string | number; stream_type: 'movie' | 'series'; name: string }> = [];

    // 1. From active search results
    searchMoviesResults.slice(0, 30).forEach((m: any) => {
      const sId = String(m.stream_id);
      if (!m.stream_icon && !m.poster_url && !enrichedSearchPosters[sId]) {
        itemsToEnrich.push({ stream_id: sId, stream_type: 'movie', name: m.name || m.title });
      }
    });

    searchSeriesResults.slice(0, 30).forEach((s: any) => {
      const sId = String(s.series_id || s.stream_id);
      if (!s.stream_icon && !s.cover && !s.poster_url && !enrichedSearchPosters[sId]) {
        itemsToEnrich.push({ stream_id: sId, stream_type: 'series', name: s.name || s.title });
      }
    });

    // 2. From in-category search results
    if (inCategorySearchQuery.trim()) {
      currentItems.slice(0, 30).forEach((item: any) => {
        const sId = String(item.stream_id || item.series_id || item.id);
        if (!item.stream_icon && !item.cover && !item.poster_url && !enrichedSearchPosters[sId]) {
          const streamType = activeTab === 'series' || item.stream_type === 'series' ? 'series' : 'movie';
          itemsToEnrich.push({ stream_id: sId, stream_type: streamType, name: item.name || item.title });
        }
      });
    }

    if (itemsToEnrich.length === 0) return;

    let isMounted = true;
    const timer = setTimeout(async () => {
      try {
        const enriched = await xtreamApi.enrichMatches(creds, itemsToEnrich.slice(0, 30));
        if (isMounted && enriched && Object.keys(enriched).length > 0) {
          setEnrichedSearchPosters(prev => ({ ...prev, ...enriched }));
        }
      } catch (err: any) {
        console.warn("[Enrich] Search poster enrichment notice:", err.message);
      }
    }, 250);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [searchMoviesResults, searchSeriesResults, currentItems, inCategorySearchQuery, creds, enrichedSearchPosters, activeTab]);

  const currentCategories = useMemo(() => {
    const cats = activeTab === 'movies' ? movieCategories : (activeTab === 'series' ? seriesCategories : liveCategories);
    if (isLoggedIn) {
      return [{ category_id: 'favorites', category_name: '❤️ Favorites' }, ...cats];
    }
    return cats;
  }, [activeTab, movieCategories, seriesCategories, liveCategories, isLoggedIn]);

  const filteredCurrentCategories = useMemo(() => {
    if (!categorySearchQuery.trim()) return currentCategories;
    const q = categorySearchQuery.trim().toLowerCase();
    return currentCategories.filter(cat => 
      (cat.category_name && cat.category_name.toLowerCase().includes(q)) ||
      (cat.category_id === '0' && 'all'.includes(q)) ||
      (cat.category_id === 'favorites' && 'favorites'.includes(q))
    );
  }, [currentCategories, categorySearchQuery]);

  // Quick category pills for Mobile Live TV (Screenshot Inspired)
  const quickCategoryPills = useMemo(() => {
    const pills: Array<{ id: string; label: string; icon: any }> = [
      { id: '0', label: 'All', icon: LayoutGrid },
    ];

    const sportsCat = liveCategories.find(c => /sport|cricket|football/i.test(c.category_name));
    if (sportsCat) pills.push({ id: sportsCat.category_id, label: 'Sports', icon: Trophy });

    const newsCat = liveCategories.find(c => /news|khabar/i.test(c.category_name));
    if (newsCat) pills.push({ id: newsCat.category_id, label: 'News', icon: Radio });

    const moviesCat = liveCategories.find(c => /movie|cinema|film/i.test(c.category_name));
    if (moviesCat) pills.push({ id: moviesCat.category_id, label: 'Movies', icon: Film });

    const entCat = liveCategories.find(c => /entertain|drama/i.test(c.category_name));
    if (entCat) pills.push({ id: entCat.category_id, label: 'Entertainment', icon: Sparkles });

    const kidsCat = liveCategories.find(c => /kid|cartoon|animation/i.test(c.category_name));
    if (kidsCat) pills.push({ id: kidsCat.category_id, label: 'Kids', icon: Star });

    return pills;
  }, [liveCategories]);

  // Drawer categories search filter
  const filteredDrawerLiveCategories = useMemo(() => {
    const baseCats = [{ category_id: '0', category_name: 'All Channels', parent_id: 0 }, ...liveCategories];
    if (!mobileLiveCatSearch.trim()) return baseCats;
    const q = mobileLiveCatSearch.trim().toLowerCase();
    return baseCats.filter(c => c.category_name.toLowerCase().includes(q));
  }, [liveCategories, mobileLiveCatSearch]);

  // Mobile channels to display (Global search across all 15k+ channels in service if searching, or current category)
  const mobileChannelsToDisplay = useMemo(() => {
    if (mobileLiveChannelSearch.trim()) {
      const q = mobileLiveChannelSearch.trim().toLowerCase();
      const channelPool = allLiveChannels.length > 0 ? allLiveChannels : liveItems;
      return channelPool.filter((ch: any) => 
        (ch.name && ch.name.toLowerCase().includes(q)) ||
        (ch.stream_id && String(ch.stream_id).includes(q)) ||
        (ch.num && String(ch.num).includes(q))
      ).slice(0, visibleCount);
    }
    return (currentItems as LiveStream[]);
  }, [mobileLiveChannelSearch, allLiveChannels, liveItems, currentItems, visibleCount]);

  const currentSelectedCategory = activeTab === 'movies' ? selectedMovieCategory : (activeTab === 'series' ? selectedSeriesCategory : selectedLiveCategory);
  const setCurrentSelectedCategory = activeTab === 'movies' ? setSelectedMovieCategory : (activeTab === 'series' ? setSelectedSeriesCategory : setSelectedLiveCategory);
  const currentLoading = currentSelectedCategory === 'favorites' ? false : (activeTab === 'movies' ? loadingMovies : (activeTab === 'series' ? loadingSeries : loadingLive));

  // Reset visible items when category or search changes
  useEffect(() => {
    setVisibleCount(40);
  }, [activeTab, selectedMovieCategory, selectedSeriesCategory, selectedLiveCategory, searchQuery, inCategorySearchQuery]);

  // Reset search queries when changing tabs
  useEffect(() => {
    setCategorySearchQuery('');
    setInCategorySearchQuery('');
  }, [activeTab]);

  // Reset in-category search query when switching categories
  useEffect(() => {
    setInCategorySearchQuery('');
  }, [selectedMovieCategory, selectedSeriesCategory, selectedLiveCategory]);

  // Infinite scroll observer + automatic server-side page loading
  useEffect(() => {
    if (currentLoading) return;

    const loadNextServerPageIfNeeded = async (nextVisible: number) => {
      if (searchQuery.trim() || inCategorySearchQuery.trim() || currentSelectedCategory === 'favorites') return;

      if (activeTab === 'movies' && movieCatHasMore && !loadingMoreMoviesRef.current && nextVisible + 20 >= movieItems.length) {
        loadingMoreMoviesRef.current = true;
        try {
          const page = await xtreamApi.getCatalogPage(creds, 'movies', selectedMovieCategory, movieItems.length, 80);
          if (page.items.length > 0) {
            setMovieItems(prev => {
              const seen = new Set(prev.map(i => String(i.stream_id)));
              const fresh = page.items.filter((i: any) => !seen.has(String(i.stream_id)));
              return [...prev, ...fresh];
            });
          }
          setMovieCatHasMore(!!page.hasMore);
        } finally {
          loadingMoreMoviesRef.current = false;
        }
      } else if (activeTab === 'series' && seriesCatHasMore && !loadingMoreSeriesRef.current && nextVisible + 20 >= seriesItems.length) {
        loadingMoreSeriesRef.current = true;
        try {
          const page = await xtreamApi.getCatalogPage(creds, 'series', selectedSeriesCategory, seriesItems.length, 80);
          if (page.items.length > 0) {
            setSeriesItems(prev => {
              const seen = new Set(prev.map(i => String((i as any).series_id || (i as any).stream_id)));
              const fresh = page.items.filter((i: any) => !seen.has(String(i.series_id || i.stream_id)));
              return [...prev, ...fresh];
            });
          }
          setSeriesCatHasMore(!!page.hasMore);
        } finally {
          loadingMoreSeriesRef.current = false;
        }
      }
    };

    const observer = new IntersectionObserver((entries) => {
      if (entries[0].isIntersecting && !currentLoading) {
        setVisibleCount(prev => {
          const next = prev + 40;
          loadNextServerPageIfNeeded(next).catch(() => {});
          return next;
        });
      }
    }, { threshold: 0.1 });

    if (loadMoreRef.current) {
      observer.observe(loadMoreRef.current);
    }

    return () => observer.disconnect();
  }, [currentLoading, activeTab, selectedMovieCategory, selectedSeriesCategory, selectedLiveCategory, currentSelectedCategory, searchQuery, inCategorySearchQuery, movieItems.length, seriesItems.length, movieCatHasMore, seriesCatHasMore, creds]);

  const handleLogin = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setIsLoggingIn(true);
    setLoginError('');
    const formData = new FormData(e.currentTarget);
    const username = ((formData.get('username') as string) || '').trim();
    const password = ((formData.get('password') as string) || '').trim();

    const resellerServerUrl = activeReseller?.server_url?.trim();
    const validResellerUrl = resellerServerUrl && resellerServerUrl !== 'N/A' && !isSelfAppHost(resellerServerUrl)
      ? (resellerServerUrl.startsWith('http') ? resellerServerUrl : `https://${resellerServerUrl}`)
      : '';
    const primaryHost = (validResellerUrl || (creds.host && !isSelfAppHost(creds.host) ? creds.host : '') || DEFAULT_CREDENTIALS.host)
      .replace(/\/$/, '')
      .replace(/:8443(?=[\/?#]|$)/g, '');

    let userCreds = { host: primaryHost, username, password };

    const isValidAuth = (res: any) =>
      Boolean(res && typeof res === 'object' && (Number(res.user_info?.auth) === 1 || res.user_info?.status === 'Active'));

    const completeLogin = (loginCreds: XtreamCredentials, res: any) => {
      setCreds(loginCreds);
      if (res.user_info) setUserInfo(res.user_info);
      if (res.server_info) {
        setServerInfo(res.server_info);
        localStorage.setItem('iptv_server_info', JSON.stringify(res.server_info));
      }
      setIsLoggedIn(true);
      setShowLoginModal(false);
      setSelectedItem(null);
      localStorage.setItem('iptv_creds', JSON.stringify(loginCreds));
      localStorage.setItem('iptv_logged_in', 'true');
      trackUserActivity(username);
      sessionStorage.setItem(`tracked_session_${username.toLowerCase()}`, 'true');
    };

    try {
      let response: any = null;
      let primaryErr: any = null;

      try {
        response = await xtreamApi.login(userCreds);
      } catch (err: any) {
        primaryErr = err;
      }

      if (isValidAuth(response)) {
        completeLogin(userCreds, response);
        return;
      }

      // If primary host or global Firestore override failed/rejected, ALWAYS try canonical DEFAULT_CREDENTIALS.host directly bypassing global overrides
      const globalOverrideHost = typeof window !== 'undefined'
        ? ((window as any).activeServerUrl || (window as any).activeResellerServerUrl || (window as any).appSettingsDefaultServerUrl || '')
        : '';
      const shouldTryMasterFallback =
        primaryHost !== DEFAULT_CREDENTIALS.host ||
        (globalOverrideHost && globalOverrideHost.replace(/\/$/, '') !== DEFAULT_CREDENTIALS.host);

      if (shouldTryMasterFallback) {
        const fallbackCreds = { host: DEFAULT_CREDENTIALS.host, username, password };
        try {
          const fallbackRes = await xtreamApi.login(fallbackCreds, true);
          if (isValidAuth(fallbackRes)) {
            completeLogin(fallbackCreds, fallbackRes);
            return;
          }
          if (fallbackRes && typeof fallbackRes === 'object' && fallbackRes.user_info) {
            response = fallbackRes;
            primaryErr = null;
          }
        } catch (fallbackErr: any) {
          primaryErr = primaryErr || fallbackErr;
        }
      }

      if (primaryErr) {
        throw primaryErr;
      }

      setLoginError('Your username or password is not valid. Click here to register new account');
    } catch (error: any) {
      console.error('Login error:', error);
      const errBodyStr = String(error?.response?.data || error?.message || '').toLowerCase();
      if (error?.response?.status === 403 && errBodyStr.includes('banned')) {
        setLoginError('Connection temporarily blocked by server firewall. Please check your internet or try again shortly.');
      } else if (error?.response?.status === 404 || error?.response?.status === 401 || error?.response?.status === 403) {
        setLoginError('Your username or password is not valid. Click here to register new account');
      } else {
        setLoginError('Failed to connect to server. Please check your internet and credentials.');
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = () => {
    setCreds(DEFAULT_CREDENTIALS);
    setUserInfo(null);
    setServerInfo(null);
    setIsLoggedIn(false);
    localStorage.removeItem('iptv_creds');
    localStorage.removeItem('iptv_logged_in');
    localStorage.removeItem('iptv_server_info');
  };

  const formatExpiryDate = (expDateRaw: any) => {
    if (!expDateRaw || expDateRaw === 'null' || expDateRaw === '0') {
      return 'Unlimited / Lifetime';
    }
    const timestamp = Number(expDateRaw);
    if (isNaN(timestamp) || timestamp <= 0) {
      return expDateRaw || 'Unlimited';
    }
    try {
      const date = new Date(timestamp * 1000);
      return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
    } catch (e) {
      return expDateRaw;
    }
  };

  const formatCreationDate = (createdAtRaw: any) => {
    if (!createdAtRaw || createdAtRaw === 'null' || createdAtRaw === '0') {
      return 'N/A';
    }
    const timestamp = Number(createdAtRaw);
    if (isNaN(timestamp) || timestamp <= 0) {
      return createdAtRaw || 'N/A';
    }
    try {
      const date = new Date(timestamp * 1000);
      return date.toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      });
    } catch (e) {
      return createdAtRaw;
    }
  };

  const handleFetchFreeItemTmdbDetails = async () => {
    const isSeries = activeAdminTab === 'free_series';
    const tmdbId = isSeries ? newFreeSeries.tmdb_id : newFreeMovie.tmdb_id;
    if (!tmdbId || !tmdbId.trim()) {
      alert("Please enter a valid TMDB ID first!");
      return;
    }
    setIsFetchingTmdb(true);
    try {
      const details = await fetchTmdbDetailsById(tmdbId.trim(), isSeries);
      if (details) {
        if (isSeries) {
          setNewFreeSeries({
            ...newFreeSeries,
            name: details.name || '',
            poster_url: details.poster_url || '',
          });
        } else {
          setNewFreeMovie({
            ...newFreeMovie,
            name: details.name || '',
            poster_url: details.poster_url || '',
          });
        }
      } else {
        alert("Could not load details for this TMDB ID. Please verify the ID is correct.");
      }
    } catch (err) {
      console.error("Error autofetching TMDB details in admin:", err);
      alert("An error occurred while fetching details.");
    } finally {
      setIsFetchingTmdb(false);
    }
  };

  const handleAddReseller = async () => {
    if (!newReseller.subdomain || !newReseller.brand_name) {
      alert("Please fill all required fields (Subdomain/Domain keyword, Brand Name)");
      return;
    }
    try {
      if (editingResellerId) {
        await updateDoc(doc(db, 'resellers', editingResellerId), {
          ...newReseller,
          updatedAt: new Date().toISOString()
        });
        setEditingResellerId(null);
      } else {
        await addDoc(collection(db, 'resellers'), {
          ...newReseller,
          createdAt: new Date().toISOString()
        });
      }
      setNewReseller({
        subdomain: '',
        brand_name: '',
        tagline: '',
        whatsapp_number: '',
        whatsapp_group_link: '',
        whatsapp_channel_link: '',
        logo_url: '',
        server_url: '',
        download_url: '',
        app_link: '',
        password: '',
        license_type: '1 Year'
      });
    } catch (error) {
      console.error("Error saving reseller:", error);
      handleFirestoreError(error, OperationType.WRITE, 'resellers');
    }
  };

  const handleDeleteReseller = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this reseller?")) return;
    try {
      await deleteDoc(doc(db, 'resellers', id));
    } catch (error) {
      console.error("Error deleting reseller:", error);
      handleFirestoreError(error, OperationType.DELETE, `resellers/${id}`);
    }
  };

  const handleSaveResellerProfile = async () => {
    if (!loggedInReseller?.id) return;
    try {
      await updateDoc(doc(db, 'resellers', loggedInReseller.id), {
        tagline: tempResellerSettings.tagline,
        whatsapp_number: tempResellerSettings.whatsapp_number,
        whatsapp_group_link: tempResellerSettings.whatsapp_group_link,
        whatsapp_channel_link: tempResellerSettings.whatsapp_channel_link,
        server_url: tempResellerSettings.server_url,
        download_url: tempResellerSettings.download_url,
        proxy_url: tempResellerSettings.proxy_url || '',
        app_link: tempResellerSettings.app_link,
        logo_url: tempResellerSettings.logo_url,
        updatedAt: new Date().toISOString()
      });
      const updated = {
        ...loggedInReseller,
        tagline: tempResellerSettings.tagline,
        whatsapp_number: tempResellerSettings.whatsapp_number,
        whatsapp_group_link: tempResellerSettings.whatsapp_group_link,
        whatsapp_channel_link: tempResellerSettings.whatsapp_channel_link,
        server_url: tempResellerSettings.server_url,
        download_url: tempResellerSettings.download_url,
        proxy_url: tempResellerSettings.proxy_url || '',
        app_link: tempResellerSettings.app_link,
        logo_url: tempResellerSettings.logo_url
      };
      setLoggedInReseller(updated);
      if (typeof window !== 'undefined') {
        localStorage.setItem('logged_in_reseller', JSON.stringify(updated));
      }
      setIsEditingResellerProfile(false);
      alert("Settings saved successfully!");
    } catch (err) {
      console.error("Error saving reseller settings:", err);
      alert("An error occurred while saving your settings.");
    }
  };

  const handleAddFreeMovie = async () => {
    if (!newFreeMovie.name || !newFreeMovie.poster_url || !newFreeMovie.play_url) {
      alert("Please fill all required fields (Name, Poster URL, Play URL)");
      return;
    }
    try {
      if (editingMovieId) {
        await updateDoc(doc(db, 'free_movies', editingMovieId), {
          ...newFreeMovie,
          updatedAt: new Date().toISOString()
        });
        setEditingMovieId(null);
      } else {
        await addDoc(collection(db, 'free_movies'), {
          ...newFreeMovie,
          createdAt: new Date().toISOString()
        });
      }
      setNewFreeMovie({ tmdb_id: '', name: '', poster_url: '', play_url: '', download_url: '', is_embed: false, is_webpage: false, iframe_cropping: false, password: '', available_for_resellers: true });
    } catch (error) {
      console.error("Error saving free movie:", error);
    }
  };

  const handleDeleteFreeMovie = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this movie?")) return;
    try {
      await deleteDoc(doc(db, 'free_movies', id));
    } catch (error) {
      console.error("Error deleting free movie:", error);
    }
  };

  const handleAddLiveEvent = async () => {
    if (!newLiveEvent.name || !newLiveEvent.poster_url) {
      alert("Please fill all required fields (Name, Poster URL)");
      return;
    }
    const validChannels = newLiveEvent.channels.filter(ch => ch.play_url && ch.play_url.trim() !== '');
    if (validChannels.length === 0) {
      alert("Please add at least one channel with a play link (M3U8 link).");
      return;
    }
    try {
      if (editingLiveEventId) {
        await updateDoc(doc(db, 'live_events', editingLiveEventId), {
          name: newLiveEvent.name,
          poster_url: newLiveEvent.poster_url,
          channels: validChannels,
          available_for_resellers: newLiveEvent.available_for_resellers !== false,
          updatedAt: new Date().toISOString()
        });
        setEditingLiveEventId(null);
      } else {
        await addDoc(collection(db, 'live_events'), {
          name: newLiveEvent.name,
          poster_url: newLiveEvent.poster_url,
          channels: validChannels,
          available_for_resellers: newLiveEvent.available_for_resellers !== false,
          createdAt: new Date().toISOString()
        });
      }
      setNewLiveEvent({ name: '', poster_url: '', channels: [{ name: 'Urdu', play_url: '', is_embed: false, is_mpd: false, is_webpage: false, sandbox_disabled: false, iframe_cropping: false, show_live_viewer_count: false }], available_for_resellers: true });
    } catch (error) {
      console.error("Error saving live event:", error);
      alert("Failed to save live event.");
    }
  };

  const handleDeleteLiveEvent = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this live event?")) return;
    try {
      await deleteDoc(doc(db, 'live_events', id));
    } catch (error) {
      console.error("Error deleting live event:", error);
    }
  };



  const parseM3uPlaylist = (m3uText: string, seriesName: string): Record<string, any[]> => {
    const lines = m3uText.split('\n');
    const episodesBySeason: Record<string, any[]> = {};
    
    let currentGroup = '1';
    let title = '';
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;
      
      const upperLine = line.toUpperCase();
      if (upperLine.startsWith('#EXTINF:')) {
        // Parse info line
        // Check group-title attrs
        const groupMatch = line.match(/group-title="([^"]+)"/i);
        if (groupMatch) {
          const seasonNoMatch = groupMatch[1].match(/Season\s*(\d+)/i);
          currentGroup = seasonNoMatch ? seasonNoMatch[1] : groupMatch[1];
        } else {
          const tvgNameMatch = line.match(/tvg-name="([^"]+)"/i);
          if (tvgNameMatch) {
            const seasonNoMatch = tvgNameMatch[1].match(/Season\s*(\d+)/i);
            if (seasonNoMatch) currentGroup = seasonNoMatch[1];
          }
        }
        
        // Match string after comma (Episode title)
        const commaIdx = line.indexOf(',');
        if (commaIdx !== -1) {
          title = line.substring(commaIdx + 1).trim();
        } else {
          title = '';
        }
      } else if (upperLine.startsWith('#EXTGRP:')) {
        const groupVal = line.substring(8).trim();
        const seasonNoMatch = groupVal.match(/Season\s*(\d+)/i);
        currentGroup = seasonNoMatch ? seasonNoMatch[1] : groupVal;
      } else if (line.startsWith('#')) {
        continue;
      } else {
        // It's a streaming link
        const playUrl = getResellerAdjustedUrl(line);
        if (playUrl.startsWith('http')) {
          let seasonNum = currentGroup;
          
          // Try to discover season from title if group title wasn't numeric
          const seasonInTitle = title.match(/S(?:eason)?\s*(\d+)/i);
          if (seasonInTitle) {
            seasonNum = seasonInTitle[1];
          }
          
          let numericSeason = seasonNum.replace(/[^\d]/g, '');
          if (!numericSeason) {
            numericSeason = "1";
          }
          
          // Get episode number
          let epNum = '1';
          const epInTitle = title.match(/(?:E(?:pisode)?|Ep)\s*(\d+)/i) || title.match(/(?:^|\s|_)(\d+)(?:\s|_|$)/);
          if (epInTitle) {
            epNum = epInTitle[1];
          } else {
            const existingLen = episodesBySeason[numericSeason]?.length || 0;
            epNum = String(existingLen + 1);
          }

          // Format clean episode title if empty
          let cleanTitle = title || `Episode ${epNum}`;
          // Clean up redundantly long paths if the title matches stream names
          if (cleanTitle.startsWith('http') || cleanTitle.length > 80) {
            cleanTitle = `Episode ${epNum}`;
          }
          
          if (!episodesBySeason[numericSeason]) {
            episodesBySeason[numericSeason] = [];
          }
          
          episodesBySeason[numericSeason].push({
            id: `${numericSeason}-${epNum}-${episodesBySeason[numericSeason].length}`,
            title: cleanTitle,
            episode_num: epNum,
            play_url: playUrl,
            container_extension: playUrl.split('?')[0].split('.').pop() || 'mp4',
          });
        }
      }
    }
    
    // Sort seasons and episodes
    const sortedMap: Record<string, any[]> = {};
    Object.keys(episodesBySeason).sort((a,b)=>Number(a)-Number(b)).forEach(season => {
      sortedMap[season] = episodesBySeason[season].sort((a,b) => Number(a.episode_num) - Number(b.episode_num));
    });
    
    return sortedMap;
  };

  const handleM3uFileUpload = (e: React.ChangeEvent<HTMLInputElement>, isSeries: boolean) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (!text || text.trim() === '') {
        alert("Selected M3U file is empty.");
        return;
      }

      // Format filename into clean title fallback
      const cleanFileName = file.name
        .replace(/\.[^/.]+$/, "")
        .replace(/[-_]/g, " ")
        .replace(/\b\w/g, l => l.toUpperCase());

      if (isSeries) {
        const seriesName = newFreeSeries.name || cleanFileName;
        const parsedMap = parseM3uPlaylist(text, seriesName);
        
        const allEpisodes: any[] = [];
        Object.keys(parsedMap).forEach((seasonNum) => {
          const seasonEpisodes = parsedMap[seasonNum];
          seasonEpisodes.forEach((ep: any) => {
            allEpisodes.push({
              id: ep.id || `${seasonNum}-${ep.episode_num}-${Math.random().toString(36).substring(2, 7)}`,
              season: String(seasonNum),
              episode_num: String(ep.episode_num),
              title: ep.title || `Episode ${ep.episode_num}`,
              play_url: ep.play_url,
              container_extension: ep.container_extension || 'mp4'
            });
          });
        });

        if (allEpisodes.length === 0) {
          alert("Could not find any valid episode streams in this M3U file. Please ensure it contains #EXTINF tags and valid http/https stream URLs.");
          return;
        }

        setNewFreeSeries(prev => ({
          ...prev,
          name: prev.name && prev.name.trim() !== '' ? prev.name : cleanFileName,
          episodes: allEpisodes,
          playlist_url: '' // Clear remote M3U URL so local uploaded episodes take priority!
        }));

        const totalSeasons = Object.keys(parsedMap).length;
        setM3uUploadSuccessMsg(`🎉 Successfully imported "${file.name}"! Loaded ${allEpisodes.length} episodes across ${totalSeasons} season(s).`);
      } else {
        // Free Movies M3U file upload
        const lines = text.split('\n');
        let movieTitle = cleanFileName;
        let movieUrl = '';

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i].trim();
          if (line.toUpperCase().startsWith('#EXTINF:')) {
            const commaIdx = line.indexOf(',');
            if (commaIdx !== -1) {
              const extractedTitle = line.substring(commaIdx + 1).trim();
              if (extractedTitle) movieTitle = extractedTitle;
            }
          } else if (line.startsWith('http')) {
            movieUrl = line;
            break;
          }
        }

        if (!movieUrl) {
          alert("No valid streaming URL (http/https) found in the uploaded M3U file.");
          return;
        }

        setNewFreeMovie(prev => ({
          ...prev,
          name: prev.name || movieTitle,
          play_url: movieUrl
        }));

        setM3uUploadSuccessMsg(`🎉 Successfully loaded movie stream from "${file.name}"!`);
      }
    };

    reader.readAsText(file);
    e.target.value = '';
  };

  const handleSelectFreeMovieWithPass = (movie: any) => {
    if (movie.password && movie.password.trim() !== '' && !isAdminLoggedIn) {
      setPasswordProtectedItem({
        item: movie,
        type: 'movie',
        callback: () => {
          selectMedia(movie, 'free_movie');
        }
      });
      setEnteredPassword('');
      setPasswordError(false);
    } else {
      selectMedia(movie, 'free_movie');
    }
  };

  const handleSelectFreeSeriesWithPass = (series: any) => {
    if (series.password && series.password.trim() !== '' && !isAdminLoggedIn) {
      setPasswordProtectedItem({
        item: series,
        type: 'series',
        callback: () => {
          selectMedia(series, 'free_series');
        }
      });
      setEnteredPassword('');
      setPasswordError(false);
    } else {
      selectMedia(series, 'free_series');
    }
  };

  const handlePlayFreeSeries = async (series: any) => {
    setSelectedFreeSeries(series);
    setSelectedFreeSeason(null);
    if (series.playlist_url) {
      setIsM3uLoading(true);
      setFreeSeriesEpisodesMap(null);
      setPlayingFreeEpisode(null);
      setFreeSeriesActiveUrl('');
      try {
        const response = await axios.get(`/api/proxy?url=${encodeURIComponent(getResellerAdjustedUrl(series.playlist_url))}`);
        let m3uText = '';
        if (typeof response.data === 'string') {
          m3uText = response.data;
        } else if (response.data && typeof response.data.data === 'string') {
          m3uText = response.data.data;
        } else {
          m3uText = JSON.stringify(response.data);
        }
        
        const parsedMap = parseM3uPlaylist(m3uText, series.name);
        setFreeSeriesEpisodesMap(parsedMap);
        
        const seasons = Object.keys(parsedMap).sort((a,b)=>Number(a)-Number(b));
        if (seasons.length > 0) {
          const firstSeason = seasons[0];
          setSelectedFreeSeason(firstSeason);
          const firstEp = parsedMap[firstSeason]?.[0];
          if (firstEp) {
            setPlayingFreeEpisode({
              ...firstEp,
              season: firstSeason
            });
            setFreeSeriesActiveUrl(firstEp.play_url);
          }
        }
      } catch (err) {
        console.error("Error fetching or parsing M3U list:", err);
        // Fallback to single link if parsing fails or CORS proxy returns blank
        setFreeSeriesEpisodesMap(null);
        setPlayingFreeEpisode(null);
        setFreeSeriesActiveUrl(series.play_url || '');
      } finally {
        setIsM3uLoading(false);
      }
    } else if (series.episodes && series.episodes.length > 0) {
      const parsedMap: Record<string, any[]> = {};
      series.episodes.forEach((ep: any) => {
        const s = String(ep.season || '1');
        if (!parsedMap[s]) {
          parsedMap[s] = [];
        }
        parsedMap[s].push({
          id: ep.id || `ep_manual_${s}_${ep.episode_num}`,
          episode_num: ep.episode_num || '1',
          title: ep.title || `Episode ${ep.episode_num}`,
          play_url: ep.play_url,
          download_url: ep.download_url || ''
        });
      });
      // Sort episodes in each season by episode_num
      Object.keys(parsedMap).forEach((s) => {
        parsedMap[s].sort((a,b) => (Number(a.episode_num) || 0) - (Number(b.episode_num) || 0));
      });
      setFreeSeriesEpisodesMap(parsedMap);
      
      const seasons = Object.keys(parsedMap).sort((a,b)=>Number(a)-Number(b));
      if (seasons.length > 0) {
        const firstSeason = seasons[0];
        setSelectedFreeSeason(firstSeason);
        const firstEp = parsedMap[firstSeason]?.[0];
        if (firstEp) {
          setPlayingFreeEpisode({
            ...firstEp,
            season: firstSeason
          });
          setFreeSeriesActiveUrl(firstEp.play_url);
        }
      }
    } else {
      setFreeSeriesEpisodesMap(null);
      setPlayingFreeEpisode(null);
      setFreeSeriesActiveUrl(series.play_url || '');
    }
  };

  const getNextFreeEpisode = (currentEp: any) => {
    if (!currentEp || !freeSeriesEpisodesMap) return null;
    
    const currentSeason = currentEp.season || '1';
    const currentSeasonEps = freeSeriesEpisodesMap[currentSeason] || [];
    const currentIndex = currentSeasonEps.findIndex((e: any) => String(e.id) === String(currentEp.id));
    
    if (currentIndex !== -1 && currentIndex < currentSeasonEps.length - 1) {
      return {
        ...currentSeasonEps[currentIndex + 1],
        season: currentSeason
      };
    }
    
    // Move to next season
    const seasons = Object.keys(freeSeriesEpisodesMap).sort((a, b) => Number(a) - Number(b));
    const nextSeasonIdx = seasons.indexOf(currentSeason) + 1;
    if (nextSeasonIdx < seasons.length) {
      const nextSeason = seasons[nextSeasonIdx];
      const nextSeasonEps = freeSeriesEpisodesMap[nextSeason] || [];
      if (nextSeasonEps.length > 0) {
        return {
          ...nextSeasonEps[0],
          season: nextSeason
        };
      }
    }
    return null;
  };

  const handlePlayNextFreeEpisode = () => {
    const nextEp = getNextFreeEpisode(playingFreeEpisode);
    if (nextEp) {
      const resolved = resolveEpisodeInfo(nextEp, nextEp.season, tmdbEpisodesMap, tmdbDetails?.id);
      setPlayingFreeEpisode({
        ...nextEp,
        episode_num: resolved.episodeNum,
        tmdb_title: resolved.tmdbTitle,
        display_title: resolved.displayTitle
      });
      setFreeSeriesActiveUrl(nextEp.play_url);
    }
  };

  const handleSelectFreeEpisode = (episode: any, seasonNum: string) => {
    const resolved = resolveEpisodeInfo(episode, seasonNum, tmdbEpisodesMap, tmdbDetails?.id);
    setPlayingFreeEpisode({
      ...episode,
      season: seasonNum,
      episode_num: resolved.episodeNum,
      tmdb_title: resolved.tmdbTitle,
      display_title: resolved.displayTitle
    });
    setFreeSeriesActiveUrl(episode.play_url);
  };

  const handleDownloadFreeEpisode = (episode: any) => {
    if (!episode || !episode.play_url) return;
    const seasonStr = episode.season ? `S${episode.season}` : '';
    const epStr = episode.episode_num ? `E${episode.episode_num}` : '';
    const partStr = [seasonStr, epStr].filter(Boolean).join('');
    const separator = partStr ? ` - ${partStr}` : '';
    const epTitle = episode.title || `Episode ${episode.episode_num}`;
    const filename = `${selectedFreeSeries?.name || 'Series'}${separator} - ${epTitle}.${episode.container_extension || 'mp4'}`;
    triggerDownload(episode.play_url, filename);

    // Track free series download click
    if (selectedFreeSeries) {
      trackMediaPlayback(selectedFreeSeries, 'series', `${partStr || 'Episode'}: ${epTitle} (Download)`);
    }
  };

  const handleOpenFreeSeriesDownloadModal = async (series: any) => {
    if (!series) return;
    if (!series.playlist_url) {
      if (series.episodes && series.episodes.length > 0) {
        // We have manually added episodes! Populate the list directly instead of requesting M3U
        const list: any[] = [];
        series.episodes.forEach((ep: any) => {
          list.push({
            ...ep,
            id: ep.id || `ep_manual_${ep.season || '1'}_${ep.episode_num}`,
            episode_num: ep.episode_num || '1',
            title: ep.title || `Episode ${ep.episode_num}`,
            play_url: ep.play_url,
            download_url: ep.download_url || '',
            season: ep.season || '1'
          });
        });
        setFreeDownloadModalEpisodes(list);
        setShowFreeDownloadModal(true);
        setIsFreeDownloadLoading(false);
        return;
      }
      // Direct file download fallback for simple movies/series
      const filename = `${series.name || 'series'}.${series.play_url?.split('.').pop() || 'mp4'}`;
      triggerDownload(series.download_url || series.play_url, filename);
      return;
    }

    setShowFreeDownloadModal(true);
    setIsFreeDownloadLoading(true);
    setFreeDownloadModalEpisodes([]);

    try {
      const response = await axios.get(`/api/proxy?url=${encodeURIComponent(getResellerAdjustedUrl(series.playlist_url))}`);
      let m3uText = '';
      if (typeof response.data === 'string') {
        m3uText = response.data;
      } else if (response.data && typeof response.data.data === 'string') {
        m3uText = response.data.data;
      } else {
        m3uText = JSON.stringify(response.data);
      }
      
      const parsedMap = parseM3uPlaylist(m3uText, series.name);
      const list: any[] = [];
      Object.keys(parsedMap).sort((a, b) => Number(a) - Number(b)).forEach(season => {
        parsedMap[season].forEach(ep => {
          list.push({
            ...ep,
            season
          });
        });
      });
      setFreeDownloadModalEpisodes(list);
    } catch (err) {
      console.error("Error loading free series episodes for download modal:", err);
      alert("Could not load episodes. Please check your internet connection.");
      setShowFreeDownloadModal(false);
    } finally {
      setIsFreeDownloadLoading(false);
    }
  };

  const handleAddManualEpisode = () => {
    if (!manualEpisodeInput.play_url) {
      alert("Episode play URL is required");
      return;
    }
    const episodeNum = manualEpisodeInput.episode_num || '1';
    const seasonVal = manualEpisodeInput.season || '1';
    const titleVal = manualEpisodeInput.title.trim() || `Episode ${episodeNum}`;
    
    // Generate unique ID
    const newEpId = `ep_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    
    const newEp = {
      id: newEpId,
      season: seasonVal,
      episode_num: episodeNum,
      title: titleVal,
      play_url: manualEpisodeInput.play_url.trim(),
      download_url: manualEpisodeInput.download_url.trim()
    };
    
    // Append to free series episodes list
    const updatedEpisodes = [...(newFreeSeries.episodes || []), newEp];
    
    // Sort array by season and then by episode_num
    updatedEpisodes.sort((a, b) => {
      const sA = Number(a.season) || 1;
      const sB = Number(b.season) || 1;
      if (sA !== sB) return sA - sB;
      return (Number(a.episode_num) || 1) - (Number(b.episode_num) || 1);
    });
    
    setNewFreeSeries({
      ...newFreeSeries,
      episodes: updatedEpisodes
    });
    
    // Auto-increment episode number for the next addition
    const nextEpNum = (Number(episodeNum) + 1).toString();
    setManualEpisodeInput({
      season: seasonVal,
      episode_num: nextEpNum,
      title: '',
      play_url: '',
      download_url: ''
    });
  };

  const handleRemoveManualEpisode = (episodeId: string) => {
    const updatedEpisodes = (newFreeSeries.episodes || []).filter(ep => ep.id !== episodeId);
    setNewFreeSeries({
      ...newFreeSeries,
      episodes: updatedEpisodes
    });
  };

  const handleAddFreeSeries = async () => {
    const hasManualEpisodes = newFreeSeries.episodes && newFreeSeries.episodes.length > 0;
    if (!newFreeSeries.name || !newFreeSeries.poster_url || (!newFreeSeries.play_url && !newFreeSeries.playlist_url && !hasManualEpisodes)) {
      alert("Please fill name, poster URL, and either Streaming Link, Playlist M3U URL, or add at least one Manual Episode");
      return;
    }
    try {
      const finalSeries = {
        ...newFreeSeries,
        episodes: (newFreeSeries.playlist_url && newFreeSeries.playlist_url.trim() !== '') ? [] : newFreeSeries.episodes
      };

      if (editingSeriesId) {
        await updateDoc(doc(db, 'free_series', editingSeriesId), {
          ...finalSeries,
          updatedAt: new Date().toISOString()
        });
        setEditingSeriesId(null);
      } else {
        await addDoc(collection(db, 'free_series'), {
          ...finalSeries,
          createdAt: new Date().toISOString()
        });
      }
      setNewFreeSeries({ 
        tmdb_id: '', 
        name: '', 
        poster_url: '', 
        play_url: '', 
        download_url: '', 
        playlist_url: '', 
        is_embed: false, 
        is_webpage: false,
        iframe_cropping: false,
        password: '', 
        available_for_resellers: true,
        episodes: [] 
      });
      setM3uUploadSuccessMsg(null);
    } catch (error) {
      console.error("Error saving free series:", error);
    }
  };

  const handleDeleteFreeSeries = async (id: string) => {
    if (!window.confirm("Are you sure you want to delete this series?")) return;
    try {
      await deleteDoc(doc(db, 'free_series', id));
    } catch (error) {
      console.error("Error deleting free series:", error);
    }
  };

  const [copiedId, setCopiedId] = useState<string | null>(null);

  const formatVlcUrl = (url: string) => {
    if (!url) return '';
    const userAgent = navigator.userAgent || navigator.vendor || (window as any).opera;
    const isAndroid = /Android/i.test(userAgent);

    if (isAndroid) {
      // Use the exact Intent format requested for Android
      return `intent:${url}#Intent;package=org.videolan.vlc;type=video/*;end;`;
    }

    // Fallback for non-Android (Desktop/iOS)
    return `vlc:${url}`;
  };

  const getAutoplayUrl = (url: string | undefined | null) => {
    if (!url) return '';
    try {
      let fullUrl = url;
      if (!url.startsWith('http://') && !url.startsWith('https://') && !url.startsWith('//')) {
        fullUrl = 'https://' + url;
      }
      const parsedUrl = new URL(fullUrl);
      
      if (parsedUrl.hostname.includes('youtube.com') || parsedUrl.hostname.includes('youtu.be')) {
        parsedUrl.searchParams.set('autoplay', '1');
        parsedUrl.searchParams.set('mute', '0');
        parsedUrl.searchParams.set('playsinline', '1');
      } else if (parsedUrl.hostname.includes('vimeo.com')) {
        parsedUrl.searchParams.set('autoplay', '1');
        parsedUrl.searchParams.set('muted', '0');
        parsedUrl.searchParams.set('playsinline', '1');
      } else if (parsedUrl.hostname.includes('blogger.com')) {
        parsedUrl.searchParams.set('autoplay', 'true');
        parsedUrl.searchParams.set('muted', 'false');
      } else {
        parsedUrl.searchParams.set('autoplay', '1');
        parsedUrl.searchParams.set('autoPlay', 'true');
        parsedUrl.searchParams.set('autoplay_on_load', '1');
        parsedUrl.searchParams.set('autostart', 'true');
        parsedUrl.searchParams.set('mute', '0');
        parsedUrl.searchParams.set('muted', 'false');
        parsedUrl.searchParams.set('muted_state', '0');
        parsedUrl.searchParams.set('play', '1');
        parsedUrl.searchParams.set('volume', '100');
        parsedUrl.searchParams.set('playsinline', '1');
        parsedUrl.searchParams.set('sound', '1');
        parsedUrl.searchParams.set('unmute', 'true');
        parsedUrl.searchParams.set('audio', 'true');
      }
      return parsedUrl.toString();
    } catch (e) {
      const separator = url.includes('?') ? '&' : '?';
      return `${url}${separator}autoplay=1&autoPlay=true&autoplay_on_load=1&autostart=true&mute=0&muted=false&muted_state=0&play=1&volume=100&playsinline=1&sound=1&unmute=true&audio=true`;
    }
  };

  const triggerDownload = (url: string, filename: string) => {
    // Remove the download proxy and redirect directly to the original/reseller URL
    const finalUrl = getResellerAdjustedUrl(url, 'download');
    window.location.assign(finalUrl);
  };

  const handleAction = async (action: 'play' | 'download' | 'web_play' | 'copy', item: any, episodeId?: string, episodeExt?: string, isConfirmed = false) => {
    if (!isLoggedIn) {
      setShowLoginModal(true);
      return;
    }

    if (!creds.username || !creds.password) {
      alert("Please enter a valid username and password in settings.");
      return;
    }
    // Set the New Base URL - Use the current server host (main or reseller's server)
    const host = currentServerHost;

    const isLive = !!(item as any).stream_type && (item as any).stream_type === 'live';
    const isSeries = !!(episodeId || (item as any).series_id);
    
    // If it's a series but no episodeId is provided, we can't play/download it directly
    if (isSeries && !episodeId && action !== 'web_play') {
      console.warn("Cannot perform action on series without an episode ID");
      return;
    }

    const streamId = episodeId || (item as any).stream_id || (item as any).id;
    
    if (!streamId) {
      console.error("No stream ID found for item", item);
      alert("Could not find the video file for this item. Please try an episode instead.");
      setDownloading(null);
      return;
    }

    // Force Live TV channels strictly use .m3u8 format, Movies and Series use standard extensions from sever API (e.g. mp4, mkv, etc.)
    let ext = isLive ? 'm3u8' : (episodeExt || (item as any).container_extension || 'mp4');
    const type = isLive ? 'live' : (isSeries ? 'series' : 'movie');
    
    // Correct Xtream URL format: http://host:port/type/user/pass/id.ext
    const rawUrl = `${host}/${type}/${creds.username}/${creds.password}/${streamId}.${ext}`;
    const url = rawUrl.replace(/:8443(?=[\/?#]|$)/g, '');
    
    // Track premium playback analytics
    if (action === 'web_play' || action === 'play' || (action === 'download' && isConfirmed)) {
      const trackCategory = isLive ? 'live_event' : (isSeries ? 'series' : 'movie');
      let trackChannelName = undefined;
      
      if (isSeries && seriesInfo?.episodes) {
        // Find episode name
        let matchedEpName = null;
        for (const seasonNo of Object.keys(seriesInfo.episodes)) {
          const eps = seriesInfo.episodes[seasonNo];
          const found = eps?.find((e: any) => String(e.id) === String(streamId));
          if (found) {
            matchedEpName = `S${seasonNo} E${found.episode_num}: ${found.title}`;
            break;
          }
        }
        trackChannelName = matchedEpName || `Episode ID ${streamId}`;
      } else if (isLive) {
        trackChannelName = (item as any).name || 'Live Channel';
      }
      
      trackMediaPlayback(item, trackCategory, trackChannelName);
    }
    
    if (action === 'web_play') {
      const activeProxy = getActiveVideoProxy();
      let targetPlayUrl = url;

      // Only evaluate proxy for Movies and Web Series (VOD), NEVER for Live TV streams
      if (!isLive && !url.includes('/live/') && !url.includes('.m3u8')) {
        // Strip any existing proxy prefix if already wrapped
        let rawTarget = url;
        if (url.startsWith('https://lb3.hdsj.store:2053/?url=') || url.startsWith('http://lb3.hdsj.store:2053/?url=')) {
          rawTarget = url.replace(/^https?:\/\/lb3\.hdsj\.store:2053\/\?url=/, '');
        } else if (url.startsWith(activeProxy)) {
          rawTarget = url.substring(activeProxy.length);
        }

        // STRICT USER MANDATE:
        // - Proxy ONLY applies to http:// links (to prevent browser mixed content block)
        // - If link is https://, NEVER apply proxy! Player must receive original direct link!
        if (rawTarget.startsWith('http://')) {
          targetPlayUrl = `${activeProxy}${rawTarget}`;
        } else {
          // Pure direct https link
          targetPlayUrl = rawTarget;
        }
      }

      setWebPlayUrl(targetPlayUrl);
      setWebPlayTitle((item as any).name || (selectedItem as any)?.name || 'Title');
      
      // Find and set playingEpisode metadata if it's a web series
      if (isSeries && seriesInfo?.episodes) {
        let matchedEpisode = null;
        for (const seasonNo of Object.keys(seriesInfo.episodes)) {
          const eps = seriesInfo.episodes[seasonNo];
          const match = eps?.find((e: any) => String(e.id) === String(streamId));
          if (match) {
            matchedEpisode = {
              ...match,
              season: seasonNo
            };
            break;
          }
        }
        if (matchedEpisode) {
          const resolved = resolveEpisodeInfo(matchedEpisode, matchedEpisode.season, tmdbEpisodesMap, tmdbDetails?.id);
          setPlayingEpisode({
            ...matchedEpisode,
            episode_num: resolved.episodeNum,
            tmdb_title: resolved.tmdbTitle,
            display_title: resolved.displayTitle
          });
        } else {
          // Fallback if seriesInfo doesn't contain the episode ID
          setPlayingEpisode({ episode_num: 'Active', title: 'Web Episode' });
        }
      } else {
        setPlayingEpisode(null);
      }

      setShowWebPlayer(true);
      return;
    }

    if (action === 'download' && !isConfirmed) {
      if (downloading) {
        alert("Another download is already in progress. Please wait for it to complete.");
        return;
      }
      setPendingDownload({ item, episodeId, episodeExt });
      setShowDownloadConfirm(true);
      return;
    }

    if (action === 'copy') {
      try {
        await navigator.clipboard.writeText(url);
        setCopiedId(streamId);
        setTimeout(() => setCopiedId(null), 2000);
      } catch (err) {
        console.error('Failed to copy: ', err);
      }
      return;
    }

    if (action === 'download') {
      setDownloading(streamId);
      const filename = `${(item as any).name || 'video'}.${ext}`;
      triggerDownload(url, filename);

      // Reset after some time since we can't track completion
      setTimeout(() => setDownloading(null), 30000);
      return;
    } else {
      if (downloading) {
        alert("Download in progress. Please wait for it to complete before playing content.");
        return;
      }
      const userAgent = navigator.userAgent || navigator.vendor || (window as any).opera;
      const isMobile = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(userAgent);
      const isAndroid = /Android/i.test(userAgent);
      const isIOS = /iPhone|iPad|iPod/i.test(userAgent);

      if (isMobile) {
        if (isAndroid) {
          // Use the consolidated VLC Intent/scheme formatter
          window.location.href = formatVlcUrl(url);
        } else if (isIOS) {
          // iOS - try vlc:// as a common player scheme
          const vlcUrl = formatVlcUrl(url);
          window.location.href = vlcUrl;
        } else {
          window.open(url, '_blank');
        }
      } else {
        // Desktop/PC - use vlc:// protocol scheme
        const vlcUrl = formatVlcUrl(url);
        window.location.href = vlcUrl;
      }
    }
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#020617] text-white selection:bg-cyan-500/30 selection:text-cyan-200 overflow-x-hidden max-w-full">
      <AnimatePresence>
        {showIntro && (
          <IntroLoading 
            progress={introProgress} 
            brandName={currentBrandName}
            isResellersLoading={isResellersLoading}
            onComplete={() => {
              setShowIntro(false);
              localStorage.setItem('has_seen_intro', 'true');
            }} 
          />
        )}
      </AnimatePresence>

      {/* Header */}
      <header className="sticky top-0 z-50 bg-slate-950/90 backdrop-blur-xl border-b border-white/10 px-3 md:px-6 h-14 md:h-16 flex items-center justify-between shadow-lg shadow-black/40 max-w-full overflow-hidden">
        <div className={cn("flex items-center gap-4 md:gap-8 shrink-0 min-w-0", isSearchOpen && "hidden sm:flex")}>
          <div className="flex flex-col justify-center -space-y-0.5 min-w-0">
            <h1 className="text-base sm:text-lg md:text-2xl font-display font-bold text-gradient tracking-tighter flex items-center italic leading-none truncate">
              {renderBrandName(currentBrandName)}
            </h1>
            <span className="text-[7px] sm:text-[8px] md:text-[10px] text-cyan-400/70 font-bold uppercase tracking-[0.2em] italic leading-none pl-0.5 mt-0.5 truncate">Premium Experience</span>
          </div>
          <nav className="hidden md:flex items-center gap-6">
            <button 
              onClick={() => { setActiveTab('home'); setSearchQuery(''); }}
              className={cn(
                "flex items-center gap-2 text-sm font-medium transition-all hover:scale-105 cursor-pointer",
                activeTab === 'home' ? "text-cyan-400 font-bold" : "text-white/60 hover:text-white"
              )}
            >
              <Home size={18} /> Home
            </button>
            <button 
              onClick={() => { setActiveTab('movies'); setSelectedMovieCategory('0'); setSearchQuery(''); }}
              className={cn(
                "flex items-center gap-2 text-sm font-medium transition-all hover:scale-105 cursor-pointer",
                activeTab === 'movies' ? "text-cyan-400 font-bold" : "text-white/60 hover:text-white"
              )}
            >
              <Film size={18} /> Movies
            </button>
            <button 
              onClick={() => { setActiveTab('series'); setSelectedSeriesCategory('0'); setSearchQuery(''); }}
              className={cn(
                "flex items-center gap-2 text-sm font-medium transition-all hover:scale-105 cursor-pointer",
                activeTab === 'series' ? "text-cyan-400 font-bold" : "text-white/60 hover:text-white"
              )}
            >
              <Tv size={18} /> Web Series
            </button>
            <button 
              onClick={() => { setActiveTab('live'); setSelectedLiveCategory('0'); setSearchQuery(''); }}
              className={cn(
                "flex items-center gap-2 text-sm font-medium transition-all hover:scale-105 cursor-pointer",
                activeTab === 'live' ? "text-cyan-400 font-bold" : "text-white/60 hover:text-white"
              )}
            >
              <LayoutGrid size={18} /> Live TV
            </button>
            <button 
              onClick={() => { setActiveTab('free'); setActiveFreeTab('menu'); setSearchQuery(''); }}
              className={cn(
                "flex items-center gap-2 text-sm font-medium transition-all hover:scale-105 cursor-pointer",
                activeTab === 'free' ? "text-cyan-400 font-bold" : "text-white/60 hover:text-white"
              )}
            >
              <div className="relative">
                <Play size={18} className="fill-current opacity-40 group-hover:opacity-100 transition-opacity" />
                <div className="absolute -top-1 -right-1 w-2 h-2 bg-red-600 rounded-full animate-pulse border border-black" />
              </div>
               Watch Free
            </button>

            {isLoggedIn && (
              <button 
                onClick={() => setShowRequestModal(true)}
                className="flex items-center gap-2 text-xs md:text-sm font-bold transition-all hover:scale-105 cursor-pointer text-amber-400 hover:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 px-3.5 py-1.5 rounded-full border border-amber-500/30 shadow-sm shadow-amber-500/10"
                title="Request Movies or Web Series"
              >
                <MessageSquarePlus size={16} className="text-amber-400 animate-pulse" /> Request Movie/Series
              </button>
            )}

            {/* Refresh / Update Content Button (Desktop: 24/7 Auto-Update + Manual) */}
            <button 
              onClick={() => setShowRefreshConfirm(true)}
              disabled={isRefreshingContent}
              className="flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 hover:text-cyan-300 transition-all hover:scale-105 active:scale-95 cursor-pointer shrink-0 shadow-sm shadow-cyan-500/10 disabled:opacity-50 text-xs font-bold"
              title={`24/7 Auto-Update Active (Every 5 mins) | Last Updated: ${lastDataUpdatedTime.toLocaleTimeString()}`}
            >
              <RefreshCw size={14} className={cn("transition-transform shrink-0", isRefreshingContent && "animate-spin text-cyan-300")} />
              <span className="hidden xl:inline text-[11px] font-black uppercase tracking-wider">Update Data</span>
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shrink-0" title="24/7 Auto-Sync Active (5 min)" />
            </button>

          </nav>
        </div>

        <div className="flex items-center gap-2 md:gap-3.5 shrink-0 min-w-0">
          {loggedInReseller && (
            <button 
              onClick={() => setShowResellerModal(true)}
              className="flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/40 text-[10px] sm:text-xs font-bold transition-all shadow-sm shadow-purple-500/20 shrink-0 active:scale-95 cursor-pointer"
              title={`Open ${loggedInReseller.brand_name} Reseller Panel`}
            >
              <Shield size={13} className="text-purple-400 shrink-0" />
              <span className="hidden sm:inline">{loggedInReseller.brand_name}</span>
              <span className="sm:hidden">Reseller</span>
            </button>
          )}

          <button 
            onClick={() => setShowAdminLogin(true)}
            className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 md:w-10 md:h-10 rounded-full bg-white/5 hover:bg-white/10 border border-white/10 text-white/40 hover:text-white transition-all hover:scale-105 active:scale-95 cursor-pointer shrink-0"
            title="Settings & Admin Portal"
          >
            <Settings size={15} className="sm:w-4 sm:h-4 md:w-5 md:h-5" />
          </button>

          {isLoggedIn && (
            <button 
              onClick={() => setShowRequestModal(true)}
              className="md:hidden flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-amber-500/15 border border-amber-500/40 text-amber-400 hover:bg-amber-500/25 transition-all cursor-pointer shrink-0"
              title="Request Movie or Series"
            >
              <MessageSquarePlus size={16} />
            </button>
          )}

          {/* Mobile Refresh Content Button */}
          <button 
            onClick={() => setShowRefreshConfirm(true)}
            disabled={isRefreshingContent}
            className="md:hidden flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-cyan-500/15 border border-cyan-500/40 text-cyan-400 hover:bg-cyan-500/25 transition-all cursor-pointer shrink-0 disabled:opacity-50"
            title={`24/7 Auto-Update Active (Every 5m) | Last: ${lastDataUpdatedTime.toLocaleTimeString()}`}
          >
            <RefreshCw size={15} className={cn("transition-transform", isRefreshingContent && "animate-spin text-cyan-300")} />
          </button>
          <AnimatePresence initial={false} mode="wait">
            {!isSearchOpen ? (
              <motion.button 
                key="search-trigger-btn"
                type="button"
                onClick={() => setIsSearchOpen(true)}
                initial={{ scale: 0.9, opacity: 0 }}
                animate={{ scale: 1, opacity: 1 }}
                exit={{ scale: 0.9, opacity: 0 }}
                transition={{ duration: 0.15 }}
                className="w-8 h-8 sm:w-9 sm:h-9 md:w-10 md:h-10 rounded-full bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-black flex items-center justify-center transition-all hover:scale-105 active:scale-95 shadow-md shadow-cyan-500/20 cursor-pointer shrink-0"
                title="Search Movies, Series & Live TV"
              >
                <Search size={16} className="stroke-[2.5] sm:w-4 sm:h-4 md:w-5 md:h-5" />
              </motion.button>
            ) : (
              <motion.form 
                key="search-input-form"
                onSubmit={handleExecuteSearch} 
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                transition={{ duration: 0.15, ease: "easeOut" }}
                className="flex items-center gap-1.5 sm:gap-2 bg-slate-900/95 border border-cyan-500/50 rounded-full h-8 sm:h-9 md:h-10 px-2.5 sm:px-3 shadow-lg shadow-cyan-500/20 max-w-full overflow-hidden shrink"
              >
                <Search size={15} className="text-cyan-400 shrink-0 pointer-events-none" />
                <input 
                  type="text"
                  autoFocus
                  placeholder="Search movies, series..."
                  value={searchQuery}
                  onChange={(e) => handleSearchChange(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      handleExecuteSearch(e);
                    }
                  }}
                  className="bg-transparent text-xs md:text-sm text-white placeholder:text-white/40 focus:outline-none w-28 xs:w-36 sm:w-52 md:w-64 min-w-0"
                />
                <button 
                  type="submit"
                  className="bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-black font-extrabold px-2.5 sm:px-3 py-1 rounded-full text-xs transition-all hover:scale-105 active:scale-95 shrink-0 cursor-pointer flex items-center gap-1 shadow-sm h-6 sm:h-7"
                >
                  <Search size={12} className="stroke-[2.5]" />
                  <span className="hidden sm:inline">Search</span>
                </button>
                <button 
                  type="button"
                  onClick={() => {
                    setIsSearchOpen(false);
                    handleClearSearch();
                  }}
                  className="p-1 text-white/50 hover:text-white hover:bg-white/10 rounded-full transition-all cursor-pointer shrink-0"
                  title="Close Search Bar"
                >
                  <X size={15} />
                </button>
              </motion.form>
            )}
          </AnimatePresence>
          
          {isLoggedIn ? (
            <div className="flex items-center gap-2 md:gap-3">
              <button
                onClick={() => setShowProfileModal(true)}
                className="flex items-center gap-2.5 bg-white/5 hover:bg-white/10 border border-white/15 hover:border-white/25 rounded-full pr-3.5 pl-1 py-1 h-9 md:h-10 transition-all group cursor-pointer"
                title="View Profile Details"
                id="profile-trigger-btn"
              >
                <div className="w-7 h-7 md:w-8 md:h-8 rounded-full bg-[#083344] overflow-hidden flex items-center justify-center select-none shrink-0 border border-cyan-400/50 shadow-[0_0_8px_rgba(6,182,212,0.3)]">
                  {renderAvatar(profileData.avatarId, profileData.customAvatar)}
                </div>
                <span className="text-xs text-white/90 font-medium group-hover:text-[#00D1FF] transition-colors hidden sm:inline-block">
                  {creds.username}
                </span>
              </button>
              
              <button 
                onClick={handleLogout}
                className="p-2 hover:bg-white/10 rounded-full transition-all hover:rotate-12 text-white/60 hover:text-white flex items-center justify-center w-9 h-9 md:w-10 md:h-10"
                title="Logout"
                id="logout-btn"
              >
                <LogOut size={18} className="md:w-5 md:h-5" />
              </button>
            </div>
          ) : (
            <button 
              onClick={() => setShowLoginModal(true)}
              className="h-9 md:h-10 px-3.5 md:px-5 rounded-full bg-cyan-600 hover:bg-cyan-500 text-xs md:text-sm font-semibold text-white flex items-center gap-2 transition-all shadow-md shadow-cyan-900/30 active:scale-95 shrink-0 cursor-pointer"
            >
              <LogIn size={15} className="stroke-[2.5]" />
              <span>Login</span>
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 p-4 md:p-6 space-y-6 md:space-y-8 pb-24 md:pb-8">
        {selectedPlatform ? (
          /* Standalone OTT Platform Catalog Page - High Performance Native Scroll */
          <div className="space-y-6 min-h-screen gpu">
            {/* Header Banner with Platform Styling */}
            <div className={`p-4 sm:p-6 bg-gradient-to-r ${selectedPlatform.bg_gradient} rounded-3xl border border-white/10 shadow-xl flex flex-col gap-4 relative overflow-hidden`}>
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3 sm:gap-4 flex-wrap">
                  <button
                    onClick={() => setSelectedPlatform(null)}
                    className="flex items-center gap-2 px-4 py-2 rounded-full bg-black/70 hover:bg-black text-white/90 hover:text-white border border-white/20 transition-transform duration-200 hover:scale-105 active:scale-95 cursor-pointer shadow-lg text-xs sm:text-sm font-bold shrink-0"
                  >
                    <ArrowLeft size={16} />
                    <span>Back to Home</span>
                  </button>

                  <div className="flex items-center gap-3">
                    {selectedPlatform.logo_url ? (
                      <img
                        src={selectedPlatform.logo_url}
                        alt={selectedPlatform.name}
                        referrerPolicy="no-referrer"
                        loading="eager"
                        decoding="async"
                        className="h-8 sm:h-11 max-w-[150px] sm:max-w-[200px] object-contain filter drop-shadow-md"
                        onError={(e) => {
                          (e.target as HTMLElement).style.display = 'none';
                          const parent = (e.target as HTMLElement).parentElement;
                          if (parent) {
                            const fallback = parent.querySelector('.platform-page-logo-fallback');
                            if (fallback) fallback.classList.remove('hidden');
                          }
                        }}
                      />
                    ) : null}
                    <h2 className={`platform-page-logo-fallback ${selectedPlatform.logo_url ? 'hidden' : ''} text-2xl sm:text-3xl font-display font-black ${selectedPlatform.text_color}`}>
                      {selectedPlatform.name}
                    </h2>
                    <span className={`px-2.5 py-1 rounded-full text-[10px] sm:text-xs font-black uppercase tracking-wider text-white ${selectedPlatform.badge_color} shadow-md`}>
                      Official Catalog
                    </span>
                  </div>
                </div>

                {/* Filter Controls Bar */}
                <div className="flex items-center gap-2 flex-wrap">
                  {/* Media Type Segmented Switch */}
                  <div className="flex items-center p-1 rounded-xl bg-black/60 border border-white/10">
                    {(['all', 'movie', 'tv'] as const).map((type) => (
                      <button
                        key={type}
                        onClick={() => setPlatformMediaType(type)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-extrabold uppercase transition-colors duration-200 cursor-pointer ${
                          platformMediaType === type
                            ? `${selectedPlatform.badge_color} text-white shadow-md`
                            : 'text-zinc-400 hover:text-white'
                        }`}
                      >
                        {type === 'all' ? 'All Content' : type === 'movie' ? 'Movies' : 'Web Series'}
                      </button>
                    ))}
                  </div>

                  {/* Sort Selector */}
                  <select
                    value={platformSortBy}
                    onChange={(e) => setPlatformSortBy(e.target.value)}
                    className="px-3 py-2 rounded-xl bg-black/70 border border-white/15 text-xs font-bold text-white focus:outline-none focus:border-cyan-400 cursor-pointer"
                  >
                    <option value="popularity.desc">Most Popular</option>
                    <option value="vote_average.desc">Top Rated</option>
                    <option value="primary_release_date.desc">New Releases</option>
                  </select>
                </div>
              </div>

              {/* Sub-header Filter & Search bar */}
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 pt-2 border-t border-white/10">
                <div className="relative flex-1 max-w-md">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-zinc-400" size={15} />
                  <input
                    type="text"
                    placeholder={`Search within ${selectedPlatform.name}...`}
                    value={platformSearchQuery}
                    onChange={(e) => setPlatformSearchQuery(e.target.value)}
                    className="w-full pl-10 pr-8 py-2 rounded-xl bg-black/60 border border-white/15 text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-cyan-400 font-medium"
                  />
                  {platformSearchQuery && (
                    <button
                      onClick={() => setPlatformSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Catalog Content Grid */}
            <div className="space-y-6">
              {loadingPlatformMedia ? (
                <div className="flex flex-col items-center justify-center py-28 gap-4 bg-white/5 rounded-3xl border border-white/5">
                  <Loader2 className="animate-spin text-cyan-400" size={38} />
                  <p className="text-zinc-400 text-sm font-medium">Fetching {selectedPlatform.name} content...</p>
                </div>
              ) : (() => {
                const searchQueryTrim = platformSearchQuery.trim().toLowerCase();
                let filtered: any[] = [];

                if (!searchQueryTrim) {
                  filtered = platformItems.filter((item) => {
                    if (platformMediaType === 'movie' && item.media_type !== 'movie') return false;
                    if (platformMediaType === 'tv' && item.media_type !== 'tv') return false;
                    return true;
                  });
                } else {
                  // 1. Search across ALL IPTV Movies in user's playlist
                  const iptvMoviesMatched = (platformMediaType === 'all' || platformMediaType === 'movie')
                    ? movieItems
                        .filter(m => m.name && m.name.toLowerCase().includes(searchQueryTrim))
                        .slice(0, 50)
                        .map(m => ({
                          id: `iptv_movie_${m.stream_id}`,
                          title: m.name,
                          poster_url: m.stream_icon,
                          rating: m.rating ? parseFloat(m.rating) : undefined,
                          media_type: 'movie' as const,
                          rawStream: m
                        }))
                    : [];

                  // 2. Search across ALL IPTV Series in user's playlist
                  const iptvSeriesMatched = (platformMediaType === 'all' || platformMediaType === 'tv')
                    ? seriesItems
                        .filter(s => s.name && s.name.toLowerCase().includes(searchQueryTrim))
                        .slice(0, 50)
                        .map(s => ({
                          id: `iptv_series_${s.series_id}`,
                          title: s.name,
                          poster_url: s.cover,
                          rating: s.rating ? parseFloat(s.rating) : undefined,
                          media_type: 'tv' as const,
                          rawSeries: s
                        }))
                    : [];

                  // 3. Search across Free Movies
                  const freeMoviesMatched = (platformMediaType === 'all' || platformMediaType === 'movie')
                    ? (displayedFreeMovies || [])
                        .filter((fm: any) => fm.name && fm.name.toLowerCase().includes(searchQueryTrim))
                        .map((fm: any) => ({
                          id: `free_movie_${fm.id}`,
                          title: fm.name,
                          poster_url: fm.poster_url,
                          media_type: 'movie' as const,
                          rawFreeMovie: fm
                        }))
                    : [];

                  // 4. Search across Free Series
                  const freeSeriesMatched = (platformMediaType === 'all' || platformMediaType === 'tv')
                    ? (displayedFreeSeries || [])
                        .filter((fs: any) => fs.name && fs.name.toLowerCase().includes(searchQueryTrim))
                        .map((fs: any) => ({
                          id: `free_series_${fs.id}`,
                          title: fs.name,
                          poster_url: fs.poster_url,
                          media_type: 'tv' as const,
                          rawFreeSeries: fs
                        }))
                    : [];

                  // 5. Filter loaded platform items
                  const platformItemsMatched = platformItems.filter(item => {
                    if (platformMediaType === 'movie' && item.media_type !== 'movie') return false;
                    if (platformMediaType === 'tv' && item.media_type !== 'tv') return false;
                    return item.title.toLowerCase().includes(searchQueryTrim);
                  });

                  // 6. Live TMDB Search API results
                  const tmdbApiMatched = searchedTmdbPlatformResults;

                  const combined = [
                    ...iptvMoviesMatched,
                    ...iptvSeriesMatched,
                    ...freeMoviesMatched,
                    ...freeSeriesMatched,
                    ...platformItemsMatched,
                    ...tmdbApiMatched
                  ];

                  const seenTitles = new Set<string>();
                  for (const item of combined) {
                    const norm = (item.title || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                    if (norm && !seenTitles.has(norm)) {
                      seenTitles.add(norm);
                      filtered.push(item);
                    }
                  }
                }

                if (filtered.length === 0 && !isSearchingPlatformTmdb) {
                  return (
                    <div className="text-center py-20 bg-white/5 rounded-3xl border border-white/5 space-y-3">
                      <Film size={40} className="mx-auto text-zinc-600" />
                      <h4 className="text-lg font-bold text-white">No items found</h4>
                      <p className="text-zinc-400 text-xs max-w-md mx-auto">
                        No title matches "{platformSearchQuery}" on {selectedPlatform.name}.
                      </p>
                    </div>
                  );
                }

                return (
                  <div className="space-y-8">
                    {/* High-performance GPU accelerated 4-column layout with content-visibility */}
                    <div className="grid grid-cols-4 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2 sm:gap-4">
                      {filtered.map((item, idx) => (
                        <div
                          key={`platform-item-${item.id}-${idx}`}
                          onClick={() => {
                            if (item.rawStream || item.rawSeries) {
                              selectMedia(item.rawStream || item.rawSeries, 'selectedItem');
                            } else if (item.rawFreeMovie) {
                              selectMedia(item.rawFreeMovie, 'free_movie');
                            } else if (item.rawFreeSeries) {
                              selectMedia(item.rawFreeSeries, 'free_series');
                            } else {
                              handleTrendingClick(item, item.media_type === 'tv');
                            }
                          }}
                          style={{ contentVisibility: 'auto', containIntrinsicSize: '0 200px' }}
                          className="group cursor-pointer space-y-1 sm:space-y-1.5 transition-transform duration-200 hover:-translate-y-1 active:scale-95 gpu"
                        >
                          <div className="aspect-[2/3] bg-zinc-900 rounded-lg sm:rounded-2xl overflow-hidden border border-white/10 group-hover:border-cyan-400/80 shadow-md transition-colors duration-200 relative">
                            <img
                              src={item.poster_url || 'https://picsum.photos/seed/movie/400/600'}
                              alt={item.title}
                              loading="lazy"
                              decoding="async"
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300 gpu"
                              onError={(e) => { (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/movie/400/600?blur=1'; }}
                            />

                            {/* Media Type Badge - Solid background for GPU performance */}
                            <span className="absolute top-1 left-1 sm:top-2 sm:left-2 z-20 px-1 py-0.5 sm:px-2 sm:py-0.5 rounded-md sm:rounded-full bg-zinc-950/90 border border-white/10 text-[7px] sm:text-[9px] font-black uppercase text-cyan-300">
                              {item.media_type === 'tv' ? 'Series' : 'Movie'}
                            </span>

                            {/* Rating Badge - Solid background for GPU performance */}
                            {item.rating && (
                              <span className="absolute top-1 right-1 sm:top-2 sm:right-2 z-20 px-1 py-0.5 sm:px-2 sm:py-0.5 rounded-md sm:rounded-full bg-zinc-950/90 border border-white/10 text-[7px] sm:text-[9px] font-bold text-yellow-400 flex items-center gap-0.5">
                                ★ {item.rating}
                              </span>
                            )}

                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-200 flex flex-col justify-end p-1.5 sm:p-4">
                              <div className="flex items-center gap-1 sm:gap-2 bg-cyan-500 text-black px-2 py-1 sm:px-4 sm:py-2 rounded-full text-[9px] sm:text-xs font-bold mx-auto shadow-md transform translate-y-2 group-hover:translate-y-0 transition-transform duration-200">
                                <Play size={10} fill="currentColor" className="sm:w-3 sm:h-3" /> Play
                              </div>
                            </div>
                          </div>

                          <div className="px-0.5">
                            <h4 className="text-[10px] sm:text-xs font-bold line-clamp-2 leading-tight group-hover:text-cyan-400 transition-colors uppercase tracking-wide">
                              {item.title}
                            </h4>
                            {item.year && (
                              <p className="text-[8px] sm:text-[10px] text-zinc-500 font-semibold mt-0.5">{item.year}</p>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>

                    {/* Load More Button */}
                    {hasMorePlatformMedia && !platformSearchQuery && (
                      <div className="flex justify-center pt-6 pb-12">
                        <button
                          onClick={handleLoadMorePlatformMedia}
                          disabled={loadingMorePlatformMedia}
                          className="flex items-center gap-2 px-8 py-3 rounded-full bg-cyan-500 hover:bg-cyan-400 text-black font-extrabold text-xs uppercase tracking-wider transition-all duration-200 hover:scale-105 active:scale-95 disabled:opacity-50 cursor-pointer shadow-lg shadow-cyan-500/20"
                        >
                          {loadingMorePlatformMedia ? (
                            <>
                              <Loader2 size={16} className="animate-spin" />
                              <span>Loading More Content...</span>
                            </>
                          ) : (
                            <span>Load More {selectedPlatform.name} Titles</span>
                          )}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          </div>
        ) : activeTab === 'search' ? (
          <div className="space-y-8 animate-fadeIn">
            {/* Search Page Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 glass-dark rounded-3xl border border-white/10 shadow-2xl bg-gradient-to-r from-cyan-950/40 via-slate-900/60 to-purple-950/40">
              <div className="space-y-2">
                <div className="flex items-center gap-2 text-cyan-400 text-xs font-bold uppercase tracking-widest">
                  <Search size={14} className="animate-pulse" />
                  <span>Master Search Engine</span>
                </div>
                <h2 className="text-2xl md:text-4xl font-display font-extrabold text-white tracking-tight">
                  Results for <span className="text-transparent bg-clip-text bg-gradient-to-r from-cyan-400 via-blue-400 to-purple-400">"{executedSearchQuery || searchQuery}"</span>
                </h2>
                <p className="text-xs md:text-sm text-white/50 font-medium">
                  Found <span className="text-cyan-400 font-bold">{searchMoviesResults.length + searchSeriesResults.length + searchLiveResults.length}</span> matching titles across Movies, Web Series, and Live TV.
                </p>
              </div>

              <div className="flex items-center gap-3 shrink-0">
                <button
                  onClick={handleClearSearch}
                  className="flex items-center gap-2 bg-white/10 hover:bg-white/20 border border-white/15 px-5 py-2.5 rounded-full text-xs font-bold text-white transition-all hover:scale-105 active:scale-95 cursor-pointer"
                >
                  <X size={14} /> Clear Search
                </button>
              </div>
            </div>

            {/* 3-Column Master Results Layout */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 lg:gap-8 items-start">
              
              {/* COLUMN 1: MOVIES */}
              <div className="space-y-4 bg-black/40 p-4 md:p-5 rounded-3xl border border-white/10 backdrop-blur-md shadow-xl">
                <div className="flex items-center justify-between pb-3 border-b border-white/10">
                  <h3 className="text-lg md:text-xl font-display font-bold text-white flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-cyan-400 shadow-[0_0_10px_#22d3ee]" />
                    <Film size={20} className="text-cyan-400" />
                    <span>Movies</span>
                  </h3>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-cyan-500/10 text-cyan-400 border border-cyan-500/20">
                    {searchMoviesResults.length} Found
                  </span>
                </div>

                {searchMoviesResults.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center text-white/40 space-y-2">
                    <Film size={36} className="opacity-30" />
                    <p className="text-xs font-medium">No movies matching "{executedSearchQuery || searchQuery}"</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-3.5 max-h-[75vh] overflow-y-auto pr-1 no-scrollbar">
                    {searchMoviesResults.map((item: any, idx: number) => (
                      <motion.div
                        key={`search-m-${item.stream_id || item.id}-${idx}`}
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => handleMasterSearchItemClick(item)}
                        className="group cursor-pointer relative bg-white/5 hover:bg-white/10 rounded-2xl overflow-hidden border border-white/10 hover:border-cyan-400/60 transition-all shadow-lg hover:shadow-cyan-500/20 flex flex-col"
                      >
                        <div className="relative aspect-[2/3] w-full overflow-hidden bg-black/60">
                          <img
                            src={enrichedSearchPosters[item.stream_id]?.poster || item.stream_icon || item.poster_url || item.poster || 'https://picsum.photos/seed/movie/300/450'}
                            alt={item.name || item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            onError={(e) => { (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/movie/300/450?blur=1'; }}
                          />
                          {/* Language Badge Overlay */}
                          {(() => {
                            const badge = getLanguageBadge(item.name || item.title);
                            return badge ? (
                              <span className="absolute top-2 right-2 z-20 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/80 backdrop-blur-md border border-white/15 text-[8px] sm:text-[8.5px] font-black uppercase tracking-wider text-white shadow-[0_2px_12px_rgba(0,0,0,0.8)] group-hover:scale-105 group-hover:border-white/30 group-hover:bg-black/95 transition-all duration-300 pointer-events-none whitespace-nowrap overflow-hidden max-w-[85%]">
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${badge.barColor || 'bg-cyan-400'}`} />
                                <span className={`truncate leading-none ${badge.color}`}>{badge.label}</span>
                              </span>
                            ) : null;
                          })()}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center">
                            <span className="bg-cyan-500 text-black px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 shadow-lg">
                              <Play size={12} fill="currentColor" /> Play Movie
                            </span>
                          </div>
                          {item.isFree && (
                            <span className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded-md bg-red-600/90 backdrop-blur-md text-[9px] font-extrabold text-white uppercase tracking-wider shadow">
                              Free Cinema
                            </span>
                          )}
                        </div>
                        <div className="p-2.5 space-y-1">
                          <h4 className="text-xs md:text-sm font-bold text-white line-clamp-2 leading-snug group-hover:text-cyan-400 transition-colors">{item.name || item.title}</h4>
                          <p className="text-[10px] text-white/50 uppercase font-semibold">Movie • {item.isFree ? 'Free Stream' : 'IPTV Premium'}</p>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                )}
              </div>

              {/* COLUMN 2: WEB SERIES */}
              <div className="space-y-4 bg-black/40 p-4 md:p-5 rounded-3xl border border-white/10 backdrop-blur-md shadow-xl">
                <div className="flex items-center justify-between pb-3 border-b border-white/10">
                  <h3 className="text-lg md:text-xl font-display font-bold text-white flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-purple-400 shadow-[0_0_10px_#c084fc]" />
                    <Tv size={20} className="text-purple-400" />
                    <span>Web Series</span>
                  </h3>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-purple-500/10 text-purple-400 border border-purple-500/20">
                    {searchSeriesResults.length} Found
                  </span>
                </div>

                {searchSeriesResults.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center text-white/40 space-y-2">
                    <Tv size={36} className="opacity-30" />
                    <p className="text-xs font-medium">No web series matching "{executedSearchQuery || searchQuery}"</p>
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 gap-3.5 max-h-[75vh] overflow-y-auto pr-1 no-scrollbar">
                    {searchSeriesResults.map((item: any, idx: number) => (
                      <motion.div
                        key={`search-s-${item.series_id || item.id}-${idx}`}
                        whileHover={{ scale: 1.03 }}
                        whileTap={{ scale: 0.97 }}
                        onClick={() => handleMasterSearchItemClick(item)}
                        className="group cursor-pointer relative bg-white/5 hover:bg-white/10 rounded-2xl overflow-hidden border border-white/10 hover:border-purple-400/60 transition-all shadow-lg hover:shadow-purple-500/20 flex flex-col"
                      >
                        <div className="relative aspect-[2/3] w-full overflow-hidden bg-black/60">
                          <img
                            src={enrichedSearchPosters[item.series_id || item.stream_id]?.poster || item.cover || item.poster_url || item.stream_icon || item.poster || 'https://picsum.photos/seed/series/300/450'}
                            alt={item.name || item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            onError={(e) => { (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/series/300/450?blur=1'; }}
                          />
                          {/* Language Badge Overlay */}
                          {(() => {
                            const badge = getLanguageBadge(item.name || item.title);
                            return badge ? (
                              <span className="absolute top-2 right-2 z-20 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/80 backdrop-blur-md border border-white/15 text-[8px] sm:text-[8.5px] font-black uppercase tracking-wider text-white shadow-[0_2px_12px_rgba(0,0,0,0.8)] group-hover:scale-105 group-hover:border-white/30 group-hover:bg-black/95 transition-all duration-300 pointer-events-none whitespace-nowrap overflow-hidden max-w-[85%]">
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${badge.barColor || 'bg-cyan-400'}`} />
                                <span className={`truncate leading-none ${badge.color}`}>{badge.label}</span>
                              </span>
                            ) : null;
                          })()}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex items-center justify-center">
                            <span className="bg-purple-500 text-white px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1 shadow-lg">
                              <Play size={12} fill="currentColor" /> View Series
                            </span>
                          </div>
                          {item.isFree && (
                            <span className="absolute top-2 left-2 z-10 px-2 py-0.5 rounded-md bg-purple-600/90 backdrop-blur-md text-[9px] font-extrabold text-white uppercase tracking-wider shadow">
                              Free Series
                            </span>
                          )}
                        </div>
                        <div className="p-2.5 space-y-1">
                          <h4 className="text-xs md:text-sm font-bold text-white line-clamp-2 leading-snug group-hover:text-purple-400 transition-colors">{item.name || item.title}</h4>
                          <p className="text-[10px] text-white/50 uppercase font-semibold">Web Series • {item.isFree ? 'Free Stream' : 'IPTV Binge'}</p>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                )}
              </div>

              {/* COLUMN 3: LIVE TV & EVENTS */}
              <div className="space-y-4 bg-black/40 p-4 md:p-5 rounded-3xl border border-white/10 backdrop-blur-md shadow-xl">
                <div className="flex items-center justify-between pb-3 border-b border-white/10">
                  <h3 className="text-lg md:text-xl font-display font-bold text-white flex items-center gap-2.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping" />
                    <Radio size={20} className="text-emerald-400" />
                    <span>Live TV & Events</span>
                  </h3>
                  <span className="px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
                    {searchLiveResults.length} Found
                  </span>
                </div>

                {searchLiveResults.length === 0 ? (
                  <div className="flex flex-col items-center justify-center py-12 text-center text-white/40 space-y-2">
                    <Radio size={36} className="opacity-30" />
                    <p className="text-xs font-medium">No live channels matching "{executedSearchQuery || searchQuery}"</p>
                  </div>
                ) : (
                  <div className="space-y-3 max-h-[75vh] overflow-y-auto pr-1 no-scrollbar">
                    {searchLiveResults.map((item: any, idx: number) => (
                      <motion.div
                        key={`search-l-${item.stream_id || item.id}-${idx}`}
                        whileHover={{ scale: 1.02 }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => handleMasterSearchItemClick(item)}
                        className="group cursor-pointer bg-white/5 hover:bg-white/10 rounded-2xl p-3 border border-white/10 hover:border-emerald-400/60 transition-all flex items-center gap-3.5 shadow-lg"
                      >
                        <div className="w-14 h-14 rounded-xl overflow-hidden bg-black/80 shrink-0 border border-white/10 p-1 flex items-center justify-center relative">
                          <img
                            src={item.stream_icon || item.poster_url || 'https://picsum.photos/seed/live/200/200'}
                            alt={item.name || item.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-contain"
                            onError={(e) => { (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/live/200/200?blur=1'; }}
                          />
                          <span className="absolute top-1 right-1 w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                        </div>
                        <div className="flex-1 min-w-0 space-y-1">
                          <h4 className="text-xs md:text-sm font-bold text-white truncate group-hover:text-emerald-400 transition-colors">{item.name || item.title}</h4>
                          <div className="flex items-center gap-2">
                            <span className="px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-400 text-[10px] font-bold border border-emerald-500/20">
                              {item.isFree ? 'Free Event' : 'Live Channel'}
                            </span>
                            {item.channels && (
                              <span className="text-[10px] text-white/40 font-medium">
                                {item.channels.length} Channels
                              </span>
                            )}
                          </div>
                        </div>
                        <button className="px-3 py-1.5 rounded-full bg-emerald-500/20 hover:bg-emerald-500 text-emerald-400 hover:text-black text-xs font-bold transition-all shrink-0 cursor-pointer">
                          Watch
                        </button>
                      </motion.div>
                    ))}
                  </div>
                )}
              </div>

            </div>
          </div>
        ) : activeTab === 'home' ? (
          <div className="space-y-10">
            {loadingHome && homeData.popularMovies.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-24 md:py-32 px-4">
                <div className="relative flex flex-col items-center gap-6 px-8 py-10 rounded-3xl bg-slate-950/70 border border-cyan-500/20 shadow-[0_0_60px_rgba(0,209,255,0.12)] backdrop-blur-xl max-w-sm w-full text-center overflow-hidden">
                  <div className="absolute inset-0 bg-gradient-to-b from-cyan-500/5 to-transparent pointer-events-none" />
                  <div className="relative w-20 h-20 flex items-center justify-center">
                    <div className="absolute inset-0 rounded-full border-2 border-cyan-500/25 border-t-[#00D1FF] animate-spin" />
                    <div className="absolute inset-2 rounded-full border border-dashed border-cyan-400/30 animate-spin" style={{ animationDirection: 'reverse', animationDuration: '4s' }} />
                    <div className="w-11 h-11 rounded-full bg-[#00D1FF]/15 border border-[#00D1FF]/40 flex items-center justify-center shadow-[0_0_20px_rgba(0,209,255,0.3)]">
                      <Play size={18} className="text-[#00D1FF] fill-[#00D1FF] ml-0.5 animate-pulse" />
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 h-6">
                    {[0, 1, 2, 3, 4, 5, 6].map((bar) => (
                      <motion.div
                        key={bar}
                        animate={{ height: [6, 22, 6], opacity: [0.3, 1, 0.3] }}
                        transition={{ duration: 0.9, repeat: Infinity, delay: bar * 0.1, ease: 'easeInOut' }}
                        className="w-[3px] bg-[#00D1FF] rounded-full shadow-[0_0_8px_rgba(0,209,255,0.4)]"
                      />
                    ))}
                  </div>
                  <div className="space-y-1.5 relative">
                    <p className="text-xs font-black tracking-[0.25em] uppercase text-white">
                      LOADING VIDEO PLAYER & LIBRARY
                    </p>
                    <p className="text-[11px] text-cyan-300/70 font-medium">
                      Preparing movies, series & live streams...
                    </p>
                  </div>
                </div>
              </div>
            ) : error && homeData.popularMovies.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-32 gap-6 text-center max-w-md mx-auto px-6">
                <div className="p-4 bg-red-500/10 rounded-full">
                  <AlertCircle className="text-red-500" size={48} />
                </div>
                <div className="space-y-2">
                  <h3 className="text-xl font-bold">Connection Issue</h3>
                  <p className="text-white/40 text-sm">{error}</p>
                </div>
                <button 
                  onClick={handleRetryConnection}
                  className="bg-cyan-500 text-black px-8 py-3 rounded-xl font-bold hover:bg-cyan-400 transition-all cursor-pointer"
                >
                  Try Again
                </button>
              </div>
            ) : (
              <>
                {/* Continue Watching Section */}
                <ContinueWatchingRow 
                  items={continueWatchingList}
                  onResume={handleResumeContinueWatching}
                  onRemove={handleRemoveContinueWatching}
                  onClearAll={handleClearContinueWatching}
                />

                {/* Compact Mobile-Friendly Free Spotlight Section (Pinned Movies, Web Series & Live TV) */}
                {homeFeaturedFreeItems.length > 0 && (
                  <section className="relative overflow-hidden rounded-2xl sm:rounded-3xl bg-gradient-to-br from-[#071520]/95 via-[#090d1a]/95 to-[#120b1f]/95 border border-emerald-400/25 p-3 sm:p-4 shadow-[0_10px_35px_rgba(0,0,0,0.45)]">
                    <div className="absolute -top-14 -right-14 w-44 h-44 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />
                    <div className="absolute -bottom-14 -left-14 w-44 h-44 bg-cyan-500/10 rounded-full blur-3xl pointer-events-none" />

                    {/* Compact Header Row */}
                    <div className="relative flex items-center justify-between gap-2 mb-3">
                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('free');
                          setActiveFreeTab('menu');
                          setSearchQuery('');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="flex items-center gap-2 sm:gap-2.5 text-left group cursor-pointer min-w-0"
                      >
                        <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-gradient-to-br from-emerald-500/25 to-cyan-500/25 border border-emerald-400/40 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(16,185,129,0.25)]">
                          <Gift size={16} className="text-emerald-300" />
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <h3 className="text-sm sm:text-base md:text-lg font-display font-black tracking-tight text-white group-hover:text-emerald-300 transition-colors truncate">
                              Free Spotlight
                            </h3>
                            <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/35 text-[9px] font-black text-emerald-300 uppercase tracking-wider shrink-0">
                              FREE
                            </span>
                          </div>
                          <p className="text-[10px] sm:text-[11px] text-white/55 truncate">
                            {homeFeaturedFreeItems.length === 1
                              ? 'Available free right now — tap to watch'
                              : `${homeFeaturedFreeItems.length} free picks available now`}
                          </p>
                        </div>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setActiveTab('free');
                          setActiveFreeTab('menu');
                          setSearchQuery('');
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="inline-flex items-center gap-1 sm:gap-1.5 px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-black font-black text-[10px] sm:text-xs uppercase tracking-wider shrink-0 shadow-[0_4px_16px_rgba(16,185,129,0.3)] transition-all active:scale-95 cursor-pointer"
                      >
                        <span>Free Zone</span>
                        <ChevronRight size={13} />
                      </button>
                    </div>

                    {/* Single Item Spotlight Layout (compact, balanced, never fills the whole screen) */}
                    {homeFeaturedFreeItems.length === 1 ? (() => {
                      const entry = homeFeaturedFreeItems[0];
                      const item = entry.data;
                      const upcoming = entry.kind !== 'live_event' && isItemUpcoming(item);
                      const typeLabel = entry.kind === 'movie' ? 'Free Movie' : entry.kind === 'series' ? 'Free Series' : 'Free Live TV';
                      const accentClasses =
                        entry.kind === 'movie'
                          ? 'text-cyan-300 bg-cyan-500/15 border-cyan-400/35'
                          : entry.kind === 'series'
                          ? 'text-purple-300 bg-purple-500/15 border-purple-400/35'
                          : 'text-rose-300 bg-rose-500/15 border-rose-400/35';

                      return (
                        <motion.div
                          initial={{ opacity: 0, y: 10 }}
                          animate={{ opacity: 1, y: 0 }}
                          onClick={() => {
                            if (entry.kind === 'movie') handleSelectFreeMovieWithPass(item);
                            else if (entry.kind === 'series') handleSelectFreeSeriesWithPass(item);
                            else {
                              setSelectedLiveEvent(item);
                              trackMediaPlayback(item, 'live_event', item.channels?.[0]?.name || 'Primary Feed');
                            }
                          }}
                          className="relative flex items-center gap-3.5 sm:gap-4 p-2.5 sm:p-3 rounded-2xl bg-black/45 hover:bg-black/60 border border-white/10 hover:border-emerald-400/45 transition-all cursor-pointer group"
                        >
                          <div className="relative w-[78px] sm:w-[92px] aspect-[2/3] rounded-xl overflow-hidden shrink-0 border border-white/15 shadow-lg">
                            <img
                              src={item.poster_url || 'https://picsum.photos/seed/free/300/450'}
                              alt={item.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                            />
                            {entry.kind === 'live_event' && (
                              <span className="absolute top-1.5 left-1.5 inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-600/95 text-[8px] font-black text-white uppercase tracking-wider shadow">
                                <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
                                LIVE
                              </span>
                            )}
                          </div>

                          <div className="flex-1 min-w-0 space-y-1.5 sm:space-y-2">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[9px] font-black uppercase tracking-wider ${accentClasses}`}>
                                {entry.kind === 'live_event' && <Radio size={10} />}
                                {entry.kind === 'movie' && <Film size={10} />}
                                {entry.kind === 'series' && <Tv size={10} />}
                                {typeLabel}
                              </span>
                              {upcoming && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-violet-500/20 border border-violet-400/40 text-[9px] font-black text-violet-200 uppercase">
                                  <Lock size={9} /> Upcoming
                                </span>
                              )}
                            </div>

                            <h4 className="text-sm sm:text-base font-black text-white leading-snug line-clamp-2 group-hover:text-emerald-300 transition-colors">
                              {item.name}
                            </h4>

                            {upcoming ? (
                              <div className="pt-0.5">
                                <MediaCountdownBadge expiresAt={item.release_at} mode="upcoming" size="sm" onComplete={handleUpcomingComplete} />
                              </div>
                            ) : item.expires_at ? (
                              <div className="pt-0.5">
                                <MediaCountdownBadge expiresAt={item.expires_at} size="sm" />
                              </div>
                            ) : (
                              <div className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-300">
                                <Play size={12} className="fill-emerald-300" />
                                <span>{entry.kind === 'live_event' ? 'Tap to watch live free' : 'Tap to open & watch free'}</span>
                              </div>
                            )}
                          </div>

                          <div className={`hidden sm:flex w-11 h-11 rounded-full items-center justify-center shrink-0 transition-transform group-hover:scale-110 ${upcoming ? 'bg-violet-600/90 text-white' : 'bg-emerald-500 text-black shadow-[0_0_20px_rgba(16,185,129,0.4)]'}`}>
                            {upcoming ? <Clock size={18} /> : <Play size={18} className="fill-black ml-0.5" />}
                          </div>
                        </motion.div>
                      );
                    })() : (
                      /* Multiple Items: Sleek Compact Horizontal Scroll Strip */
                      <div className="relative flex gap-2.5 sm:gap-3.5 overflow-x-auto pb-1.5 no-scrollbar scroll-smooth snap-x">
                        {homeFeaturedFreeItems.map((entry, idx) => {
                          const item = entry.data;
                          const upcoming = entry.kind !== 'live_event' && isItemUpcoming(item);
                          const badgeStyle =
                            entry.kind === 'movie'
                              ? 'bg-cyan-500/85 text-black'
                              : entry.kind === 'series'
                              ? 'bg-purple-500/90 text-white'
                              : 'bg-rose-600/95 text-white';
                          const badgeText =
                            entry.kind === 'movie' ? 'MOVIE' : entry.kind === 'series' ? 'SERIES' : 'LIVE';

                          return (
                            <motion.div
                              key={entry.key}
                              initial={{ opacity: 0, x: 24 }}
                              animate={{ opacity: 1, x: 0 }}
                              transition={{ delay: idx * 0.04 }}
                              whileHover={{ y: -3, scale: 1.02 }}
                              onClick={() => {
                                if (entry.kind === 'movie') handleSelectFreeMovieWithPass(item);
                                else if (entry.kind === 'series') handleSelectFreeSeriesWithPass(item);
                                else {
                                  setSelectedLiveEvent(item);
                                  trackMediaPlayback(item, 'live_event', item.channels?.[0]?.name || 'Primary Feed');
                                }
                              }}
                              className="w-[116px] sm:w-[134px] md:w-[148px] shrink-0 snap-start cursor-pointer group select-none"
                            >
                              <div className="aspect-[2/3] rounded-2xl overflow-hidden border border-white/15 group-hover:border-emerald-400/70 bg-black/50 relative shadow-lg transition-all duration-300">
                                <img
                                  src={item.poster_url || 'https://picsum.photos/seed/free/300/450'}
                                  alt={item.name}
                                  referrerPolicy="no-referrer"
                                  className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                                />

                                {/* Top Right Type Badge */}
                                <span className={`absolute top-2 right-2 z-20 inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[7.5px] font-black uppercase tracking-wider shadow ${badgeStyle}`}>
                                  {entry.kind === 'live_event' && <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />}
                                  {badgeText}
                                </span>

                                {/* Top Left Upcoming / Expiry Timer */}
                                {upcoming ? (
                                  <div className="absolute top-2 left-2 z-20 pointer-events-none">
                                    <MediaCountdownBadge expiresAt={item.release_at} mode="upcoming" size="sm" onComplete={handleUpcomingComplete} />
                                  </div>
                                ) : entry.kind !== 'live_event' && item.expires_at ? (
                                  <div className="absolute top-2 left-2 z-20 pointer-events-none">
                                    <MediaCountdownBadge expiresAt={item.expires_at} size="sm" />
                                  </div>
                                ) : null}

                                {/* Bottom Title Gradient */}
                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/95 via-black/65 to-transparent pt-8 pb-2.5 px-2.5">
                                  <h4 className="text-white font-black text-[11px] sm:text-xs leading-tight line-clamp-2 group-hover:text-emerald-300 transition-colors">
                                    {item.name}
                                  </h4>
                                  <div className="mt-1">
                                    {upcoming ? (
                                      <span className="inline-flex items-center gap-0.5 text-[8px] font-black text-violet-300 uppercase tracking-wider">
                                        <Lock size={8} /> Upcoming
                                      </span>
                                    ) : (
                                      <span className="text-[8px] font-black text-emerald-300 uppercase tracking-wider">
                                        Free Now
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Hover Play / Clock Overlay */}
                                <div className="absolute inset-0 bg-black/25 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                  <div className={`w-10 h-10 rounded-full flex items-center justify-center shadow-xl ${upcoming ? 'bg-violet-600 text-white' : 'bg-emerald-400 text-black'}`}>
                                    {upcoming ? <Clock size={18} /> : <Play size={18} className="fill-black ml-0.5" />}
                                  </div>
                                </div>
                              </div>
                            </motion.div>
                          );
                        })}
                      </div>
                    )}
                  </section>
                )}

                {/* 1. Trending Movies Section */}
                <section className="space-y-4">
                  <div className="flex items-center justify-between px-2 flex-wrap gap-3">
                    <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                      <h3 className="text-xl md:text-3xl font-display font-bold flex items-center gap-3 tracking-tight">
                        <span className="w-1.5 h-6 bg-cyan-500 rounded-full" />
                        Trending Movies
                      </h3>
                      <button
                        onClick={() => setShowRegionModal(true)}
                        className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/60 hover:bg-cyan-950/40 backdrop-blur-xl border border-white/15 hover:border-cyan-400/50 text-[11px] sm:text-xs font-bold text-white shadow-lg cursor-pointer transition-all hover:scale-105 active:scale-95"
                        title="Click to Change Trending Region"
                      >
                        <RegionFlag code={currentRegionObj.code} className="w-5 h-3.5" />
                        <span className="text-cyan-300 font-extrabold">{currentRegionObj.name}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap">
                      <button
                        onClick={() => setShowRegionModal(true)}
                        className="group relative inline-flex items-center gap-2 px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full bg-gradient-to-r from-zinc-900/90 via-black/90 to-zinc-900/90 hover:from-cyan-950/80 hover:via-zinc-900 hover:to-cyan-950/80 backdrop-blur-2xl border border-white/20 hover:border-cyan-400/60 text-xs sm:text-sm font-bold text-white transition-all duration-300 shadow-[0_4px_20px_rgba(0,0,0,0.6)] hover:shadow-[0_0_25px_rgba(6,182,212,0.35)] active:scale-95 cursor-pointer"
                      >
                        <Globe size={15} className="text-cyan-400 group-hover:rotate-45 transition-transform duration-500" />
                        <span className="text-zinc-300 font-medium">Change Location</span>
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-[11px] font-black text-cyan-300">
                          <RegionFlag code={currentRegionObj.code} className="w-4 h-2.5" />
                          <span>{currentRegionObj.code}</span>
                        </span>
                        <ChevronDown size={14} className="text-white/60 group-hover:translate-y-0.5 transition-transform" />
                      </button>
                    </div>
                  </div>
                  
                  {loadingTrending ? (
                    <div className="flex items-center justify-center py-16 gap-3">
                      <Loader2 className="animate-spin text-cyan-500" size={28} />
                      <p className="text-white/40 text-sm">Loading Trending Movies...</p>
                    </div>
                  ) : trendingMovies.length === 0 ? (
                    <div className="text-center py-12 bg-white/5 rounded-2xl border border-white/5">
                      <p className="text-white/40 text-sm">No trending movies loaded.</p>
                    </div>
                  ) : (
                    <div className="flex gap-2 md:gap-4 overflow-x-auto pb-6 pt-4 px-4 no-scrollbar scroll-smooth snap-x">
                      {trendingMovies.map((item, idx) => (
                        <motion.div
                          key={`trending-movie-${item.id}-${idx}`}
                          initial={{ opacity: 0, x: 50 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: idx * 0.04 }}
                          whileHover={{ scale: 1.05 }}
                          onClick={() => handleTrendingClick(item, false)}
                          className="relative w-[115px] sm:w-[145px] md:w-[185px] h-[160px] sm:h-[200px] md:h-[250px] shrink-0 cursor-pointer snap-start group select-none flex-none"
                        >
                          {/* Custom Vertical Aspect Card aligned to the right half to make space for the overlapping number */}
                          <div className="absolute right-0 top-0 bottom-0 left-[20px] sm:left-[28px] md:left-[36px] rounded-2xl overflow-hidden border border-white/10 group-hover:border-cyan-400 group-hover:shadow-[0_0_20px_rgba(6,182,212,0.4)] shadow-xl shadow-black/80 z-10 transition-all duration-300">
                            <img
                              src={item.poster_url || 'https://picsum.photos/seed/movie/300/450'}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                              onError={(e) => { (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/movie/300/450?blur=1'; }}
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-2.5">
                              <p className="text-[10px] md:text-xs font-bold line-clamp-2 leading-snug text-white">{item.title}</p>
                              <div className="flex items-center gap-1 text-[8px] md:text-xs text-yellow-400 font-bold mt-0.5">
                                <span>★ {item.rating || '8.2'}</span>
                              </div>
                            </div>
                          </div>

                          {/* Giant Outline Number overlay styled like Netflix/Prime */}
                          <span 
                            className="absolute bottom-[-18px] md:bottom-[-26px] left-[-8px] text-[100px] sm:text-[130px] md:text-[180px] font-black font-sans leading-none z-20 select-none pointer-events-none drop-shadow-[0_8px_24px_rgba(0,0,0,0.95)] tracking-tighter"
                            style={{ 
                              WebkitTextStroke: '2.5px rgba(255, 255, 255, 0.85)',
                              WebkitTextFillColor: '#0a0a0c', // Matches dark background seamlessly
                            }}
                          >
                            {idx + 1}
                          </span>
                        </motion.div>
                      ))}
                    </div>
                  )}
                </section>

                {/* 2. Recently Added Movies Section (Exactly 8 Movies, 2 Rows x 4 Items) */}
                <section className="space-y-5 pt-2">
                  <div className="flex items-center justify-between px-2">
                    <h3 className="text-xl md:text-3xl font-display font-bold flex items-center gap-3 tracking-tight">
                      <span className="w-1.5 h-6 bg-cyan-500 rounded-full" />
                      Recently Added Movies
                    </h3>
                    <button 
                      onClick={() => setActiveTab('movies')}
                      className="text-cyan-400 text-xs md:text-sm font-bold hover:text-cyan-300 transition-colors flex items-center gap-1 bg-cyan-500/10 hover:bg-cyan-500/20 px-3.5 py-1.5 rounded-full border border-cyan-500/20"
                    >
                      View All <ChevronRight size={14} />
                    </button>
                  </div>
                  
                  {homeData.popularMovies.length === 0 ? (
                    <div className="text-center py-16 bg-white/5 rounded-2xl border border-white/5">
                      <p className="text-white/40 text-sm">No local server movies available.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4 md:gap-6">
                      {homeData.popularMovies.slice(0, 12).map((item, idx) => (
                        <motion.div 
                          key={`home-movie-${item.stream_id}-${idx}`}
                          initial={{ opacity: 0, scale: 0.95, y: 15 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          transition={{ 
                            type: "spring",
                            damping: 22,
                            stiffness: 110,
                            delay: idx * 0.04 
                          }}
                          whileHover={{ scale: 1.03, y: -4 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => handleItemClick(item)}
                          className="group cursor-pointer space-y-2.5"
                        >
                          <div className="premium-card aspect-[2/3] rounded-2xl overflow-hidden border border-white/10 group-hover:border-cyan-400 group-hover:shadow-[0_0_20px_rgba(6,182,212,0.35)] shadow-xl transition-all duration-300 relative">
                            <img 
                              src={item.stream_icon || 'https://picsum.photos/seed/movie/400/600'} 
                              alt={item.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                              onError={(e) => { (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/movie/400/600?blur=1'; }}
                            />
                            {/* Language Badge Overlay */}
                            {(() => {
                              const badge = getLanguageBadge(item.name);
                              return badge ? (
                                <span className="absolute top-2 right-2 z-20 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/80 backdrop-blur-md border border-white/15 text-[8px] sm:text-[8.5px] font-black uppercase tracking-wider text-white shadow-[0_2px_12px_rgba(0,0,0,0.8)] group-hover:scale-105 group-hover:border-white/30 group-hover:bg-black/95 transition-all duration-300 pointer-events-none whitespace-nowrap overflow-hidden max-w-[85%]">
                                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${badge.barColor || 'bg-cyan-400'}`} />
                                  <span className={`truncate leading-none ${badge.color}`}>{badge.label}</span>
                                </span>
                              ) : null;
                            })()}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col justify-end p-4">
                              <div className="flex items-center gap-2 bg-cyan-500 text-black px-4 py-2 rounded-full text-xs font-bold mx-auto shadow-lg shadow-cyan-500/20 transform translate-y-3 group-hover:translate-y-0 transition-transform duration-305">
                                <Play size={12} fill="currentColor" /> Play Now
                              </div>
                            </div>
                          </div>
                          <div className="px-1">
                            <h4 className="text-[11px] md:text-xs font-bold line-clamp-2 leading-tight group-hover:text-cyan-400 transition-colors uppercase tracking-wide mt-1">{item.name}</h4>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  )}
                </section>

                {/* 3. Trending Web Series Section */}
                <section className="space-y-4 pt-6">
                  <div className="flex items-center justify-between px-2 flex-wrap gap-3">
                    <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                      <h3 className="text-xl md:text-3xl font-display font-bold flex items-center gap-3 tracking-tight">
                        <span className="w-1.5 h-6 bg-cyan-500 rounded-full" />
                        Trending Web Series
                      </h3>
                      <button
                        onClick={() => setShowRegionModal(true)}
                        className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-black/60 hover:bg-cyan-950/40 backdrop-blur-xl border border-white/15 hover:border-cyan-400/50 text-[11px] sm:text-xs font-bold text-white shadow-lg cursor-pointer transition-all hover:scale-105 active:scale-95"
                        title="Click to Change Trending Region"
                      >
                        <RegionFlag code={currentRegionObj.code} className="w-5 h-3.5" />
                        <span className="text-cyan-300 font-extrabold">{currentRegionObj.name}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2.5 flex-wrap">
                      <button
                        onClick={() => setShowRegionModal(true)}
                        className="group relative inline-flex items-center gap-2 px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-full bg-gradient-to-r from-zinc-900/90 via-black/90 to-zinc-900/90 hover:from-cyan-950/80 hover:via-zinc-900 hover:to-cyan-950/80 backdrop-blur-2xl border border-white/20 hover:border-cyan-400/60 text-xs sm:text-sm font-bold text-white transition-all duration-300 shadow-[0_4px_20px_rgba(0,0,0,0.6)] hover:shadow-[0_0_25px_rgba(6,182,212,0.35)] active:scale-95 cursor-pointer"
                      >
                        <Globe size={15} className="text-cyan-400 group-hover:rotate-45 transition-transform duration-500" />
                        <span className="text-zinc-300 font-medium">Change Location</span>
                        <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-[11px] font-black text-cyan-300">
                          <RegionFlag code={currentRegionObj.code} className="w-4 h-2.5" />
                          <span>{currentRegionObj.code}</span>
                        </span>
                        <ChevronDown size={14} className="text-white/60 group-hover:translate-y-0.5 transition-transform" />
                      </button>
                    </div>
                  </div>
                  
                  {loadingTrending ? (
                    <div className="flex items-center justify-center py-16 gap-3">
                      <Loader2 className="animate-spin text-cyan-500" size={28} />
                      <p className="text-white/40 text-sm">Loading Trending Series...</p>
                    </div>
                  ) : trendingSeries.length === 0 ? (
                    <div className="text-center py-12 bg-white/5 rounded-2xl border border-white/5">
                      <p className="text-white/40 text-sm">No trending series loaded.</p>
                    </div>
                  ) : (
                    <div className="flex gap-2 md:gap-4 overflow-x-auto pb-6 pt-4 px-4 no-scrollbar scroll-smooth snap-x">
                      {trendingSeries.map((item, idx) => (
                        <motion.div
                          key={`trending-series-${item.id}-${idx}`}
                          initial={{ opacity: 0, x: 50 }}
                          animate={{ opacity: 1, x: 0 }}
                          transition={{ delay: idx * 0.04 }}
                          whileHover={{ scale: 1.05 }}
                          onClick={() => handleTrendingClick(item, true)}
                          className="relative w-[115px] sm:w-[145px] md:w-[185px] h-[160px] sm:h-[200px] md:h-[250px] shrink-0 cursor-pointer snap-start group select-none flex-none"
                        >
                          {/* Custom Vertical Aspect Card aligned to the right half to make space for the overlapping number */}
                          <div className="absolute right-0 top-0 bottom-0 left-[20px] sm:left-[28px] md:left-[36px] rounded-2xl overflow-hidden border border-white/10 group-hover:border-cyan-400 group-hover:shadow-[0_0_20px_rgba(6,182,212,0.4)] shadow-xl shadow-black/80 z-10 transition-all duration-300">
                            <img
                              src={item.poster_url || 'https://picsum.photos/seed/series/300/450'}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                              onError={(e) => { (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/series/300/450?blur=1'; }}
                            />
                            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent opacity-0 group-hover:opacity-100 transition-opacity duration-300 flex flex-col justify-end p-2.5">
                              <p className="text-[10px] md:text-xs font-bold line-clamp-2 leading-snug text-white">{item.title}</p>
                              <div className="flex items-center gap-1 text-[8px] md:text-xs text-yellow-400 font-bold mt-0.5">
                                <span>★ {item.rating || '8.4'}</span>
                              </div>
                            </div>
                          </div>

                          {/* Giant Outline Number overlay styled like Netflix/Prime */}
                          <span 
                            className="absolute bottom-[-18px] md:bottom-[-26px] left-[-8px] text-[100px] sm:text-[130px] md:text-[180px] font-black font-sans leading-none z-20 select-none pointer-events-none drop-shadow-[0_8px_24px_rgba(0,0,0,0.95)] tracking-tighter"
                            style={{ 
                              WebkitTextStroke: '2.5px rgba(255, 255, 255, 0.85)',
                              WebkitTextFillColor: '#0a0a0c', // Matches dark background seamlessly
                            }}
                          >
                            {idx + 1}
                          </span>
                        </motion.div>
                      ))}
                    </div>
                  )}
                </section>

                {/* 4. Recently Added Web Series Section (Exactly 8 Series, 2 Rows x 4 Items) */}
                <section className="space-y-5 pt-2">
                  <div className="flex items-center justify-between px-2">
                    <h3 className="text-xl md:text-3xl font-display font-bold flex items-center gap-3 tracking-tight">
                      <span className="w-1.5 h-6 bg-cyan-500 rounded-full" />
                      Recently Added Web Series
                    </h3>
                    <button 
                      onClick={() => setActiveTab('series')}
                      className="text-cyan-400 text-xs md:text-sm font-bold hover:text-cyan-300 transition-colors flex items-center gap-1 bg-cyan-500/10 hover:bg-cyan-500/20 px-3.5 py-1.5 rounded-full border border-cyan-500/20"
                    >
                      View All <ChevronRight size={14} />
                    </button>
                  </div>
                  
                  {homeData.popularSeries.length === 0 ? (
                    <div className="text-center py-16 bg-white/5 rounded-2xl border border-white/5">
                      <p className="text-white/40 text-sm">No local server series available.</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 sm:grid-cols-4 lg:grid-cols-6 gap-3 sm:gap-4 md:gap-6">
                      {homeData.popularSeries.slice(0, 12).map((item, idx) => (
                        <motion.div 
                          key={`home-series-${item.series_id}-${idx}`}
                          initial={{ opacity: 0, scale: 0.95, y: 15 }}
                          animate={{ opacity: 1, scale: 1, y: 0 }}
                          transition={{ 
                            type: "spring",
                            damping: 22,
                            stiffness: 110,
                            delay: idx * 0.04 
                          }}
                          whileHover={{ scale: 1.03, y: -4 }}
                          whileTap={{ scale: 0.98 }}
                          onClick={() => handleItemClick(item)}
                          className="group cursor-pointer space-y-2.5"
                        >
                          <div className="premium-card aspect-[2/3] rounded-2xl overflow-hidden border border-white/10 group-hover:border-cyan-400 group-hover:shadow-[0_0_20px_rgba(6,182,212,0.35)] shadow-xl transition-all duration-300 relative">
                            <img 
                              src={item.cover || 'https://picsum.photos/seed/series/400/600'} 
                              alt={item.name}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                              onError={(e) => { (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/series/400/600?blur=1'; }}
                            />
                            {/* Language Badge Overlay */}
                            {(() => {
                              const badge = getLanguageBadge(item.name);
                              return badge ? (
                                <span className="absolute top-2 right-2 z-20 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/80 backdrop-blur-md border border-white/15 text-[8px] sm:text-[8.5px] font-black uppercase tracking-wider text-white shadow-[0_2px_12px_rgba(0,0,0,0.8)] group-hover:scale-105 group-hover:border-white/30 group-hover:bg-black/95 transition-all duration-300 pointer-events-none whitespace-nowrap overflow-hidden max-w-[85%]">
                                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${badge.barColor || 'bg-cyan-400'}`} />
                                  <span className={`truncate leading-none ${badge.color}`}>{badge.label}</span>
                                </span>
                              ) : null;
                            })()}
                            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent opacity-0 group-hover:opacity-100 transition-all duration-300 flex flex-col justify-end p-4">
                              <div className="flex items-center gap-2 bg-cyan-500 text-black px-4 py-2 rounded-full text-xs font-bold mx-auto shadow-lg shadow-cyan-500/20 transform translate-y-3 group-hover:translate-y-0 transition-transform duration-305">
                                <Play size={12} fill="currentColor" /> Play Now
                              </div>
                            </div>
                          </div>
                          <div className="px-1">
                            <h4 className="text-[11px] md:text-xs font-bold line-clamp-2 leading-tight group-hover:text-cyan-400 transition-colors uppercase tracking-wide mt-1">{item.name}</h4>
                          </div>
                        </motion.div>
                      ))}
                    </div>
                  )}
                </section>
              </>
            )}
          </div>
        ) : activeTab === 'live' ? (
          !isLoggedIn ? (
            <div className="flex flex-col items-center justify-center py-32 gap-6 text-center max-w-lg mx-auto px-6 glass rounded-[2.5rem] border border-white/20 shadow-2xl shadow-cyan-500/5">
              <div className="w-20 h-20 rounded-3xl bg-cyan-500/10 flex items-center justify-center border border-cyan-500/20 mb-2">
                <Lock size={40} className="text-cyan-500" />
              </div>
              <div className="space-y-2">
                <h3 className="text-3xl font-display font-black text-white italic tracking-tighter uppercase">Live TV Locked</h3>
                <p className="text-white/40 text-sm font-medium italic tracking-wide max-w-xs mx-auto">
                  Premium Live TV signals are only accessible to registered users. Please login to continue.
                </p>
              </div>
              <button 
                onClick={() => setShowLoginModal(true)}
                className="premium-button premium-button-primary px-10 py-4 text-base shadow-lg shadow-cyan-500/20"
              >
                <LogIn size={20} /> Login to Access
              </button>
            </div>
          ) : (
          <>
            {/* ============================================================== */}
            {/* MOBILE VIEW: VERTICAL THEME (User-Requested Theme) */}
            {/* ============================================================== */}
            <div className="block md:hidden pb-24 space-y-3.5 animate-in fade-in duration-300">
              {/* Top Header Bar: Active Category Indicator (Left) & 3-Line Menu (Right) */}
              <div className="flex items-center justify-between gap-3 px-1">
                {/* Left: Active Category Info & Indicator */}
                <div className="flex items-center gap-2.5 min-w-0 flex-1">
                  <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-blue-500/10 border border-cyan-500/30 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(6,182,212,0.15)]">
                    <Tv size={18} className="text-cyan-400" />
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]" />
                      <span className="text-[10px] font-bold text-white/50 uppercase tracking-widest">
                        Category
                      </span>
                    </div>
                    <h2 className="text-sm font-black text-white uppercase tracking-tight truncate leading-tight mt-0.5">
                      {selectedLiveCategory === '0'
                        ? 'All Channels'
                        : (liveCategories.find(c => String(c.category_id) === String(selectedLiveCategory))?.category_name || 'Channels')}
                    </h2>
                  </div>
                </div>

                {/* Right: Refresh & Three-Line Menu "Categories" Button */}
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleRefreshContent}
                    disabled={isRefreshingContent}
                    className="p-2.5 rounded-2xl bg-gradient-to-r from-slate-900 to-cyan-950/60 border border-cyan-500/40 text-cyan-400 font-bold text-xs shadow-[0_0_15px_rgba(6,182,212,0.2)] hover:border-cyan-400 active:scale-95 transition-all cursor-pointer shrink-0 disabled:opacity-50"
                    title={`24/7 Auto-Update active (Every 5m) | Last: ${lastDataUpdatedTime.toLocaleTimeString()}`}
                  >
                    <RefreshCw size={14} className={cn("transition-transform", isRefreshingContent && "animate-spin text-cyan-300")} />
                  </button>

                  <button
                    type="button"
                    onClick={() => setIsMobileLiveDrawerOpen(true)}
                    className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-gradient-to-r from-slate-900 to-cyan-950/60 border border-cyan-500/40 text-white font-bold text-xs shadow-[0_0_20px_rgba(6,182,212,0.2)] hover:border-cyan-400 active:scale-95 transition-all cursor-pointer shrink-0"
                  >
                    <Menu size={16} className="text-cyan-400" />
                    <span className="text-[11px] uppercase tracking-wider font-black">Categories</span>
                  </button>
                </div>
              </div>

              {/* Global Channel Search Bar (Placed directly under Category Header) */}
              <div className="relative">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-cyan-400" size={17} />
                <input
                  type="text"
                  placeholder="Search across all channels in service..."
                  value={mobileLiveChannelSearch}
                  onChange={(e) => setMobileLiveChannelSearch(e.target.value)}
                  className="w-full bg-[#0a1222]/95 border border-cyan-500/30 focus:border-cyan-400 focus:shadow-[0_0_20px_rgba(6,182,212,0.25)] rounded-2xl py-3 pl-11 pr-10 text-xs text-white placeholder:text-white/40 outline-none transition-all font-medium"
                />
                {mobileLiveChannelSearch && (
                  <button
                    onClick={() => setMobileLiveChannelSearch('')}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white p-1"
                  >
                    <X size={15} />
                  </button>
                )}
              </div>

              {/* Status & Results Summary Bar */}
              <div className="flex items-center justify-between text-[11px] font-bold text-white/50 px-1">
                {mobileLiveChannelSearch.trim() ? (
                  <div className="flex items-center gap-1.5 text-cyan-300 truncate">
                    <Sparkles size={13} className="text-cyan-400 shrink-0" />
                    <span className="truncate">Searching All Service Channels: {mobileChannelsToDisplay.length} found</span>
                  </div>
                ) : (
                  <div className="flex items-center gap-2">
                    <span className="px-2.5 py-0.5 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                      {selectedLiveCategory === '0' ? 'All Channels View' : 'Filtered Category'}
                    </span>
                    <span>{mobileChannelsToDisplay.length} Channels</span>
                  </div>
                )}
                {mobileLiveChannelSearch && (
                  <button 
                    onClick={() => setMobileLiveChannelSearch('')}
                    className="text-xs text-cyan-400 hover:underline cursor-pointer shrink-0 ml-2"
                  >
                    Clear Search
                  </button>
                )}
              </div>

              {/* Channels List (Clean Compact Style With Full Controls) */}
              {loadingLive ? (
                <div className="flex flex-col items-center justify-center py-24 gap-3">
                  <Loader2 className="animate-spin text-cyan-400" size={32} />
                  <span className="text-xs text-white/40 font-bold uppercase tracking-wider">
                    Loading Channels...
                  </span>
                </div>
              ) : mobileChannelsToDisplay.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 gap-3 text-center px-4 bg-white/5 rounded-2xl border border-white/10">
                  <Tv size={36} className="text-white/20" />
                  <p className="text-xs text-white/60 font-bold">
                    No channels found matching this selection.
                  </p>
                  <button
                    onClick={() => {
                      setSelectedLiveCategory('0');
                      setMobileLiveChannelSearch('');
                    }}
                    className="mt-2 px-4 py-2 rounded-xl bg-cyan-500 text-black text-xs font-bold cursor-pointer hover:bg-cyan-400 active:scale-95 transition-all"
                  >
                    View All Channels
                  </button>
                </div>
              ) : (
                <div className="space-y-2">
                  {mobileChannelsToDisplay.map((ch: any, idx: number) => {
                    const chIcon = ch.stream_icon;
                    const chCategoryName = liveCategories.find(c => String(c.category_id) === String(ch.category_id))?.category_name;
                    return (
                      <div
                        key={`mobile-ch-compact-${ch.stream_id || idx}`}
                        onClick={() => handlePlayLivePopup(ch)}
                        className="p-2 sm:p-2.5 rounded-xl bg-gradient-to-r from-[#0c1322] via-[#09101d] to-[#070b16] border border-cyan-500/15 hover:border-cyan-400/50 flex items-center justify-between gap-2.5 shadow-md shadow-black/40 transition-all active:scale-[0.99] cursor-pointer group"
                      >
                        {/* Channel Logo */}
                        <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-xl bg-white p-1 flex items-center justify-center shrink-0 border border-white/20 shadow-sm overflow-hidden group-hover:scale-105 transition-transform duration-200">
                          {chIcon ? (
                            <img
                              src={chIcon}
                              alt=""
                              className="w-full h-full object-contain"
                              onError={(e) => {
                                (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/live/150/150';
                              }}
                            />
                          ) : (
                            <Tv size={18} className="text-slate-800" />
                          )}
                        </div>

                        {/* Channel Name & Category - Full Name Visible (No Truncate Cut-off) */}
                        <div className="flex-1 min-w-0 pr-1">
                          <h4 
                            className="text-[12px] sm:text-xs font-black text-white leading-snug break-words uppercase group-hover:text-cyan-400 transition-colors"
                            title={ch.name}
                          >
                            {ch.name}
                          </h4>
                          <div className="flex items-center gap-2 text-[9.5px] text-white/50 font-medium mt-0.5 flex-wrap">
                            <span className="truncate max-w-[130px]">
                              {chCategoryName || (selectedLiveCategory === '0' ? 'Live Channel' : (liveCategories.find(c => String(c.category_id) === String(selectedLiveCategory))?.category_name || 'Live Channel'))}
                            </span>
                            <span className="w-1 h-1 rounded-full bg-white/20 shrink-0" />
                            <span className="flex items-center gap-1 font-bold text-emerald-400 shrink-0">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_6px_#34d399]" />
                              <span>Live</span>
                            </span>
                          </div>
                        </div>

                        {/* Actions Toolbar: Favorite Star, Copy Link, VLC Player, Play Button */}
                        <div className="flex items-center gap-1 shrink-0">
                          {/* Favorite Star Option */}
                          {isLoggedIn && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleItemFavorite(ch);
                              }}
                              className="p-1.5 text-white/40 hover:text-amber-400 active:scale-90 transition-all cursor-pointer"
                              title={isItemFavorite(ch) ? "Remove Favorite" : "Add Favorite"}
                            >
                              <Star
                                size={16}
                                className={isItemFavorite(ch) ? "text-amber-400 fill-amber-400" : "text-white/30"}
                              />
                            </button>
                          )}

                          {/* Copy Link Option */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const liveUrl = `${currentServerHost}/live/${creds.username}/${creds.password}/${ch.stream_id}.m3u8`;
                              navigator.clipboard.writeText(liveUrl);
                              setCopiedId(String(ch.stream_id));
                              showToast("Channel link copied!", "success");
                              setTimeout(() => setCopiedId(null), 2500);
                            }}
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-cyan-500/20 text-white/60 hover:text-cyan-400 border border-white/10 active:scale-90 transition-all cursor-pointer"
                            title="Copy Channel Stream Link"
                          >
                            {copiedId === String(ch.stream_id) ? (
                              <Check size={13} className="text-emerald-400" />
                            ) : (
                              <Copy size={13} />
                            )}
                          </button>

                          {/* VLC External Player Option */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              const liveUrl = `${currentServerHost}/live/${creds.username}/${creds.password}/${ch.stream_id}.m3u8`;
                              trackMediaPlayback(ch, 'live_event', `${ch.name || 'Live Channel'} (VLC External)`);
                              const targetUrl = formatVlcUrl(liveUrl);
                              window.location.href = targetUrl;
                            }}
                            className="px-2 py-1 rounded-lg bg-orange-500/15 hover:bg-orange-500 text-orange-400 hover:text-white border border-orange-500/30 text-[9.5px] font-black active:scale-90 transition-all flex items-center gap-0.5 cursor-pointer"
                            title="Open in VLC Player"
                          >
                            <ExternalLink size={10} />
                            <span>VLC</span>
                          </button>

                          {/* Direct Play Button */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handlePlayLivePopup(ch);
                            }}
                            className="w-8 h-8 rounded-full bg-gradient-to-tr from-cyan-400 to-cyan-300 text-black flex items-center justify-center shadow-[0_0_12px_rgba(6,182,212,0.5)] active:scale-90 hover:scale-105 transition-all cursor-pointer shrink-0"
                            title="Play Channel Online"
                          >
                            <Play size={13} fill="black" className="ml-0.5 text-black" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Lazy Loading Sentinel */}
              {hasMore && !loadingLive && (
                <div ref={loadMoreRef} className="flex justify-center py-6">
                  <Loader2 className="animate-spin text-cyan-400" size={22} />
                </div>
              )}
            </div>

            {/* ============================================================== */}
            {/* MOBILE CATEGORIES SLIDE-OUT DRAWER (From Left) */}
            {/* ============================================================== */}
            <AnimatePresence>
              {isMobileLiveDrawerOpen && (
                <div className="fixed inset-0 z-[220] flex md:hidden">
                  <motion.div
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => setIsMobileLiveDrawerOpen(false)}
                    className="fixed inset-0 bg-black/80 backdrop-blur-sm"
                  />

                  <motion.div
                    initial={{ x: '-100%' }}
                    animate={{ x: 0 }}
                    exit={{ x: '-100%' }}
                    transition={{ type: 'spring', damping: 25, stiffness: 240 }}
                    className="relative w-[85%] max-w-sm h-full bg-[#070c18] border-r border-cyan-500/30 flex flex-col z-10 shadow-2xl p-4"
                  >
                    {/* Drawer Header */}
                    <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-3">
                      <div className="flex items-center gap-2.5">
                        <div className="w-8 h-8 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center">
                          <Tv size={16} className="text-cyan-400" />
                        </div>
                        <div>
                          <h3 className="text-sm font-black text-white uppercase tracking-wider">
                            Live TV Categories
                          </h3>
                          <p className="text-[9px] text-white/40 uppercase font-bold tracking-widest">
                            {liveCategories.length} categories
                          </p>
                        </div>
                      </div>
                      <button
                        onClick={() => setIsMobileLiveDrawerOpen(false)}
                        className="w-8 h-8 rounded-xl bg-white/5 hover:bg-white/10 flex items-center justify-center text-white/60 hover:text-white transition-all cursor-pointer active:scale-95"
                      >
                        <X size={16} />
                      </button>
                    </div>

                    {/* Drawer Category Search (User requested: "UN categories theek upar categories ke liye bhi search bar honi chahie") */}
                    <div className="relative mb-3">
                      <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-cyan-400/60" />
                      <input
                        type="text"
                        placeholder="Search categories..."
                        value={mobileLiveCatSearch}
                        onChange={(e) => setMobileLiveCatSearch(e.target.value)}
                        className="w-full bg-[#0a1222]/90 border border-white/10 focus:border-cyan-400 rounded-xl py-2.5 pl-9 pr-8 text-xs text-white placeholder:text-white/35 focus:outline-none transition-all"
                      />
                      {mobileLiveCatSearch && (
                        <button
                          onClick={() => setMobileLiveCatSearch('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white p-0.5"
                        >
                          <X size={13} />
                        </button>
                      )}
                    </div>

                    {/* Categories List */}
                    <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 no-scrollbar">
                      {filteredDrawerLiveCategories.map((cat: any, idx: number) => {
                        const isCatActive = selectedLiveCategory === String(cat.category_id);
                        return (
                          <button
                            key={`drawer-cat-${cat.category_id}-${idx}`}
                            onClick={() => {
                              setSelectedLiveCategory(String(cat.category_id));
                              setMobileLiveChannelSearch('');
                              setIsMobileLiveDrawerOpen(false);
                            }}
                            className={cn(
                              "w-full text-left px-3.5 py-3 rounded-xl text-xs font-bold transition-all flex items-center justify-between group active:scale-[0.98] cursor-pointer",
                              isCatActive
                                ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-black shadow-[0_0_15px_rgba(6,182,212,0.4)] font-black"
                                : "bg-white/5 text-white/70 hover:text-white hover:bg-white/10 border border-white/5"
                            )}
                          >
                            <div className="flex items-center gap-2.5 truncate pr-2">
                              {cat.category_id === '0' ? (
                                <Layers size={14} className={isCatActive ? "text-black" : "text-cyan-400"} />
                              ) : (
                                <Tv size={14} className={isCatActive ? "text-black" : "text-white/40"} />
                              )}
                              <span className="truncate">{cat.category_name}</span>
                            </div>
                            <div className="flex items-center gap-1.5 shrink-0">
                              {cat.category_id === '0' && (
                                <span className={cn(
                                  "text-[9px] font-bold px-2 py-0.5 rounded-full",
                                  isCatActive ? "bg-black/15 text-black" : "bg-white/5 text-white/40"
                                )}>
                                  {totalLiveCount || allLiveChannels.length || 'All'}
                                </span>
                              )}
                              {isCatActive && <Check size={14} className="text-black shrink-0" />}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </motion.div>
                </div>
              )}
            </AnimatePresence>

            {/* ============================================================== */}
            {/* DESKTOP VIEW: USER-REQUESTED THEME & FEATURES FULLY INTEGRATED */}
            {/* ============================================================== */}
            <div className="hidden md:flex flex-col gap-6 pb-24 animate-in fade-in duration-300">
              {/* Desktop Live TV Layout: 2-Column (Left: Categories Sidebar with Search, Right: Channels Grid & Global Search) */}
              <div className="flex gap-6 items-start">
                
                {/* 1. LEFT SIDEBAR: LIVE CATEGORIES PANEL WITH INSTANT SEARCH */}
                <div className="w-80 shrink-0 sticky top-24 h-[calc(100vh-130px)] rounded-[2rem] bg-gradient-to-b from-[#0a1222]/95 via-[#080d19]/95 to-[#050811]/95 border border-cyan-500/20 p-4 flex flex-col shadow-2xl backdrop-blur-xl">
                  {/* Category Header */}
                  <div className="flex items-center justify-between pb-3.5 border-b border-white/10 mb-3.5 px-1">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-cyan-500/15 border border-cyan-500/30 flex items-center justify-center text-cyan-400 shadow-[0_0_12px_rgba(6,182,212,0.2)]">
                        <Tv size={18} />
                      </div>
                      <div>
                        <h3 className="text-sm font-black text-white uppercase tracking-wider">
                          Categories
                        </h3>
                        <p className="text-[10px] text-white/40 uppercase font-bold tracking-widest">
                          {liveCategories.length} categories available
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Category Search Bar */}
                  <div className="relative mb-3">
                    <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-cyan-400/70" />
                    <input
                      type="text"
                      placeholder="Search categories..."
                      value={mobileLiveCatSearch}
                      onChange={(e) => setMobileLiveCatSearch(e.target.value)}
                      className="w-full bg-[#030712]/80 border border-white/10 focus:border-cyan-400 focus:shadow-[0_0_15px_rgba(6,182,212,0.2)] rounded-xl py-2.5 pl-10 pr-8 text-xs text-white placeholder:text-white/35 focus:outline-none transition-all"
                    />
                    {mobileLiveCatSearch && (
                      <button
                        onClick={() => setMobileLiveCatSearch('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white p-1"
                      >
                        <X size={14} />
                      </button>
                    )}
                  </div>

                  {/* Categories Scrollable List */}
                  <div className="flex-1 overflow-y-auto space-y-1.5 pr-1 desktop-scrollbar">
                    {filteredDrawerLiveCategories.map((cat: any, idx: number) => {
                      const isCatActive = selectedLiveCategory === String(cat.category_id);
                      return (
                        <button
                          key={`desktop-live-cat-${cat.category_id}-${idx}`}
                          onClick={() => {
                            setSelectedLiveCategory(String(cat.category_id));
                            setMobileLiveChannelSearch('');
                          }}
                          className={cn(
                            "w-full text-left px-3.5 py-3 rounded-xl text-xs font-bold transition-all flex items-center justify-between group active:scale-[0.98] cursor-pointer",
                            isCatActive
                              ? "bg-gradient-to-r from-cyan-500 to-blue-600 text-black shadow-[0_0_15px_rgba(6,182,212,0.4)] font-black"
                              : "bg-white/5 text-white/70 hover:text-white hover:bg-white/10 border border-white/5 hover:border-white/10"
                          )}
                        >
                          <div className="flex items-center gap-2.5 truncate pr-2">
                            {cat.category_id === '0' ? (
                              <Layers size={15} className={isCatActive ? "text-black" : "text-cyan-400"} />
                            ) : (
                              <Tv size={15} className={isCatActive ? "text-black" : "text-white/40 group-hover:text-cyan-400"} />
                            )}
                            <span className="truncate">{cat.category_name}</span>
                          </div>
                          <div className="flex items-center gap-1.5 shrink-0">
                            {cat.category_id === '0' && (
                              <span className={cn(
                                "text-[9.5px] font-bold px-2 py-0.5 rounded-full",
                                isCatActive ? "bg-black/15 text-black" : "bg-white/5 text-white/40"
                              )}>
                                {totalLiveCount || allLiveChannels.length || 'All'}
                              </span>
                            )}
                            {isCatActive && <Check size={14} className="text-black shrink-0" />}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. RIGHT AREA: MAIN CHANNELS SECTION */}
                <div className="flex-1 min-w-0 space-y-4">
                  
                  {/* Top Bar: Category Indicator & Global Search Bar */}
                  <div className="p-4 rounded-2xl bg-gradient-to-r from-[#0a1222]/90 via-[#080d19]/90 to-[#050811]/90 border border-cyan-500/20 shadow-xl flex flex-col lg:flex-row items-center justify-between gap-4">
                    {/* Left: Active Category Info */}
                    <div className="flex items-center gap-3 min-w-0 w-full lg:w-auto">
                      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-cyan-500/20 to-blue-500/10 border border-cyan-500/30 flex items-center justify-center shrink-0 shadow-[0_0_15px_rgba(6,182,212,0.2)]">
                        <Tv size={22} className="text-cyan-400" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_10px_#34d399]" />
                          <span className="text-[11px] font-bold text-white/50 uppercase tracking-widest">
                            Live Category
                          </span>
                        </div>
                        <h2 className="text-base lg:text-lg font-black text-white uppercase tracking-tight truncate leading-tight mt-0.5">
                          {selectedLiveCategory === '0'
                            ? 'All Channels'
                            : (liveCategories.find(c => String(c.category_id) === String(selectedLiveCategory))?.category_name || 'Channels')}
                        </h2>
                      </div>
                    </div>

                    {/* Right: Global Channel Search Bar & Quick Update Data */}
                    <div className="flex items-center gap-2.5 w-full lg:w-auto">
                      <div className="relative w-full lg:w-96">
                        <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-cyan-400" size={17} />
                        <input
                          type="text"
                          placeholder="Search across all channels in service..."
                          value={mobileLiveChannelSearch}
                          onChange={(e) => setMobileLiveChannelSearch(e.target.value)}
                          className="w-full bg-[#030712]/90 border border-cyan-500/30 focus:border-cyan-400 focus:shadow-[0_0_20px_rgba(6,182,212,0.25)] rounded-2xl py-2.5 pl-11 pr-10 text-xs text-white placeholder:text-white/40 outline-none transition-all font-medium"
                        />
                        {mobileLiveChannelSearch && (
                          <button
                            onClick={() => setMobileLiveChannelSearch('')}
                            className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white p-1"
                          >
                            <X size={15} />
                          </button>
                        )}
                      </div>

                      <button
                        type="button"
                        onClick={handleRefreshContent}
                        disabled={isRefreshingContent}
                        className="flex items-center gap-2 px-3.5 py-2.5 rounded-2xl bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 hover:text-cyan-300 font-bold text-xs shadow-[0_0_15px_rgba(6,182,212,0.15)] active:scale-95 transition-all cursor-pointer shrink-0 disabled:opacity-50"
                        title={`24/7 Auto-Update active (Every 5 mins) | Last Updated: ${lastDataUpdatedTime.toLocaleTimeString()}`}
                      >
                        <RefreshCw size={14} className={cn("transition-transform", isRefreshingContent && "animate-spin text-cyan-300")} />
                        <span className="hidden xl:inline">Update Data</span>
                      </button>
                    </div>
                  </div>

                  {/* Status Bar & Layout Switcher */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-bold text-white/50 px-1">
                    {mobileLiveChannelSearch.trim() ? (
                      <div className="flex items-center gap-1.5 text-cyan-300">
                        <Sparkles size={14} className="text-cyan-400 shrink-0" />
                        <span>Searching All Service Channels: {mobileChannelsToDisplay.length} channels found</span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-2">
                        <span className="px-3 py-1 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                          {selectedLiveCategory === '0' ? 'All Channels View' : 'Filtered by Category'}
                        </span>
                        <span>{mobileChannelsToDisplay.length} Channels Available</span>
                      </div>
                    )}

                    {mobileLiveChannelSearch && (
                      <button 
                        onClick={() => setMobileLiveChannelSearch('')}
                        className="text-xs text-cyan-400 hover:underline cursor-pointer"
                      >
                        Clear Search Filter
                      </button>
                    )}
                  </div>

                  {/* Channels Container */}
                  {loadingLive ? (
                    <div className="flex flex-col items-center justify-center py-32 gap-4">
                      <Loader2 className="animate-spin text-cyan-400" size={36} />
                      <span className="text-xs text-white/40 font-bold uppercase tracking-wider">
                        Scanning & Loading Channels...
                      </span>
                    </div>
                  ) : mobileChannelsToDisplay.length === 0 ? (
                    <div className="flex flex-col items-center justify-center py-28 gap-4 text-center px-6 bg-white/5 rounded-3xl border border-white/10">
                      <Tv size={44} className="text-white/20" />
                      <h4 className="text-sm font-bold text-white/70">
                        No channels found matching this selection.
                      </h4>
                      <button
                        onClick={() => {
                          setSelectedLiveCategory('0');
                          setMobileLiveChannelSearch('');
                        }}
                        className="mt-2 px-5 py-2.5 rounded-xl bg-cyan-500 text-black text-xs font-bold cursor-pointer hover:bg-cyan-400 active:scale-95 transition-all shadow-[0_0_15px_rgba(6,182,212,0.4)]"
                      >
                        View All Channels
                      </button>
                    </div>
                  ) : (
                    /* DESKTOP COMPACT LIST VIEW - Single Style with Full Names, Favorite, Copy Link, VLC & Play */
                    <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
                      {mobileChannelsToDisplay.map((ch: any, idx: number) => {
                        const chIcon = ch.stream_icon;
                        const chCategoryName = liveCategories.find(c => String(c.category_id) === String(ch.category_id))?.category_name;
                        return (
                          <div
                            key={`desktop-ch-compact-${ch.stream_id || idx}`}
                            onClick={() => handlePlayLivePopup(ch)}
                            className="p-3 rounded-2xl bg-gradient-to-r from-[#0c1322] via-[#09101d] to-[#070b16] border border-cyan-500/15 hover:border-cyan-400/50 flex items-center justify-between gap-3 shadow-md shadow-black/40 transition-all active:scale-[0.99] cursor-pointer group"
                          >
                            {/* Logo */}
                            <div className="w-12 h-12 rounded-xl bg-white p-1.5 flex items-center justify-center shrink-0 border border-white/20 shadow-sm overflow-hidden group-hover:scale-105 transition-transform duration-200">
                              {chIcon ? (
                                <img
                                  src={chIcon}
                                  alt=""
                                  className="w-full h-full object-contain"
                                  onError={(e) => {
                                    (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/live/150/150';
                                  }}
                                />
                              ) : (
                                <Tv size={20} className="text-slate-800" />
                              )}
                            </div>

                            {/* Channel Details - Full Name Visible */}
                            <div className="flex-1 min-w-0 pr-1">
                              <h4 
                                className="text-xs sm:text-[13px] font-black text-white leading-snug break-words uppercase group-hover:text-cyan-400 transition-colors"
                                title={ch.name}
                              >
                                {ch.name}
                              </h4>
                              <div className="flex items-center gap-2 text-[10.5px] text-white/50 font-medium mt-1 flex-wrap">
                                <span>
                                  {chCategoryName || (selectedLiveCategory === '0' ? 'Live Channel' : (liveCategories.find(c => String(c.category_id) === String(selectedLiveCategory))?.category_name || 'Live Channel'))}
                                </span>
                                <span className="w-1 h-1 rounded-full bg-white/20 shrink-0" />
                                <span className="flex items-center gap-1 font-bold text-emerald-400 shrink-0">
                                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_6px_#34d399]" />
                                  <span>Live</span>
                                </span>
                              </div>
                            </div>

                            {/* Action Buttons: Favorite Star, Copy Link, VLC Player, Play Online */}
                            <div className="flex items-center gap-1.5 shrink-0">
                              {/* Favorite Star Option */}
                              {isLoggedIn && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    toggleItemFavorite(ch);
                                  }}
                                  className="p-2 text-white/40 hover:text-amber-400 active:scale-90 transition-all cursor-pointer rounded-lg hover:bg-white/5"
                                  title={isItemFavorite(ch) ? "Remove Favorite" : "Add Favorite"}
                                >
                                  <Star
                                    size={17}
                                    className={isItemFavorite(ch) ? "text-amber-400 fill-amber-400" : "text-white/30"}
                                  />
                                </button>
                              )}

                              {/* Copy Link Option */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const liveUrl = `${currentServerHost}/live/${creds.username}/${creds.password}/${ch.stream_id}.m3u8`;
                                  navigator.clipboard.writeText(liveUrl);
                                  setCopiedId(String(ch.stream_id));
                                  showToast("Channel link copied!", "success");
                                  setTimeout(() => setCopiedId(null), 2500);
                                }}
                                className="px-2.5 py-1.5 rounded-xl bg-white/5 hover:bg-cyan-500/20 text-white/60 hover:text-cyan-400 border border-white/10 active:scale-90 transition-all cursor-pointer flex items-center gap-1 text-[11px] font-bold"
                                title="Copy Channel Stream Link"
                              >
                                {copiedId === String(ch.stream_id) ? (
                                  <>
                                    <Check size={13} className="text-emerald-400" />
                                    <span className="text-emerald-400 hidden sm:inline">Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy size={13} />
                                    <span className="hidden sm:inline">Copy Link</span>
                                  </>
                                )}
                              </button>

                              {/* VLC External Player */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  const liveUrl = `${currentServerHost}/live/${creds.username}/${creds.password}/${ch.stream_id}.m3u8`;
                                  trackMediaPlayback(ch, 'live_event', `${ch.name || 'Live Channel'} (VLC External)`);
                                  const targetUrl = formatVlcUrl(liveUrl);
                                  window.location.href = targetUrl;
                                }}
                                className="px-2.5 py-1.5 rounded-xl bg-orange-500/15 hover:bg-orange-500 text-orange-400 hover:text-white border border-orange-500/30 text-[11px] font-black active:scale-90 transition-all flex items-center gap-1 cursor-pointer"
                                title="Open Channel in VLC Player"
                              >
                                <ExternalLink size={12} />
                                <span>VLC</span>
                              </button>

                              {/* Direct Play Button */}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handlePlayLivePopup(ch);
                                }}
                                className="w-9 h-9 rounded-full bg-gradient-to-tr from-cyan-400 to-cyan-300 text-black flex items-center justify-center shadow-[0_0_14px_rgba(6,182,212,0.5)] active:scale-90 hover:scale-105 transition-all cursor-pointer shrink-0"
                                title="Play Channel Online"
                              >
                                <Play size={15} fill="black" className="ml-0.5 text-black" />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Lazy Loading Sentinel */}
                  {hasMore && !loadingLive && (
                    <div ref={loadMoreRef} className="flex justify-center py-6">
                      <Loader2 className="animate-spin text-cyan-400" size={24} />
                    </div>
                  )}
                </div>

              </div>
            </div>
          </>
        ) ) : activeTab === 'free' ? (
          <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-500">
            {activeFreeTab === 'menu' ? (
              <div className="relative max-w-4xl mx-auto space-y-12 py-8 px-4">
                <div className="text-center space-y-8">
                  <div className="flex flex-col items-center">
                    <div className="w-24 h-24 bg-gradient-to-br from-cyan-400 via-blue-600 to-indigo-700 rounded-[2.5rem] flex items-center justify-center mb-6 border border-white/30 shadow-[0_0_50px_rgba(34,211,238,0.3)] relative group overflow-hidden">
                      <Play className="text-white relative z-10 fill-white" size={48} />
                      <motion.div 
                        animate={{ rotate: 360 }}
                        transition={{ duration: 10, repeat: Infinity, ease: "linear" }}
                        className="absolute inset-0 bg-gradient-to-tr from-white/20 to-transparent opacity-30" 
                      />
                    </div>
                    <div className="flex flex-col items-center gap-4">
                      <div className="flex items-center justify-center gap-4 w-full">
                        <h2 className="text-5xl font-black text-white tracking-tighter italic uppercase whitespace-nowrap">
                          FREE <span className="text-cyan-400 uppercase">ACCESS</span>
                        </h2>
                        <motion.button 
                          whileHover={{ scale: 1.1, rotate: 180 }}
                          whileTap={{ scale: 0.9 }}
                          onClick={() => setShowAdminLogin(true)}
                          className="p-3 bg-white/5 hover:bg-cyan-500/20 rounded-2xl transition-all border border-white/10 group shadow-lg flex items-center justify-center"
                        >
                          <Settings size={28} className="text-white/40 group-hover:text-cyan-400" />
                        </motion.button>
                      </div>
                      <p className="text-white/40 font-medium tracking-[0.2em] uppercase text-xs italic">Experience {currentBrandName} Luxury Without Login</p>
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-3 gap-4 px-2 md:px-4 max-w-5xl mx-auto border-transparent">
                  {[
                    { 
                      id: 'movies',
                      label: 'MOVIES', 
                      title: appSettings.free_movies_title || 'M O V I E S', 
                      icon: <Film size={28} className="text-white drop-shadow-lg" />, 
                      color: 'from-cyan-400 to-blue-600', 
                      glow: 'shadow-cyan-500/20',
                      border: 'border-cyan-500/20',
                      enabled: appSettings.free_movies_enabled,
                      showLive: false,
                      onClick: () => { setActiveFreeTab('movies'); window.scrollTo({ top: 0, behavior: 'smooth' }); }
                    },
                    { 
                      id: 'series',
                      label: 'WEB SERIES', 
                      title: (appSettings.free_series_title && appSettings.free_series_title !== 'FREE BINGE') ? appSettings.free_series_title : 'WEB SERIES', 
                      icon: <Tv size={28} className="text-white drop-shadow-lg" />, 
                      color: 'from-purple-400 to-indigo-600', 
                      glow: 'shadow-purple-500/20',
                      border: 'border-purple-500/20',
                      enabled: appSettings.free_series_enabled,
                      showLive: false,
                      onClick: () => { setActiveFreeTab('series'); window.scrollTo({ top: 0, behavior: 'smooth' }); }
                    },
                    { 
                      id: 'live_events',
                      label: 'LIVE EVENTS', 
                      title: appSettings.live_events_title || 'LIVE EVENTS', 
                      icon: <Radio size={28} className="text-white drop-shadow-lg animate-pulse" />, 
                      color: 'from-rose-400 to-red-600', 
                      glow: 'shadow-rose-500/20',
                      border: 'border-rose-500/20',
                      enabled: appSettings.live_events_enabled,
                      showLive: true,
                      onClick: () => { setActiveFreeTab('live_events'); window.scrollTo({ top: 0, behavior: 'smooth' }); }
                    }
                  ].filter(item => item.enabled).map((item, i) => (
                    <motion.button
                      key={item.id}
                      initial={{ opacity: 0, y: 30 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={{ delay: i * 0.1, duration: 0.7, ease: [0.23, 1, 0.32, 1] }}
                      whileHover={{ y: -10, scale: 1.05 }}
                      whileTap={{ scale: 0.95 }}
                      onClick={item.onClick}
                      className={cn(
                        "group relative p-6 md:p-10 rounded-[2.5rem] bg-black/40 flex flex-col items-center justify-center gap-6 transition-all duration-500 shadow-2xl backdrop-blur-xl overflow-hidden min-h-[160px] md:min-h-[260px] border",
                        item.border,
                        item.glow
                      )}
                    >
                      {/* Animated Glow Background */}
                      <div className={cn(
                        "absolute -top-20 -right-20 w-40 h-40 bg-gradient-to-br opacity-10 group-hover:opacity-30 blur-3xl transition-opacity duration-700",
                        item.color
                      )} />
                      
                      <div className={cn(
                        "w-16 h-16 md:w-24 md:h-24 bg-gradient-to-br rounded-3xl flex items-center justify-center shadow-2xl ring-1 ring-white/20 transform group-hover:scale-110 group-hover:rotate-6 transition-all duration-700 relative overflow-hidden",
                        item.color
                      )}>
                        <div className="absolute inset-0 bg-white/10 opacity-0 group-hover:opacity-100 transition-opacity" />
                        {item.icon}
                      </div>

                      <div className="text-center space-y-2 relative z-10">
                        <p className="text-[8px] md:text-[11px] text-white/50 font-black uppercase tracking-[0.3em] font-display">{item.label}</p>
                        <h4 className="text-white font-display font-black text-xs md:text-2xl italic tracking-tight uppercase leading-none">{item.title}</h4>
                      </div>

                      {/* Premium Badge - Only for Live sections */}
                      {(item.showLive !== false) && (
                        <div className="absolute top-4 right-4">
                          <div className="flex items-center gap-1.5 bg-black/40 px-2 py-1 rounded-full border border-white/5 backdrop-blur-md">
                            <div className={cn("w-1.5 h-1.5 rounded-full animate-pulse", `bg-${item.color.split('-')[1]}`)} />
                            <span className="text-[6px] font-black text-white/40 uppercase tracking-widest">Live</span>
                          </div>
                        </div>
                      )}
                    </motion.button>
                  ))}
                  { [appSettings.free_movies_enabled, appSettings.free_series_enabled, appSettings.live_events_enabled].every(e => !e) && (
                    <div className="col-span-full py-20 text-center space-y-6 animate-in fade-in zoom-in duration-500">
                      <div className="w-24 h-24 bg-white/5 rounded-full flex items-center justify-center mx-auto border border-white/10 shadow-inner">
                        <AlertCircle className="text-white/10" size={48} />
                      </div>
                      <div className="space-y-2">
                        <p className="text-white/40 font-black uppercase tracking-[0.3em] text-xs">Service Maintenance</p>
                        <p className="text-white/20 text-[10px] uppercase font-medium tracking-widest">Premium Categories are currently private</p>
                      </div>
                    </div>
                  )}
                </div>
                
                <div className="flex justify-center pt-8">
                  <div className="px-8 py-4 glass rounded-3xl border border-white/10 text-center max-w-sm mx-auto">
                    <p className="text-[10px] text-white/40 font-black uppercase tracking-[0.2em] italic">
                      Proprietary Delivery • Ultra-Stream Engine • {currentBrandName} Luxury Access
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-8 pb-12">
                <div className="flex flex-col md:flex-row items-center justify-between px-4 gap-4">
                  <div className="flex items-center gap-3">
                    <button 
                      onClick={() => setActiveFreeTab('menu')}
                      className="flex items-center gap-2 text-white/40 hover:text-white font-black uppercase text-xs tracking-widest transition-all bg-white/5 px-6 py-3 rounded-2xl border border-white/10"
                    >
                      <ArrowLeft size={18} /> Back to Free Menu
                    </button>
                    <button 
                      onClick={() => setShowAdminLogin(true)}
                      className="p-3 bg-white/5 hover:bg-cyan-500/20 rounded-2xl transition-all border border-white/10 group shadow-lg"
                    >
                      <Settings size={18} className="text-white/40 group-hover:text-cyan-400" />
                    </button>
                  </div>
                  <div className="flex items-center gap-3">
                    <div className={`w-10 h-10 rounded-xl flex items-center justify-center ${
                      activeFreeTab === 'movies' ? 'bg-cyan-500/20 text-cyan-400' : 
                      activeFreeTab === 'series' ? 'bg-purple-500/20 text-purple-400' : 
                      'bg-rose-500/20 text-rose-400'
                    }`}>
                      {activeFreeTab === 'movies' ? <Film size={20} /> : 
                       activeFreeTab === 'series' ? <Tv size={20} /> : 
                       <Radio size={20} className="animate-pulse" />}
                    </div>
                    <h3 className="text-2xl font-black text-white italic tracking-tighter uppercase">
                      {activeFreeTab === 'movies' ? (appSettings.free_movies_title || 'Free Movies') : 
                       activeFreeTab === 'series' ? ((appSettings.free_series_title && appSettings.free_series_title !== 'FREE BINGE') ? appSettings.free_series_title : 'Web Series') : 
                       (appSettings.live_events_title || 'Live Events')}
                    </h3>
                  </div>
                </div>

                <div className="px-4">
                  {activeFreeTab === 'movies' && (
                    isMoviesLoading ? (
                      <div className="flex flex-col items-center justify-center py-24 gap-4">
                        <Loader2 className="animate-spin text-cyan-500" size={48} />
                        <p className="text-white/40 font-bold uppercase tracking-widest text-xs">Loading Free Movies...</p>
                      </div>
                    ) : displayedFreeMovies.length === 0 ? (
                      <div className="text-center py-20 glass rounded-[3rem] border border-white/5">
                        <Film size={48} className="text-white/10 mx-auto mb-4" />
                        <p className="text-white/40 font-bold italic">No free movies found at this time.</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
                        {displayedFreeMovies.map((movie: any) => (
                          <motion.div 
                            key={movie.id}
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            whileHover={{ y: -8, scale: 1.02 }}
                            className="group cursor-pointer"
                            onClick={() => { handleSelectFreeMovieWithPass(movie); }}
                          >
                            <div className="aspect-[2/3] rounded-[2rem] overflow-hidden border border-white/10 bg-white/5 relative shadow-2xl">
                              <img 
                                src={movie.poster_url || 'https://picsum.photos/seed/movie/400/600'} 
                                alt={movie.name} 
                                className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" 
                                referrerPolicy="no-referrer"
                              />
                              {/* Language Badge Overlay (Top Right) */}
                              {(() => {
                                const badge = getLanguageBadge(movie.name);
                                return badge ? (
                                  <div className="absolute top-2.5 right-2.5 z-20 pointer-events-none">
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/80 backdrop-blur-md border border-white/15 text-[8.5px] font-black uppercase tracking-wider text-white shadow-[0_2px_12px_rgba(0,0,0,0.8)] group-hover:scale-105 group-hover:border-white/30 group-hover:bg-black/95 transition-all duration-300">
                                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${badge.barColor || 'bg-cyan-400'}`} />
                                      <span className={`leading-none ${badge.color}`}>{badge.label}</span>
                                    </span>
                                  </div>
                                ) : null;
                              })()}

                              {/* Live Upcoming / Expiry Digital Countdown (Top Left) */}
                              {isItemUpcoming(movie) ? (
                                <div className="absolute top-2.5 left-2.5 z-20 pointer-events-none">
                                  <MediaCountdownBadge expiresAt={movie.release_at} mode="upcoming" size="sm" onComplete={handleUpcomingComplete} />
                                </div>
                              ) : movie.expires_at ? (
                                <div className="absolute top-2.5 left-2.5 z-20 pointer-events-none">
                                  <MediaCountdownBadge expiresAt={movie.expires_at} size="sm" />
                                </div>
                              ) : null}
                              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent flex flex-col justify-end p-5">
                                <h4 className="text-white font-black text-xs sm:text-sm italic tracking-tighter line-clamp-2 uppercase leading-tight mb-2 group-hover:text-cyan-400 transition-colors">{movie.name}</h4>
                                <div className="flex items-center gap-2 flex-wrap">
                                  {isItemUpcoming(movie) ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-violet-500/25 border border-violet-400/50 rounded-lg text-[8px] font-black text-violet-200 uppercase tracking-widest">
                                      <Lock size={9} /> UPCOMING
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 bg-cyan-500/20 border border-cyan-500/40 rounded-lg text-[8px] font-black text-cyan-400 uppercase tracking-widest">FREE</span>
                                  )}
                                </div>
                              </div>
                              <div className={`absolute inset-0 ${isItemUpcoming(movie) ? 'bg-violet-500/15' : 'bg-cyan-500/10'} opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-[2px]`}>
                                <div className={`w-14 h-14 rounded-full ${isItemUpcoming(movie) ? 'bg-violet-600 shadow-[0_0_30px_rgba(139,92,246,0.7)]' : 'bg-cyan-500 shadow-[0_0_30px_rgba(6,182,212,0.6)]'} flex items-center justify-center scale-0 group-hover:scale-100 transition-transform duration-500`}>
                                  {isItemUpcoming(movie) ? (
                                    <Clock size={26} className="text-white" />
                                  ) : (
                                    <Play size={28} className="text-white fill-white ml-1" />
                                  )}
                                </div>
                              </div>
                            </div>
                          </motion.div>
                        ))}
                      </div>
                    )
                  )}

                  {activeFreeTab === 'series' && (
                    isSeriesLoading ? (
                      <div className="flex flex-col items-center justify-center py-24 gap-4">
                        <Loader2 className="animate-spin text-purple-500" size={48} />
                        <p className="text-white/40 font-bold uppercase tracking-widest text-xs">Loading Free Series...</p>
                      </div>
                    ) : displayedFreeSeries.length === 0 ? (
                      <div className="text-center py-20 glass rounded-[3rem] border border-white/5">
                        <Tv size={48} className="text-white/10 mx-auto mb-4" />
                        <p className="text-white/40 font-bold italic">No free series found at this time.</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
                        {displayedFreeSeries.map((series: any) => (
                          <motion.div 
                            key={series.id}
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            whileHover={{ y: -8, scale: 1.02 }}
                            className="group cursor-pointer"
                            onClick={() => { handleSelectFreeSeriesWithPass(series); }}
                          >
                            <div className="aspect-[2/3] rounded-[2rem] overflow-hidden border border-white/10 bg-white/5 relative shadow-2xl">
                              <img 
                                src={series.poster_url || 'https://picsum.photos/seed/series/400/600'} 
                                alt={series.name} 
                                className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" 
                                referrerPolicy="no-referrer"
                              />
                              {/* Language Badge Overlay (Top Right) */}
                              {(() => {
                                const badge = getLanguageBadge(series.name);
                                return badge ? (
                                  <div className="absolute top-2.5 right-2.5 z-20 pointer-events-none">
                                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/80 backdrop-blur-md border border-white/15 text-[8.5px] font-black uppercase tracking-wider text-white shadow-[0_2px_12px_rgba(0,0,0,0.8)] group-hover:scale-105 group-hover:border-white/30 group-hover:bg-black/95 transition-all duration-300">
                                      <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${badge.barColor || 'bg-cyan-400'}`} />
                                      <span className={`leading-none ${badge.color}`}>{badge.label}</span>
                                    </span>
                                  </div>
                                ) : null;
                              })()}

                              {/* Live Upcoming / Expiry Digital Countdown (Top Left) */}
                              {isItemUpcoming(series) ? (
                                <div className="absolute top-2.5 left-2.5 z-20 pointer-events-none">
                                  <MediaCountdownBadge expiresAt={series.release_at} mode="upcoming" size="sm" onComplete={handleUpcomingComplete} />
                                </div>
                              ) : series.expires_at ? (
                                <div className="absolute top-2.5 left-2.5 z-20 pointer-events-none">
                                  <MediaCountdownBadge expiresAt={series.expires_at} size="sm" />
                                </div>
                              ) : null}
                              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent flex flex-col justify-end p-5">
                                <h4 className="text-white font-black text-xs sm:text-sm italic tracking-tighter line-clamp-2 uppercase leading-tight mb-2 group-hover:text-purple-400 transition-colors">{series.name}</h4>
                                <div className="flex items-center gap-2 flex-wrap">
                                  {isItemUpcoming(series) ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-violet-500/25 border border-violet-400/50 rounded-lg text-[8px] font-black text-violet-200 uppercase tracking-widest">
                                      <Lock size={9} /> UPCOMING
                                    </span>
                                  ) : (
                                    <span className="px-2 py-0.5 bg-purple-500/20 border border-purple-500/40 rounded-lg text-[8px] font-black text-purple-400 uppercase tracking-widest">FREE</span>
                                  )}
                                </div>
                              </div>
                              <div className={`absolute inset-0 ${isItemUpcoming(series) ? 'bg-violet-500/15' : 'bg-purple-500/10'} opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-[2px]`}>
                                <div className={`w-14 h-14 rounded-full ${isItemUpcoming(series) ? 'bg-violet-600 shadow-[0_0_30px_rgba(139,92,246,0.7)]' : 'bg-purple-500 shadow-[0_0_30px_rgba(168,85,247,0.6)]'} flex items-center justify-center scale-0 group-hover:scale-100 transition-transform duration-500`}>
                                  {isItemUpcoming(series) ? (
                                    <Clock size={26} className="text-white" />
                                  ) : (
                                    <Play size={28} className="text-white fill-white ml-1" />
                                  )}
                                </div>
                              </div>
                            </div>
                          </motion.div>
                        ))}
                      </div>
                    )
                  )}

                  {activeFreeTab === 'live_events' && (
                    isLiveEventsLoading ? (
                      <div className="flex flex-col items-center justify-center py-24 gap-4">
                        <Loader2 className="animate-spin text-rose-500" size={48} />
                        <p className="text-white/40 font-bold uppercase tracking-widest text-xs">Loading Live Events...</p>
                      </div>
                    ) : displayedLiveEvents.length === 0 ? (
                      <div className="text-center py-20 glass rounded-[3rem] border border-white/5">
                        <Radio size={48} className="text-white/10 mx-auto mb-4 animate-pulse" />
                        <p className="text-white/40 font-bold italic">No live events scheduled at the moment.</p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-6">
                        {displayedLiveEvents.map((item: any) => (
                          <motion.div 
                            key={item.id}
                            initial={{ opacity: 0, y: 20 }}
                            animate={{ opacity: 1, y: 0 }}
                            whileHover={{ y: -8, scale: 1.02 }}
                            className="group cursor-pointer relative"
                            onClick={() => {
                              setSelectedLiveEvent(item);
                              trackMediaPlayback(item, 'live_event', item.channels?.[0]?.name || 'Primary Feed');
                            }}
                          >
                            <div className="aspect-[2/3] rounded-[2rem] overflow-hidden border border-white/10 bg-white/5 relative shadow-2xl">
                              <img 
                                src={item.poster_url || 'https://picsum.photos/seed/live/400/600'} 
                                alt={item.name} 
                                className="w-full h-full object-cover group-hover:scale-110 transition-transform duration-700" 
                                referrerPolicy="no-referrer"
                              />
                              
                              {/* Live indicator tag */}
                              <div className="absolute top-4 left-4 bg-red-600/90 text-white font-black text-[9px] uppercase tracking-widest px-2.5 py-1 rounded-full flex items-center gap-1.5 shadow-lg shadow-red-600/30">
                                <span className="w-1.5 h-1.5 bg-white rounded-full animate-ping" />
                                <span>LIVE</span>
                              </div>

                              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent flex flex-col justify-end p-5">
                                <h4 className="text-white font-black text-sm italic tracking-tighter line-clamp-2 uppercase leading-tight mb-2 group-hover:text-rose-400 transition-colors">
                                  {item.name}
                                </h4>
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 bg-rose-500/20 border border-rose-500/40 rounded-lg text-[8px] font-black text-rose-400 uppercase tracking-widest flex items-center gap-1">
                                    <Radio size={10} className="animate-pulse" /> {item.channels?.length || 0} feeds
                                  </span>
                                </div>
                              </div>
                              <div className="absolute inset-0 bg-rose-500/10 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center backdrop-blur-[2px]">
                                <div className="w-14 h-14 rounded-full bg-rose-600 flex items-center justify-center shadow-[0_0_30px_rgba(244,63,94,0.6)] scale-0 group-hover:scale-100 transition-transform duration-500">
                                  <Play size={28} className="text-white fill-white ml-1" />
                                </div>
                              </div>
                            </div>
                          </motion.div>
                        ))}
                      </div>
                    )
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col md:flex-row gap-8 items-start w-full">
            {/* Premium Category Side Panel (Vertical on desktop, Drawer on mobile) */}
            <div className="w-full md:w-72 md:shrink-0 md:sticky md:top-24 space-y-4">
              
              {/* Desktop Header */}
              <div className="hidden md:flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-cyan-500/10 flex items-center justify-center border border-cyan-500/20">
                    <LayoutGrid size={16} className="text-cyan-400" />
                  </div>
                  <h3 className="text-lg font-display font-bold text-white tracking-tight">Categories</h3>
                </div>
                <div className="px-3 py-1 rounded-full bg-white/5 border border-white/10">
                  <span className="text-[10px] font-bold text-white/40 uppercase tracking-widest">
                    {filteredCurrentCategories.length} {filteredCurrentCategories.length === 1 ? 'Category' : 'Categories'}
                  </span>
                </div>
              </div>

              {/* Desktop Category Search Input Bar */}
              <div className="hidden md:block relative">
                <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-cyan-400/60 pointer-events-none" />
                <input
                  type="text"
                  placeholder={
                    activeTab === 'movies' 
                      ? "Search movie categories..." 
                      : (activeTab === 'series' ? "Search series categories..." : "Search categories...")
                  }
                  value={categorySearchQuery}
                  onChange={(e) => setCategorySearchQuery(e.target.value)}
                  className="w-full bg-[#0a1222]/90 border border-white/10 hover:border-white/20 focus:border-cyan-400 focus:shadow-[0_0_15px_rgba(6,182,212,0.15)] rounded-xl py-2 pl-9 pr-8 text-xs text-white placeholder:text-white/35 focus:outline-none transition-all"
                />
                {categorySearchQuery && (
                  <button
                    onClick={() => setCategorySearchQuery('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white p-1 rounded-full hover:bg-white/10 transition-colors"
                    title="Clear category search"
                  >
                    <X size={13} />
                  </button>
                )}
              </div>

              {/* Mobile Beautiful Interactive Category Selector Card */}
              <div 
                onClick={() => setIsMobileCategoriesOpen(true)}
                className="flex md:hidden items-center justify-between bg-white/5 border border-white/10 hover:border-white/20 rounded-2xl p-4 cursor-pointer active:scale-98 transition-all duration-300"
                id="mobile-category-selector-trigger"
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/10 flex items-center justify-center border border-cyan-500/20">
                    <LayoutGrid size={20} className="text-cyan-400 animate-pulse" />
                  </div>
                  <div className="text-left">
                    <span className="text-[9px] text-cyan-400 font-black uppercase tracking-widest block leading-none mb-1">Select Category</span>
                    <h3 className="text-sm font-display font-bold text-white tracking-tight leading-none">
                      {currentCategories.find(c => c.category_id === currentSelectedCategory)?.category_name || "All Categories"}
                    </h3>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {!currentLoading && currentItems.length > 0 && (
                    <div className="px-3 py-1 rounded-full bg-white/5 border border-white/10">
                      <span className="text-[9px] font-bold text-white/40 uppercase tracking-widest">
                        {currentItems.length} Titles
                      </span>
                    </div>
                  )}
                  <ChevronRight size={16} className="text-white/40" />
                </div>
              </div>

              {/* Desktop Categories Scroll List */}
              <div className="relative group w-full hidden md:block">
                <div className="flex flex-col items-stretch gap-1.5 overflow-y-auto max-h-[calc(100vh-280px)] desktop-scrollbar pr-1">
                  {filteredCurrentCategories.length === 0 ? (
                    <div className="py-8 px-4 text-center rounded-2xl bg-white/[0.02] border border-white/5 space-y-2">
                      <LayoutGrid size={22} className="text-white/20 mx-auto" />
                      <p className="text-xs text-white/50 font-medium">No categories found matching &ldquo;{categorySearchQuery}&rdquo;</p>
                      <button
                        onClick={() => setCategorySearchQuery('')}
                        className="text-[11px] text-cyan-400 hover:text-cyan-300 font-bold hover:underline"
                      >
                        Clear search
                      </button>
                    </div>
                  ) : (
                    filteredCurrentCategories.map((cat, idx) => (
                      <button
                        key={`${activeTab}-cat-${cat.category_id}-${idx}`}
                        onClick={() => setCurrentSelectedCategory(cat.category_id)}
                        className={cn(
                          "relative text-left px-5 py-2.5 rounded-xl text-sm font-bold transition-all duration-300 w-full shrink-0 md:shrink",
                          currentSelectedCategory === cat.category_id 
                            ? "text-black" 
                            : "text-white/50 hover:text-white bg-white/5 border border-white/5 hover:border-white/20"
                        )}
                      >
                        {currentSelectedCategory === cat.category_id && (
                          <motion.div
                            layoutId="activeCategory"
                            className="absolute inset-0 bg-gradient-to-r from-cyan-500 to-blue-500 rounded-xl shadow-[0_0_20px_rgba(6,182,212,0.4)]"
                            transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                          />
                        )}
                        <div className="relative z-10 flex items-center justify-between">
                          <span className="leading-tight truncate pr-2">{cat.category_name}</span>
                          {cat.category_id === '0' && (
                            <span className="text-[9px] opacity-60 font-medium mt-0.5 whitespace-nowrap shrink-0">
                              {(activeTab === 'movies' ? totalMovieCount : (activeTab === 'series' ? totalSeriesCount : totalLiveCount)).toLocaleString()} Items
                            </span>
                          )}
                          {cat.category_id !== '0' && cat.category_id !== 'favorites' && (
                            <span className="text-[9px] opacity-40 font-medium mt-0.5 whitespace-nowrap shrink-0">
                              {(() => {
                                const count = activeTab === 'movies' ? categoryMovieCounts[cat.category_id] : (activeTab === 'series' ? categorySeriesCounts[cat.category_id] : undefined);
                                return count !== undefined && count > 0 ? `${count.toLocaleString()}` : '';
                              })()}
                            </span>
                          )}
                          {cat.category_id === 'favorites' && (
                            <span className="text-[9px] opacity-60 font-medium mt-0.5 whitespace-nowrap shrink-0">
                              {(() => {
                                const typeMap = { 'movies': 'movie', 'series': 'series', 'live': 'live' };
                                const currentType = typeMap[activeTab as 'movies' | 'series' | 'live'] || 'movie';
                                return favorites.filter((fav: any) => fav.type === currentType).length;
                              })()} Saved
                            </span>
                          )}
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </div>
            </div>

            {/* Content Grid Container (Left side on desktop) */}
            <div className="flex-1 w-full space-y-6">
              {/* Category Header Banner with In-Category Title Search */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-white/[0.03] border border-white/10 rounded-2xl p-3.5 sm:p-4 backdrop-blur-md">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-xl bg-cyan-500/10 border border-cyan-500/20 flex items-center justify-center shrink-0">
                    {activeTab === 'movies' ? (
                      <Film size={20} className="text-cyan-400" />
                    ) : activeTab === 'series' ? (
                      <Tv size={20} className="text-cyan-400" />
                    ) : (
                      <Radio size={20} className="text-cyan-400" />
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <h2 className="text-sm sm:text-base font-bold text-white tracking-tight truncate max-w-[200px] sm:max-w-xs md:max-w-md">
                        {currentCategories.find(c => c.category_id === currentSelectedCategory)?.category_name || "All Titles"}
                      </h2>
                      <span className="text-[9px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-cyan-500/10 border border-cyan-500/20 text-cyan-400 shrink-0">
                        {activeTab === 'movies' ? 'Movies' : activeTab === 'series' ? 'Web Series' : 'Live'}
                      </span>
                    </div>
                    <p className="text-[10px] sm:text-[11px] text-white/40 font-medium truncate">
                      {inCategorySearchQuery ? (
                        <span>Filtering titles for &ldquo;{inCategorySearchQuery}&rdquo;</span>
                      ) : currentSelectedCategory === '0' ? (
                        <span>{(activeTab === 'movies' ? totalMovieCount : (activeTab === 'series' ? totalSeriesCount : totalLiveCount)).toLocaleString()} titles available</span>
                      ) : (
                        <span>{currentItems.length} {currentItems.length === 1 ? 'title' : 'titles'} available</span>
                      )}
                    </p>
                  </div>
                </div>

                {/* Instant In-Category Title Search */}
                <div className="relative w-full sm:w-64 md:w-72 shrink-0">
                  <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-cyan-400/60 pointer-events-none" />
                  <input
                    type="text"
                    placeholder={
                      activeTab === 'movies'
                        ? "Search in this movie category..."
                        : activeTab === 'series'
                          ? "Search in this series category..."
                          : "Search in this category..."
                    }
                    value={inCategorySearchQuery}
                    onChange={(e) => setInCategorySearchQuery(e.target.value)}
                    className="w-full bg-[#0a1222]/90 border border-white/10 hover:border-white/20 focus:border-cyan-400 focus:shadow-[0_0_15px_rgba(6,182,212,0.15)] rounded-xl py-2 pl-9 pr-8 text-xs text-white placeholder:text-white/35 focus:outline-none transition-all"
                  />
                  {inCategorySearchQuery && (
                    <button
                      onClick={() => setInCategorySearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white p-1 rounded-full hover:bg-white/10 transition-colors"
                      title="Clear title filter"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>

              {currentLoading ? (
                <div className="flex flex-col items-center justify-center py-24 md:py-32 gap-4">
                  <Loader2 className="animate-spin text-cyan-500" size={40} md:size={48} />
                  <p className="text-white/40 text-sm md:text-base font-medium">Fetching premium content...</p>
                </div>
              ) : error ? (
                <div className="flex flex-col items-center justify-center py-24 md:py-32 gap-6 text-center max-w-md mx-auto px-6">
                  <div className="p-4 bg-red-500/10 rounded-full">
                    <AlertCircle className="text-red-500" size={40} md:size={48} />
                  </div>
                  <div className="space-y-2">
                    <h3 className="text-lg md:text-xl font-bold">Connection Issue</h3>
                    <p className="text-white/40 text-xs md:text-sm">{error}</p>
                  </div>
                  <button 
                    onClick={handleRetryConnection}
                    className="bg-cyan-500 text-black px-6 md:px-8 py-2.5 md:py-3 rounded-xl font-bold hover:bg-cyan-400 transition-all text-sm md:text-base cursor-pointer"
                  >
                    Try Again
                  </button>
                </div>
              ) : currentItems.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-20 md:py-28 text-white/40 text-center px-4 space-y-3">
                  <Search size={40} md:size={48} className="opacity-20" />
                  <h3 className="text-sm md:text-base font-bold text-white/80">
                    {inCategorySearchQuery 
                      ? `No titles match "${inCategorySearchQuery}" in this category`
                      : "No titles found in this category."
                    }
                  </h3>
                  {inCategorySearchQuery && (
                    <button
                      onClick={() => setInCategorySearchQuery('')}
                      className="px-4 py-2 rounded-xl bg-cyan-500/20 text-cyan-400 border border-cyan-500/30 text-xs font-bold hover:bg-cyan-500/30 transition-all cursor-pointer"
                    >
                      Clear Title Search
                    </button>
                  )}
                </div>
              ) : (
                <div className="space-y-8">
                  <div className="grid grid-cols-4 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-4 xl:grid-cols-5 gap-2 md:gap-6">
                    {currentItems.map((item, idx) => (
                      <motion.div
                        key={`${activeTab}-${'stream_id' in item ? item.stream_id : (item as any).series_id}-${idx}`}
                        initial={{ opacity: 0, y: 10 }}
                        animate={{ opacity: 1, y: 0 }}
                        transition={{ 
                          duration: 0.3,
                          delay: Math.min(idx * 0.02, 0.3) 
                        }}
                        whileTap={{ scale: 0.98 }}
                        onClick={() => handleItemClick(item)}
                        className="group cursor-pointer space-y-1 md:space-y-3 gpu"
                      >
                        <div className="relative aspect-[2/3] rounded-lg md:rounded-xl overflow-hidden shadow-2xl transition-transform group-hover:scale-105 border border-white/5 group-hover:border-cyan-500/50 gpu">
                          <img 
                            src={enrichedSearchPosters[('stream_id' in item ? (item as any).stream_id : (item as any).series_id)]?.poster || ('stream_icon' in item ? (item as any).stream_icon : (item as Series).cover) || (item as any).poster_url || (item as any).poster || 'https://picsum.photos/seed/movie/400/600'} 
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            loading="lazy"
                            className="w-full h-full object-cover"
                            onError={(e) => {
                              (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/movie/400/600?blur=2';
                            }}
                          />
                          {/* Language Badge Overlay */}
                          {(() => {
                            const catName = currentCategories.find(c => c.category_id === (item as any).category_id)?.category_name;
                            const badge = getLanguageBadge(item.name, catName);
                            return badge ? (
                              <span className="absolute top-2 right-2 z-20 inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-black/80 backdrop-blur-md border border-white/15 text-[8px] sm:text-[8.5px] font-black uppercase tracking-wider text-white shadow-[0_2px_12px_rgba(0,0,0,0.8)] group-hover:scale-105 group-hover:border-white/30 group-hover:bg-black/95 transition-all duration-300 pointer-events-none whitespace-nowrap overflow-hidden max-w-[85%]">
                                <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${badge.barColor || 'bg-cyan-400'}`} />
                                <span className={`truncate leading-none ${badge.color}`}>{badge.label}</span>
                              </span>
                            ) : null;
                          })()}
                          <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end p-2 md:p-4">
                            <div className="flex items-center gap-1 md:gap-2 bg-cyan-500/20 backdrop-blur-md px-2 md:px-3 py-1 md:py-1.5 rounded-full text-[8px] md:text-xs font-bold text-cyan-400 border border-cyan-500/30">
                              <Play size={8} md:size={12} fill="currentColor" /> Watch
                            </div>
                          </div>
                        </div>
                        <div className="px-1">
                          <h3 className="text-[10px] md:text-xs font-semibold line-clamp-2 leading-snug group-hover:text-cyan-400 transition-colors mt-0.5">{item.name}</h3>
                          <div className="flex items-center gap-1 md:gap-2 mt-0.5 md:mt-1">
                            <span className="text-[7px] md:text-[10px] uppercase tracking-wider text-white/40 font-bold">
                              {activeTab === 'movies' ? 'Movie' : (activeTab === 'series' ? 'Series' : 'Live TV')}
                            </span>
                            {item.rating && (
                              <span className="text-[7px] md:text-[10px] bg-cyan-500/10 text-cyan-400 px-1 md:px-1.5 rounded font-bold">
                                ★ {item.rating}
                              </span>
                            )}
                          </div>
                        </div>
                      </motion.div>
                    ))}
                  </div>
                  
                  {/* Scroll Sentinel for Lazy Loading */}
                  {hasMore && !currentLoading && (
                    <div 
                      ref={loadMoreRef} 
                      className="flex justify-center py-12"
                    >
                      <div className="flex items-center gap-3 text-cyan-500 font-medium">
                        <Loader2 className="animate-spin" size={24} />
                        <span className="text-sm">Loading more titles...</span>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
      )}
    </main>

      {/* Dynamic Syncing details preloader with a modern cinematic loader */}
      <AnimatePresence>
        {isSyncingDetails && (
          <div className="fixed inset-0 z-[160] flex items-center justify-center p-4 select-none">
            {/* Backdrop with heavy blur */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-black/95 backdrop-blur-2xl"
            />

            {/* Glowing card container */}
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 15 }}
              transition={{ type: "spring", damping: 25, stiffness: 180 }}
              className="relative max-w-sm w-full rounded-[2.5rem] bg-gradient-to-b from-[#121214] to-[#08080a] p-8 border border-white/10 shadow-[0_24px_60px_-15px_rgba(0,0,0,0.9)] flex flex-col items-center justify-center text-center overflow-hidden"
            >
              {/* Spinning/pulsing neon radial circles representing media tune-in syncing */}
              <div className="relative w-24 h-24 mb-6 flex items-center justify-center">
                {/* Glowing outermost ring */}
                <motion.div 
                  className="absolute inset-0 rounded-full border-2 border-dashed border-[#00D1FF]/20"
                  animate={{ rotate: 360 }}
                  transition={{ repeat: Infinity, duration: 8, ease: "linear" }}
                />
                
                {/* Mid ring */}
                <motion.div 
                  className="absolute inset-2 rounded-full border border-double border-pink-500/30"
                  animate={{ rotate: -360 }}
                  transition={{ repeat: Infinity, duration: 5, ease: "linear" }}
                />

                {/* Inner glowing ring with gradient */}
                <motion.div 
                  className="absolute inset-4 rounded-full border-2 border-t-[#00D1FF] border-r-transparent border-b-purple-500 border-l-transparent"
                  animate={{ rotate: 360 }}
                  transition={{ repeat: Infinity, duration: 2, ease: "linear" }}
                />

                {/* Sparkling dot */}
                <motion.div
                  className="absolute w-2 h-2 rounded-full bg-[#00D1FF] shadow-[0_0_12px_#00D1FF]"
                  animate={{ 
                    scale: [0.8, 1.4, 0.8],
                    opacity: [0.5, 1, 0.5] 
                  }}
                  transition={{ repeat: Infinity, duration: 1.5, ease: "easeInOut" }}
                />
              </div>

              {/* Progress Text */}
              <div className="space-y-3 z-10">
                <span className="text-[9px] font-black text-[#00D1FF] uppercase tracking-[0.25em] bg-[#00D1FF]/10 px-3.5 py-1 rounded-full border border-[#00D1FF]/20 block w-fit mx-auto self-center select-none shadow-[0_0_15px_rgba(6,182,212,0.15)] animate-pulse">
                  Connecting Securely
                </span>
                
                <h3 className="text-lg sm:text-xl font-display font-black text-white tracking-tight leading-snug px-2 line-clamp-2">
                  {syncingItemName}
                </h3>
                
                <p className="text-[11px] text-slate-400 font-medium">
                  Loading details, please wait...
                </p>
              </div>

              {/* Decorative background grid/ambient glows */}
              <div className="absolute top-0 right-0 w-32 h-32 bg-[#00D1FF]/5 rounded-full blur-3xl pointer-events-none" />
              <div className="absolute bottom-0 left-0 w-32 h-32 bg-purple-500/5 rounded-full blur-3xl pointer-events-none" />
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Item Details Modal */}
      <AnimatePresence>
        {selectedItem && !isSyncingDetails && (
          <div className="fixed inset-0 z-[170] flex items-center justify-center p-4 sm:p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedItem(null)}
              className="absolute inset-0 bg-black/90 backdrop-blur-sm gpu"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ 
                duration: 0.3,
                ease: "easeOut"
              }}
              className="relative w-full max-w-4xl glass-dark rounded-2xl md:rounded-3xl overflow-y-auto no-scrollbar shadow-[0_0_50px_rgba(0,0,0,0.5)] flex flex-col max-h-[92vh] md:max-h-[90vh] border border-white/10 gpu"
            >
              <button 
                onClick={() => setSelectedItem(null)}
                className="absolute top-4 right-4 z-30 p-2.5 bg-black/60 hover:bg-black text-white hover:text-[#00D1FF] rounded-full transition-all duration-200 border border-white/10 shadow-lg"
              >
                <X size={18} md:size={20} />
              </button>

              {/* Back backdrop cover */}
              <div className="absolute top-0 left-0 right-0 h-[170px] sm:h-[220px] md:h-[280px] z-0 pointer-events-none select-none overflow-hidden">
                <img 
                  src={backdropUrl || posterUrl} 
                  alt="Backdrop" 
                  className="w-full h-full object-cover opacity-85 scale-100 transition-all duration-500"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/movie/800/400?blur=8';
                  }}
                />
                {/* Backdrop gradient shading to blend into background */}
                <div className="absolute inset-0 bg-gradient-to-t from-[#0c0c0e] via-[#0c0c0e]/35 to-black/10" />
                <div className="absolute inset-0 bg-gradient-to-r from-[#0c0c0e]/60 via-transparent to-[#0c0c0e]/60" />
              </div>

              {/* Overlaid Poster, Cast Box & Details */}
              <div className="relative z-10 w-full px-4 sm:px-6 md:px-8 pt-[70px] sm:pt-[95px] md:pt-14 pb-5 flex flex-col">
                
                {/* Mobile/Tablet Layout (100% untouched & original) */}
                <div className="md:hidden flex flex-col gap-5">
                  {/* Poster & Compact Cast Row */}
                  <div className="grid grid-cols-[100px_1fr] sm:grid-cols-[135px_1fr] gap-3 sm:gap-4 items-end">
                    {/* Overlapping Poster (Half on backdrop, half on details) */}
                    <div className="w-full aspect-[2/3] rounded-xl sm:rounded-2xl overflow-hidden shadow-[0_16px_40px_rgba(0,0,0,0.95)] border-2 border-white/20 bg-neutral-900 transform hover:scale-[1.03] transition-all duration-300 shrink-0">
                      <img 
                        src={posterUrl} 
                        alt={selectedItem.name}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/movie/400/600?blur=2';
                        }}
                      />
                    </div>

                    {/* Cast Info Box (Adjacent to Poster) */}
                    <div className="flex-1 min-w-0 bg-black/45 backdrop-blur-md rounded-xl sm:rounded-2xl p-2.5 sm:p-3 border border-white/10 flex flex-col gap-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.4)]">
                      <span className="text-[8px] sm:text-[9.5px] font-black text-[#00D1FF] uppercase tracking-[0.2em] leading-none mb-1 block">
                        🎭 Cast & Stars
                      </span>
                      {castingList.length > 0 ? (
                        <div className="flex gap-2 sm:gap-3 overflow-x-auto no-scrollbar items-center py-0.5">
                          {castingList.map((actor, idx) => {
                            const grad = stringToColorGradient(actor.name);
                            return (
                              <div key={`actor-mob-${idx}`} className="flex flex-col items-center gap-1 shrink-0 text-center w-[45px] sm:w-[54px] group">
                                <div className={`w-8 h-8 sm:w-9 sm:h-9 rounded-full overflow-hidden flex items-center justify-center text-[10px] sm:text-xs font-black shadow-lg shadow-black/40 group-hover:scale-105 transition-transform duration-200 border ${actor.profile_url ? 'border-white/15' : `bg-gradient-to-tr ${grad.from} ${grad.to} ${grad.border} ${grad.text}`}`}>
                                  {actor.profile_url ? (
                                    <img 
                                      src={actor.profile_url} 
                                      alt={actor.name} 
                                      className="w-full h-full object-cover" 
                                      referrerPolicy="no-referrer"
                                      onError={(e) => {
                                        (e.target as HTMLImageElement).style.display = 'none';
                                        const parentHtml = (e.target as HTMLElement).parentElement;
                                        if (parentHtml) {
                                          parentHtml.className += ` bg-gradient-to-tr ${grad.from} ${grad.to} ${grad.border} ${grad.text}`;
                                          const initialsSpan = document.createElement('span');
                                          initialsSpan.innerText = getInitials(actor.name);
                                          parentHtml.appendChild(initialsSpan);
                                        }
                                      }}
                                    />
                                  ) : (
                                    <span>{getInitials(actor.name)}</span>
                                  )}
                                </div>
                                <span className="text-[7.5px] sm:text-[8px] text-white/70 font-semibold tracking-tight uppercase truncate w-full group-hover:text-white transition-colors">
                                  {actor.name}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="py-2 flex flex-col items-center justify-center text-center opacity-30 text-[8px] sm:text-[9.5px] gap-1">
                          <span>No Cast Information Available</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Details and Description */}
                  <div className="flex justify-between items-start gap-4 pt-1">
                    <div className="space-y-1 flex-1">
                      {loadingTmdb && (
                        <div className="text-white/40 text-[10px] flex items-center gap-1 mb-1 bg-black/20 px-2.5 py-1 rounded-md w-fit border border-white/5">
                          <Loader2 size={10} className="animate-spin text-cyan-400" /> 
                          <span className="font-semibold text-slate-300">Loading details...</span>
                        </div>
                      )}
                      {renderStylishTitle(
                        selectedItem.name, 
                        tmdbDetails, 
                        'series_id' in selectedItem, 
                        selectedItem.rating,
                        ('series_id' in selectedItem && seriesInfo?.episodes) 
                          ? (Object.values(seriesInfo.episodes) as any[]).reduce((acc: number, curr: any) => acc + (Array.isArray(curr) ? curr.length : 0), 0)
                          : undefined
                      )}
                      {tmdbDetails?.trailer_url && (
                        <div className="pt-1.5 select-none">
                          <button 
                            type="button"
                            onClick={() => handleOpenTrailer(tmdbDetails.trailer_url)}
                            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded-full font-bold text-[10px] transition-all hover:scale-105 active:scale-95 shadow-[0_0_15px_rgba(220,38,38,0.4)] cursor-pointer"
                          >
                            <Youtube size={14} className="fill-white text-white" />
                            <span>Watch Trailer</span>
                          </button>
                        </div>
                      )}
                    </div>

                    {isLoggedIn && (
                      <button
                        onClick={toggleFavorite}
                        className={cn(
                          "p-3 rounded-full border transition-all cursor-pointer flex items-center justify-center shrink-0 self-start shadow-xl active:scale-95 duration-300 bg-white/5 border-white/10 text-white/50 hover:text-white hover:bg-white/10 hover:border-white/30",
                          isFavorite && "bg-red-500/15 border-red-500/40 text-red-500 hover:bg-red-500/25 shadow-red-500/15"
                        )}
                        title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
                        id="toggle-fav-btn"
                      >
                        <Heart size={20} fill={isFavorite ? "currentColor" : "none"} />
                      </button>
                    )}
                  </div>

                  <p className="text-white/60 text-[10px] leading-relaxed line-clamp-2">
                    {tmdbDetails?.plot || ('plot' in selectedItem ? selectedItem.plot : (seriesInfo?.info?.plot || "Enjoy high-quality streaming of this title. Experience the best in entertainment with 4K·SJ premium IPTV service."))}
                  </p>

                  {/* Action Buttons for Movies/Live */}
                  { !(selectedItem as any).series_id ? (
                    <div className="flex flex-col gap-2 pt-1">
                      <button 
                        onClick={() => handleAction('web_play', selectedItem)}
                        className="flex items-center justify-center gap-2 bg-[#00D1FF] text-black hover:bg-cyan-300 px-4 py-3 rounded-xl font-black transition-all transform hover:scale-105 text-sm shadow-[0_0_25px_rgba(0,209,255,0.4)] uppercase tracking-widest"
                      >
                        <Play size={20} fill="black" /> 
                        <span>Play Online</span>
                      </button>

                      <button 
                        onClick={() => handleAction('play', selectedItem)}
                        title="Play in External Player (Only for Mobile Users)"
                        className="flex items-center justify-center gap-2 bg-white/5 border border-white/10 text-white hover:bg-white/10 px-4 py-2.5 rounded-xl font-bold transition-all text-xs"
                      >
                        <Share2 size={16} /> 
                        <span>Open in External Player</span>
                      </button>
                      
                      {/* Copy Link for Movies/Live */}
                      <div className="space-y-1.5">
                        <button 
                          onClick={() => handleAction('copy', selectedItem)}
                          className={cn(
                            "w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl font-bold transition-all border text-xs",
                            copiedId === ((selectedItem as any).stream_id || (selectedItem as any).id)
                              ? "bg-green-500/20 border-green-500/50 text-green-400" 
                              : "bg-white/5 hover:bg-white/10 border-white/5 text-white"
                          )}
                        >
                          {copiedId === ((selectedItem as any).stream_id || (selectedItem as any).id) ? <Check size={16} /> : <Copy size={16} />}
                          {copiedId === ((selectedItem as any).stream_id || (selectedItem as any).id) ? "Link Copied!" : ((selectedItem as any).stream_type === 'live' ? "Copy Channel Link" : "Copy Movie Link")}
                        </button>
                        <p className="text-[9px] text-white/40 text-center uppercase tracking-tighter">
                          Paste this link on VLC Player to play manually
                        </p>
                      </div>

                      { !(selectedItem as any).stream_type || (selectedItem as any).stream_type !== 'live' ? (
                        <button 
                          onClick={() => handleAction('download', selectedItem)}
                          className="w-full flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 px-4 py-2.5 rounded-xl font-bold transition-all border border-white/5 text-xs"
                        >
                          <Download size={16} /> Download
                        </button>
                      ) : null}
                    </div>
                  ) : (
                    /* Episode List for Series */
                    <div className="space-y-4 pt-1">
                      {loadingInfo ? (
                        <div className="flex items-center gap-3 text-white/40 py-4">
                          <Loader2 className="animate-spin" size={18} />
                          <span className="text-xs">Loading episodes...</span>
                        </div>
                      ) : seriesInfo?.episodes ? (
                        <>
                          {/* Seasons Selector */}
                          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                            {Object.keys(seriesInfo.episodes).map((seasonNum, idx) => (
                              <button
                                key={`season-mob-${seasonNum}-${idx}`}
                                onClick={() => setSelectedSeason(seasonNum)}
                                className={cn(
                                  "whitespace-nowrap px-3 py-1 rounded-lg text-[10px] font-bold transition-all border",
                                  selectedSeason === seasonNum 
                                    ? "bg-cyan-600 border-cyan-600 text-white shadow-[0_0_10px_rgba(6,182,212,0.3)]" 
                                    : "bg-white/5 border-white/10 text-white/60 hover:border-white/30"
                                )}
                              >
                                Season {seasonNum}
                              </button>
                            ))}
                          </div>

                          {/* Episodes List */}
                          <div className="space-y-2 max-h-[250px] overflow-y-auto pr-1 no-scrollbar pb-10">
                            {seriesInfo.episodes[selectedSeason || '']?.map((episode: any, idx: number) => {
                              const resolved = resolveEpisodeInfo(episode, selectedSeason, tmdbEpisodesMap, tmdbDetails?.id);
                              return (
                                <div 
                                  key={`episode-mob-${episode.id}-${idx}`}
                                  className="group/ep flex items-center justify-between p-2.5 rounded-lg bg-white/5 border border-white/5 hover:bg-white/10 hover:border-white/20 transition-all"
                                >
                                  <div className="flex items-center gap-3 min-w-0 pr-2">
                                    <div className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center text-[9px] font-bold shrink-0 text-white/90">
                                      {resolved.episodeNum}
                                    </div>
                                    <div className="flex flex-col min-w-0">
                                      <span className="text-xs font-semibold line-clamp-1 text-white">{resolved.displayTitle}</span>
                                      <span className="text-[9px] text-white/40 uppercase tracking-wider">Episode {resolved.episodeNum}</span>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button 
                                      onClick={() => handleAction('web_play', selectedItem, episode.id, episode.container_extension)}
                                      className="p-1.5 bg-[#00D1FF]/10 text-[#00D1FF] hover:bg-[#00D1FF]/20 rounded-lg transition-colors border border-[#00D1FF]/20"
                                      title="Play Online"
                                    >
                                      <Play size={14} fill="currentColor" />
                                    </button>
                                    <button 
                                      onClick={() => handleAction('play', selectedItem, episode.id, episode.container_extension)}
                                      className="p-1.5 hover:bg-white/20 rounded-lg transition-colors"
                                      title="Play in External Player"
                                    >
                                      <Share2 size={14} />
                                    </button>
                                    <button 
                                      onClick={() => handleAction('copy', selectedItem, episode.id, episode.container_extension)}
                                      className={cn(
                                        "p-1.5 rounded-lg transition-all",
                                        copiedId === episode.id 
                                          ? "bg-green-500/20 text-green-400" 
                                          : "hover:bg-white/20 text-white/60"
                                      )}
                                      title="Copy Episode Link"
                                    >
                                      {copiedId === episode.id ? <Check size={14} /> : <Copy size={14} />}
                                    </button>
                                    <button 
                                      onClick={() => handleAction('download', selectedItem, episode.id, episode.container_extension)}
                                      className="p-1.5 hover:bg-white/20 rounded-lg transition-colors"
                                      title="Download Episode"
                                    >
                                      <Download size={14} />
                                    </button>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      ) : (
                        <p className="text-xs text-white/40 italic">No episodes found for this series.</p>
                      )}
                    </div>
                  )}
                </div>

                {/* Desktop/Laptop Layout (Horizontal, fits perfectly, no scrolling!) */}
                <div className="hidden md:grid md:grid-cols-12 md:gap-8 md:items-start pt-1">
                  
                  {/* Left Column (Poster + Cast, width 4 cols) */}
                  <div className="md:col-span-4 flex flex-col gap-4">
                    {/* Poster */}
                    <div className="w-full aspect-[2/3] max-h-[300px] rounded-2xl overflow-hidden shadow-[0_16px_40px_rgba(0,0,0,0.95)] border-2 border-white/20 bg-neutral-900 transform hover:scale-[1.02] transition-all duration-300">
                      <img 
                        src={posterUrl} 
                        alt={selectedItem.name}
                        className="w-full h-full object-cover"
                        referrerPolicy="no-referrer"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/movie/400/600?blur=2';
                        }}
                      />
                    </div>

                    {/* Cast Info Box (Desktop horizontal side scroll or tidy layout) */}
                    <div className="bg-black/45 backdrop-blur-md rounded-2xl p-3 border border-white/10 flex flex-col gap-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.4)] relative">
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-black text-[#00D1FF] uppercase tracking-[0.2em] leading-none mb-1 block">
                          🎭 Cast & Stars
                        </span>
                        {/* Desktop-only Navigation Buttons */}
                        {castingList.length > 3 && (
                          <div className="hidden md:flex items-center gap-1 mb-1">
                            <button 
                              onClick={(e) => {
                                const container = e.currentTarget.closest('.relative')?.querySelector('.cast-scroll-container');
                                if (container) {
                                  container.scrollBy({ left: -120, behavior: 'smooth' });
                                }
                              }}
                              className="w-5 h-5 flex items-center justify-center bg-white/5 hover:bg-[#00D1FF]/20 border border-white/10 hover:border-[#00D1FF]/30 text-white hover:text-[#00D1FF] rounded-full transition-all cursor-pointer shadow-md"
                              title="Previous"
                            >
                              <ChevronRight size={10} className="rotate-180" />
                            </button>
                            <button 
                              onClick={(e) => {
                                const container = e.currentTarget.closest('.relative')?.querySelector('.cast-scroll-container');
                                if (container) {
                                  container.scrollBy({ left: 120, behavior: 'smooth' });
                                }
                              }}
                              className="w-5 h-5 flex items-center justify-center bg-white/5 hover:bg-[#00D1FF]/20 border border-white/10 hover:border-[#00D1FF]/30 text-white hover:text-[#00D1FF] rounded-full transition-all cursor-pointer shadow-md"
                              title="Next"
                            >
                              <ChevronRight size={10} />
                            </button>
                          </div>
                        )}
                      </div>
                      {castingList.length > 0 ? (
                        <div className="cast-scroll-container flex gap-3 overflow-x-auto no-scrollbar items-center py-0.5">
                          {castingList.map((actor, idx) => {
                            const grad = stringToColorGradient(actor.name);
                            return (
                              <div key={`actor-desk-${idx}`} className="flex flex-col items-center gap-1 shrink-0 text-center w-[54px] group">
                                <div className={`w-9 h-9 rounded-full overflow-hidden flex items-center justify-center text-xs font-black shadow-lg shadow-black/40 group-hover:scale-105 transition-transform duration-200 border ${actor.profile_url ? 'border-white/15' : `bg-gradient-to-tr ${grad.from} ${grad.to} ${grad.border} ${grad.text}`}`}>
                                  {actor.profile_url ? (
                                    <img 
                                      src={actor.profile_url} 
                                      alt={actor.name} 
                                      className="w-full h-full object-cover" 
                                      referrerPolicy="no-referrer"
                                      onError={(e) => {
                                        (e.target as HTMLImageElement).style.display = 'none';
                                        const parentHtml = (e.target as HTMLElement).parentElement;
                                        if (parentHtml) {
                                          parentHtml.className += ` bg-gradient-to-tr ${grad.from} ${grad.to} ${grad.border} ${grad.text}`;
                                          const initialsSpan = document.createElement('span');
                                          initialsSpan.innerText = getInitials(actor.name);
                                          parentHtml.appendChild(initialsSpan);
                                        }
                                      }}
                                    />
                                  ) : (
                                    <span>{getInitials(actor.name)}</span>
                                  )}
                                </div>
                                <span className="text-[8px] text-white/70 font-semibold tracking-tight uppercase truncate w-full group-hover:text-white transition-colors">
                                  {actor.name}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        <div className="py-2 flex flex-col items-center justify-center text-center opacity-30 text-[9.5px]">
                          <span>No Cast Information Available</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Column (Info, Title, rating, plot, and action buttons, 8 cols) */}
                  <div className="md:col-span-8 flex flex-col gap-4 self-center">
                    
                    {/* Header Details with Favorite toggle button */}
                    <div className="flex justify-between items-start gap-4">
                      <div className="space-y-2 flex-1">
                        {loadingTmdb && (
                          <div className="text-white/40 text-[10px] flex items-center gap-1 mb-1 bg-black/20 px-2.5 py-1 rounded-md w-fit border border-white/5 animate-pulse">
                            <Loader2 size={10} className="animate-spin text-cyan-400" /> 
                            <span className="font-semibold text-slate-300">Loading details...</span>
                          </div>
                        )}
                        {renderStylishTitle(
                          selectedItem.name, 
                          tmdbDetails, 
                          'series_id' in selectedItem, 
                          selectedItem.rating,
                          ('series_id' in selectedItem && seriesInfo?.episodes) 
                            ? (Object.values(seriesInfo.episodes) as any[]).reduce((acc: number, curr: any) => acc + (Array.isArray(curr) ? curr.length : 0), 0)
                            : undefined
                        )}
                        {tmdbDetails?.trailer_url && (
                          <div className="pt-1 select-none">
                            <button 
                              type="button"
                              onClick={() => handleOpenTrailer(tmdbDetails.trailer_url)}
                              className="inline-flex items-center gap-1.5 px-3 py-1 bg-red-600 hover:bg-red-500 text-white rounded-full font-bold text-xs transition-all hover:scale-105 active:scale-95 shadow-[0_0_15px_rgba(220,38,38,0.4)] cursor-pointer"
                            >
                              <Youtube size={12} className="fill-white text-white" />
                              <span>Watch Trailer</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {isLoggedIn && (
                        <button
                          onClick={toggleFavorite}
                          className={cn(
                            "p-3.5 rounded-full border transition-all cursor-pointer flex items-center justify-center shrink-0 self-start shadow-xl active:scale-95 duration-300 bg-white/5 border-white/10 text-white/50 hover:text-white hover:bg-white/10 hover:border-white/30",
                            isFavorite && "bg-red-500/15 border-red-500/40 text-red-500 hover:bg-red-500/25 shadow-red-500/15"
                          )}
                          title={isFavorite ? "Remove from Favorites" : "Add to Favorites"}
                          id="toggle-fav-btn-desk"
                        >
                          <Heart size={20} fill={isFavorite ? "currentColor" : "none"} />
                        </button>
                      )}
                    </div>

                    {/* Plot Description with clamp for laptop height */}
                    <p className="text-white/60 text-sm leading-relaxed line-clamp-3">
                      {tmdbDetails?.plot || ('plot' in selectedItem ? selectedItem.plot : (seriesInfo?.info?.plot || "Enjoy high-quality streaming of this title. Experience the best in entertainment with 4K·SJ premium IPTV service."))}
                    </p>

                    {/* Actions Panel or Episode List */}
                    { !(selectedItem as any).series_id ? (
                      /* Movies action grid layout */
                      <div className="grid grid-cols-2 gap-3 pt-2">
                        <button 
                          onClick={() => handleAction('web_play', selectedItem)}
                          className="col-span-2 flex items-center justify-center gap-3 bg-[#00D1FF] text-black hover:bg-cyan-300 px-5 py-3 rounded-xl font-black transition-all transform hover:scale-[1.01] text-sm shadow-[0_0_20px_rgba(0,209,255,0.3)] uppercase tracking-widest cursor-pointer"
                        >
                          <Play size={18} fill="black" /> 
                          <span>Play Online</span>
                        </button>

                        <button 
                          onClick={() => handleAction('play', selectedItem)}
                          title="Play in External Player (Only for Mobile Users)"
                          className="flex items-center justify-center gap-2 bg-white/5 border border-white/10 text-white hover:bg-white/10 py-2.5 rounded-xl font-bold transition-all text-xs cursor-pointer"
                        >
                          <Share2 size={14} /> 
                          <span>Open in External Player</span>
                        </button>
                        
                        { !(selectedItem as any).stream_type || (selectedItem as any).stream_type !== 'live' ? (
                          <button 
                            onClick={() => handleAction('download', selectedItem)}
                            className="flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 py-2.5 rounded-xl font-bold transition-all border border-white/5 text-xs cursor-pointer"
                          >
                            <Download size={14} /> Download Movie
                          </button>
                        ) : null}

                        <div className="col-span-2 space-y-1 bg-white/[0.02] border border-white/5 p-2 rounded-xl">
                          <button 
                            onClick={() => handleAction('copy', selectedItem)}
                            className={cn(
                              "w-full flex items-center justify-center gap-2 py-2 rounded-lg font-bold transition-all border text-xs cursor-pointer",
                              copiedId === ((selectedItem as any).stream_id || (selectedItem as any).id)
                                ? "bg-green-500/20 border-green-500/50 text-green-400" 
                                : "bg-white/5 hover:bg-white/10 border-white/5 text-white"
                            )}
                          >
                            {copiedId === ((selectedItem as any).stream_id || (selectedItem as any).id) ? <Check size={14} /> : <Copy size={14} />}
                            {copiedId === ((selectedItem as any).stream_id || (selectedItem as any).id) ? "Link Copied!" : ((selectedItem as any).stream_type === 'live' ? "Copy Channel Link" : "Copy Movie Link")}
                          </button>
                          <p className="text-[9px] text-white/40 text-center uppercase tracking-tighter leading-none">
                            Paste this link on VLC Player to play manually
                          </p>
                        </div>
                      </div>
                    ) : (
                      /* Episodes Selector for Series on Desktop */
                      <div className="space-y-3 pt-1">
                        {loadingInfo ? (
                          <div className="flex items-center gap-3 text-white/40 py-4">
                            <Loader2 className="animate-spin text-cyan-400" size={16} />
                            <span className="text-xs">Loading episodes...</span>
                          </div>
                        ) : seriesInfo?.episodes ? (
                          <>
                            {/* Seasons Selector (horizontal scroll) */}
                            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
                              {Object.keys(seriesInfo.episodes).map((seasonNum, idx) => (
                                <button
                                  key={`season-desk-${seasonNum}-${idx}`}
                                  onClick={() => setSelectedSeason(seasonNum)}
                                  className={cn(
                                    "whitespace-nowrap px-3 py-1 rounded-lg text-xs font-bold transition-all border cursor-pointer",
                                    selectedSeason === seasonNum 
                                      ? "bg-cyan-600 border-cyan-600 text-white shadow-[0_0_10px_rgba(6,182,212,0.3)]" 
                                      : "bg-white/5 border-white/10 text-white/60 hover:border-white/30"
                                  )}
                                >
                                  Season {seasonNum}
                                </button>
                              ))}
                            </div>

                            {/* Episodes List (Compact Height to guarantee zero scrolling!) */}
                            <div className="space-y-1.5 max-h-[140px] lg:max-h-[180px] overflow-y-auto pr-1 desktop-scrollbar pb-1">
                              {seriesInfo.episodes[selectedSeason || '']?.map((episode: any, idx: number) => {
                                const resolved = resolveEpisodeInfo(episode, selectedSeason, tmdbEpisodesMap, tmdbDetails?.id);
                                return (
                                  <div 
                                    key={`episode-desk-${episode.id}-${idx}`}
                                    className="group/ep flex items-center justify-between p-2 rounded-xl bg-white/5 border border-white/5 hover:bg-white/10 hover:border-white/20 transition-all"
                                  >
                                    <div className="flex items-center gap-3 min-w-0 pr-2">
                                      <div className="w-7 h-7 rounded-full bg-white/10 flex items-center justify-center text-xs font-bold shrink-0 text-white/90">
                                        {resolved.episodeNum}
                                      </div>
                                      <div className="flex flex-col min-w-0">
                                        <span className="text-xs font-semibold line-clamp-1 text-white">{resolved.displayTitle}</span>
                                        <span className="text-[9px] text-white/40 uppercase tracking-wider">Episode {resolved.episodeNum}</span>
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button 
                                        onClick={() => handleAction('web_play', selectedItem, episode.id, episode.container_extension)}
                                        className="p-1.5 bg-[#00D1FF]/10 text-[#00D1FF] hover:bg-[#00D1FF]/20 rounded-lg transition-colors border border-[#00D1FF]/20 cursor-pointer"
                                        title="Play Online"
                                      >
                                        <Play size={12} fill="currentColor" />
                                      </button>
                                      <button 
                                        onClick={() => handleAction('play', selectedItem, episode.id, episode.container_extension)}
                                        className="p-1.5 hover:bg-white/20 rounded-lg transition-colors cursor-pointer"
                                        title="Play in External Player"
                                      >
                                        <Share2 size={12} />
                                      </button>
                                      <button 
                                        onClick={() => handleAction('copy', selectedItem, episode.id, episode.container_extension)}
                                        className={cn(
                                          "p-1.5 rounded-lg transition-all cursor-pointer",
                                          copiedId === episode.id 
                                            ? "bg-green-500/20 text-green-400" 
                                            : "hover:bg-white/20 text-white/60"
                                        )}
                                        title="Copy Episode Link"
                                      >
                                        {copiedId === episode.id ? <Check size={12} /> : <Copy size={12} />}
                                      </button>
                                      <button 
                                        onClick={() => handleAction('download', selectedItem, episode.id, episode.container_extension)}
                                        className="p-1.5 hover:bg-white/20 rounded-lg transition-colors cursor-pointer"
                                        title="Download Episode"
                                      >
                                        <Download size={12} />
                                      </button>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </>
                        ) : (
                          <p className="text-xs text-white/40 italic">No episodes found for this series.</p>
                        )}
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Internal Web Player Modal */}
      <AnimatePresence>
        {showWebPlayer && (
          <div className="fixed inset-0 z-[180] flex items-center justify-center p-2 md:p-8 lg:p-12 gpu overflow-hidden">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={handleCloseWebPlayer}
              className="absolute inset-0 bg-black/90 backdrop-blur-2xl gpu"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              className="relative w-full max-w-6xl aspect-video max-h-[85vh] lg:max-h-[80vh] glass-dark rounded-xl md:rounded-[2rem] overflow-hidden shadow-[0_0_100px_rgba(0,209,255,0.4)] border border-white/20 flex flex-col gpu"
            >
              {/* Minimalist Top Header with Gradient Overlay */}
              <div className="absolute top-0 left-0 right-0 z-50 flex items-center justify-between p-3 md:p-8 bg-gradient-to-b from-black/95 via-black/60 to-transparent pointer-events-none group-hover:opacity-100 transition-opacity duration-300">
                <div className="flex items-center gap-3 md:gap-5 pointer-events-auto">
                  <div className="w-10 h-10 md:w-14 md:h-14 bg-cyan-500/10 backdrop-blur-2xl rounded-xl md:rounded-[1.5rem] flex items-center justify-center border border-cyan-500/40 shadow-[0_0_25px_rgba(0,209,255,0.3)]">
                    <Play size={20} className="text-[#00D1FF] fill-[#00D1FF] md:w-7 md:h-7" />
                  </div>
                  <div className="flex flex-col">
                    <h3 className="text-sm md:text-xl font-bold text-white truncate max-w-[160px] md:max-w-2xl drop-shadow-[0_2px_10px_rgba(0,0,0,1)] tracking-tight">
                      {webPlayTitle}
                    </h3>
                    <div className="flex items-center gap-2">
                      <span className="w-1.5 h-1.5 bg-[#00D1FF] rounded-full animate-pulse shadow-[0_0_10px_#00D1FF]" />
                      <p className="text-[9px] md:text-sm text-[#00D1FF] font-black uppercase tracking-[0.25em] drop-shadow-md">
                        {playingEpisode ? `Episode ${playingEpisode.episode_num} is playing` : "Theater Mode 4K"}
                      </p>
                    </div>
                  </div>
                </div>
                <button 
                  onClick={handleCloseWebPlayer}
                  className="p-2.5 md:p-5 bg-black/50 hover:bg-red-500/95 text-white rounded-xl md:rounded-2xl backdrop-blur-2xl border border-white/20 transition-all duration-300 hover:scale-110 active:scale-90 group pointer-events-auto shadow-xl"
                >
                  <X size={20} className="md:w-7 md:h-7 group-hover:rotate-90 transition-transform duration-500" />
                </button>
              </div>

              <div className="flex-1 w-full h-full bg-black relative">
                <VideoPlayer 
                  key={selectedItem?.stream_id || selectedItem?.id || 'premium-player'}
                  initialTime={webPlayerResumeTime}
                  onProgressUpdate={(currentTime, duration) => {
                    const isLive = !!(selectedItem as any)?.stream_type && (selectedItem as any).stream_type === 'live';
                    if (isLive) return;

                    const isSeries = !!(playingEpisode || (selectedItem && 'series_id' in selectedItem));
                    if (isSeries) {
                      const seriesId = (selectedItem as any)?.series_id || 'series';
                      const epId = playingEpisode?.id || 'ep';
                      const seriesName = (selectedItem as any)?.name || webPlayTitle || 'Series';
                      const epNum = playingEpisode?.episode_num || '1';
                      const epSeason = playingEpisode?.season || '1';
                      const epTitle = playingEpisode?.tmdb_title || playingEpisode?.title || `Episode ${epNum}`;
                      
                      updatePlaybackProgress(
                        `series_${seriesId}_${epId}`,
                        'series',
                        seriesName,
                        currentTime,
                        duration,
                        {
                          subtitle: `S${epSeason}:E${epNum} • ${epTitle}`,
                          poster_url: (selectedItem as any)?.cover || posterUrl,
                          backdrop_url: tmdbDetails?.backdrop_path ? `https://image.tmdb.org/t/p/w780${tmdbDetails.backdrop_path}` : ((selectedItem as any)?.cover || posterUrl),
                          itemData: selectedItem,
                          episodeId: epId,
                          episodeExt: playingEpisode?.container_extension,
                          episodeNum: epNum,
                          seasonNum: String(epSeason),
                          episodeTitle: epTitle
                        }
                      );
                    } else {
                      const streamId = (selectedItem as any)?.stream_id || (selectedItem as any)?.id || 'movie';
                      const movieName = (selectedItem as any)?.name || webPlayTitle || 'Movie';
                      const releaseYear = tmdbDetails?.release_date ? String(tmdbDetails.release_date).slice(0, 4) : undefined;
                      
                      updatePlaybackProgress(
                        `movie_${streamId}`,
                        'movie',
                        movieName,
                        currentTime,
                        duration,
                        {
                          subtitle: releaseYear ? `${releaseYear} • Movie` : 'Movie',
                          poster_url: (selectedItem as any)?.stream_icon || posterUrl,
                          backdrop_url: tmdbDetails?.backdrop_path ? `https://image.tmdb.org/t/p/w780${tmdbDetails.backdrop_path}` : ((selectedItem as any)?.stream_icon || posterUrl),
                          itemData: selectedItem
                        }
                      );
                    }
                  }}
                  options={{
                    autoplay: true,
                    controls: true,
                    isLive: !!(selectedItem as any)?.stream_type && (selectedItem as any).stream_type === 'live',
                    show_live_viewer_count: !!(selectedItem as any)?.show_live_viewer_count,
                    sources: [{
                      src: webPlayUrl,
                      type: webPlayUrl.toLowerCase().includes('.m3u8') ? 'application/x-mpegURL' : 'video/mp4'
                    }]
                  }} 
                  onClose={handleCloseWebPlayer}
                  playingEpisode={playingEpisode}
                  nextEpisode={getNextEpisode(playingEpisode)}
                  onPlayNext={handlePlayNextEpisode}
                  episodesMap={seriesInfo?.episodes}
                  onSelectEpisode={handleSelectEpisode}
                  tmdbEpisodesMap={tmdbEpisodesMap}
                  tmdbId={tmdbDetails?.id}
                  isFree={false}
                />
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Toast Notification */}
      <AnimatePresence>
        {toastMessage && (
          <motion.div
            initial={{ opacity: 0, y: 50, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 50, scale: 0.95 }}
            className="fixed bottom-6 left-1/2 -translate-x-1/2 z-[200] px-6 py-3.5 rounded-2xl shadow-2xl flex items-center gap-3 border backdrop-blur-md max-w-md w-[calc(100%-2rem)] md:w-auto"
            style={{
              backgroundColor: toastType === 'success' ? 'rgba(16, 185, 129, 0.95)' : toastType === 'error' ? 'rgba(239, 68, 68, 0.95)' : 'rgba(14, 116, 144, 0.95)',
              borderColor: toastType === 'success' ? '#10B981' : toastType === 'error' ? '#EF4444' : '#0E7490',
              color: '#FFFFFF'
            }}
          >
            <span className="text-sm font-bold tracking-wide">{toastMessage}</span>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Trending Language/Version Selector Modal */}
      <AnimatePresence>
        {trendingSelectorData && trendingSelectorData.show && (
          <div className="fixed inset-0 z-[175] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setTrendingSelectorData(null)}
              className="absolute inset-0 bg-black/85 backdrop-blur-md gpu"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 30 }}
              transition={{ type: "spring", damping: 24, stiffness: 220 }}
              className="relative w-full max-w-2xl bg-zinc-950/95 border border-white/10 rounded-3xl overflow-hidden shadow-2xl shadow-cyan-500/10 flex flex-col max-h-[85vh] z-10"
            >
              {/* Header */}
              <div className="p-6 md:p-8 border-b border-white/5 relative flex justify-between items-start bg-gradient-to-b from-zinc-900 to-zinc-950">
                <div>
                  <span className="px-3 py-1 bg-cyan-500/15 border border-cyan-500/30 text-cyan-400 text-[10px] font-bold uppercase tracking-[0.2em] rounded-full">
                    SERVER CONNECTED
                  </span>
                  <h3 className="text-xl md:text-3xl font-display font-bold text-white mt-3 leading-tight">
                    {trendingSelectorData.title}
                  </h3>
                  <p className="text-white/40 text-xs md:text-sm mt-1.5 font-medium leading-relaxed">
                    Multiple language versions/variations of this {trendingSelectorData.isSeries ? 'web series' : 'movie'} are available on our server. Please select a match below:
                  </p>
                </div>
                <button
                  onClick={() => setTrendingSelectorData(null)}
                  className="p-2 md:p-3 bg-white/5 hover:bg-white/10 hover:text-red-400 text-white/60 rounded-full transition-all border border-white/5 shadow-xl shrink-0 ml-4 hover:scale-105 active:scale-95 flex items-center justify-center"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Version/Language List */}
              <div className="flex-1 overflow-y-auto p-4 md:p-6 space-y-3.5 no-scrollbar max-h-[50vh]">
                {(() => {
                  const getLanguageBadges = (name: string) => {
                    const nameLower = name.toLowerCase();
                    const badges: { text: string; bg: string; textCol: string }[] = [];
                    
                    if (nameLower.includes('hindi') || nameLower.includes('hin')) {
                      badges.push({ text: 'HINDI', bg: 'bg-red-500/20 border-red-500/30', textCol: 'text-red-400' });
                    }
                    if (nameLower.includes('urdu') || nameLower.includes('urd')) {
                      badges.push({ text: 'URDU', bg: 'bg-emerald-500/20 border-emerald-500/30', textCol: 'text-emerald-400' });
                    }
                    if (nameLower.includes('tamil') || nameLower.includes('tam')) {
                      badges.push({ text: 'TAMIL', bg: 'bg-amber-500/25 border-amber-500/35', textCol: 'text-amber-400' });
                    }
                    if (nameLower.includes('telugu') || nameLower.includes('tel')) {
                      badges.push({ text: 'TELUGU', bg: 'bg-orange-500/20 border-orange-500/30', textCol: 'text-orange-400' });
                    }
                    if (nameLower.includes('malayalam') || nameLower.includes('mal')) {
                      badges.push({ text: 'MALAYALAM', bg: 'bg-teal-500/20 border-teal-500/30', textCol: 'text-teal-400' });
                    }
                    if (nameLower.includes('kannada') || nameLower.includes('kan')) {
                      badges.push({ text: 'KANNADA', bg: 'bg-rose-500/20 border-rose-500/30', textCol: 'text-rose-400' });
                    }
                    if (nameLower.includes('dubbed') || nameLower.includes('dub')) {
                      badges.push({ text: 'DUBBED', bg: 'bg-pink-500/20 border-pink-500/30', textCol: 'text-pink-400' });
                    }
                    if (nameLower.includes('dual audio') || nameLower.includes('dual-audio') || nameLower.includes('multi audio') || nameLower.includes('multi-audio') || nameLower.includes('org-aud')) {
                      badges.push({ text: 'DUAL/MULTIPLEX', bg: 'bg-purple-500/20 border-purple-500/30', textCol: 'text-purple-400' });
                    }
                    if (nameLower.includes('4k') || nameLower.includes('uhd')) {
                      badges.push({ text: '4K UHD', bg: 'bg-lime-500/20 border-lime-500/30', textCol: 'text-lime-400' });
                    }

                    if (badges.length === 0) {
                      badges.push({ text: 'MULTILINGUAL', bg: 'bg-cyan-500/10 border-cyan-500/20', textCol: 'text-cyan-400' });
                    }
                    return badges;
                  };

                  return trendingSelectorData.items.map((item, idx) => {
                    const poster = ('stream_icon' in item ? item.stream_icon : item.cover) || '';
                    const badges = getLanguageBadges(item.name);
                    return (
                      <motion.div
                        key={`trending-selector-item-${idx}`}
                        whileHover={{ x: 6, backgroundColor: 'rgba(255, 255, 255, 0.04)' }}
                        onClick={() => {
                          handleItemClick(item);
                          setTrendingSelectorData(null);
                        }}
                        className="flex items-center gap-4 p-3.5 bg-white/[0.02] border border-white/5 hover:border-cyan-500/40 rounded-2xl cursor-pointer transition-all duration-300 group"
                      >
                        {/* Poster */}
                        <div className="w-12 h-16 md:w-14 md:h-20 shrink-0 rounded-xl overflow-hidden border border-white/10 group-hover:border-cyan-400/30 shadow-md bg-zinc-900 relative">
                          <img
                            src={poster}
                            alt={item.name}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            onError={(e) => { (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/movie/200/300?blur=1'; }}
                          />
                        </div>

                        {/* Title & Language Badges */}
                        <div className="flex-1 min-w-0">
                          <h4 className="text-xs md:text-sm font-bold text-white group-hover:text-cyan-400 transition-colors uppercase tracking-wide truncate leading-tight">
                            {item.name}
                          </h4>
                          <p className="text-[10px] text-white/40 font-mono mt-1">
                            {('stream_id' in item) ? `MOVIE ID: ${item.stream_id}` : `SERIES ID: ${item.series_id}`}
                          </p>
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {badges.map((b, bIdx) => (
                              <span
                                key={`badge-${idx}-${bIdx}`}
                                className={cn(
                                  "px-2 py-0.5 rounded text-[8px] md:text-[9px] font-bold tracking-wider uppercase border",
                                  b.bg,
                                  b.textCol
                                )}
                              >
                                {b.text}
                              </span>
                            ))}
                          </div>
                        </div>

                        {/* Play Button */}
                        <div className="w-10 h-10 rounded-full bg-white/5 group-hover:bg-cyan-500 text-white/60 group-hover:text-black flex items-center justify-center border border-white/5 group-hover:border-transparent transition-all duration-300 hover:scale-105 shadow-xl">
                          <Play size={16} fill="currentColor" />
                        </div>
                      </motion.div>
                    );
                  });
                })()}
              </div>

              {/* Action Bar */}
              <div className="p-4 bg-zinc-950 border-t border-white/5 flex items-center justify-between text-[11px] text-white/40 px-6 md:px-8">
                <span className="flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse" />
                  Live Syncing with IPTV Server
                </span>
                <span>Powered by 4K·SJ</span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Standalone Full-Page Premium Login Screen (Netflix / Prime Video Style) */}
      <AnimatePresence>
        {showLoginModal && (() => {
          const cleanPhone = (currentWhatsappNumber || '').replace(/[^0-9]/g, '');
          const displayWhatsappNumber = cleanPhone
            ? (cleanPhone.startsWith('92') ? `+92 ${cleanPhone.slice(2, 5)} ${cleanPhone.slice(5)}` : `+${cleanPhone}`)
            : (currentWhatsappNumber || '');
          const whatsappLoginUrl = cleanPhone 
            ? `https://wa.me/${cleanPhone}?text=${encodeURIComponent(`Hello! I need a login account for ${currentBrandName}`)}`
            : (isResellerDomain ? '' : `https://wa.me/923161611304?text=${encodeURIComponent(`Hello! I need a login account for ${currentBrandName}`)}`);

          return (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[200] min-h-screen w-full bg-[#060913] text-white flex flex-col justify-between overflow-y-auto selection:bg-red-500 selection:text-white"
            >
              {/* Background ambient poster wallpaper & glow effects */}
              <div className="fixed inset-0 pointer-events-none z-0">
                <div 
                  className="absolute inset-0 opacity-25 bg-cover bg-center mix-blend-overlay"
                  style={{
                    backgroundImage: `url('https://images.unsplash.com/photo-1574375927938-d5a98e8ffe85?q=80&w=1920&auto=format&fit=crop')`
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-b from-black/80 via-[#060913]/85 to-[#060913]" />
                <div className="absolute top-0 left-1/4 w-[600px] h-[600px] bg-red-600/15 rounded-full blur-[160px]" />
                <div className="absolute bottom-0 right-1/4 w-[600px] h-[600px] bg-cyan-600/15 rounded-full blur-[160px]" />
              </div>

              {/* Full Page Header Bar */}
              <header className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-8 py-5 flex items-center justify-between border-b border-white/10 bg-black/40 backdrop-blur-md">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-red-600 to-amber-500 flex items-center justify-center shadow-[0_0_20px_rgba(225,29,72,0.5)]">
                    <Tv className="text-white fill-white/20" size={22} />
                  </div>
                  <div>
                    <h1 className="text-xl sm:text-2xl font-display font-black tracking-wider bg-gradient-to-r from-white via-slate-100 to-cyan-300 bg-clip-text text-transparent">
                      {currentBrandName}
                    </h1>
                    <p className="text-[10px] text-white/40 uppercase tracking-widest font-extrabold -mt-1">
                      Official Portal
                    </p>
                  </div>
                </div>

                {/* Back / Browse Button */}
                <button 
                  onClick={() => setShowLoginModal(false)}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/20 border border-white/15 text-white/90 hover:text-white font-bold text-xs sm:text-sm transition-all duration-300 cursor-pointer shadow-lg active:scale-95 group"
                >
                  <ArrowLeft size={16} className="group-hover:-translate-x-1 transition-transform" />
                  <span>Back to Browse</span>
                </button>
              </header>

              {/* Main Login Card Section */}
              <main className="relative z-10 my-auto py-10 px-4 sm:px-6 flex items-center justify-center">
                <motion.div
                  initial={{ opacity: 0, scale: 0.95, y: 20 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  transition={{ type: "spring", damping: 25, stiffness: 280 }}
                  className="relative w-full max-w-lg bg-[#0a0f1d]/90 backdrop-blur-3xl rounded-3xl p-6 sm:p-10 shadow-[0_30px_100px_rgba(0,0,0,0.95)] border border-white/15 overflow-hidden"
                >
                  {/* Top Glowing Accent Bar */}
                  <div className="absolute top-0 left-0 right-0 h-1.5 bg-gradient-to-r from-red-600 via-rose-500 to-amber-500" />

                  {/* Header Branding */}
                  <div className="text-center mb-6 pt-1">
                    <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-gradient-to-r from-red-500/20 via-rose-500/20 to-amber-500/20 border border-red-500/30 text-rose-300 text-[10px] font-black uppercase tracking-widest mb-3 shadow-[0_0_15px_rgba(225,29,72,0.3)]">
                      <Sparkles size={12} className="text-amber-400 animate-pulse" />
                      <span>PREMIUM 4K PLAYER LOGIN</span>
                    </div>
                    
                    <h2 className="text-2xl sm:text-3xl font-display font-black tracking-tight text-white mb-2">
                      <span className="bg-gradient-to-r from-white via-slate-100 to-cyan-300 bg-clip-text text-transparent">
                        Sign In
                      </span>
                    </h2>
                    <p className="text-white/60 text-xs sm:text-sm max-w-md mx-auto leading-relaxed">
                      Enter your account credentials to unlock Live Channels, Movies & Series in Ultra HD.
                    </p>
                  </div>

                  {/* Login Form */}
                  <form onSubmit={handleLogin} className="space-y-4">
                    {/* Username Input */}
                    <div className="space-y-1.5 text-left">
                      <label className="text-[11px] font-extrabold uppercase tracking-widest text-white/70 flex items-center gap-1.5 ml-1">
                        <User size={13} className="text-cyan-400" />
                        <span>Username / ID</span>
                      </label>
                      <div className="relative">
                        <input 
                          name="username"
                          type="text"
                          required
                          placeholder="Enter your username"
                          className="w-full bg-black/60 border border-white/15 focus:border-cyan-400 focus:ring-2 focus:ring-cyan-500/30 rounded-2xl px-4 py-3.5 text-sm text-white placeholder-white/30 focus:outline-none font-semibold transition-all shadow-inner"
                        />
                      </div>
                    </div>

                    {/* Password Input */}
                    <div className="space-y-1.5 text-left">
                      <label className="text-[11px] font-extrabold uppercase tracking-widest text-white/70 flex items-center justify-between ml-1">
                        <span className="flex items-center gap-1.5">
                          <Lock size={13} className="text-rose-400" />
                          <span>Password</span>
                        </span>
                      </label>
                      <div className="relative">
                        <input 
                          name="password"
                          type={showLoginPassword ? "text" : "password"}
                          required
                          placeholder="Enter your password"
                          className="w-full bg-black/60 border border-white/15 focus:border-rose-400 focus:ring-2 focus:ring-rose-500/30 rounded-2xl pl-4 pr-12 py-3.5 text-sm text-white placeholder-white/30 focus:outline-none font-semibold transition-all shadow-inner"
                        />
                        <button
                          type="button"
                          onClick={() => setShowLoginPassword(!showLoginPassword)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white/90 transition-colors p-1"
                        >
                          {showLoginPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                      </div>
                    </div>

                    {/* Error Banner */}
                    {loginError && (
                      <motion.div 
                        initial={{ opacity: 0, y: -8 }}
                        animate={{ opacity: 1, y: 0 }}
                        className="p-3.5 bg-red-500/15 border border-red-500/30 rounded-2xl flex flex-col gap-2 text-red-300 text-xs text-left backdrop-blur-md"
                      >
                        <div className="flex items-start gap-2.5">
                          <AlertCircle size={16} className="text-red-400 shrink-0 mt-0.5" /> 
                          <span className="font-medium leading-relaxed">
                            {loginError.includes('Click here') ? loginError.split('Click here')[0] : loginError}
                          </span>
                        </div>
                        {loginError.includes('Click here') && currentWhatsappNumber && (
                          <a 
                            href={whatsappLoginUrl} 
                            target="_blank" 
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 text-cyan-300 font-bold underline hover:text-white text-xs ml-6 transition-colors"
                          >
                            <MessageCircle size={13} />
                            <span>Click here to contact support on WhatsApp for a new account</span>
                          </a>
                        )}
                      </motion.div>
                    )}

                    {/* Submit Button */}
                    <button 
                      type="submit"
                      disabled={isLoggingIn}
                      className="w-full bg-gradient-to-r from-red-600 via-rose-600 to-amber-500 hover:from-red-500 hover:to-amber-400 text-white font-black py-4 rounded-2xl text-base tracking-wide transition-all duration-300 shadow-[0_8px_30px_rgba(225,29,72,0.4)] hover:shadow-[0_12px_40px_rgba(225,29,72,0.6)] active:scale-[0.99] flex items-center justify-center gap-2 cursor-pointer mt-3"
                    >
                      {isLoggingIn ? (
                        <>
                          <Loader2 size={20} className="animate-spin text-white" />
                          <span>Authenticating...</span>
                        </>
                      ) : (
                        <>
                          <LogIn size={20} />
                          <span>Sign In to {currentBrandName}</span>
                        </>
                      )}
                    </button>
                  </form>

                  {/* Support Phone & WhatsApp Contact Box (PROMINENT & DIRECTLY CLICKABLE) */}
                  {currentWhatsappNumber && (
                    <div className="mt-6 pt-5 border-t border-white/10 text-center">
                      <div className="bg-gradient-to-br from-emerald-950/80 via-black/80 to-green-950/60 border border-emerald-500/40 rounded-2xl p-4 sm:p-5 relative overflow-hidden shadow-xl text-left">
                        <div className="absolute top-0 right-0 translate-x-6 -translate-y-6 w-24 h-24 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none" />
                        
                        <div className="flex items-center justify-between mb-2">
                          <div className="flex items-center gap-2">
                            <span className="w-2.5 h-2.5 bg-emerald-400 rounded-full animate-ping" />
                            <span className="text-[10px] font-black uppercase tracking-widest text-emerald-400">
                              Support & Account Order
                            </span>
                          </div>
                          <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 uppercase">
                            Instant
                          </span>
                        </div>

                        <p className="text-white/80 text-xs mb-3 font-medium">
                          Don't have an account yet? Contact support directly on WhatsApp to get your 1-Year or Trial login:
                        </p>

                        {/* Highly Visible Clickable Phone Number Button */}
                        <a 
                          href={whatsappLoginUrl} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="group flex flex-col sm:flex-row items-center justify-between gap-3 bg-gradient-to-r from-emerald-600 via-emerald-500 to-green-500 hover:from-emerald-500 hover:to-green-400 text-white p-3.5 sm:px-5 sm:py-3.5 rounded-xl font-extrabold transition-all duration-300 shadow-[0_6px_25px_rgba(16,185,129,0.35)] border border-emerald-300/40 cursor-pointer w-full"
                        >
                          <div className="flex items-center gap-3">
                            <div className="w-9 h-9 rounded-full bg-white/20 flex items-center justify-center shrink-0 text-white group-hover:scale-110 transition-transform">
                              <MessageCircle size={20} className="fill-white stroke-none" />
                            </div>
                            <div className="text-left">
                              <div className="text-[10px] uppercase font-black text-emerald-100 tracking-wider">
                                Tap to Contact / Get Account
                              </div>
                              <div className="text-sm sm:text-base font-black tracking-wider font-mono text-white flex items-center gap-1.5">
                                <Phone size={14} className="text-emerald-200" />
                                <span>{displayWhatsappNumber || currentWhatsappNumber}</span>
                              </div>
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 text-xs font-black uppercase bg-black/20 px-3 py-1.5 rounded-lg border border-white/20 text-emerald-100 group-hover:bg-black/30 transition-colors shrink-0">
                            <span>Chat on WhatsApp</span>
                            <ChevronRight size={14} className="group-hover:translate-x-1 transition-transform" />
                          </div>
                        </a>

                        <p className="mt-2.5 text-[10px] text-emerald-400/80 text-center font-semibold">
                          Click the number above to connect on WhatsApp directly
                        </p>

                        {(currentWhatsappGroupLink || currentWhatsappChannelLink) && (
                          <div className="mt-3 pt-3 border-t border-white/10 flex items-center justify-center gap-2 flex-wrap">
                            {currentWhatsappGroupLink && (
                              <a
                                href={currentWhatsappGroupLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 hover:bg-[#25D366]/20 border border-emerald-500/30 hover:border-[#25D366]/60 text-[#25D366] text-[11px] font-bold transition-all shadow-sm"
                              >
                                <MessageCircle size={13} />
                                <span>Join WhatsApp Group</span>
                              </a>
                            )}
                            {currentWhatsappChannelLink && (
                              <a
                                href={currentWhatsappChannelLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 hover:border-cyan-400 text-cyan-300 text-[11px] font-bold transition-all shadow-sm"
                              >
                                <Radio size={13} />
                                <span>Follow WhatsApp Channel</span>
                              </a>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Streaming Features Footprint */}
                  <div className="mt-5 grid grid-cols-2 sm:grid-cols-4 gap-2 text-center text-[10px] font-bold text-white/50">
                    <div className="p-2 rounded-xl bg-white/5 border border-white/5">🎬 4K Ultra HD</div>
                    <div className="p-2 rounded-xl bg-white/5 border border-white/5">📺 TV Channels</div>
                    <div className="p-2 rounded-xl bg-white/5 border border-white/5">🍿 VOD & Series</div>
                    <div className="p-2 rounded-xl bg-white/5 border border-white/5">⚡ Fast Servers</div>
                  </div>
                </motion.div>
              </main>

              {/* Full Page Footer */}
              <footer className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-8 py-6 text-center border-t border-white/10 text-xs text-white/40 flex flex-col sm:flex-row items-center justify-between gap-3">
                <p>© {new Date().getFullYear()} {currentBrandName}. All rights reserved.</p>
                <div className="flex items-center gap-4 text-[11px]">
                  <span>4K Streaming Player</span>
                  <span>•</span>
                  <span>Ultra HD Content</span>
                  <span>•</span>
                  <span>24/7 WhatsApp Support</span>
                </div>
              </footer>
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* Full-Page Request Movies & Web Series Hub */}
      <AnimatePresence>
        {showRequestModal && (
          <motion.div 
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 30 }}
            transition={{ type: 'spring', damping: 25, stiffness: 220 }}
            className="fixed inset-0 z-[200] bg-[#070b14] text-white flex flex-col overflow-y-auto min-h-screen"
          >
            {/* Top Navigation Bar */}
            <div className="sticky top-0 z-30 bg-[#0b1120]/95 backdrop-blur-2xl border-b border-white/10 px-4 sm:px-8 py-4 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 sm:gap-4">
                <button 
                  onClick={() => setShowRequestModal(false)}
                  className="p-2.5 rounded-2xl bg-white/5 hover:bg-white/10 border border-white/10 text-white/80 hover:text-white transition-all cursor-pointer flex items-center gap-2 group"
                >
                  <ArrowLeft size={18} className="group-hover:-translate-x-1 transition-transform" />
                  <span className="hidden sm:inline text-xs font-extrabold uppercase tracking-wider">Back to App</span>
                </button>

                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-amber-500 to-orange-600 flex items-center justify-center text-black font-black shadow-lg shadow-amber-500/20 shrink-0">
                    <MessageSquarePlus size={22} />
                  </div>
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base sm:text-xl font-black text-white tracking-wide">
                        Request Center
                      </h2>
                      <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase bg-gradient-to-r from-amber-500 to-orange-500 text-black shadow-sm">
                        VIP Hub
                      </span>
                    </div>
                    <p className="text-[11px] sm:text-xs text-white/60">Search, request missing titles or report playback issues</p>
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-3">
                <div className="hidden md:flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-300 text-xs font-bold">
                  <Sparkles size={14} className="text-amber-400" />
                  <span>Fast Fulfillment (1-6 Hours)</span>
                </div>

                <button 
                  onClick={() => setShowRequestModal(false)}
                  className="p-2.5 hover:bg-white/10 rounded-2xl text-white/60 hover:text-white transition-all cursor-pointer border border-white/10"
                  title="Close Request Center"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Main Page Container */}
            <div className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-8 py-6 space-y-6">

              {/* Hero Banner & Step Guide */}
              <div className="relative overflow-hidden rounded-3xl bg-gradient-to-r from-slate-900 via-amber-950/40 to-slate-900 border border-amber-500/30 p-6 sm:p-8 shadow-2xl space-y-4">
                <div className="absolute top-0 right-0 w-96 h-96 bg-amber-500/10 rounded-full blur-3xl pointer-events-none" />
                
                <div className="relative z-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
                  <div className="space-y-2 max-w-2xl">
                    <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-amber-500/20 text-amber-300 text-xs font-black uppercase tracking-widest border border-amber-500/30">
                      <HelpCircle size={14} /> How Request System Works
                    </div>
                    <h3 className="text-xl sm:text-2xl font-black text-white">
                      Koi bhi Movie ya Web Series easily request karein!
                    </h3>
                    <p className="text-xs sm:text-sm text-white/70 leading-relaxed">
                      Humare directory mein apni pasand ki Movie ya Web Series search karein. Agar pehle se available hai to abhi dekhein ya issue report karein. Agar missing hai to 1-click mein Request submit karein!
                    </p>
                  </div>

                  {/* Step Pills */}
                  <div className="grid grid-cols-3 gap-2 sm:gap-3 w-full md:w-auto shrink-0">
                    <div className="p-3 rounded-2xl bg-white/5 border border-white/10 text-center space-y-1">
                      <div className="w-7 h-7 mx-auto rounded-full bg-cyan-500/20 text-cyan-400 flex items-center justify-center font-black text-xs">1</div>
                      <p className="text-[11px] font-bold text-white">Title Search</p>
                    </div>
                    <div className="p-3 rounded-2xl bg-white/5 border border-white/10 text-center space-y-1">
                      <div className="w-7 h-7 mx-auto rounded-full bg-amber-500/20 text-amber-400 flex items-center justify-center font-black text-xs">2</div>
                      <p className="text-[11px] font-bold text-white">Verify Status</p>
                    </div>
                    <div className="p-3 rounded-2xl bg-white/5 border border-white/10 text-center space-y-1">
                      <div className="w-7 h-7 mx-auto rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center font-black text-xs">3</div>
                      <p className="text-[11px] font-bold text-white">1-Click Request</p>
                    </div>
                  </div>
                </div>
              </div>

              {/* Main Hub Tabs */}
              <div className="flex border-b border-white/10 bg-slate-900/80 p-2 rounded-2xl gap-2 backdrop-blur-xl">
                <button 
                  onClick={() => setRequestTab('new')}
                  className={cn(
                    "flex-1 py-3 sm:py-3.5 rounded-xl text-xs sm:text-sm font-extrabold uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer",
                    requestTab === 'new' 
                      ? "bg-gradient-to-r from-amber-500 to-orange-500 text-black shadow-lg shadow-amber-500/20" 
                      : "text-white/60 hover:text-white hover:bg-white/5"
                  )}
                >
                  <Search size={18} /> Search & Submit New Request
                </button>
                <button 
                  onClick={() => setRequestTab('my')}
                  className={cn(
                    "flex-1 py-3 sm:py-3.5 rounded-xl text-xs sm:text-sm font-extrabold uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer relative",
                    requestTab === 'my' 
                      ? "bg-gradient-to-r from-amber-500 to-orange-500 text-black shadow-lg shadow-amber-500/20" 
                      : "text-white/60 hover:text-white hover:bg-white/5"
                  )}
                >
                  <Clock3 size={18} /> My Requests & Status Tracker
                  {mediaRequests.length > 0 && (
                    <span className="px-2.5 py-0.5 rounded-full text-xs bg-black text-amber-400 font-black border border-amber-500/30">
                      {mediaRequests.filter(r => r.username === (creds?.username || getResellerKey() || 'User')).length}
                    </span>
                  )}
                </button>
              </div>

              {/* Tab 1: New Search & Submit Request */}
              {requestTab === 'new' ? (
                <div className="space-y-6">
                  {/* Search Section Box */}
                  <div className="p-6 sm:p-8 bg-slate-900/90 border border-white/10 rounded-3xl space-y-5 shadow-xl">
                    <div className="space-y-2">
                      <label className="text-xs font-black text-amber-400 uppercase tracking-widest flex items-center gap-2">
                        <Search size={16} /> Enter Movie or Web Series Name
                      </label>
                      <div className="flex flex-col sm:flex-row gap-3">
                        <div className="relative flex-1">
                          <input 
                            type="text"
                            placeholder="Type name (e.g. Pushpa 2, Stree 2, Mirzapur 3, Chhaava)..."
                            value={requestSearchQuery}
                            onChange={(e) => setRequestSearchQuery(e.target.value)}
                            onKeyDown={(e) => { if (e.key === 'Enter') handleSearchAndVerifyRequest(); }}
                            className="w-full bg-black/60 border border-white/20 focus:border-amber-400 rounded-2xl pl-5 pr-12 py-4 text-sm sm:text-base text-white placeholder:text-white/30 focus:outline-none focus:ring-2 focus:ring-amber-500/40 transition-all"
                          />
                          {requestSearchQuery && (
                            <button
                              onClick={handleClearRequestSearch}
                              className="absolute right-3.5 top-1/2 -translate-y-1/2 p-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white/70 hover:text-white transition-all cursor-pointer"
                              title="Clear search input"
                            >
                              <X size={16} />
                            </button>
                          )}
                        </div>

                        <button
                          onClick={handleSearchAndVerifyRequest}
                          disabled={isSearchingRequestTmdb || !requestSearchQuery.trim()}
                          className="bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 disabled:opacity-50 text-black font-extrabold px-8 py-4 rounded-2xl text-xs sm:text-sm uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer shadow-lg shadow-amber-500/20 shrink-0"
                        >
                          {isSearchingRequestTmdb ? <Loader2 className="animate-spin" size={18} /> : <Search size={18} />}
                          Search System
                        </button>

                        {(requestLocalMatches.length > 0 || requestTmdbResults.length > 0 || requestCategoryNotice || requestSearchQuery.trim().length > 0) && (
                          <button
                            onClick={handleClearRequestSearch}
                            className="px-5 py-4 rounded-2xl bg-white/10 hover:bg-white/20 border border-white/15 text-white/80 hover:text-white text-xs sm:text-sm font-extrabold uppercase tracking-wider transition-all flex items-center justify-center gap-2 cursor-pointer shrink-0"
                            title="Close results and reset search"
                          >
                            <X size={18} />
                            <span>Close Results</span>
                          </button>
                        )}
                      </div>
                    </div>

                    {/* Category Filter Pills */}
                    <div className="flex items-center gap-2 pt-2 border-t border-white/10">
                      <span className="text-xs text-white/60 font-bold uppercase tracking-wider">Category Filter:</span>
                      {(['all', 'movie', 'tv'] as const).map(type => (
                        <button
                          key={type}
                          onClick={() => setRequestMediaType(type)}
                          className={cn(
                            "px-4 py-1.5 rounded-xl text-xs font-bold capitalize transition-all cursor-pointer",
                            requestMediaType === type 
                              ? "bg-amber-500/20 text-amber-300 border border-amber-500/50 shadow-sm" 
                              : "bg-white/5 text-white/60 hover:text-white"
                          )}
                        >
                          {type === 'all' ? 'All Types' : type === 'movie' ? 'Movie Only' : 'Web Series Only'}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Feedback Banners & Messages */}
                  {requestSuccessMessage && (
                    <motion.div initial={{ opacity: 0, scale: 0.98 }} animate={{ opacity: 1, scale: 1 }} className="p-5 bg-emerald-500/20 border border-emerald-500/50 rounded-2xl flex items-center gap-3 text-emerald-300 text-sm font-semibold shadow-xl">
                      <CheckCircle2 size={24} className="shrink-0 text-emerald-400" />
                      <span>{requestSuccessMessage}</span>
                    </motion.div>
                  )}

                  {/* Category Mismatch Notice */}
                  {requestCategoryNotice && (
                    <motion.div initial={{ opacity: 0, y: -5 }} animate={{ opacity: 1, y: 0 }} className="p-5 bg-amber-500/15 border border-amber-500/40 rounded-2xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-amber-300 text-xs sm:text-sm">
                      <div className="flex items-center gap-3 font-semibold">
                        <AlertTriangle size={22} className="shrink-0 text-amber-400" />
                        <span>{requestCategoryNotice.message}</span>
                      </div>
                      <button
                        onClick={() => {
                          const newType = requestCategoryNotice.suggestType;
                          setRequestMediaType(newType);
                          setRequestCategoryNotice(null);
                        }}
                        className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold uppercase text-xs cursor-pointer shrink-0 transition-all shadow-md shadow-amber-500/20"
                      >
                        Switch to {requestCategoryNotice.suggestType === 'tv' ? 'Web Series' : 'Movie'}
                      </button>
                    </motion.div>
                  )}

                  {/* Local Availability Box: Matching Items In Collection */}
                  {requestLocalMatches.length > 0 && (
                    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="p-6 sm:p-8 bg-gradient-to-r from-emerald-950/90 via-slate-900 to-teal-950/90 border border-emerald-500/50 rounded-3xl space-y-5 shadow-2xl">
                      <div className="flex items-center justify-between gap-4 flex-wrap">
                        <div className="flex items-center gap-3 text-emerald-400 font-black text-base sm:text-lg">
                          <CheckCircle2 size={24} />
                          <span>Yeh Movie/Web Series humare collection mein pehle se available hai ({requestLocalMatches.length} Variants)!</span>
                        </div>
                        <button
                          onClick={handleClearRequestSearch}
                          className="px-3.5 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white/80 hover:text-white text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer shrink-0"
                        >
                          <X size={14} /> Close
                        </button>
                      </div>

                      <p className="text-xs sm:text-sm text-emerald-200/80 leading-relaxed">
                        Aapki search se matching niche diye gaye variants humare active collection mein maujood hain. Aap inhe directly play kar sakte hain. Agar play karne mein koi problem ho, to "Play Nahi Ho Raha?" par click karke report karein:
                      </p>

                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        {requestLocalMatches.map((local, idx) => (
                          <div key={idx} className="p-4 bg-white/5 border border-emerald-500/30 rounded-2xl flex flex-col gap-3 hover:bg-white/10 transition-all">
                            <div className="flex items-center gap-4 min-w-0">
                              <MediaPosterImage 
                                src={getMediaPosterUrl(local.item)} 
                                alt={local.item.name || local.item.title} 
                                type={local.mediaType}
                                className="w-14 h-20 object-cover rounded-xl bg-slate-800 shrink-0 border border-white/10 shadow-md"
                              />
                              <div className="min-w-0 space-y-1.5 flex-1">
                                <h5 className="text-sm font-extrabold text-white truncate">{local.item.name || local.item.title}</h5>
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 rounded text-[10px] font-black uppercase bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                                    {local.mediaType === 'tv' ? 'Web Series' : 'Movie'}
                                  </span>
                                  <span className="text-[11px] text-white/50">Active Collection</span>
                                </div>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2 pt-3 border-t border-white/10">
                              <button 
                                onClick={() => handleReportPlaybackIssue(local)}
                                className="px-3 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/40 text-xs font-bold flex items-center gap-1.5 transition-all cursor-pointer"
                                title="Play nahi ho raha? Issue Report Karein"
                              >
                                <AlertTriangle size={14} className="text-rose-400" /> Play Nahi Ho Raha?
                              </button>

                              <button 
                                onClick={() => {
                                  setShowRequestModal(false);
                                  if (local.type === 'free_movie') {
                                    selectMedia(local.item, 'free_movie');
                                  } else if (local.type === 'free_series') {
                                    selectMedia(local.item, 'free_series');
                                  } else {
                                    selectMedia(local.item, 'selectedItem');
                                  }
                                }}
                                className="bg-emerald-500 hover:bg-emerald-400 text-black font-extrabold px-4 py-2 rounded-xl text-xs uppercase flex items-center gap-1.5 cursor-pointer shadow-md shadow-emerald-500/20 transition-all shrink-0"
                              >
                                <Play size={16} fill="black" /> Abhi Dekhein
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Request Anyway Option */}
                      <div className="pt-4 border-t border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 bg-black/40 p-4 rounded-2xl border border-white/10">
                        <div className="space-y-1 text-left">
                          <p className="text-sm font-bold text-amber-300 flex items-center gap-2">
                            <MessageSquarePlus size={16} /> Phir bhi Nayi Request Submit karna chahte hain?
                          </p>
                          <p className="text-xs text-white/60">
                            Agar aapko koi alag print (4K, Uncut, Dual Audio) ya koi specific version request karna hai, to Online Directory search karein:
                          </p>
                        </div>
                        <button
                          onClick={async () => {
                            setIsSearchingRequestTmdb(true);
                            setRequestLocalMatches([]);
                            try {
                              const results = await searchTmdbItems(requestSearchQuery.trim(), requestMediaType);
                              setRequestTmdbResults(results);
                              if (results.length > 0) setSelectedRequestItem(results[0]);
                            } catch (e) {
                              console.error(e);
                            } finally {
                              setIsSearchingRequestTmdb(false);
                            }
                          }}
                          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 hover:from-amber-400 hover:to-orange-400 text-black text-xs font-extrabold uppercase shrink-0 transition-all shadow-md shadow-amber-500/20 cursor-pointer flex items-center gap-2"
                        >
                          <Send size={14} /> Request Anyway
                        </button>
                      </div>
                    </motion.div>
                  )}

                  {/* Online Directory Search Results Grid */}
                  {requestLocalMatches.length === 0 && requestTmdbResults.length > 0 && (
                    <div className="space-y-4">
                      <div className="flex items-center justify-between px-1">
                        <p className="text-sm font-bold text-amber-400 uppercase tracking-wider flex items-center gap-2">
                          <Sparkles size={16} /> Online Directory Results ({requestTmdbResults.length})
                        </p>
                        <button
                          onClick={handleClearRequestSearch}
                          className="text-xs text-white/60 hover:text-white flex items-center gap-1 cursor-pointer"
                        >
                          <X size={14} /> Clear Search
                        </button>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        {requestTmdbResults.map(item => (
                          <div 
                            key={item.id}
                            onClick={() => setSelectedRequestItem(item)}
                            className={cn(
                              "p-4 rounded-2xl border flex items-center gap-4 cursor-pointer transition-all relative overflow-hidden group",
                              selectedRequestItem?.id === item.id 
                                ? "bg-amber-500/20 border-amber-400 ring-2 ring-amber-500/50 shadow-xl" 
                                : "bg-slate-900/90 border-white/10 hover:bg-white/10"
                            )}
                          >
                            <MediaPosterImage 
                              src={item.poster_url} 
                              alt={item.title} 
                              type={item.media_type}
                              className="w-16 h-24 object-cover rounded-xl shrink-0 bg-slate-800 border border-white/10 shadow-md group-hover:scale-105 transition-transform"
                            />
                            <div className="min-w-0 flex-1 space-y-2">
                              <h4 className="text-sm font-extrabold text-white line-clamp-2">{item.title}</h4>
                              <div className="flex items-center gap-2 text-xs text-white/60">
                                <span className="uppercase px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-extrabold text-[10px] border border-amber-500/30">
                                  {item.media_type === 'tv' ? 'Web Series' : 'Movie'}
                                </span>
                                {item.year && <span>{item.year}</span>}
                              </div>
                              {item.overview && (
                                <p className="text-[11px] text-white/40 line-clamp-2">{item.overview}</p>
                              )}
                            </div>
                            {selectedRequestItem?.id === item.id && (
                              <div className="w-7 h-7 rounded-full bg-amber-500 text-black flex items-center justify-center shrink-0 font-black text-xs shadow-md">
                                ✓
                              </div>
                            )}
                          </div>
                        ))}
                      </div>

                      {/* Selected Item Request Button */}
                      {selectedRequestItem && (
                        <div className="p-6 bg-slate-900 border border-amber-500/40 rounded-3xl space-y-4 shadow-2xl">
                          <div className="flex items-center gap-4">
                            <MediaPosterImage 
                              src={selectedRequestItem.poster_url} 
                              alt={selectedRequestItem.title} 
                              type={selectedRequestItem.media_type}
                              className="w-14 h-20 object-cover rounded-xl shrink-0 bg-slate-800"
                            />
                            <div className="space-y-1 min-w-0 flex-1">
                              <span className="text-[10px] uppercase font-extrabold text-amber-400 tracking-wider">Ready to submit</span>
                              <h4 className="text-lg font-black text-white truncate">{selectedRequestItem.title}</h4>
                              <p className="text-xs text-white/60">Type: {selectedRequestItem.media_type === 'tv' ? 'Web Series' : 'Movie'} • Year: {selectedRequestItem.year || 'N/A'}</p>
                            </div>
                          </div>

                          <button
                            onClick={handleSubmitRequest}
                            disabled={requestSubmitting}
                            className="w-full bg-gradient-to-r from-amber-500 via-orange-500 to-amber-500 hover:from-amber-400 hover:to-orange-400 text-black font-black py-4 rounded-2xl text-sm sm:text-base uppercase tracking-wider transition-all shadow-xl shadow-amber-500/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                          >
                            {requestSubmitting ? <Loader2 className="animate-spin" size={20} /> : <Send size={20} />}
                            Submit Request for "{selectedRequestItem.title}"
                          </button>
                        </div>
                      )}
                    </div>
                  )}

                  {!isSearchingRequestTmdb && requestLocalMatches.length === 0 && requestTmdbResults.length === 0 && requestSearchQuery.trim() && (
                    <div className="text-center py-12 bg-slate-900/60 rounded-3xl border border-white/10 space-y-3">
                      <AlertCircle size={40} className="mx-auto text-amber-400" />
                      <p className="text-base font-bold text-white/80">
                        {requestMediaType === 'movie' ? `Is naam ("${requestSearchQuery}") se koi Movie exist nahi karti.` : requestMediaType === 'tv' ? `Is naam ("${requestSearchQuery}") se koi Web Series exist nahi karti.` : `No titles found for "${requestSearchQuery}"`}
                      </p>
                      <p className="text-xs text-white/50">Full name ya sahi spelling ke sath dobara search karein.</p>
                      <button
                        onClick={handleClearRequestSearch}
                        className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-bold text-white uppercase cursor-pointer transition-all"
                      >
                        Clear Search
                      </button>
                    </div>
                  )}
                </div>
              ) : (
                /* Tab 2: My Submitted Requests & Live Tracker */
                <div className="space-y-6">
                  <div className="p-6 bg-slate-900/80 border border-white/10 rounded-3xl space-y-2">
                    <h3 className="text-lg font-black text-white flex items-center gap-2">
                      <Clock3 className="text-amber-400" size={20} /> My Submitted Requests
                    </h3>
                    <p className="text-xs text-white/60">
                      Yahan aapki dwara submit ki gayi sabhi requests aur unka live status dekha ja sakta hai:
                    </p>
                  </div>

                  <div className="space-y-4">
                    {(() => {
                      const myName = creds?.username || getResellerKey() || 'User';
                      const myRequests = mediaRequests.filter(r => r.username === myName || myName === 'Sajidjanali1@gmail.com' || myName === 'sajid122');
                      if (myRequests.length === 0) {
                        return (
                          <div className="text-center py-16 bg-slate-900/50 rounded-3xl border border-white/10 space-y-4">
                            <Inbox size={48} className="mx-auto text-white/30" />
                            <div className="space-y-1">
                              <p className="text-base font-bold text-white/70">Aapne abhi tak koi request submit nahi ki hai.</p>
                              <p className="text-xs text-white/40">Nayi request submit karne ke liye "Search & Submit New Request" tab par jayein.</p>
                            </div>
                            <button
                              onClick={() => setRequestTab('new')}
                              className="px-6 py-2.5 rounded-2xl bg-amber-500 hover:bg-amber-400 text-black font-extrabold text-xs uppercase cursor-pointer transition-all shadow-md shadow-amber-500/20"
                            >
                              Submit Your First Request
                            </button>
                          </div>
                        );
                      }

                      return myRequests.map((req) => (
                        <div key={req.id} className="p-5 bg-slate-900/90 border border-white/10 rounded-3xl flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 hover:border-white/20 transition-all shadow-lg">
                          <div className="flex items-center gap-4 min-w-0">
                            <MediaPosterImage 
                              src={req.posterUrl} 
                              alt={req.title} 
                              type={req.mediaType}
                              className="w-14 h-20 object-cover rounded-2xl bg-slate-800 shrink-0 border border-white/10 shadow-md"
                            />
                            <div className="min-w-0 space-y-1.5">
                              {req.requestType === 'playback_issue' && (
                                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-rose-500/20 border border-rose-500/40 text-rose-300 text-[10px] font-black uppercase">
                                  <AlertTriangle size={12} className="text-rose-400" /> Complaint: Playback Issue
                                </span>
                              )}
                              <h4 className="text-base font-black text-white truncate">{req.title}</h4>
                              <div className="flex items-center gap-2.5 text-xs text-white/50">
                                <span className="uppercase font-extrabold text-amber-400">{req.mediaType === 'tv' ? 'Web Series' : 'Movie'}</span>
                                {req.year && <span>• {req.year}</span>}
                                {req.createdAt && <span>• {new Date(req.createdAt).toLocaleDateString()}</span>}
                              </div>
                            </div>
                          </div>

                          <div className="shrink-0 text-right w-full sm:w-auto pt-3 sm:pt-0 border-t sm:border-t-0 border-white/10 flex items-center justify-between sm:justify-end gap-3">
                            {req.status === 'fulfilled' ? (
                              <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-emerald-500/20 border border-emerald-500/50 text-emerald-300 text-xs font-black shadow-sm">
                                <CheckCircle2 size={16} /> Added / Implement Ho Chuka Hai!
                              </span>
                            ) : req.status === 'rejected' ? (
                              <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-red-500/20 border border-red-500/50 text-red-300 text-xs font-bold">
                                Not Available
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1.5 px-4 py-2 rounded-2xl bg-amber-500/20 border border-amber-500/50 text-amber-300 text-xs font-bold animate-pulse">
                                <Clock3 size={16} /> Pending Review
                              </span>
                            )}

                            <button
                              onClick={() => handleDeleteRequest(req.id)}
                              className="p-2.5 rounded-2xl bg-rose-500/10 hover:bg-rose-500/25 border border-rose-500/30 text-rose-400 hover:text-rose-300 text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 shrink-0"
                              title="Delete this request"
                            >
                              <Trash2 size={16} />
                              <span className="hidden sm:inline">Delete</span>
                            </button>
                          </div>
                        </div>
                      ));
                    })()}
                  </div>
                </div>
              )}

            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Account Info Dedicated Full Page View */}
      <AnimatePresence>
        {showProfileModal && (
          <motion.div 
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            transition={{ duration: 0.25, ease: "easeOut" }}
            className="fixed inset-0 z-[200] bg-[#070b14] text-white flex flex-col overflow-y-auto min-h-screen w-full"
            id="profile-modal"
          >
            {/* Top Navigation Sticky Header */}
            <div className="sticky top-0 z-30 bg-[#070b14]/95 backdrop-blur-xl border-b border-white/10 px-4 sm:px-8 py-3.5 flex items-center justify-between shadow-2xl">
              <button 
                onClick={() => setShowProfileModal(false)}
                className="flex items-center gap-2.5 px-4 py-2 bg-white/5 hover:bg-white/10 text-white hover:text-[#00D1FF] rounded-xl text-xs sm:text-sm font-black border border-white/10 transition-all cursor-pointer active:scale-95 shadow-md"
              >
                <ArrowLeft size={18} />
                <span>BACK TO HOME</span>
              </button>

              <div className="flex items-center gap-3">
                <span className="text-xs sm:text-sm font-black tracking-widest text-[#00D1FF] uppercase flex items-center gap-1.5 bg-[#00D1FF]/10 border border-[#00D1FF]/25 px-3 py-1 rounded-full">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00D1FF] animate-pulse" />
                  Account & Profile
                </span>
                <button 
                  onClick={() => setShowProfileModal(false)}
                  className="p-2 bg-white/5 hover:bg-red-500/20 text-white/70 hover:text-red-400 rounded-xl transition-all border border-white/10 cursor-pointer active:scale-95"
                  id="profile-close-btn"
                  title="Close Page"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Page Content Area */}
            <div className="flex-1 w-full max-w-2xl mx-auto px-4 sm:px-6 py-6 sm:py-8 pb-24">
              <div className="bg-[#141414]/95 border border-white/10 rounded-3xl overflow-hidden shadow-[0_0_50px_rgba(0,0,0,0.8)]">
                {/* Profile Background Banner with Premium Cinematic Cover Photo Illustration */}
                <div className="h-36 sm:h-44 relative overflow-hidden select-none border-b border-white/5">
                  <svg className="absolute inset-0 w-full h-full object-cover" viewBox="0 0 400 120" preserveAspectRatio="none" fill="none" xmlns="http://www.w3.org/2000/svg">
                    {/* Dark cinematic background */}
                    <rect width="400" height="120" fill="url(#cover-bg-grad)" />
                    
                    {/* Glowing spotlight beams (Retro Hollywood opening night!) */}
                    <path d="M-80 120 L80 -20 L160 -20 Z" fill="url(#spotlight-glow)" opacity="0.15" />
                    <path d="M480 120 L320 -20 L240 -20 Z" fill="url(#spotlight-glow)" opacity="0.12" />
                    
                    {/* Stylized Retro Cinema Film Roll strip along the bottom */}
                    <path d="M0 80 H400 V95 H0 Z" fill="#111" opacity="0.8" />
                    {/* Film Sprocket holes */}
                    <rect x="5" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="25" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="45" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="65" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="85" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="105" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="125" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="145" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="165" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="185" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="205" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="225" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="245" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="265" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="285" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="305" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="325" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="345" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="365" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />
                    <rect x="385" y="83" width="6" height="4" rx="1" fill="#FFF" opacity="0.3" />

                    <rect x="5" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="25" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="45" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="65" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="85" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="105" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="125" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="145" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="165" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="185" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="205" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="225" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="245" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="265" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="285" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="305" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="325" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="345" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="365" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />
                    <rect x="385" y="90" width="6" height="3" rx="0.5" fill="#FFF" opacity="0.3" />

                    {/* Floating cinema camera vector icon on the right side */}
                    <g transform="translate(320, 15)" stroke="#00D1FF" strokeWidth="1.5" fill="none" opacity="0.75" className="animate-pulse">
                      <rect x="5" y="15" width="22" height="15" rx="3" stroke="#00D1FF" strokeWidth="2" />
                      <circle cx="10" cy="8" r="7" stroke="#00D1FF" strokeWidth="1.5" />
                      <circle cx="10" cy="8" r="2" fill="#00D1FF" />
                      <line x1="10" y1="1" x2="10" y2="15" stroke="#00D1FF" strokeWidth="1" />
                      
                      <circle cx="22" cy="8" r="7" stroke="#00D1FF" strokeWidth="1.5" />
                      <circle cx="22" cy="8" r="2" fill="#00D1FF" />
                      <line x1="22" y1="1" x2="22" y2="15" stroke="#00D1FF" strokeWidth="1" />
                      
                      <path d="M27 20 L35 15 V25 Z" fill="#00D1FF" opacity="0.3" />
                      <path d="M27 20 L35 15 V25 Z" stroke="#00D1FF" strokeWidth="1.5" />
                    </g>

                    {/* High-contrast Cinema Tickets on the left side */}
                    <g transform="translate(30, 12) rotate(-15)" stroke="#F43F5E" strokeWidth="1.5" fill="none" opacity="0.75">
                      <rect x="0" y="0" width="36" height="20" rx="2" fill="#F43F5E" fillOpacity="0.1" strokeWidth="2" />
                      <circle cx="0" cy="10" r="3" fill="#0E131F" />
                      <circle cx="36" cy="10" r="3" fill="#0E131F" />
                      <line x1="8" y1="4" x2="8" y2="16" stroke="#F43F5E" strokeWidth="1" strokeDasharray="2 2" />
                      <line x1="28" y1="4" x2="28" y2="16" stroke="#F43F5E" strokeWidth="1" strokeDasharray="2 2" />
                      <circle cx="18" cy="10" r="2.5" fill="#F43F5E" />
                    </g>

                    {/* A nice overlapping popcorn bucket in the middle-right */}
                    <g transform="translate(195, 8)" opacity="0.7">
                      <path d="M5 26 L10 50 H24 L29 26 Z" fill="#EF4444" />
                      <path d="M9 26 L12 50 H15 L12 26 Z" fill="#FFF" />
                      <path d="M17 26 L18 50 H21 L20 26 Z" fill="#FFF" />
                      <circle cx="10" cy="24" r="5" fill="#FEF08A" />
                      <circle cx="16" cy="22" r="6" fill="#FEF08A" />
                      <circle cx="23" cy="24" r="5" fill="#FEF08A" />
                      <circle cx="13" cy="19" r="4.5" fill="#FDE047" />
                      <circle cx="19" cy="19" r="5" fill="#FDE047" />
                    </g>
                    
                    {/* Star sparkles in the dark night */}
                    <g opacity="0.5">
                      <path d="M120 15 L122 22 L129 24 L122 26 L120 33 L118 26 L111 24 L118 22 Z" fill="#FFE082" />
                      <path d="M260 40 L261 44 L265 45 L261 46 L260 50 L259 46 L255 45 L259 44 Z" fill="#00D1FF" />
                    </g>

                    {/* Big glowing "ENTERTAINMENT" lettering background ambient mask */}
                    <text x="50%" y="112" textAnchor="middle" fill="#FFFFFF" fillOpacity="0.04" fontSize="32" fontWeight="900" letterSpacing="4">VIP CINEMA</text>

                    {/* Modern fading dark vignette gradients */}
                    <rect width="400" height="120" fill="url(#cover-bg-grad)" />

                    <defs>
                      <linearGradient id="cover-bg-grad" x1="0%" y1="0%" x2="100%" y2="100%">
                        <stop offset="0%" stopColor="#0B1528" />
                        <stop offset="50%" stopColor="#122540" />
                        <stop offset="100%" stopColor="#1E1E2F" />
                      </linearGradient>
                      
                      <linearGradient id="spotlight-glow" x1="50%" y1="0%" x2="50%" y2="100%">
                        <stop offset="0%" stopColor="#00D1FF" stopOpacity="0.8" />
                        <stop offset="100%" stopColor="#000" stopOpacity="0" />
                      </linearGradient>
                    </defs>
                  </svg>
                </div>

                <div className="px-6 sm:px-8 pb-8 pt-0 relative">
                  {/* Profile Avatar Header */}
                  <div className="h-16 flex items-end mb-6 -translate-y-8 select-none">
                    <div className="w-20 h-20 rounded-2xl bg-[#083344] p-1 shadow-[0_4px_30px_rgba(0,209,255,0.4)] border-2 border-[#00D1FF] overflow-hidden shrink-0 flex items-center justify-center select-none">
                      {renderAvatar(profileData.avatarId, profileData.customAvatar)}
                    </div>
                    <div className="ml-4 sm:ml-5 pb-0.5">
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#00D1FF]/10 text-[#00D1FF] border border-[#00D1FF]/30 text-[10px] sm:text-xs font-black uppercase tracking-widest leading-none mb-1.5">
                        <span className="w-2 h-2 rounded-full bg-[#00D1FF] animate-pulse" />
                        Premium Account
                      </span>
                      <h2 className="text-2xl sm:text-3xl font-black text-white leading-tight">{creds.username}</h2>
                    </div>
                  </div>

                  {/* Choose Avatar Section */}
                  <div className="-mt-4 mb-6 space-y-3">
                    <h3 className="text-xs font-black uppercase tracking-widest text-[#00D1FF] flex justify-between items-center">
                      <span>Choose Avatar / Profile Picture</span>
                      {profileData.customAvatar && (
                        <button 
                          onClick={() => updateProfile('cinephile', null)}
                          className="text-[10px] text-red-500 hover:text-red-300 transition-colors font-bold cursor-pointer uppercase font-sans"
                        >
                          Reset
                        </button>
                      )}
                    </h3>
                    <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-4 flex flex-col gap-3">
                      <div className="flex items-center gap-3 overflow-x-auto no-scrollbar py-1">
                        {AVATARS.map((avatar) => {
                          const isSelected = !profileData.customAvatar && profileData.avatarId === avatar.id;
                          return (
                            <button
                              key={avatar.id}
                              onClick={() => updateProfile(avatar.id, null)}
                              className={cn(
                                "w-12 h-12 rounded-full p-0.5 transition-all relative shrink-0 active:scale-95 cursor-pointer hover:scale-105",
                                isSelected 
                                  ? "ring-2 ring-[#00D1FF] ring-offset-2 ring-offset-[#141414] scale-105" 
                                  : "opacity-60 hover:opacity-100"
                              )}
                              title={avatar.name}
                            >
                              {avatar.render()}
                            </button>
                          );
                        })}

                        {/* Custom Upload Button */}
                        <label 
                          className={cn(
                            "w-12 h-12 rounded-full flex flex-col items-center justify-center border-2 border-dashed transition-all relative shrink-0 cursor-pointer active:scale-95 hover:scale-105",
                            profileData.customAvatar 
                              ? "border-[#00D1FF] bg-[#00D1FF]/10 ring-2 ring-[#00D1FF] ring-offset-2 ring-offset-[#141414]" 
                              : "border-white/20 hover:border-white/45 bg-white/[0.02] hover:bg-white/[0.05]"
                          )}
                          title="Upload Custom Image"
                        >
                          <input 
                            type="file" 
                            accept="image/*" 
                            onChange={handleCustomAvatarUpload}
                            className="hidden" 
                          />
                          {profileData.customAvatar ? (
                            <div className="w-full h-full rounded-full overflow-hidden">
                              <img 
                                src={profileData.customAvatar} 
                                alt="Custom" 
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                            </div>
                          ) : (
                            <Plus size={20} className="text-white/60" />
                          )}
                        </label>
                      </div>
                      <p className="text-xs text-white/40 leading-relaxed font-medium">
                        Select one of the 5 built-in cartoon avatars or click the <span className="text-[#00D1FF] font-bold">+</span> to upload your own custom photo. Your choice is saved instantly to your account & synced across devices!
                      </p>
                    </div>
                  </div>

                  <div className="space-y-6">
                    {/* Subscription Settings */}
                    <div className="space-y-3.5">
                      <h3 className="text-xs font-black uppercase tracking-widest text-[#00D1FF]">Subscription Settings</h3>
                      
                      <div className="bg-white/[0.02] border border-white/5 rounded-2xl p-5 space-y-4">
                        <div className="flex justify-between items-center text-xs sm:text-sm">
                          <span className="text-white/50 font-medium">Account Status</span>
                          <div className="flex items-center gap-1.5 font-bold text-emerald-400">
                            <Check size={16} className="stroke-[3]" />
                            <span>Active / VIP</span>
                          </div>
                        </div>

                        <div className="h-[1px] bg-white/5" />

                        <div className="flex justify-between items-center text-xs sm:text-sm">
                          <span className="text-white/50 font-medium">Expiry Date</span>
                          <span className="text-white font-bold tracking-wide">
                            {userInfo ? formatExpiryDate(userInfo.exp_date) : 'Unlimited / Lifetime'}
                          </span>
                        </div>

                        <div className="h-[1px] bg-white/5" />

                        <div className="flex justify-between items-center text-xs sm:text-sm">
                          <span className="text-white/50 font-medium">Max Connections</span>
                          <span className="text-white font-mono font-bold">
                            {userInfo ? `${userInfo.active_cons || '0'} / ${userInfo.max_connections || '1'}` : '1 Connection'}
                          </span>
                        </div>

                        <div className="h-[1px] bg-white/5" />

                        <div className="flex justify-between items-center text-xs sm:text-sm">
                          <span className="text-white/50 font-medium">Creation Date</span>
                          <span className="text-white/80 font-medium">
                            {userInfo ? formatCreationDate(userInfo.created_at) : 'N/A'}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="pt-2 flex flex-col gap-3.5">
                      {currentWhatsappNumber && (
                        <a 
                          href={`https://wa.me/${currentWhatsappNumber}`} 
                          target="_blank" 
                          rel="noopener noreferrer" 
                          className="w-full h-12 bg-emerald-500 hover:bg-emerald-400 text-black rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] shadow-lg shadow-emerald-500/20 uppercase tracking-wider"
                        >
                          <span className="w-2 h-2 rounded-full bg-black animate-ping" />
                          Renew / Upgrade Subscription
                        </a>
                      )}

                      {currentWhatsappGroupLink && (
                        <a 
                          href={currentWhatsappGroupLink} 
                          target="_blank" 
                          rel="noopener noreferrer" 
                          className="w-full h-11 bg-[#25D366]/15 hover:bg-[#25D366]/25 border border-[#25D366]/30 text-[#25D366] rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] uppercase tracking-wider"
                        >
                          <MessageCircle size={16} />
                          Join WhatsApp Community
                        </a>
                      )}

                      {currentWhatsappChannelLink && (
                        <a 
                          href={currentWhatsappChannelLink} 
                          target="_blank" 
                          rel="noopener noreferrer" 
                          className="w-full h-11 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-cyan-400 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center gap-2 cursor-pointer transition-all active:scale-[0.98] uppercase tracking-wider"
                        >
                          <Radio size={16} />
                          Follow WhatsApp Channel
                        </a>
                      )}

                      <button 
                        onClick={() => {
                          setShowProfileModal(false);
                          handleLogout();
                        }}
                        className="w-full h-12 bg-white/5 hover:bg-red-500/15 border border-white/10 hover:border-red-500/35 text-white/80 hover:text-red-400 rounded-xl font-black text-xs sm:text-sm flex items-center justify-center transition-all cursor-pointer active:scale-[0.98] uppercase tracking-wider"
                      >
                        Sign Out from this Device
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Refresh Content Confirmation Modal */}
      <AnimatePresence>
        {showRefreshConfirm && (
          <div className="fixed inset-0 z-[190] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !isRefreshingContent && setShowRefreshConfirm(false)}
              className="absolute inset-0 bg-black/85 backdrop-blur-md"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 20 }}
              transition={{ type: "spring", damping: 25, stiffness: 300 }}
              className="relative w-full max-w-sm bg-gradient-to-b from-slate-900 to-[#0b1120] rounded-3xl p-6 shadow-2xl border border-cyan-500/30 text-white overflow-hidden"
            >
              {/* Glow accent */}
              <div className="absolute -top-14 -right-14 w-28 h-28 bg-cyan-500/20 rounded-full blur-2xl pointer-events-none" />

              <div className="flex flex-col items-center text-center space-y-4">
                <div className="w-14 h-14 rounded-2xl bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shadow-lg shadow-cyan-500/20">
                  <RefreshCw size={26} className={isRefreshingContent ? "animate-spin" : ""} />
                </div>

                <div className="space-y-2">
                  <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-400 text-[11px] font-bold">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse shadow-[0_0_8px_#34d399]" />
                    <span>24/7 Auto-Update Active (Har 5 Minut)</span>
                  </div>
                  <h3 className="text-lg font-black tracking-tight text-white uppercase italic">
                    Data Update & Sync
                  </h3>
                  <p className="text-xs text-white/70 leading-relaxed px-1">
                    Hamara data 24/7 har 5 minute baad background me automatically update hota hai. Agar aap chahein to abhi manually bhi click karke latest data refresh kar sakte hain.
                  </p>
                  
                  <div className="p-3 rounded-2xl bg-white/5 border border-white/10 text-left text-xs space-y-1.5 mt-2">
                    <div className="flex justify-between items-center text-white/60">
                      <span>Auto-Sync Schedule:</span>
                      <span className="font-bold text-cyan-400">Har 5 Minut (Continuous)</span>
                    </div>
                    <div className="flex justify-between items-center text-white/60">
                      <span>Aakhri Update (Last Sync):</span>
                      <span className="font-bold text-emerald-400">{lastDataUpdatedTime.toLocaleTimeString()}</span>
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-3 w-full pt-2">
                  <button
                    type="button"
                    disabled={isRefreshingContent}
                    onClick={() => setShowRefreshConfirm(false)}
                    className="flex-1 py-3 px-4 rounded-xl bg-white/5 hover:bg-white/10 text-white/80 hover:text-white text-xs font-bold transition-all border border-white/10 cursor-pointer disabled:opacity-50"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isRefreshingContent}
                    onClick={handleRefreshContent}
                    className="flex-1 py-3 px-4 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-black text-xs font-black uppercase tracking-wider transition-all shadow-lg shadow-cyan-500/25 flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                  >
                    {isRefreshingContent ? (
                      <>
                        <Loader2 size={14} className="animate-spin" />
                        <span>Updating...</span>
                      </>
                    ) : (
                      <>
                        <RefreshCw size={14} />
                        <span>Abhi Update Karein</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Download Confirmation Modal */}
      <AnimatePresence>
        {showDownloadConfirm && pendingDownload && (
          <div className="fixed inset-0 z-[185] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowDownloadConfirm(false)}
              className="absolute inset-0 bg-black/90 backdrop-blur-xl"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.8, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.8, y: 30 }}
              transition={{ type: "spring", damping: 20, stiffness: 250 }}
              className="relative w-full max-w-md glass rounded-3xl p-8 shadow-2xl border border-white/20"
            >
              <button 
                onClick={() => setShowDownloadConfirm(false)}
                className="absolute top-4 right-4 p-2 hover:bg-white/10 rounded-full transition-colors"
              >
                <X size={20} />
              </button>

              <div className="text-center mb-8">
                <div className="w-16 h-16 bg-cyan-500/20 rounded-full flex items-center justify-center mx-auto mb-4 border border-cyan-500/30">
                  <Download className="text-cyan-400" size={32} />
                </div>
                <h2 className="text-2xl font-display font-bold mb-2 text-gradient">Download Alert!</h2>
                <p className="text-white/60 text-sm">Please read the following instructions carefully before starting your download.</p>
              </div>

              <div className="space-y-4 mb-8">
                <div className="flex gap-3 p-4 bg-white/5 rounded-2xl border border-white/5">
                  <div className="w-6 h-6 bg-cyan-500/20 rounded-full flex items-center justify-center shrink-0 text-cyan-400 font-bold text-xs">1</div>
                  <p className="text-xs text-white/80 leading-relaxed">
                    Jab movie download per lagi ho Koi Aur movie download na Karen, ek Ko complete hone den.
                  </p>
                </div>
                <div className="flex gap-3 p-4 bg-white/5 rounded-2xl border border-white/5">
                  <div className="w-6 h-6 bg-cyan-500/20 rounded-full flex items-center justify-center shrink-0 text-cyan-400 font-bold text-xs">2</div>
                  <p className="text-xs text-white/80 leading-relaxed">
                    Jab movie download per lagi ho to koi movie ya web series na play Karen jab Tak ke vah download ho rahi hai.
                  </p>
                </div>
                <div className="p-4 bg-red-500/10 rounded-2xl border border-red-500/20">
                  <p className="text-[10px] text-red-400 font-bold uppercase tracking-widest mb-1">Warning:</p>
                  <p className="text-xs text-red-400/80 leading-relaxed">
                    Agar aap in rules par amal nahi karenge to aapki downloading ruk jayegi aur service block ho sakti hai.
                  </p>
                </div>
              </div>

              <button 
                onClick={() => {
                  handleAction('download', pendingDownload.item, pendingDownload.episodeId, pendingDownload.episodeExt, true);
                  setShowDownloadConfirm(false);
                }}
                className="w-full bg-cyan-500 hover:bg-cyan-400 text-black py-4 rounded-xl font-bold text-lg transition-all shadow-[0_0_20px_rgba(6,182,212,0.4)]"
              >
                Download Now
              </button>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Next-Level Mobile Floating Navigation - Ultra-Optimized & Premium UI */}
      <AnimatePresence>
        {!shouldHideNav && (
          <motion.div 
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            transition={{ type: "spring", damping: 25, stiffness: 300 }}
            className="fixed bottom-8 left-1/2 -translate-x-1/2 z-[100] md:hidden w-auto pointer-events-none px-4"
          >
            <div className="relative flex items-center gap-1 p-2 bg-black/80 border border-white/10 rounded-[3rem] shadow-[0_25px_50px_-12px_rgba(0,0,0,1)] backdrop-blur-3xl pointer-events-auto ring-1 ring-white/10">
              {/* Compact WhatsApp Channel Floating Pill Button directly above FREE */}
              {currentWhatsappChannelLink && (
                <motion.a
                  href={currentWhatsappChannelLink}
                  target="_blank"
                  rel="noopener noreferrer"
                  initial={{ opacity: 0, y: 6, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  whileHover={{ scale: 1.03 }}
                  whileTap={{ scale: 0.96 }}
                  className="absolute -top-7 right-1 sm:right-2 z-30 pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-gradient-to-r from-[#021f11]/95 via-[#063319]/95 to-[#021f11]/95 border border-[#25D366]/60 hover:border-[#25D366] shadow-[0_4px_16px_rgba(0,0,0,0.85),0_0_12px_rgba(37,211,102,0.3)] backdrop-blur-xl transition-all duration-200 cursor-pointer select-none group"
                >
                  <span className="relative flex h-1.5 w-1.5 shrink-0">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#25D366] opacity-75" />
                    <span className="relative inline-flex rounded-full h-1.5 w-1.5 bg-[#25D366]" />
                  </span>
                  <Radio size={10} className="text-[#25D366] shrink-0 group-hover:rotate-12 transition-transform" />
                  <span className="text-[9.5px] font-medium text-white/95 whitespace-nowrap drop-shadow-sm">
                    Follow <span className="font-bold text-[#25D366]">WhatsApp Channel</span> for Updates
                  </span>
                </motion.a>
              )}
              {[
                { id: 'home', label: 'HOME', icon: Home, color: 'cyan' },
                { id: 'movies', label: 'MOVIES', icon: Clapperboard, color: 'blue' },
                { id: 'series', label: 'WEB SERIES', icon: Tv, color: 'purple' },
                { id: 'live', label: 'LIVE TV', icon: Zap, color: 'orange' },
                { id: 'free', label: 'FREE', icon: Gift, color: 'yellow' }
              ].map((item) => {
                const isActive = activeTab === item.id;
                const Icon = item.icon;

                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      if (item.id === 'movies') setSelectedMovieCategory('0');
                      if (item.id === 'series') setSelectedSeriesCategory('0');
                      if (item.id === 'live') setSelectedLiveCategory('0');
                      if (item.id === 'free') setActiveFreeTab('menu');
                      setActiveTab(item.id as any);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                    className="relative flex flex-col items-center justify-center w-[72px] h-14 transition-transform active:scale-95"
                  >
                    <div className={cn(
                      "relative z-10 flex flex-col items-center gap-1 transition-all duration-300",
                      isActive ? "opacity-100" : "opacity-40"
                    )}>
                      <div className="p-1 rounded-xl">
                        <Icon 
                          size={20} 
                          className={cn(
                            "transition-all duration-300",
                            isActive ? `text-${item.color}-400` : "text-white"
                          )} 
                        />
                      </div>
                      <span className={cn(
                        "text-[8px] font-black uppercase tracking-wider leading-none transition-all duration-300",
                        isActive ? `text-${item.color}-400` : "text-white"
                      )}>
                        {item.label}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Premium Mobile Categories Side Drawer (Animate from left) */}
      <AnimatePresence>
        {isMobileCategoriesOpen && (
          <div className="fixed inset-0 z-[110] md:hidden flex">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.2 }}
              onClick={() => setIsMobileCategoriesOpen(false)}
              className="absolute inset-0 bg-black/70 backdrop-blur-md"
            />

            {/* Side Panel */}
            <motion.div
              initial={{ x: "-100%" }}
              animate={{ x: 0 }}
              exit={{ x: "-100%" }}
              transition={{ type: "spring", damping: 25, stiffness: 220 }}
              className="relative w-[85%] max-w-[320px] h-full bg-[#020617]/95 border-r border-white/10 shadow-[20px_0_40px_rgba(0,0,0,0.8)] flex flex-col z-10 backdrop-blur-xl"
            >
              {/* Header */}
              <div className="p-4 border-b border-white/5 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-cyan-500/10 flex items-center justify-center border border-cyan-500/20">
                    <LayoutGrid size={16} className="text-cyan-400" />
                  </div>
                  <div>
                    <h3 className="text-sm font-display font-black text-white uppercase tracking-wider">Categories</h3>
                    <p className="text-[9px] text-white/40 uppercase font-bold tracking-widest">{filteredCurrentCategories.length} available</p>
                  </div>
                </div>
                <button
                  onClick={() => setIsMobileCategoriesOpen(false)}
                  className="w-8 h-8 rounded-full bg-white/5 border border-white/10 flex items-center justify-center text-white/60 hover:text-white transition-all cursor-pointer active:scale-90"
                >
                  <X size={16} />
                </button>
              </div>

              {/* Mobile Category Search Input */}
              <div className="p-3 border-b border-white/5">
                <div className="relative">
                  <Search size={14} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-cyan-400/60 pointer-events-none" />
                  <input
                    type="text"
                    placeholder={
                      activeTab === 'movies'
                        ? "Search movie categories..."
                        : activeTab === 'series'
                          ? "Search series categories..."
                          : "Search categories..."
                    }
                    value={categorySearchQuery}
                    onChange={(e) => setCategorySearchQuery(e.target.value)}
                    className="w-full bg-[#0a1222]/90 border border-white/10 focus:border-cyan-400 rounded-xl py-2 pl-9 pr-8 text-xs text-white placeholder:text-white/35 focus:outline-none transition-all"
                  />
                  {categorySearchQuery && (
                    <button
                      onClick={() => setCategorySearchQuery('')}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white p-1"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              </div>

              {/* Categories list */}
              <div className="flex-1 overflow-y-auto p-4 space-y-2 max-h-[calc(100vh-140px)]">
                {filteredCurrentCategories.length === 0 ? (
                  <div className="py-12 text-center text-xs text-white/40 space-y-2">
                    <LayoutGrid size={24} className="text-white/20 mx-auto" />
                    <p>No categories matching &ldquo;{categorySearchQuery}&rdquo;</p>
                    <button
                      onClick={() => setCategorySearchQuery('')}
                      className="text-cyan-400 font-bold hover:underline"
                    >
                      Clear search
                    </button>
                  </div>
                ) : (
                  filteredCurrentCategories.map((cat, idx) => {
                    const isSelected = currentSelectedCategory === cat.category_id;
                    return (
                      <button
                        key={`mobile-cat-${cat.category_id}-${idx}`}
                        onClick={() => {
                          setCurrentSelectedCategory(cat.category_id);
                          setIsMobileCategoriesOpen(false); // Close drawer on selection!
                        }}
                        className={cn(
                          "relative w-full text-left px-4 py-3 rounded-xl text-xs font-bold transition-all duration-300 flex items-center justify-between group active:scale-[0.98]",
                          isSelected 
                            ? "text-black bg-gradient-to-r from-cyan-500 to-blue-500 shadow-[0_4px_12px_rgba(6,182,212,0.3)] font-extrabold font-sans" 
                            : "text-white/60 hover:text-white bg-white/5 border border-white/5 font-sans"
                        )}
                      >
                        {isSelected && (
                          <motion.div
                            layoutId="activeCategoryMobile"
                            className="absolute inset-0 bg-gradient-to-r from-cyan-500 to-blue-500 rounded-xl"
                            transition={{ type: "spring", bounce: 0.2, duration: 0.6 }}
                          />
                        )}
                        <span className="relative z-10 leading-tight truncate pr-4">{cat.category_name}</span>
                        
                        {cat.category_id === '0' && (
                          <span className={cn(
                            "relative z-10 text-[9px] font-bold px-2 py-0.5 rounded-full",
                            isSelected ? "bg-black/10 text-black" : "bg-white/5 text-white/40"
                          )}>
                            {activeTab === 'movies' ? totalMovieCount : (activeTab === 'series' ? totalSeriesCount : totalLiveCount)}
                          </span>
                        )}

                        {cat.category_id === 'favorites' && (
                          <span className={cn(
                            "relative z-10 text-[9px] font-bold px-2 py-0.5 rounded-full",
                            isSelected ? "bg-black/10 text-black" : "bg-white/5 text-white/40"
                          )}>
                            {(() => {
                              const typeMap = { 'movies': 'movie', 'series': 'series', 'live': 'live' };
                              const currentType = typeMap[activeTab as 'movies' | 'series' | 'live'] || 'movie';
                              return favorites.filter((fav: any) => fav.type === currentType).length;
                            })()}
                          </span>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Tab Content */}



      {/* Free Movie Details Modal */}
      <AnimatePresence>
        {selectedFreeMovie && !playingFreeMovie && !isSyncingDetails && (
          <div className="fixed inset-0 z-[170] flex items-center justify-center p-4 sm:p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedFreeMovie(null)}
              className="absolute inset-0 bg-black/90 backdrop-blur-sm gpu"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              className="relative w-full max-w-4xl glass-dark rounded-2xl md:rounded-3xl overflow-y-auto no-scrollbar shadow-[0_0_50px_rgba(0,0,0,0.5)] flex flex-col max-h-[92vh] md:max-h-[90vh] border border-white/10 gpu"
            >
              <button 
                onClick={() => setSelectedFreeMovie(null)}
                className="absolute top-4 right-4 z-30 p-2.5 bg-black/60 hover:bg-black text-white hover:text-[#00D1FF] rounded-full transition-all duration-200 border border-white/10 shadow-lg cursor-pointer"
              >
                <X size={18} />
              </button>

              {/* Backdrop cover */}
              <div className="absolute top-0 left-0 right-0 h-[170px] sm:h-[220px] md:h-[280px] z-0 pointer-events-none select-none overflow-hidden">
                <img 
                  src={backdropUrl || posterUrl} 
                  alt="Backdrop" 
                  className="w-full h-full object-cover opacity-85 scale-100 transition-all duration-500"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/movie/800/400?blur=8';
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0c0c0e] via-[#0c0c0e]/35 to-black/10" />
                <div className="absolute inset-0 bg-gradient-to-r from-[#0c0c0e]/60 via-transparent to-[#0c0c0e]/60" />
              </div>

              {/* Overlaid Poster, Cast Box & Details */}
              <div className="relative z-10 w-full px-4 sm:px-6 md:px-8 pt-[70px] sm:pt-[95px] md:pt-[125px] pb-6 flex flex-col gap-5">
                
                {/* Poster & Compact Cast Row */}
                <div className="grid grid-cols-[100px_1fr] sm:grid-cols-[135px_1fr] md:grid-cols-[175px_1fr] gap-3 sm:gap-4 md:gap-6 items-end">
                  {/* Poster */}
                  <div className="w-full aspect-[2/3] rounded-xl sm:rounded-2xl overflow-hidden shadow-[0_16px_40px_rgba(0,0,0,0.95)] border-2 border-white/20 bg-neutral-900 transform hover:scale-[1.03] transition-all duration-300 shrink-0">
                    <img 
                      src={posterUrl} 
                      alt={selectedFreeMovie.name}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/movie/400/600?blur=2';
                      }}
                    />
                  </div>

                  {/* Cast Info Box (Adjacent to Poster) */}
                  <div className="flex-1 min-w-0 bg-black/45 backdrop-blur-md rounded-xl sm:rounded-2xl p-2.5 sm:p-3 md:p-3.5 border border-white/10 flex flex-col gap-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.4)] relative">
                    <div className="flex items-center justify-between">
                      <span className="text-[8px] sm:text-[9.5px] font-black text-[#00D1FF] uppercase tracking-[0.2em] leading-none mb-1 block">
                        🎭 Cast & Stars
                      </span>
                      {/* Desktop-only Navigation Buttons */}
                      {castingList.length > 3 && (
                        <div className="hidden md:flex items-center gap-1 mb-1">
                          <button 
                            onClick={(e) => {
                              const container = e.currentTarget.closest('.relative')?.querySelector('.cast-scroll-container');
                              if (container) {
                                container.scrollBy({ left: -120, behavior: 'smooth' });
                              }
                            }}
                            className="w-5 h-5 flex items-center justify-center bg-white/5 hover:bg-[#00D1FF]/20 border border-white/10 hover:border-[#00D1FF]/30 text-white hover:text-[#00D1FF] rounded-full transition-all cursor-pointer shadow-md"
                            title="Previous"
                          >
                            <ChevronRight size={10} className="rotate-180" />
                          </button>
                          <button 
                            onClick={(e) => {
                              const container = e.currentTarget.closest('.relative')?.querySelector('.cast-scroll-container');
                              if (container) {
                                container.scrollBy({ left: 120, behavior: 'smooth' });
                              }
                            }}
                            className="w-5 h-5 flex items-center justify-center bg-white/5 hover:bg-[#00D1FF]/20 border border-white/10 hover:border-[#00D1FF]/30 text-white hover:text-[#00D1FF] rounded-full transition-all cursor-pointer shadow-md"
                            title="Next"
                          >
                            <ChevronRight size={10} />
                          </button>
                        </div>
                      )}
                    </div>
                    {castingList.length > 0 ? (
                      <div className="cast-scroll-container flex gap-2 sm:gap-3 md:gap-4 overflow-x-auto no-scrollbar items-center py-0.5">
                        {castingList.map((actor, idx) => {
                          const grad = stringToColorGradient(actor.name);
                          return (
                            <div key={`actor-free-${idx}`} className="flex flex-col items-center gap-1 shrink-0 text-center w-[45px] sm:w-[54px] md:w-[60px] group">
                              <div className={`w-8 h-8 sm:w-9 sm:h-9 md:w-11 md:h-11 rounded-full overflow-hidden flex items-center justify-center text-[10px] sm:text-xs font-black shadow-lg shadow-black/40 group-hover:scale-105 transition-transform duration-200 border ${actor.profile_url ? 'border-white/15' : `bg-gradient-to-tr ${grad.from} ${grad.to} ${grad.border} ${grad.text}`}`}>
                                {actor.profile_url ? (
                                  <img 
                                    src={actor.profile_url} 
                                    alt={actor.name} 
                                    className="w-full h-full object-cover" 
                                    referrerPolicy="no-referrer"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).style.display = 'none';
                                      const parentHtml = (e.target as HTMLElement).parentElement;
                                      if (parentHtml) {
                                        parentHtml.className += ` bg-gradient-to-tr ${grad.from} ${grad.to} ${grad.border} ${grad.text}`;
                                        const initialsSpan = document.createElement('span');
                                        initialsSpan.innerText = getInitials(actor.name);
                                        parentHtml.appendChild(initialsSpan);
                                      }
                                    }}
                                  />
                                ) : (
                                  <span>{getInitials(actor.name)}</span>
                                )}
                              </div>
                              <span className="text-[7.5px] sm:text-[8px] text-white/70 font-semibold tracking-tight uppercase truncate w-full group-hover:text-white transition-colors">
                                {actor.name}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-2 flex flex-col items-center justify-center text-center opacity-30 text-[8px] sm:text-[9.5px] gap-1">
                        <span>No Cast Information Available</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Details and Description */}
                <div className="flex justify-between items-start gap-4 pt-1">
                  <div className="space-y-1 md:space-y-2 flex-1">
                    {loadingTmdb && (
                      <div className="text-white/40 text-[10px] flex items-center gap-1 mb-1 bg-black/20 px-2.5 py-1 rounded-md w-fit border border-white/5">
                        <Loader2 size={10} className="animate-spin text-cyan-400" /> 
                        <span className="font-semibold text-slate-300">Loading details...</span>
                      </div>
                    )}
                    {renderStylishTitle(selectedFreeMovie.name, tmdbDetails, false, selectedFreeMovie.rating)}
                    {tmdbDetails?.trailer_url && (
                      <div className="pt-1.5 md:pt-2 select-none">
                        <button 
                          type="button"
                          onClick={() => handleOpenTrailer(tmdbDetails.trailer_url)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded-full font-bold text-[10px] md:text-xs transition-all hover:scale-105 active:scale-95 shadow-[0_0_15px_rgba(220,38,38,0.4)] cursor-pointer"
                        >
                          <Youtube size={14} className="fill-white text-white" />
                          <span>Watch Trailer</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>

                <p className="text-white/60 text-[10px] md:text-sm leading-relaxed line-clamp-2 md:line-clamp-4">
                  {tmdbDetails?.plot || `Enjoy high-quality streaming of this title. Experience the best in entertainment with ${currentBrandName} free service.`}
                </p>

                {/* Free Action Buttons (Locked with Live Countdown when Upcoming) */}
                {isItemUpcoming(selectedFreeMovie) ? (
                  <div className="flex flex-col gap-3 pt-2">
                    <MediaCountdownBadge
                      expiresAt={selectedFreeMovie.release_at}
                      mode="upcoming"
                      size="lg"
                      onComplete={handleUpcomingComplete}
                    />
                    <div className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-violet-500/10 border border-violet-400/25 text-violet-200 text-[11px] sm:text-xs font-semibold text-center">
                      <Clock size={14} className="text-violet-300 shrink-0" />
                      <span>Yeh movie timer khatam hote hi automatic unlock ho jayegi — tab aap isay watch aur download kar sakte hain.</span>
                    </div>
                  </div>
                ) : !selectedFreeMovie.play_url ? (
                  <div className="flex flex-col gap-3 pt-2">
                    <div className="flex items-center justify-center gap-2 px-4 py-4 rounded-xl bg-white/5 border border-dashed border-white/15 text-white/60 text-xs sm:text-sm font-bold text-center">
                      <Clock size={16} className="text-cyan-400 shrink-0" />
                      <span>Streaming link jald hi add kiya jayega. Thori der baad dobara check karein!</span>
                    </div>
                  </div>
                ) : (
                <div className="flex flex-col gap-3 pt-2">
                  <button 
                    onClick={() => {
                      setPlayingFreeMovie(selectedFreeMovie);
                      setSelectedFreeMovie(null);
                      trackMediaPlayback(selectedFreeMovie, 'movie');
                    }}
                    className="w-full flex items-center justify-center gap-2 md:gap-3 bg-[#00D1FF] text-black hover:bg-cyan-300 px-4 py-3 md:px-6 md:py-4 rounded-xl font-black transition-all transform hover:scale-[1.02] text-sm md:text-base shadow-[0_0_25px_rgba(0,209,255,0.4)] uppercase tracking-widest cursor-pointer"
                  >
                    <Play size={20} md:size={24} fill="black" /> 
                    <span>Watch Free Online</span>
                  </button>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2.5">
                    {selectedFreeMovie.download_url ? (
                      <button 
                        onClick={() => {
                          const filename = `${selectedFreeMovie.name || 'movie'}.${selectedFreeMovie.play_url.split('.').pop() || 'mp4'}`;
                          triggerDownload(selectedFreeMovie.download_url, filename);
                          trackMediaPlayback(selectedFreeMovie, 'movie', 'Download Link Clicked');
                        }}
                        className="flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 text-white px-3 py-3 rounded-xl font-bold text-xs transition-all border border-white/5 cursor-pointer"
                      >
                        <Download size={16} /> Download Movie
                      </button>
                    ) : (
                      <div className="flex items-center justify-center text-white/20 select-none text-xs border border-dashed border-white/10 rounded-xl px-3 py-3">
                        No Download Available
                      </div>
                    )}

                    <a 
                      href={formatVlcUrl(getResellerAdjustedUrl(selectedFreeMovie.download_url || selectedFreeMovie.play_url))}
                      onClick={() => trackMediaPlayback(selectedFreeMovie, 'movie', 'Play in VLC Clicked')}
                      className="flex items-center justify-center gap-2 bg-orange-500 hover:bg-orange-600 text-white px-3 py-3 rounded-xl font-bold text-xs transition-all shadow-lg shadow-orange-500/10"
                    >
                      <Play size={16} /> Play in VLC
                    </a>

                    {currentWhatsappGroupLink && (
                      <a 
                        href={currentWhatsappGroupLink} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#128C7E] text-white px-3 py-3 rounded-xl font-bold text-xs transition-all shadow-lg shadow-green-500/10"
                      >
                        <MessageCircle size={16} /> WhatsApp Group
                      </a>
                    )}

                    {currentWhatsappChannelLink && (
                      <a 
                        href={currentWhatsappChannelLink} 
                        target="_blank" 
                        rel="noopener noreferrer"
                        className="flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-3 rounded-xl font-bold text-xs transition-all shadow-lg shadow-emerald-600/10"
                      >
                        <Radio size={16} /> WhatsApp Channel
                      </a>
                    )}
                  </div>
                </div>
                )}

              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Free Movie Player Modal */}
      <AnimatePresence>
        {playingFreeMovie && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 gpu">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPlayingFreeMovie(null)}
              className="absolute inset-0 bg-black/98 backdrop-blur-2xl gpu"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-6xl aspect-video max-h-[85vh] lg:max-h-[80vh] glass-dark rounded-xl md:rounded-[2rem] overflow-hidden shadow-[0_0_100px_rgba(0,209,255,0.4)] border border-white/20 flex flex-col gpu"
            >
              {/* Minimalist Top Header Overlay exactly matching Premium Player */}
              <div className="absolute top-0 left-0 right-0 z-50 flex items-center justify-between p-3 md:p-8 bg-gradient-to-b from-black/95 via-black/60 to-transparent pointer-events-none group-hover:opacity-100 transition-opacity duration-300">
                <div className="flex items-center gap-3 md:gap-5 pointer-events-auto">
                  <div className="w-10 h-10 md:w-14 md:h-14 bg-cyan-500/10 backdrop-blur-2xl rounded-xl md:rounded-[1.5rem] flex items-center justify-center border border-cyan-500/40 shadow-[0_0_25px_rgba(0,209,255,0.3)]">
                    <Play size={20} className="text-[#00D1FF] fill-[#00D1FF] md:w-7 md:h-7" />
                  </div>
                  <div className="flex flex-col">
                    <h3 className="text-sm md:text-xl font-bold text-white truncate max-w-[160px] md:max-w-2xl drop-shadow-[0_2px_10px_rgba(0,0,0,1)] tracking-tight">
                      {playingFreeMovie.name}
                    </h3>
                    <div className="flex items-center gap-2">
                      <span className="w-1.5 h-1.5 bg-[#00D1FF] rounded-full animate-pulse shadow-[0_0_10px_#00D1FF]" />
                      <p className="text-[9px] md:text-sm text-[#00D1FF] font-black uppercase tracking-[0.25em] drop-shadow-md">
                        Theater Mode 4K
                      </p>
                    </div>
                  </div>
                </div>
                <button 
                  onClick={() => setPlayingFreeMovie(null)}
                  className="p-2.5 md:p-5 bg-black/50 hover:bg-red-500/95 text-white rounded-xl md:rounded-2xl backdrop-blur-2xl border border-white/20 transition-all duration-300 hover:scale-110 active:scale-90 group pointer-events-auto shadow-xl cursor-pointer"
                >
                  <X size={20} className="md:w-7 md:h-7 group-hover:rotate-90 transition-transform duration-500" />
                </button>
              </div>

              <div className="flex-1 w-full h-full bg-black relative">
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/60 backdrop-blur-sm z-0">
                  <Loader2 className="animate-spin text-cyan-500" size={40} />
                  <p className="text-xs text-white/40 font-bold uppercase tracking-widest">Initializing Player...</p>
                </div>
                <div className="relative z-10 w-full h-full">
                  <VideoPlayer 
                    key={getResellerAdjustedUrl(playingFreeMovie.play_url)}
                    initialTime={freeMovieResumeTime}
                    onProgressUpdate={(currentTime, duration) => {
                      if (!playingFreeMovie) return;
                      const movieId = playingFreeMovie.id || playingFreeMovie.name;
                      updatePlaybackProgress(
                        `free_movie_${movieId}`,
                        'free_movie',
                        playingFreeMovie.name || 'Movie',
                        currentTime,
                        duration,
                        {
                          subtitle: playingFreeMovie.genre || 'Free Cinema',
                          poster_url: playingFreeMovie.poster_url,
                          backdrop_url: playingFreeMovie.poster_url,
                          itemData: playingFreeMovie,
                          playUrl: playingFreeMovie.play_url
                        }
                      );
                    }}
                    options={{
                      autoplay: true,
                      controls: true,
                      responsive: true,
                      fluid: true,
                      poster: playingFreeMovie.poster_url,
                      is_embed: !!(playingFreeMovie.is_embed || playingFreeMovie.is_webpage),
                      is_webpage: !!playingFreeMovie.is_webpage,
                      sandbox_disabled: !!playingFreeMovie.sandbox_disabled,
                      iframe_cropping: !!playingFreeMovie.iframe_cropping,
                      show_live_viewer_count: !!playingFreeMovie.show_live_viewer_count,
                      skipProxy: true,
                      isLive: false,
                      sources: [{
                        src: getResellerAdjustedUrl(playingFreeMovie.play_url),
                        type: getResellerAdjustedUrl(playingFreeMovie.play_url).includes('.m3u8') ? 'application/x-mpegURL' : 
                              getResellerAdjustedUrl(playingFreeMovie.play_url).toLowerCase().includes('.mp4') ? 'video/mp4' :
                              getResellerAdjustedUrl(playingFreeMovie.play_url).toLowerCase().includes('.webm') ? 'video/webm' :
                              'video/mp4' // Fallback
                      }]
                    }} 
                    isFree={true}
                    onClose={() => {
                      setPlayingFreeMovie(null);
                      setFreeMovieResumeTime(undefined);
                    }}
                  />
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>



      {/* Live Event Player Modal */}
      <AnimatePresence>
        {selectedLiveEvent && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-4 gpu">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setSelectedLiveEvent(null);
                setActiveLiveChannelIndex(0);
              }}
              className="absolute inset-0 bg-black/95 backdrop-blur-sm gpu"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-[95vw] md:w-full md:max-w-5xl max-h-[85vh] lg:max-h-[80vh] glass rounded-3xl overflow-hidden shadow-2xl border border-white/20 flex flex-col gpu text-white animate-in"
            >
              <div className="p-4 safe-top flex items-center justify-between border-b border-white/10 bg-white/5">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-rose-600 rounded-lg flex items-center justify-center border border-rose-500 shadow-lg shadow-rose-600/20">
                    <Radio size={20} className="text-white animate-pulse" />
                  </div>
                  <div>
                    <h3 className="text-lg font-display font-black text-white italic tracking-tight">{selectedLiveEvent.name}</h3>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button 
                    onClick={() => {
                      setSelectedLiveEvent(null);
                      setActiveLiveChannelIndex(0);
                    }}
                    className="p-2 hover:bg-white/10 rounded-full transition-colors text-white/60 hover:text-white cursor-pointer"
                  >
                    <X size={24} />
                  </button>
                </div>
              </div>

              <div className="relative w-full flex-1 aspect-video bg-black overflow-hidden min-h-[220px] lg:min-h-0">
                {selectedLiveEvent.channels && selectedLiveEvent.channels.length > 0 ? (
                  (() => {
                    const activeChannel = selectedLiveEvent.channels[activeLiveChannelIndex] || selectedLiveEvent.channels[0];
                    return (
                      <VideoPlayer 
                        key={`${selectedLiveEvent.id}-${activeLiveChannelIndex}-${activeChannel.play_url}`}
                        options={{
                          autoplay: true,
                          controls: true,
                          responsive: true,
                          fluid: true,
                          poster: selectedLiveEvent.poster_url,
                          is_embed: !!activeChannel.is_embed,
                          is_webpage: !!activeChannel.is_webpage,
                          sandbox_disabled: !!activeChannel.sandbox_disabled,
                          iframe_cropping: !!activeChannel.iframe_cropping,
                          show_live_viewer_count: !!activeChannel.show_live_viewer_count,
                          skipProxy: true,
                          isLive: true,
                          sources: [{
                            src: activeChannel.play_url,
                            type: activeChannel.play_url.includes('.m3u8') 
                              ? 'application/x-mpegURL' 
                              : (activeChannel.play_url.includes('.mpd') || activeChannel.is_mpd)
                                ? 'application/dash+xml' 
                                : 'video/mp4'
                          }]
                        }} 
                        isFree={true}
                      />
                    );
                  })()
                ) : (
                  <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-black/60 backdrop-blur-sm">
                    <Loader2 className="animate-spin text-rose-500" size={40} />
                    <p className="text-xs text-white/40 font-bold uppercase tracking-widest">No feeds configured...</p>
                  </div>
                )}
                
                {/* Channel / Feed switcher overlay */}
                {selectedLiveEvent.channels && selectedLiveEvent.channels.length > 1 && (
                  <div className="absolute top-4 right-4 z-10 flex flex-wrap items-center gap-1.5 p-1 bg-black/50 backdrop-blur-xl border border-white/10 rounded-full shadow-2xl max-w-[80%] max-h-[85%] overflow-y-auto">
                    {selectedLiveEvent.channels.map((chan, cIdx) => (
                      <button 
                        key={`feed-switch-${cIdx}`}
                        onClick={() => {
                          setActiveLiveChannelIndex(cIdx);
                          trackMediaPlayback(selectedLiveEvent, 'live_event', chan.name || `Feed ${cIdx + 1}`);
                        }}
                        className={`px-3.5 py-1.5 rounded-full text-[9px] font-black uppercase tracking-[0.15em] transition-all duration-300 cursor-pointer ${
                          activeLiveChannelIndex === cIdx 
                            ? 'bg-rose-500 text-white shadow-lg shadow-rose-500/30' 
                            : 'text-white/50 hover:text-white hover:bg-white/5'
                        }`}
                      >
                        <span className="flex items-center gap-1">
                          <span className={`w-1 h-1 rounded-full ${activeLiveChannelIndex === cIdx ? 'bg-white animate-ping' : 'bg-white/60'}`} />
                          {chan.name || `Feed ${cIdx + 1}`}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
                
                {/* Live Badge */}
                <div className="absolute top-4 left-4 z-10 flex items-center gap-2 px-3 py-1.5 bg-red-600 rounded-full shadow-lg shadow-red-600/20">
                  <span className="w-1.5 h-1.5 bg-white rounded-full animate-ping" />
                  <span className="text-[10px] font-black text-white uppercase tracking-widest">Live</span>
                </div>
              </div>
              
              <div className="p-6 bg-rose-500/10 border-t border-rose-500/20 flex flex-col items-center justify-center gap-4">
                <div className="flex flex-col items-center gap-1">
                  <p className="text-sm text-rose-400 font-bold uppercase tracking-[0.2em] text-center">
                    Enjoying {selectedLiveEvent.name} with {currentBrandName} Luxury Experience
                  </p>
                  <p className="text-[10px] text-white/40 uppercase tracking-widest">
                    Active Feed: {selectedLiveEvent.channels?.[activeLiveChannelIndex]?.name || 'Primary'} Feed
                  </p>
                </div>
                
                <div className="flex items-center justify-center gap-3 flex-wrap">
                  {currentWhatsappGroupLink && (
                    <a 
                      href={currentWhatsappGroupLink} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="flex items-center gap-2.5 bg-[#25D366] hover:bg-[#128C7E] text-white px-6 sm:px-8 py-3 rounded-2xl font-black text-xs sm:text-sm transition-all transform hover:scale-105 shadow-[0_0_20px_rgba(37,211,102,0.4)] uppercase tracking-widest cursor-pointer"
                    >
                      <MessageCircle size={18} fill="white" />
                      Join WhatsApp Group
                    </a>
                  )}

                  {currentWhatsappChannelLink && (
                    <a 
                      href={currentWhatsappChannelLink} 
                      target="_blank" 
                      rel="noopener noreferrer"
                      className="flex items-center gap-2.5 bg-emerald-700 hover:bg-emerald-600 text-white px-6 sm:px-8 py-3 rounded-2xl font-black text-xs sm:text-sm transition-all transform hover:scale-105 shadow-[0_0_20px_rgba(16,185,129,0.4)] uppercase tracking-widest cursor-pointer"
                    >
                      <Radio size={18} />
                      Follow Channel
                    </a>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Movie/Series Password Verification Modal */}
      <AnimatePresence>
        {passwordProtectedItem && (
          <div className="fixed inset-0 z-[210] flex items-center justify-center p-4 bg-black/90 backdrop-blur-md">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="relative w-full max-w-sm glass border border-white/20 rounded-[2.5rem] overflow-hidden p-6 text-white shadow-2xl flex flex-col items-center text-center"
            >
              <button 
                onClick={() => setPasswordProtectedItem(null)}
                className="absolute top-4 right-4 p-2 hover:bg-white/10 rounded-full transition-colors text-white/50 hover:text-white cursor-pointer"
              >
                <X size={20} />
              </button>

              <div className="w-16 h-16 bg-rose-500/10 border border-rose-500/30 rounded-full flex items-center justify-center text-rose-500 mb-4 mt-2 shadow-lg shadow-rose-500/10">
                <Lock size={28} className="animate-pulse" />
              </div>

              <h3 className="text-xl font-display font-black tracking-tight italic uppercase text-rose-400 leading-tight mb-2">
                🔒 Locked Content
              </h3>
              
              <p className="text-xs text-white/70 font-medium px-4 mb-6 leading-relaxed">
                "{passwordProtectedItem.item.name}" is password protected. Enter correct access password to unlock.
              </p>

              <div className="w-full space-y-4">
                <div className="space-y-1.5 text-left">
                  <label className="text-[9px] font-bold text-white/40 uppercase tracking-widest px-1">Access Password</label>
                  <input
                    type="password"
                    value={enteredPassword}
                    onChange={(e) => {
                      setEnteredPassword(e.target.value);
                      setPasswordError(false);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        if (enteredPassword.trim() === passwordProtectedItem.item.password?.trim()) {
                          const cb = passwordProtectedItem.callback;
                          setPasswordProtectedItem(null);
                          cb();
                        } else {
                          setPasswordError(true);
                        }
                      }
                    }}
                    placeholder="Enter password..."
                    className="w-full bg-white/5 border border-white/10 rounded-2xl px-4 py-3 text-sm text-center text-white focus:outline-none focus:border-rose-500/50 transition-colors uppercase tracking-widest font-mono"
                  />
                  {passwordError && (
                    <p className="text-[10px] font-bold text-rose-500 text-center mt-1 uppercase tracking-wider animate-bounce">
                      ⚠ Incorrect Password! Try again.
                    </p>
                  )}
                </div>

                <button
                  onClick={() => {
                    if (enteredPassword.trim() === passwordProtectedItem.item.password?.trim()) {
                      const cb = passwordProtectedItem.callback;
                      setPasswordProtectedItem(null);
                      cb();
                    } else {
                      setPasswordError(true);
                    }
                  }}
                  className="w-full py-4 bg-rose-600 hover:bg-rose-500 text-white rounded-2xl text-xs font-black uppercase tracking-[0.2em] transition-all transform hover:scale-[1.02] active:scale-[0.98] shadow-lg shadow-rose-600/20"
                >
                  Unlock & Play
                </button>
              </div>

              {/* Divider lines */}
              <div className="w-full flex items-center my-6">
                <div className="flex-1 h-[1px] bg-white/10" />
                <span className="px-3 text-[9px] uppercase font-black text-white/30 tracking-widest">Get Password Link</span>
                <div className="flex-1 h-[1px] bg-white/10" />
              </div>

              {/* Get Password Contact & WhatsApp info */}
              {currentWhatsappNumber && (
                <div className="w-full flex flex-col items-center gap-3">
                  <p className="text-[10px] text-white/50 font-bold uppercase tracking-wider">
                    Don't have the password? Contact us below:
                  </p>
                  <a 
                    href={`https://wa.me/${currentWhatsappNumber}?text=Hello!%20I%20need%20the%20password%20for%20"${encodeURIComponent(passwordProtectedItem.item.name)}"`} 
                    target="_blank" 
                    rel="noopener noreferrer"
                    className="flex items-center justify-center gap-2 bg-[#25D366] hover:bg-[#128C7E] text-white px-6 py-2.5 rounded-xl font-black text-[11px] transition-all transform hover:scale-105 shadow-[0_0_15px_rgba(37,211,102,0.3)] uppercase tracking-wider cursor-pointer"
                  >
                    <MessageCircle size={15} fill="white" />
                    Get password contact
                  </a>
                </div>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Admin Login Modal */}
      <AnimatePresence>
        {showAdminLogin && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 bg-black/80 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9 }}
              className="w-full max-w-xs glass p-6 rounded-2xl border border-white/10"
            >
              <div className="flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-lg font-black text-white tracking-tight">Login Portal</h3>
                  <p className="text-[9px] text-white/50">Enter admin or reseller license password</p>
                </div>
                <button onClick={() => setShowAdminLogin(false)} className="text-white/40 hover:text-white p-1">
                  <X size={18} />
                </button>
              </div>

              {loggedInReseller && (
                <div className="mb-4 p-3 bg-purple-500/10 border border-purple-500/30 rounded-xl space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <span className="text-[8px] text-purple-300 font-bold uppercase tracking-wider block">Active Session</span>
                      <span className="text-xs font-bold text-white truncate block">{loggedInReseller.brand_name}</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setLoggedInReseller(null);
                        setShowResellerModal(false);
                        if (typeof window !== 'undefined') {
                          localStorage.removeItem('logged_in_reseller');
                        }
                      }}
                      className="text-[10px] px-2.5 py-1 bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 rounded-lg font-bold border border-rose-500/30 transition-colors shrink-0 cursor-pointer"
                    >
                      Log Out
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowAdminLogin(false);
                      setShowResellerModal(true);
                    }}
                    className="w-full py-1.5 bg-purple-600 hover:bg-purple-500 text-white rounded-lg text-[11px] font-bold transition-all flex items-center justify-center gap-1.5 shadow-sm shadow-purple-500/30 cursor-pointer"
                  >
                    Open Reseller License Panel
                  </button>
                </div>
              )}

              <form onSubmit={handleAdminLogin} className="space-y-4">
                <div>
                  <label className="block text-[10px] uppercase tracking-widest text-white/40 font-bold mb-1.5">Password</label>
                  <input 
                    type="password" 
                    value={adminPassword}
                    onChange={(e) => setAdminPassword(e.target.value)}
                    autoFocus
                    className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white focus:outline-none focus:border-cyan-500/50"
                    placeholder="••••••••"
                  />
                </div>
                <button 
                  type="submit"
                  className="w-full bg-cyan-500 hover:bg-cyan-400 text-black font-bold py-3 rounded-xl transition-all shadow-[0_0_20px_rgba(6,182,212,0.3)]"
                >
                  Login
                </button>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Super Admin Control Panel Modal */}
      <AnimatePresence>
        {isAdminLoggedIn && (
          <AdminPanelModal
            isOpen={isAdminLoggedIn}
            onClose={() => setIsAdminLoggedIn(false)}
            appSettings={appSettings}
            setAppSettings={setAppSettings}
            freeMovies={freeMovies}
            freeSeries={freeSeries}
            liveEvents={liveEvents}
            resellers={resellers}
            mediaRequests={mediaRequests}
            appDownloads={appDownloads}
            userActivities={userActivities}
            mediaStats={mediaStats}
            playbackLogs={playbackLogs}
            resellerVisits={resellerVisits}
          />
        )}
      </AnimatePresence>

      {/* Free Series Details Modal */}
      <AnimatePresence>
        {selectedFreeSeries && !playingFreeSeries && !isSyncingDetails && (
          <div className="fixed inset-0 z-[170] flex items-center justify-center p-4 sm:p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedFreeSeries(null)}
              className="absolute inset-0 bg-black/90 backdrop-blur-sm gpu"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ duration: 0.3, ease: "easeOut" }}
              className="relative w-full max-w-4xl glass-dark rounded-2xl md:rounded-3xl overflow-y-auto no-scrollbar shadow-[0_0_50px_rgba(0,0,0,0.5)] flex flex-col max-h-[92vh] md:max-h-[90vh] border border-white/10 gpu"
            >
              <button 
                onClick={() => setSelectedFreeSeries(null)}
                className="absolute top-4 right-4 z-30 p-2.5 bg-black/60 hover:bg-black text-white hover:text-[#00D1FF] rounded-full transition-all duration-200 border border-white/10 shadow-lg cursor-pointer"
              >
                <X size={18} />
              </button>

              {/* Backdrop cover */}
              <div className="absolute top-0 left-0 right-0 h-[170px] sm:h-[220px] md:h-[280px] z-0 pointer-events-none select-none overflow-hidden">
                <img 
                  src={backdropUrl || posterUrl} 
                  alt="Backdrop" 
                  className="w-full h-full object-cover opacity-85 scale-100 transition-all duration-500"
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/series/800/400?blur=8';
                  }}
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#0c0c0e] via-[#0c0c0e]/35 to-black/10" />
                <div className="absolute inset-0 bg-gradient-to-r from-[#0c0c0e]/60 via-transparent to-[#0c0c0e]/60" />
              </div>

              {/* Overlaid Poster, Cast Box & Details */}
              <div className="relative z-10 w-full px-4 sm:px-6 md:px-8 pt-[70px] sm:pt-[95px] md:pt-[125px] pb-6 flex flex-col gap-5">
                
                {/* Poster & Compact Cast Row */}
                <div className="grid grid-cols-[100px_1fr] sm:grid-cols-[135px_1fr] md:grid-cols-[175px_1fr] gap-3 sm:gap-4 md:gap-6 items-end">
                  {/* Poster */}
                  <div className="w-full aspect-[2/3] rounded-xl sm:rounded-2xl overflow-hidden shadow-[0_16px_40px_rgba(0,0,0,0.95)] border-2 border-white/20 bg-neutral-900 transform hover:scale-[1.03] transition-all duration-300 shrink-0">
                    <img 
                      src={posterUrl} 
                      alt={selectedFreeSeries.name}
                      className="w-full h-full object-cover"
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        (e.target as HTMLImageElement).src = 'https://picsum.photos/seed/series/400/600?blur=2';
                      }}
                    />
                  </div>

                  {/* Cast Info Box (Adjacent to Poster) */}
                  <div className="flex-1 min-w-0 bg-black/45 backdrop-blur-md rounded-xl sm:rounded-2xl p-2.5 sm:p-3 md:p-3.5 border border-white/10 flex flex-col gap-1.5 shadow-[0_8px_24px_rgba(0,0,0,0.4)] relative">
                    <div className="flex items-center justify-between">
                      <span className="text-[8px] sm:text-[9.5px] font-black text-purple-400 uppercase tracking-[0.2em] leading-none mb-1 block">
                        🎭 Cast & Stars
                      </span>
                      {/* Desktop-only Navigation Buttons */}
                      {castingList.length > 3 && (
                        <div className="hidden md:flex items-center gap-1 mb-1">
                          <button 
                            onClick={(e) => {
                              const container = e.currentTarget.closest('.relative')?.querySelector('.cast-scroll-container');
                              if (container) {
                                container.scrollBy({ left: -120, behavior: 'smooth' });
                              }
                            }}
                            className="w-5 h-5 flex items-center justify-center bg-white/5 hover:bg-[#00D1FF]/20 border border-white/10 hover:border-[#00D1FF]/30 text-white hover:text-[#00D1FF] rounded-full transition-all cursor-pointer shadow-md"
                            title="Previous"
                          >
                            <ChevronRight size={10} className="rotate-180" />
                          </button>
                          <button 
                            onClick={(e) => {
                              const container = e.currentTarget.closest('.relative')?.querySelector('.cast-scroll-container');
                              if (container) {
                                container.scrollBy({ left: 120, behavior: 'smooth' });
                              }
                            }}
                            className="w-5 h-5 flex items-center justify-center bg-white/5 hover:bg-[#00D1FF]/20 border border-white/10 hover:border-[#00D1FF]/30 text-white hover:text-[#00D1FF] rounded-full transition-all cursor-pointer shadow-md"
                            title="Next"
                          >
                            <ChevronRight size={10} />
                          </button>
                        </div>
                      )}
                    </div>
                    {castingList.length > 0 ? (
                      <div className="cast-scroll-container flex gap-2 sm:gap-3 md:gap-4 overflow-x-auto no-scrollbar items-center py-0.5">
                        {castingList.map((actor, idx) => {
                          const grad = stringToColorGradient(actor.name);
                          return (
                            <div key={`actor-freeseries-${idx}`} className="flex flex-col items-center gap-1 shrink-0 text-center w-[45px] sm:w-[54px] md:w-[60px] group">
                              <div className={`w-8 h-8 sm:w-9 sm:h-9 md:w-11 md:h-11 rounded-full overflow-hidden flex items-center justify-center text-[10px] sm:text-xs font-black shadow-lg shadow-black/40 group-hover:scale-105 transition-transform duration-200 border ${actor.profile_url ? 'border-white/15' : `bg-gradient-to-tr ${grad.from} ${grad.to} ${grad.border} ${grad.text}`}`}>
                                {actor.profile_url ? (
                                  <img 
                                    src={actor.profile_url} 
                                    alt={actor.name} 
                                    className="w-full h-full object-cover" 
                                    referrerPolicy="no-referrer"
                                    onError={(e) => {
                                      (e.target as HTMLImageElement).style.display = 'none';
                                      const parentHtml = (e.target as HTMLElement).parentElement;
                                      if (parentHtml) {
                                        parentHtml.className += ` bg-gradient-to-tr ${grad.from} ${grad.to} ${grad.border} ${grad.text}`;
                                        const initialsSpan = document.createElement('span');
                                        initialsSpan.innerText = getInitials(actor.name);
                                        parentHtml.appendChild(initialsSpan);
                                      }
                                    }}
                                  />
                                ) : (
                                  <span>{getInitials(actor.name)}</span>
                                )}
                              </div>
                              <span className="text-[7.5px] sm:text-[8px] text-white/70 font-semibold tracking-tight uppercase truncate w-full group-hover:text-white transition-colors">
                                {actor.name}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-2 flex flex-col items-center justify-center text-center opacity-30 text-[8px] sm:text-[9.5px] gap-1">
                        <span>No Cast Information Available</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* Details and Description */}
                <div className="flex justify-between items-start gap-4 pt-1">
                  <div className="space-y-1 md:space-y-2 flex-1">
                    {loadingTmdb && (
                      <div className="text-white/40 text-[10px] flex items-center gap-1 mb-1 bg-black/20 px-2.5 py-1 rounded-md w-fit border border-white/5">
                        <Loader2 size={10} className="animate-spin text-cyan-400" /> 
                        <span className="font-semibold text-slate-300">Loading details...</span>
                      </div>
                    )}
                    <div className="flex items-center gap-3 flex-wrap">
                      {renderStylishTitle(
                        selectedFreeSeries.name, 
                        tmdbDetails, 
                        true, 
                        selectedFreeSeries.rating,
                        freeSeriesEpisodesMap 
                          ? (Object.values(freeSeriesEpisodesMap) as any[]).reduce((acc: number, curr: any) => acc + (Array.isArray(curr) ? curr.length : 0), 0)
                          : undefined
                      )}
                      {currentWhatsappGroupLink && (
                        <a 
                          href={currentWhatsappGroupLink} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 bg-[#25D366] hover:bg-[#128C7E] text-white px-3 py-1.5 rounded-full font-bold text-[10px] md:text-xs transition-all shadow-lg shadow-green-500/10 active:scale-95 cursor-pointer whitespace-nowrap"
                        >
                          <MessageCircle size={14} /> Join WhatsApp Group
                        </a>
                      )}
                      {currentWhatsappChannelLink && (
                        <a 
                          href={currentWhatsappChannelLink} 
                          target="_blank" 
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 bg-emerald-700 hover:bg-emerald-600 text-white px-3 py-1.5 rounded-full font-bold text-[10px] md:text-xs transition-all shadow-lg shadow-emerald-500/10 active:scale-95 cursor-pointer whitespace-nowrap"
                        >
                          <Radio size={14} /> WhatsApp Channel
                        </a>
                      )}
                      {tmdbDetails?.trailer_url && (
                        <button 
                          type="button"
                          onClick={() => handleOpenTrailer(tmdbDetails.trailer_url)}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-red-600 hover:bg-red-500 text-white rounded-full font-bold text-[10px] md:text-xs transition-all hover:scale-105 active:scale-95 shadow-[0_0_15px_rgba(220,38,38,0.4)] cursor-pointer whitespace-nowrap"
                        >
                          <Youtube size={14} className="fill-white text-white" />
                          <span>Watch Trailer</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <p className="text-white/60 text-[10px] md:text-sm leading-relaxed line-clamp-2 md:line-clamp-4">
                  {tmdbDetails?.plot || `Enjoy high-quality streaming of this title. Experience the best in entertainment with ${currentBrandName} free service.`}
                </p>

                {/* Free Series Actions & Playlist Selector (Locked with Live Countdown when Upcoming) */}
                {isItemUpcoming(selectedFreeSeries) ? (
                  <div className="flex flex-col gap-3 pt-2">
                    <MediaCountdownBadge
                      expiresAt={selectedFreeSeries.release_at}
                      mode="upcoming"
                      size="lg"
                      onComplete={handleUpcomingComplete}
                    />
                    <div className="flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-violet-500/10 border border-violet-400/25 text-violet-200 text-[11px] sm:text-xs font-semibold text-center">
                      <Clock size={14} className="text-violet-300 shrink-0" />
                      <span>Yeh web series timer khatam hote hi automatic unlock ho jayegi — tab aap tamam episodes dekh sakte hain.</span>
                    </div>
                  </div>
                ) : !(isM3uLoading || freeSeriesEpisodesMap || (selectedFreeSeries.episodes && selectedFreeSeries.episodes.length > 0)) ? (
                  !selectedFreeSeries.play_url ? (
                    <div className="flex flex-col gap-3 pt-2">
                      <div className="flex items-center justify-center gap-2 px-4 py-4 rounded-xl bg-white/5 border border-dashed border-white/15 text-white/60 text-xs sm:text-sm font-bold text-center">
                        <Clock size={16} className="text-purple-400 shrink-0" />
                        <span>Episodes / streaming link jald hi add kiye jayenge. Thori der baad dobara check karein!</span>
                      </div>
                    </div>
                  ) : (
                  <div className="flex flex-col gap-3 pt-2">
                    <button 
                      onClick={() => {
                        setPlayingFreeSeries(selectedFreeSeries);
                        setSelectedFreeSeries(null);
                        trackMediaPlayback(selectedFreeSeries, 'series');
                      }}
                      className="w-full flex items-center justify-center gap-2 md:gap-3 bg-[#00D1FF] text-black hover:bg-cyan-300 px-4 py-3 md:px-6 md:py-4 rounded-xl font-black transition-all transform hover:scale-[1.03] text-sm md:text-base shadow-[0_0_25px_rgba(0,209,255,0.4)] uppercase tracking-widest cursor-pointer"
                    >
                      <Play size={20} md:size={24} fill="black" /> 
                      <span>Watch Free Online</span>
                    </button>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {selectedFreeSeries.download_url ? (
                        <button 
                          onClick={() => {
                            const filename = `${selectedFreeSeries.name || 'series'}.${selectedFreeSeries.play_url?.split('.').pop() || 'mp4'}`;
                            triggerDownload(selectedFreeSeries.download_url, filename);
                          }}
                          className="flex items-center justify-center gap-2 bg-white/5 hover:bg-white/10 text-white px-4 py-3 rounded-xl font-bold text-xs transition-all border border-white/5 cursor-pointer"
                        >
                          <Download size={16} /> Download
                        </button>
                      ) : (
                        <div className="flex items-center justify-center text-white/20 select-none text-xs border border-dashed border-white/10 rounded-xl px-4 py-3">
                          No Download Available
                        </div>
                      )}

                      <a 
                        href={formatVlcUrl(getResellerAdjustedUrl(selectedFreeSeries.download_url || selectedFreeSeries.play_url))}
                        className="flex items-center justify-center gap-2 bg-orange-500 hover:bg-orange-600 text-white px-4 py-3 rounded-xl font-bold text-xs transition-all shadow-lg shadow-orange-500/10"
                      >
                        <Play size={16} /> Play in VLC
                      </a>
                    </div>
                  </div>
                  )
                ) : (
                  /* Playlist episodes rendered beautifully inside the modal matching the mock */
                  <div className="space-y-4 md:space-y-6 pt-1 md:pt-2">
                    {isM3uLoading ? (
                      <div className="flex flex-col items-center justify-center gap-3 py-10 text-center">
                        <Loader2 className="animate-spin text-[#00D1FF]" size={28} />
                        <span className="text-xs md:text-sm text-white/40 font-medium">Loading episodes list, please wait...</span>
                      </div>
                    ) : freeSeriesEpisodesMap ? (
                      <>
                        {/* Seasons Selector */}
                        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1 md:pb-2">
                          {Object.keys(freeSeriesEpisodesMap).map((seasonNum, idx) => (
                            <button
                              key={`free-season-${seasonNum}-${idx}`}
                              onClick={() => setSelectedFreeSeason(seasonNum)}
                              className={cn(
                                "whitespace-nowrap px-3 md:px-4 py-1.5 rounded-lg text-[10px] md:text-xs font-bold transition-all border cursor-pointer",
                                selectedFreeSeason === seasonNum 
                                  ? "bg-cyan-600 border-cyan-600 text-white shadow-[0_0_10px_rgba(6,182,212,0.3)]" 
                                  : "bg-white/5 border-white/10 text-white/60 hover:border-white/30"
                              )}
                            >
                              Season {seasonNum}
                            </button>
                          ))}
                        </div>

                        {/* Episodes List */}
                        <div className="space-y-2 max-h-[300px] md:max-h-[400px] overflow-y-auto pr-1 md:pr-2 desktop-scrollbar pb-4">
                          {freeSeriesEpisodesMap[selectedFreeSeason || '']?.map((episode: any, idx: number) => {
                            const resolved = resolveEpisodeInfo(episode, selectedFreeSeason, tmdbEpisodesMap, tmdbDetails?.id);
                            return (
                              <div 
                                key={`free-episode-${episode.id}-${idx}`}
                                className="group/ep flex items-center justify-between p-2.5 md:p-3 rounded-lg md:rounded-xl bg-white/5 border border-white/5 hover:bg-white/10 hover:border-white/20 transition-all gap-4"
                              >
                                <div className="flex items-center gap-3 md:gap-4 min-w-0">
                                  <div className="w-7 h-7 md:w-8 md:h-8 rounded-full bg-white/10 flex items-center justify-center text-[9px] md:text-[10px] font-bold shrink-0 text-white/85">
                                    {resolved.episodeNum}
                                  </div>
                                  <div className="flex flex-col min-w-0">
                                    <span className="text-xs md:text-sm font-semibold line-clamp-1 text-white">{resolved.displayTitle}</span>
                                    <span className="text-[9px] md:text-[10px] text-white/40 uppercase tracking-wider">Episode {resolved.episodeNum}</span>
                                  </div>
                                </div>
                                <div className="flex items-center gap-1.5 md:gap-2 shrink-0">
                                  {/* Play Online */}
                                  <button 
                                    onClick={() => {
                                      setPlayingFreeSeries(selectedFreeSeries);
                                      setSelectedFreeSeries(null);
                                      handleSelectFreeEpisode(episode, selectedFreeSeason || '');
                                      trackMediaPlayback(selectedFreeSeries, 'series', `S${selectedFreeSeason || '1'} E${resolved.episodeNum || '1'}: ${resolved.displayTitle || ''}`);
                                    }}
                                    className="p-1.5 md:p-2 bg-[#00D1FF]/10 text-[#00D1FF] hover:bg-[#00D1FF]/20 rounded-lg transition-colors border border-[#00D1FF]/20 cursor-pointer"
                                    title="Play Online"
                                  >
                                    <Play size={14} md:size={16} fill="currentColor" />
                                  </button>
                                  
                                  {/* Share/URL button */}
                                  <button 
                                    onClick={() => {
                                      window.location.href = formatVlcUrl(getResellerAdjustedUrl(episode.play_url));
                                      if (selectedFreeSeries) {
                                        const seasonStr = selectedFreeSeason ? `S${selectedFreeSeason}` : '';
                                        const epStr = resolved.episodeNum ? `E${resolved.episodeNum}` : '';
                                        const partStr = [seasonStr, epStr].filter(Boolean).join('');
                                        trackMediaPlayback(selectedFreeSeries, 'series', `${partStr || 'Episode'}: ${resolved.displayTitle || ''} (VLC External)`);
                                      }
                                    }}
                                    className="p-1.5 md:p-2 hover:bg-white/20 text-white/60 hover:text-white rounded-lg transition-colors cursor-pointer"
                                    title="Play in External Player"
                                  >
                                    <Share2 size={14} md:size={16} />
                                  </button>

                                  {/* Copy link */}
                                <button 
                                  onClick={() => {
                                    navigator.clipboard.writeText(getResellerAdjustedUrl(episode.play_url));
                                    setFreeCopiedId(episode.id);
                                    setTimeout(() => setFreeCopiedId(null), 2000);
                                  }}
                                  className={cn(
                                    "p-1.5 md:p-2 rounded-lg transition-all cursor-pointer",
                                    freeCopiedId === episode.id 
                                      ? "bg-green-500/20 text-green-400" 
                                      : "hover:bg-white/20 text-white/60"
                                  )}
                                  title="Copy Episode Link"
                                >
                                  {freeCopiedId === episode.id ? <Check size={14} md:size={16} /> : <Copy size={14} md:size={16} />}
                                </button>

                                {/* Download */}
                                <button 
                                  onClick={() => handleDownloadFreeEpisode({ ...episode, season: selectedFreeSeason })}
                                  className="p-1.5 md:p-2 hover:bg-white/20 text-white/60 hover:text-white rounded-lg transition-colors cursor-pointer"
                                  title="Download Episode"
                                >
                                  <Download size={14} md:size={16} />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                      </>
                    ) : (
                      <p className="text-xs md:text-sm text-white/40 italic text-center py-4">No episodes found for this free series.</p>
                    )}
                  </div>
                )}

              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Free Series Episodes Download Modal */}
      <AnimatePresence>
        {showFreeDownloadModal && (
          <div className="fixed inset-0 z-[125] flex items-center justify-center p-4 sm:p-6">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowFreeDownloadModal(false)}
              className="absolute inset-0 bg-black/95 backdrop-blur-md gpu"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-2xl bg-zinc-950/95 border border-white/10 rounded-2xl sm:rounded-3xl shadow-[0_24px_50px_rgba(0,0,0,0.9)] overflow-hidden flex flex-col max-h-[85vh] z-10"
            >
              {/* Header */}
              <div className="p-5 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
                <div>
                  <h3 className="text-lg font-bold text-white tracking-tight">
                    {selectedFreeSeries?.name}
                  </h3>
                  <p className="text-xs text-[#00D1FF] font-medium mt-0.5 uppercase tracking-wider font-mono">
                    Episodes Playlist
                  </p>
                </div>
                <button 
                  onClick={() => setShowFreeDownloadModal(false)}
                  className="p-2 bg-white/5 hover:bg-white/10 text-white rounded-xl border border-white/5 transition-all duration-300 hover:scale-110 active:scale-95 cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Content Box */}
              <div className="p-5 flex-1 overflow-y-auto select-none min-h-[250px] flex flex-col">
                {isFreeDownloadLoading ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-4 py-12">
                    <Loader2 className="animate-spin text-[#00D1FF]" size={42} />
                    <p className="text-white/60 text-sm font-medium animate-pulse">
                      Fetching episodes list, please wait...
                    </p>
                  </div>
                ) : freeDownloadModalEpisodes.length === 0 ? (
                  <div className="flex-1 flex flex-col items-center justify-center gap-2 py-12 text-center">
                    <p className="text-white/40 text-sm font-medium">
                      No episodes found in the playlist.
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3">
                    {freeDownloadModalEpisodes.map((ep) => {
                      const seasonStr = ep.season ? `S${ep.season}` : '';
                      const epStr = ep.episode_num ? `E${ep.episode_num}` : '';
                      const badgeStr = [seasonStr, epStr].filter(Boolean).join('');
                      
                      return (
                        <div 
                          key={ep.id}
                          className="bg-white/[0.02] hover:bg-white/[0.05] border border-white/5 hover:border-cyan-500/15 rounded-xl md:rounded-2xl p-3 md:p-4 flex items-center justify-between gap-4 transition-all duration-300"
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {badgeStr && (
                              <span className="shrink-0 text-[10px] md:text-xs text-[#00D1FF] bg-cyan-500/10 border border-cyan-500/25 px-2 py-1 rounded font-mono font-black tracking-tight">
                                {badgeStr}
                              </span>
                            )}
                            <h4 className="text-xs md:text-sm font-medium text-white truncate pr-2">
                              {ep.title}
                            </h4>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            {/* Download Action */}
                            <button
                              onClick={() => handleDownloadFreeEpisode(ep)}
                              className="p-2 md:p-3 bg-cyan-500/10 hover:bg-cyan-500 text-cyan-400 hover:text-black rounded-lg md:rounded-xl border border-cyan-500/20 hover:border-transparent transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center justify-center"
                              title="Download Episode"
                            >
                              <Download size={15} className="md:w-3.5 md:h-3.5" />
                            </button>

                            {/* External Player Action */}
                            <button
                              onClick={() => {
                                window.location.href = formatVlcUrl(ep.play_url);
                              }}
                              className="p-2 md:p-3 bg-orange-500/10 hover:bg-orange-500 text-orange-400 hover:text-white rounded-lg md:rounded-xl border border-orange-500/20 hover:border-transparent transition-all hover:scale-105 active:scale-95 cursor-pointer flex items-center justify-center"
                              title="Play in External Player (VLC)"
                            >
                              <ExternalLink size={15} className="md:w-3.5 md:h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Free Series Player Modal */}
      <AnimatePresence>
        {playingFreeSeries && (
          <div className="fixed inset-0 z-[200] flex items-center justify-center p-4 gpu">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setPlayingFreeSeries(null)}
              className="absolute inset-0 bg-black/98 backdrop-blur-2xl gpu"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-6xl aspect-video max-h-[85vh] lg:max-h-[80vh] glass-dark rounded-xl md:rounded-[2rem] overflow-hidden shadow-[0_0_100px_rgba(0,209,255,0.4)] border border-white/20 flex flex-col gpu"
            >
              {/* Minimalist Top Header Overlay exactly matching Premium Player */}
              <div className="absolute top-0 left-0 right-0 z-50 flex items-center justify-between p-3 md:p-8 bg-gradient-to-b from-black/95 via-black/60 to-transparent pointer-events-none group-hover:opacity-100 transition-opacity duration-300">
                <div className="flex items-center gap-3 md:gap-5 pointer-events-auto">
                  <div className="w-10 h-10 md:w-14 md:h-14 bg-cyan-500/10 backdrop-blur-2xl rounded-xl md:rounded-[1.5rem] flex items-center justify-center border border-cyan-500/40 shadow-[0_0_25px_rgba(0,209,255,0.3)]">
                    <Tv size={20} className="text-[#00D1FF] md:w-7 md:h-7" />
                  </div>
                  <div className="flex flex-col">
                    <h3 className="text-sm md:text-xl font-bold text-white truncate max-w-[160px] md:max-w-2xl drop-shadow-[0_2px_10px_rgba(0,0,0,1)] tracking-tight">
                      {playingFreeSeries.name}
                    </h3>
                    <div className="flex items-center gap-2">
                      <span className="w-1.5 h-1.5 bg-[#00D1FF] rounded-full animate-pulse shadow-[0_0_10px_#00D1FF]" />
                      <p className="text-[9px] md:text-sm text-[#00D1FF] font-black uppercase tracking-[0.25em] drop-shadow-md">
                        Theater Mode 4K
                      </p>
                    </div>
                  </div>
                </div>
                <button 
                  onClick={() => setPlayingFreeSeries(null)}
                  className="p-2.5 md:p-5 bg-black/50 hover:bg-red-500/95 text-white rounded-xl md:rounded-2xl backdrop-blur-2xl border border-white/20 transition-all duration-300 hover:scale-110 active:scale-90 group pointer-events-auto shadow-xl cursor-pointer"
                >
                  <X size={20} className="md:w-7 md:h-7 group-hover:rotate-90 transition-transform duration-500" />
                </button>
              </div>

              <div className="flex-1 w-full h-full bg-black relative">
                {isM3uLoading && (
                  <div className="absolute inset-0 bg-black/85 backdrop-blur-md z-[131] flex flex-col items-center justify-center gap-4">
                    <Loader2 className="animate-spin text-purple-400" size={54} />
                    <p className="text-[#00D1FF] font-black uppercase tracking-[0.2em] text-[10px] md:text-xs">Parsing Series Playlist M3U...</p>
                  </div>
                )}
                {(!isM3uLoading && (freeSeriesActiveUrl || playingFreeSeries.play_url)) ? (
                  <VideoPlayer 
                    key={`${playingFreeSeries.id}-${getResellerAdjustedUrl(freeSeriesActiveUrl || playingFreeSeries.play_url)}`}
                    initialTime={freeSeriesResumeTime}
                    onProgressUpdate={(currentTime, duration) => {
                      if (!playingFreeSeries) return;
                      const seriesId = playingFreeSeries.id || playingFreeSeries.name;
                      const epId = playingFreeEpisode?.id || 'ep';
                      const epNum = playingFreeEpisode?.episode_num || '1';
                      const epSeason = playingFreeEpisode?.season || selectedFreeSeason || '1';
                      const epTitle = playingFreeEpisode?.display_title || playingFreeEpisode?.tmdb_title || playingFreeEpisode?.title || `Episode ${epNum}`;

                      updatePlaybackProgress(
                        `free_series_${seriesId}_${epId}`,
                        'free_series',
                        playingFreeSeries.name || 'Series',
                        currentTime,
                        duration,
                        {
                          subtitle: `S${epSeason}:E${epNum} • ${epTitle}`,
                          poster_url: playingFreeSeries.poster_url,
                          backdrop_url: playingFreeSeries.poster_url,
                          itemData: playingFreeSeries,
                          episodeId: epId,
                          episodeNum: epNum,
                          seasonNum: String(epSeason),
                          episodeTitle: epTitle,
                          playUrl: freeSeriesActiveUrl || playingFreeSeries.play_url
                        }
                      );
                    }}
                    options={{
                      autoplay: true,
                      controls: true,
                      responsive: true,
                      fluid: true,
                      isLive: false,
                      poster: playingFreeSeries.poster_url,
                      is_embed: !!(playingFreeSeries.is_embed || playingFreeSeries.is_webpage),
                      is_webpage: !!playingFreeSeries.is_webpage,
                      sandbox_disabled: !!playingFreeSeries.sandbox_disabled,
                      iframe_cropping: !!playingFreeSeries.iframe_cropping,
                      show_live_viewer_count: !!playingFreeSeries.show_live_viewer_count,
                      skipProxy: true,
                      sources: [{
                        src: getResellerAdjustedUrl(freeSeriesActiveUrl || playingFreeSeries.play_url),
                        type: getResellerAdjustedUrl(freeSeriesActiveUrl || playingFreeSeries.play_url).includes('.m3u8') ? 'application/x-mpegURL' : 'video/mp4'
                      }]
                    }} 
                    playingEpisode={playingFreeEpisode}
                    nextEpisode={getNextFreeEpisode(playingFreeEpisode)}
                    onPlayNext={handlePlayNextFreeEpisode}
                    episodesMap={freeSeriesEpisodesMap || undefined}
                    onSelectEpisode={handleSelectFreeEpisode}
                    onDownloadEpisode={handleDownloadFreeEpisode}
                    tmdbEpisodesMap={tmdbEpisodesMap}
                    tmdbId={selectedFreeSeries?.tmdb_id || tmdbDetails?.id}
                    isFree={true}
                    onClose={() => {
                      setPlayingFreeSeries(null);
                      setFreeSeriesResumeTime(undefined);
                    }}
                  />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-white/45 bg-black gap-2">
                     <Tv size={42} className="text-white/20" />
                     <span className="text-[10px] font-black uppercase tracking-widest text-[#00D1FF]/60">Streaming Source Empty</span>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Standalone Reseller Panel Modal */}
      <AnimatePresence>
        {loggedInReseller && showResellerModal && (
          <div className="fixed inset-0 z-[150] flex items-center justify-center p-4 gpu">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowResellerModal(false)}
              className="absolute inset-0 bg-black/90 backdrop-blur-xl gpu"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 30 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.9, y: 30 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-xl bg-[#0a0a0b] rounded-[3rem] overflow-hidden shadow-[0_0_80px_rgba(168,85,247,0.2)] border border-white/10 flex flex-col gpu text-white"
            >
              {/* Header */}
              <div className="p-6 flex items-center justify-between border-b border-white/5 bg-white/5">
                <div className="flex flex-col">
                  <h3 className="text-xl font-black italic tracking-tighter uppercase text-purple-400">Reseller License Panel</h3>
                  <span className="text-[10px] text-white/50 font-bold uppercase tracking-widest">Logged in as: {loggedInReseller.brand_name}</span>
                </div>
                <div className="flex items-center gap-3">
                  <button 
                    onClick={() => {
                      setLoggedInReseller(null);
                      setShowResellerModal(false);
                      if (typeof window !== 'undefined') {
                        localStorage.removeItem('logged_in_reseller');
                      }
                    }}
                    className="px-4 py-2 bg-rose-500/10 hover:bg-rose-500/20 text-rose-400 rounded-xl text-[10px] font-black uppercase tracking-widest transition-all border border-rose-500/20 cursor-pointer"
                  >
                    Log Out
                  </button>
                  <button 
                    onClick={() => setShowResellerModal(false)}
                    className="p-2 bg-white/5 hover:bg-white/10 rounded-full transition-colors border border-white/5 cursor-pointer text-white"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Body */}
              <div className="p-6 space-y-6 overflow-y-auto max-h-[70vh] desktop-scrollbar">
                
                {/* License Status Card */}
                <div className="relative overflow-hidden rounded-3xl border border-purple-500/20 bg-gradient-to-br from-purple-500/10 to-indigo-500/10 p-6">
                  {/* Background Glow */}
                  <div className="absolute -right-10 -bottom-10 w-36 h-36 bg-purple-500/20 rounded-full blur-2xl pointer-events-none" />
                  
                  <div className="flex items-center justify-between mb-4">
                    <span className="px-2.5 py-1 rounded-full text-[9px] font-black uppercase tracking-widest bg-purple-500/20 text-purple-300 border border-purple-500/30">
                      ACTIVE RESELLER LICENSE
                    </span>
                    <span className="text-[10px] font-mono text-purple-400 font-bold">
                      ID: {loggedInReseller.id?.slice(0, 8)}
                    </span>
                  </div>

                  <div className="space-y-1 mb-6">
                    <h4 className="text-2xl font-black tracking-tight">{loggedInReseller.brand_name}</h4>
                    <p className="text-xs text-white/60">Subdomain Keyword: <span className="font-mono text-cyan-400 font-bold">{loggedInReseller.subdomain}</span></p>
                  </div>

                  <div className="grid grid-cols-2 gap-4 bg-black/40 p-4 rounded-2xl border border-white/5">
                    <div>
                      <p className="text-[9px] text-white/40 uppercase font-black tracking-widest">License Type</p>
                      <p className="text-lg font-black text-purple-300">{loggedInReseller.license_type || '1 Year'}</p>
                    </div>
                    <div>
                      <p className="text-[9px] text-white/40 uppercase font-black tracking-widest">Status</p>
                      <p className="text-lg font-black text-emerald-400 flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                        Authorized
                      </p>
                    </div>
                  </div>

                  {/* Extend License Trigger Button with Sajid's WhatsApp contact */}
                  <div className="mt-6">
                    <a 
                      href={`https://wa.me/923161611304?text=Hello%20Sajid!%20I%20want%20to%20extend%20my%20reseller%20license%20for%20my%20brand%20"${encodeURIComponent(loggedInReseller.brand_name || '')}"`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full flex items-center justify-center gap-2.5 bg-gradient-to-r from-purple-500 to-indigo-600 hover:from-purple-400 hover:to-indigo-500 text-white font-black uppercase tracking-widest text-xs py-3.5 px-6 rounded-2xl shadow-lg transition-all active:scale-[0.98] cursor-pointer"
                    >
                      <MessageCircle size={16} fill="white" />
                      Extend Your License
                    </a>
                  </div>
                </div>

                {/* Configuration Details Box */}
                <div className="space-y-3">
                  <div className="flex items-center justify-between px-1">
                    <h4 className="text-xs font-black uppercase tracking-wider text-white/40">Your Branded App Settings</h4>
                    {!isEditingResellerProfile ? (
                      <button 
                        onClick={() => {
                          setTempResellerSettings({
                            tagline: loggedInReseller.tagline || '',
                            whatsapp_number: loggedInReseller.whatsapp_number || '',
                            whatsapp_group_link: loggedInReseller.whatsapp_group_link || '',
                            whatsapp_channel_link: loggedInReseller.whatsapp_channel_link || '',
                            server_url: loggedInReseller.server_url || '',
                            download_url: loggedInReseller.download_url || '',
                            proxy_url: loggedInReseller.proxy_url || '',
                            app_link: loggedInReseller.app_link || '',
                            logo_url: loggedInReseller.logo_url || '',
                            brand_name: loggedInReseller.brand_name || ''
                          });
                          setIsEditingResellerProfile(true);
                        }}
                        className="text-[10px] font-bold text-cyan-400 hover:text-cyan-300 uppercase tracking-widest bg-cyan-500/10 px-2 py-1 rounded border border-cyan-500/20 cursor-pointer"
                      >
                        ✏️ Edit Settings
                      </button>
                    ) : (
                      <button 
                        onClick={() => setIsEditingResellerProfile(false)}
                        className="text-[10px] font-bold text-neutral-400 hover:text-neutral-300 uppercase tracking-widest bg-white/5 px-2 py-1 rounded border border-white/10 cursor-pointer"
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                  
                  {!isEditingResellerProfile ? (
                    <div className="bg-white/5 border border-white/10 rounded-2xl p-4 space-y-3 text-xs">
                      <div className="flex justify-between py-1.5 border-b border-white/5">
                        <span className="text-white/50">Tagline / Slogan:</span>
                        <span className="text-white font-bold">{loggedInReseller.tagline || 'N/A'}</span>
                      </div>
                      <div className="flex justify-between py-1.5 border-b border-white/5">
                        <span className="text-white/50">WhatsApp Contact:</span>
                        <span className="text-white font-bold">{loggedInReseller.whatsapp_number || 'N/A'}</span>
                      </div>
                      <div className="flex justify-between py-1.5 border-b border-white/5">
                        <span className="text-white/50">Group Link:</span>
                        <span className="text-white font-bold truncate max-w-[200px] text-cyan-400">{loggedInReseller.whatsapp_group_link || 'N/A'}</span>
                      </div>
                      <div className="flex justify-between py-1.5 border-b border-white/5">
                        <span className="text-white/50">Channel Link:</span>
                        <span className="text-white font-bold truncate max-w-[200px] text-emerald-400">{loggedInReseller.whatsapp_channel_link || 'N/A'}</span>
                      </div>
                      <div className="flex justify-between py-1.5 border-b border-white/5">
                        <span className="text-white/50">Custom IPTV Server URL:</span>
                        <span className="text-white font-bold truncate max-w-[200px] text-purple-400">{loggedInReseller.server_url || 'Default System'}</span>
                      </div>
                      <div className="flex justify-between py-1.5 border-b border-white/5">
                        <span className="text-white/50">Custom Download URL (MKV):</span>
                        <span className="text-white font-bold truncate max-w-[200px] text-pink-400">{loggedInReseller.download_url || 'Default System'}</span>
                      </div>
                      <div className="flex justify-between py-1.5 border-b border-white/5">
                        <span className="text-white/50">App Download Link:</span>
                        <span className="text-white font-bold truncate max-w-[200px] text-emerald-400">{loggedInReseller.app_link || 'N/A'}</span>
                      </div>
                      <div className="flex justify-between py-1.5">
                        <span className="text-white/50">Custom Logo:</span>
                        <span className="text-white font-bold truncate max-w-[200px]">{loggedInReseller.logo_url ? 'Configured' : 'Default Logo'}</span>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-black/40 border border-white/10 rounded-2xl p-5 space-y-4 text-xs">
                      <div className="space-y-3">
                        <div>
                          <label className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest block mb-1">Tagline / Slogan</label>
                          <input 
                            type="text"
                            value={tempResellerSettings.tagline}
                            onChange={(e) => setTempResellerSettings(prev => ({ ...prev, tagline: e.target.value }))}
                            placeholder="e.g. Premium Live & VOD Experience"
                            className="w-full bg-black/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 font-bold"
                          />
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest block mb-1">WhatsApp Number (digits only)</label>
                            <input 
                              type="text"
                              value={tempResellerSettings.whatsapp_number}
                              onChange={(e) => setTempResellerSettings(prev => ({ ...prev, whatsapp_number: e.target.value }))}
                              placeholder="e.g. 923161611304"
                              className="w-full bg-black/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 font-bold"
                            />
                          </div>
                          <div>
                            <label className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest block mb-1">Custom WhatsApp Group Link</label>
                            <input 
                              type="url"
                              value={tempResellerSettings.whatsapp_group_link}
                              onChange={(e) => setTempResellerSettings(prev => ({ ...prev, whatsapp_group_link: e.target.value }))}
                              placeholder="https://chat.whatsapp.com/..."
                              className="w-full bg-black/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 font-bold"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest block mb-1">Custom WhatsApp Channel Link</label>
                          <input 
                            type="url"
                            value={tempResellerSettings.whatsapp_channel_link}
                            onChange={(e) => setTempResellerSettings(prev => ({ ...prev, whatsapp_channel_link: e.target.value }))}
                            placeholder="https://whatsapp.com/channel/..."
                            className="w-full bg-black/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 font-bold"
                          />
                        </div>

                        <div>
                          <label className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest block mb-1">Custom IPTV Server URL / Host</label>
                          <input 
                            type="url"
                            value={tempResellerSettings.server_url}
                            onChange={(e) => setTempResellerSettings(prev => ({ ...prev, server_url: e.target.value }))}
                            placeholder="e.g. https://your-server-dns.com"
                            className="w-full bg-black/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 font-bold font-mono"
                          />
                          <p className="text-[8px] text-white/30 mt-0.5">Overrides standard server for streams.</p>
                        </div>

                        <div>
                          <label className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest block mb-1">Custom Video Streaming Proxy URL</label>
                          <input 
                            type="url"
                            value={tempResellerSettings.proxy_url || ''}
                            onChange={(e) => setTempResellerSettings(prev => ({ ...prev, proxy_url: e.target.value }))}
                            placeholder="https://lb3.hdsj.store:2053/?url="
                            className="w-full bg-black/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 font-bold font-mono"
                          />
                          <p className="text-[8px] text-white/30 mt-0.5">Proxy URL through which movies and series will stream. Auto-applies to all your users.</p>
                        </div>

                        <div>
                          <label className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest block mb-1">Custom Movie Download Server URL / Host</label>
                          <input 
                            type="url"
                            value={tempResellerSettings.download_url}
                            onChange={(e) => setTempResellerSettings(prev => ({ ...prev, download_url: e.target.value }))}
                            placeholder="e.g. https://your-download-server.com"
                            className="w-full bg-black/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 font-bold font-mono"
                          />
                          <p className="text-[8px] text-white/30 mt-0.5">Overrides standard server for MKV downloads.</p>
                        </div>

                        <div>
                          <label className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest block mb-1">App Download Link (APK / Web App)</label>
                          <input 
                            type="url"
                            value={tempResellerSettings.app_link}
                            onChange={(e) => setTempResellerSettings(prev => ({ ...prev, app_link: e.target.value }))}
                            placeholder="https://..."
                            className="w-full bg-black/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-emerald-500 font-bold"
                          />
                        </div>

                        <div>
                          <label className="text-[9px] font-bold text-neutral-400 uppercase tracking-widest block mb-1">Custom Brand Logo URL (PNG/SVG/WebP)</label>
                          <input 
                            type="url"
                            value={tempResellerSettings.logo_url}
                            onChange={(e) => setTempResellerSettings(prev => ({ ...prev, logo_url: e.target.value }))}
                            placeholder="https://.../logo.png"
                            className="w-full bg-black/60 border border-white/10 rounded-xl px-3 py-2 text-xs text-white focus:outline-none focus:border-cyan-500 font-bold"
                          />
                        </div>
                      </div>

                      <div className="flex items-center gap-3 pt-2">
                        <button 
                          onClick={handleSaveResellerProfile}
                          className="flex-1 py-3 bg-cyan-500 hover:bg-cyan-400 text-black font-black uppercase tracking-wider text-xs rounded-xl transition-all shadow-[0_0_20px_rgba(6,182,212,0.3)] cursor-pointer"
                        >
                          Save Changes
                        </button>
                        <button 
                          onClick={() => setIsEditingResellerProfile(false)}
                          className="px-5 py-3 bg-white/10 hover:bg-white/15 text-white font-bold uppercase tracking-wider text-xs rounded-xl transition-all border border-white/10 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Trending Location / Region Selection Modal */}
      <AnimatePresence>
        {showRegionModal && (
          <div className="fixed inset-0 z-[220] flex items-center justify-center p-3 sm:p-4 md:p-6 gpu">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                setShowRegionModal(false);
                setRegionSearchQuery('');
              }}
              className="absolute inset-0 bg-black/85 backdrop-blur-xl gpu"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 25 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 25 }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-xl bg-[#0d0e12] rounded-3xl overflow-hidden shadow-[0_0_80px_rgba(6,182,212,0.25)] border border-white/15 flex flex-col max-h-[88vh] gpu text-white"
            >
              {/* Top Header */}
              <div className="flex items-center justify-between p-4 sm:p-5 border-b border-white/10 bg-gradient-to-r from-cyan-950/40 via-zinc-900/80 to-[#0d0e12]">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-cyan-500/20 border border-cyan-500/40 flex items-center justify-center text-cyan-400 shadow-[0_0_20px_rgba(6,182,212,0.3)] shrink-0">
                    <Globe size={20} className="animate-pulse" />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-bold text-white tracking-tight flex items-center gap-2">
                      Change Trending Location
                    </h3>
                    <p className="text-[11px] text-white/50">
                      Select country to discover local top movies & web series
                    </p>
                  </div>
                </div>
                <button 
                  onClick={() => {
                    setShowRegionModal(false);
                    setRegionSearchQuery('');
                  }}
                  className="p-2 bg-white/5 hover:bg-white/15 rounded-full transition-colors border border-white/10 cursor-pointer text-white/60 hover:text-white"
                  title="Close"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Search Bar */}
              <div className="p-3.5 sm:px-5 border-b border-white/5 bg-black/40">
                <div className="relative">
                  <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-white/40" size={16} />
                  <input 
                    type="text"
                    value={regionSearchQuery}
                    onChange={(e) => setRegionSearchQuery(e.target.value)}
                    placeholder="Search country (e.g. Pakistan, India, USA, Turkey)..."
                    className="w-full bg-white/5 border border-white/10 rounded-xl pl-10 pr-10 py-2.5 text-xs sm:text-sm text-white placeholder-white/40 focus:outline-none focus:border-cyan-500/80 focus:bg-white/10 transition-all font-medium"
                    autoFocus
                  />
                  {regionSearchQuery && (
                    <button 
                      onClick={() => setRegionSearchQuery('')}
                      className="absolute right-3 top-1/2 -translate-y-1/2 p-1 text-white/40 hover:text-white transition-colors text-xs"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              </div>

              {/* Countries Grid */}
              <div className="p-3 sm:p-5 overflow-y-auto max-h-[55vh] space-y-2 no-scrollbar">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {filteredTrendingRegions.map((region) => {
                    const isSelected = selectedTrendingRegion === region.code;
                    return (
                      <button
                        key={region.code}
                        type="button"
                        onClick={() => {
                          setSelectedTrendingRegion(region.code);
                          if (typeof window !== 'undefined') {
                            localStorage.setItem('trending_region', region.code);
                          }
                          setShowRegionModal(false);
                          setRegionSearchQuery('');
                        }}
                        className={`flex items-center justify-between p-3 rounded-2xl border transition-all text-left cursor-pointer group active:scale-[0.98] ${
                          isSelected 
                            ? 'bg-cyan-500/15 border-cyan-500/60 shadow-[0_0_25px_rgba(6,182,212,0.25)] ring-1 ring-cyan-500/30' 
                            : 'bg-white/[0.03] hover:bg-white/[0.07] border-white/5 hover:border-white/15'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="shrink-0 p-1 rounded-lg bg-black/60 border border-white/10 shadow-sm flex items-center justify-center">
                            <RegionFlag code={region.code} className="w-7 h-5" />
                          </div>
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className={`text-xs sm:text-sm font-bold truncate ${isSelected ? 'text-cyan-300' : 'text-white group-hover:text-cyan-200'}`}>
                                {region.name}
                              </span>
                              <span className="text-[9px] font-mono px-1.5 py-0.2 rounded bg-white/10 text-white/60 font-bold">
                                {region.code}
                              </span>
                            </div>
                            <p className="text-[10px] sm:text-[11px] text-white/40 truncate group-hover:text-white/60 transition-colors">
                              {region.subtitle}
                            </p>
                          </div>
                        </div>

                        {isSelected ? (
                          <div className="w-6 h-6 rounded-full bg-cyan-500 text-black flex items-center justify-center shrink-0 shadow-md shadow-cyan-500/40">
                            <Check size={14} className="stroke-[3]" />
                          </div>
                        ) : (
                          <div className="w-6 h-6 rounded-full bg-white/5 border border-white/5 flex items-center justify-center shrink-0 opacity-0 group-hover:opacity-100 transition-opacity">
                            <ChevronDown size={12} className="text-white/40 -rotate-90" />
                          </div>
                        )}
                      </button>
                    );
                  })}
                </div>

                {filteredTrendingRegions.length === 0 && (
                  <div className="text-center py-12">
                    <Globe size={32} className="mx-auto text-white/20 mb-2" />
                    <p className="text-white/50 text-xs">No country found matching "{regionSearchQuery}"</p>
                  </div>
                )}
              </div>

              {/* Modal Footer */}
              <div className="p-3 sm:p-4 border-t border-white/10 bg-black/50 flex items-center justify-between text-[11px] text-white/50 px-5">
                <div className="flex items-center gap-2">
                  <span>Selected:</span>
                  <span className="inline-flex items-center gap-1.5 font-bold text-cyan-300 bg-cyan-500/10 px-2 py-0.5 rounded-full border border-cyan-500/20">
                    <RegionFlag code={currentRegionObj.code} className="w-4 h-2.5" />
                    {currentRegionObj.name}
                  </span>
                </div>
                <span className="text-[10px] text-white/40">Auto-Refreshes TMDB</span>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Official Trailer Overlay Modal */}
      <AnimatePresence>
        {trailerInfo && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.2 }}
            onClick={() => setPlayingTrailerUrl(null)}
            className="fixed inset-0 z-[300] flex items-center justify-center p-3 sm:p-6 bg-black/90 backdrop-blur-md overscroll-contain"
            role="dialog"
            aria-modal="true"
            aria-label="Official Trailer Player"
          >
            <motion.div
              initial={{ opacity: 0, scale: 0.94, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 12 }}
              transition={{ duration: 0.22, ease: 'easeOut' }}
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-4xl bg-[#070b14] border border-white/15 rounded-2xl overflow-hidden shadow-[0_25px_70px_rgba(0,0,0,0.85)]"
            >
              {/* Trailer Header */}
              <div className="flex items-center justify-between gap-3 px-4 py-3 bg-gradient-to-r from-red-950/50 via-[#0b1120] to-[#0b1120] border-b border-white/10">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-8 h-8 rounded-xl bg-red-600/20 border border-red-500/40 flex items-center justify-center shrink-0">
                    <Youtube size={16} className="text-red-500 fill-red-500/30" />
                  </div>
                  <div className="min-w-0">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-red-400 leading-none mb-0.5">
                      Official Trailer
                    </p>
                    <h3 className="text-xs sm:text-sm font-bold text-white truncate">
                      {tmdbDetails?.title ||
                        tmdbDetails?.name ||
                        selectedFreeMovie?.name ||
                        selectedFreeSeries?.name ||
                        (selectedItem && 'name' in selectedItem ? selectedItem.name : '') ||
                        'Trailer Preview'}
                    </h3>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={trailerInfo.watchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-[11px] font-semibold text-white transition-colors"
                  >
                    <ExternalLink size={13} />
                    <span>Open on YouTube</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setPlayingTrailerUrl(null)}
                    aria-label="Close trailer"
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-white/10 hover:bg-red-600 border border-white/15 hover:border-red-500 flex items-center justify-center text-white transition-colors cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                </div>
              </div>

              {/* Video Frame */}
              <div className="relative w-full aspect-video bg-black">
                <iframe
                  src={trailerInfo.embedUrl}
                  title="Official Trailer"
                  className="w-full h-full border-0"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                  referrerPolicy="strict-origin-when-cross-origin"
                  allowFullScreen
                />
              </div>

              {/* Mobile Footer Fallback Link */}
              <div className="flex sm:hidden items-center justify-between gap-2 px-4 py-2.5 bg-black/70 border-t border-white/10 text-[11px] text-white/60">
                <span>Video not playing?</span>
                <a
                  href={trailerInfo.watchUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-600/20 border border-red-500/40 text-red-300 font-semibold"
                >
                  <ExternalLink size={12} />
                  <span>Open YouTube</span>
                </a>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Floating Download APK Sticker on the right side */}
      {!playingFreeMovie && !playingFreeSeries && (
        <FloatingDownloadSticker
          onClick={() => setIsDownloadAppsModalOpen(true)}
          hasCodes={appDownloads.some(a => !!a.downloader_code && a.downloader_code.trim() !== '')}
        />
      )}

      {/* Dedicated Download Applications & Downloader Codes Modal */}
      <DownloadAppsModal
        isOpen={isDownloadAppsModalOpen}
        onClose={() => setIsDownloadAppsModalOpen(false)}
        apps={appDownloads}
        activeReseller={activeReseller}
        defaultDownloadUrl={activeReseller?.download_url || appSettings.default_download_url || currentAppLink}
        defaultServerUrl={activeReseller?.server_url || appSettings.default_server_url}
      />
    </div>
  );
}

