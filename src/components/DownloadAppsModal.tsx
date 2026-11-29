import React, { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  X,
  Download,
  Copy,
  Check,
  Smartphone,
  Flame,
  ExternalLink,
  Monitor,
  Laptop,
  ArrowLeft,
  ShieldCheck,
  Search,
  LayoutGrid,
  HelpCircle,
  Tv,
  Cast,
} from 'lucide-react';
import { AppDownloadItem } from '../types';

interface DownloadAppsModalProps {
  isOpen: boolean;
  onClose: () => void;
  apps: AppDownloadItem[];
  activeReseller?: any;
  defaultDownloadUrl?: string;
  defaultServerUrl?: string;
}

type CategoryTab =
  | 'all'
  | 'play_store'
  | 'app_store'
  | 'direct_apk'
  | 'pc_laptop'
  | 'roku'
  | 'smart_tv'
  | 'fire_tv';

const AppleIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.33c.64-.78 1.08-1.86.96-2.94-.93.04-2.06.62-2.72 1.4-.58.68-1.1 1.79-.96 2.84 1.04.08 2.09-.52 2.72-1.3z" />
  </svg>
);

const PlayStoreIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M3.609 1.814L13.792 12 3.61 22.186a1.75 1.75 0 0 1-.61-1.335V3.149c0-.517.224-.998.609-1.335zm11.243 11.244l2.707 2.707-11.21 6.395 8.503-9.102zm3.949-2.253c.93.53.93 1.86 0 2.39l-1.994 1.137-2.996-2.996 2.996-2.996 1.994 1.137zm-3.949-1.863L6.349 1.84l11.21 6.395-2.707 2.707z" />
  </svg>
);

const WindowsIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" className={className} aria-hidden="true">
    <path d="M3 5.557L10.354 4.5v7.105H3V5.557zm0 12.886l7.354 1.057v-7.012H3v5.955zm8.163 1.174L21 21v-8.512h-9.837v7.129zm0-15.234v7.222H21V3l-9.837 1.383z" />
  </svg>
);

const MONOGRAM_GRADIENTS = [
  'from-cyan-500 to-blue-600',
  'from-emerald-500 to-teal-600',
  'from-indigo-500 to-sky-600',
  'from-amber-500 to-orange-600',
  'from-rose-500 to-pink-600',
  'from-violet-500 to-purple-600',
];

const getMonogramGradient = (name: string) => {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = name.charCodeAt(i) + ((hash << 5) - hash);
  }
  return MONOGRAM_GRADIENTS[Math.abs(hash) % MONOGRAM_GRADIENTS.length];
};

const getAppInitials = (name: string) => {
  const words = (name || 'App').trim().split(/\s+/).filter(Boolean);
  if (words.length >= 2) {
    return (words[0][0] + words[1][0]).toUpperCase();
  }
  return (words[0] || 'AP').slice(0, 2).toUpperCase();
};

const getSafeExternalUrl = (raw?: string): string => {
  if (!raw) return '';
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return '';
  } catch {
    return '';
  }
};

const isAppleHostUrl = (url: string): boolean => {
  if (!url) return false;
  try {
    const host = new URL(url).hostname.toLowerCase();
    return host === 'apps.apple.com' || host === 'itunes.apple.com';
  } catch {
    return false;
  }
};

const getWindowsStoreUrl = (app: AppDownloadItem): string => {
  const explicit = getSafeExternalUrl(app.windows_store_url);
  if (explicit) return explicit;
  const legacy = getSafeExternalUrl(app.pc_store_url);
  return legacy && !isAppleHostUrl(legacy) ? legacy : '';
};

const getMacStoreUrl = (app: AppDownloadItem): string => {
  const explicit = getSafeExternalUrl(app.mac_store_url);
  if (explicit) return explicit;
  const legacy = getSafeExternalUrl(app.pc_store_url);
  return legacy && isAppleHostUrl(legacy) ? legacy : '';
};

const getWindowsDirectUrl = (app: AppDownloadItem): string => {
  const explicit = getSafeExternalUrl(app.windows_download_url);
  if (explicit) return explicit;
  if (app.app_category === 'pc_laptop') {
    const legacy = getSafeExternalUrl(app.download_url);
    if (legacy && !/\.(dmg|pkg)(\?.*)?$/i.test(legacy)) return legacy;
  }
  return '';
};

const getMacDirectUrl = (app: AppDownloadItem): string => {
  const explicit = getSafeExternalUrl(app.mac_download_url);
  if (explicit) return explicit;
  if (app.app_category === 'pc_laptop') {
    const legacy = getSafeExternalUrl(app.download_url);
    if (legacy && /\.(dmg|pkg)(\?.*)?$/i.test(legacy)) return legacy;
  }
  return '';
};

const isPcApp = (app: AppDownloadItem) =>
  app.app_category === 'pc_laptop' ||
  app.device_type === 'windows' ||
  app.device_type === 'pc' ||
  app.device_type === 'mac' ||
  Boolean(app.pc_store_url && app.pc_store_url.trim() !== '') ||
  Boolean(app.windows_store_url && app.windows_store_url.trim() !== '') ||
  Boolean(app.mac_store_url && app.mac_store_url.trim() !== '') ||
  Boolean(app.windows_download_url && app.windows_download_url.trim() !== '') ||
  Boolean(app.mac_download_url && app.mac_download_url.trim() !== '');

const isPlayStoreApp = (app: AppDownloadItem) =>
  app.app_category === 'play_store' || Boolean(app.play_store_url && app.play_store_url.trim() !== '');

const isAppStoreApp = (app: AppDownloadItem) =>
  app.app_category === 'app_store' ||
  app.device_type === 'ios' ||
  Boolean(app.app_store_url && app.app_store_url.trim() !== '');

const isRokuApp = (app: AppDownloadItem) =>
  app.app_category === 'roku' ||
  app.device_type === 'roku' ||
  Boolean(app.roku_url && app.roku_url.trim() !== '');

const isSmartTvApp = (app: AppDownloadItem) =>
  app.app_category === 'smart_tv' ||
  app.device_type === 'smart_tv' ||
  app.device_type === 'lg' ||
  app.device_type === 'samsung' ||
  Boolean(app.smart_tv_url && app.smart_tv_url.trim() !== '');

const isFireTvApp = (app: AppDownloadItem) =>
  app.app_category === 'fire_tv' ||
  app.device_type === 'fire_tv' ||
  app.device_type === 'vega' ||
  Boolean(app.fire_tv_url && app.fire_tv_url.trim() !== '');

const hasAnyOfficialStoreLink = (app: AppDownloadItem): boolean =>
  Boolean(
    (app.play_store_url && app.play_store_url.trim() !== '') ||
      (app.app_store_url && app.app_store_url.trim() !== '') ||
      (app.pc_store_url && app.pc_store_url.trim() !== '') ||
      (app.windows_store_url && app.windows_store_url.trim() !== '') ||
      (app.mac_store_url && app.mac_store_url.trim() !== '') ||
      (app.roku_url && app.roku_url.trim() !== '') ||
      (app.smart_tv_url && app.smart_tv_url.trim() !== '') ||
      (app.fire_tv_url && app.fire_tv_url.trim() !== '')
  );

// Direct APK column ONLY includes apps that have NO official store link at all
// (only direct APK link and/or downloader code).
const isDirectApkApp = (app: AppDownloadItem) => {
  if (hasAnyOfficialStoreLink(app)) return false;
  if (
    app.app_category === 'play_store' ||
    app.app_category === 'app_store' ||
    app.app_category === 'pc_laptop' ||
    app.app_category === 'roku' ||
    app.app_category === 'smart_tv' ||
    app.app_category === 'fire_tv'
  ) {
    return false;
  }
  const hasDirectApk = Boolean(app.download_url && app.download_url.trim() !== '');
  const hasCode = Boolean(app.downloader_code && app.downloader_code.trim() !== '');
  return hasDirectApk || hasCode;
};

const getPrimaryCategoryLabel = (app: AppDownloadItem) => {
  if (app.app_category === 'roku' || (app.roku_url && app.roku_url.trim() !== '')) return 'Roku TV';
  if (app.app_category === 'smart_tv' || (app.smart_tv_url && app.smart_tv_url.trim() !== '')) return 'LG & Samsung';
  if (app.app_category === 'fire_tv' || (app.fire_tv_url && app.fire_tv_url.trim() !== '')) return 'Fire TV & Vega';
  if (isPcApp(app)) return 'PC & Mac';
  if (
    app.app_category === 'app_store' ||
    (app.app_store_url && app.app_store_url.trim() !== '' && !(app.play_store_url && app.play_store_url.trim() !== ''))
  ) {
    return 'iPhone / iOS';
  }
  if (app.app_category === 'play_store' || (app.play_store_url && app.play_store_url.trim() !== '')) {
    return 'Play Store';
  }
  if (app.downloader_code && app.downloader_code.trim() !== '') {
    return `Code ${app.downloader_code.trim()}`;
  }
  return 'Direct APK';
};

const getPlatformSummaryText = (app: AppDownloadItem): string => {
  const parts: string[] = [];
  if (isPlayStoreApp(app)) parts.push('Android');
  if (isAppStoreApp(app)) parts.push('iPhone & iOS');
  if (isPcApp(app)) parts.push('Windows & Mac');
  if (isRokuApp(app)) parts.push('Roku');
  if (isSmartTvApp(app)) parts.push('LG & Samsung TV');
  if (isFireTvApp(app)) parts.push('Fire TV & Vega');
  if (parts.length === 0) return 'Android & FireStick APK';
  return parts.join(' · ');
};

export const DownloadAppsModal: React.FC<DownloadAppsModalProps> = ({
  isOpen,
  onClose,
  apps,
  activeReseller,
  defaultDownloadUrl,
}) => {
  const [selectedCategory, setSelectedCategory] = useState<CategoryTab>('all');
  const [selectedApp, setSelectedApp] = useState<(AppDownloadItem & { isResellerDirect?: boolean }) | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showInstructions, setShowInstructions] = useState<boolean>(false);
  const [failedLogos, setFailedLogos] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (!isOpen) {
      setSelectedApp(null);
      setSearchQuery('');
      setShowInstructions(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (selectedApp) {
          setSelectedApp(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, selectedApp, onClose]);

  const handleCopy = (value: string, key: string) => {
    if (!value) return;
    navigator.clipboard.writeText(value);
    setCopiedKey(key);
    setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 2400);
  };

  const brandName = activeReseller?.brand_name || 'SJ IPTV & VOD';
  const brandLogo = activeReseller?.logo_url;

  const allDisplayApps = useMemo(() => {
    const filtered = apps.filter((app) => {
      const scope = app.visibility_scope;

      if (activeReseller) {
        if (scope === 'main_only') return false;
        if (scope === 'global' || app.is_default === true) return true;

        const allowed = Array.isArray(app.allowed_reseller_ids) ? app.allowed_reseller_ids : [];
        if (allowed.includes('all')) return true;

        if (app.is_default === undefined && !scope && allowed.length === 0) return true;
        if (allowed.length === 0) return false;

        const resId = String(activeReseller.id || '').trim().toLowerCase();
        const resSubdomain = String(activeReseller.subdomain || '').trim().toLowerCase();
        const resName = String(activeReseller.brand_name || '').trim().toLowerCase();

        return allowed.some((id: string) => {
          const cleanId = String(id || '').trim().toLowerCase();
          return (
            cleanId === 'all' ||
            (resId !== '' && cleanId === resId) ||
            (resSubdomain !== '' && cleanId === resSubdomain) ||
            (resName !== '' && cleanId === resName)
          );
        });
      }

      if (scope === 'reseller_exclusive' || app.show_on_main_site === false) {
        return false;
      }
      return true;
    });

    const list: (AppDownloadItem & { isResellerDirect?: boolean })[] = [...filtered];

    if (activeReseller?.app_link && activeReseller.app_link.trim() !== '') {
      const directUrl = activeReseller.app_link.trim();
      const alreadyExists = list.some((a) => a.download_url?.trim() === directUrl);
      if (!alreadyExists) {
        list.unshift({
          id: 'reseller-custom-app',
          name: `${brandName} App`,
          logo_url: brandLogo || '',
          download_url: directUrl,
          play_store_url: '',
          app_store_url: '',
          downloader_code: '',
          version: 'Official',
          description: `Official branded application provided exclusively for ${brandName} users.`,
          app_category: 'direct_apk',
          device_type: 'android_tv',
          is_default: true,
          isResellerDirect: true,
        });
      }
    }

    if (list.length === 0 && apps.length === 0 && defaultDownloadUrl && defaultDownloadUrl.trim() !== '') {
      list.push({
        id: 'default-app-fallback',
        name: `${brandName} Official`,
        logo_url: brandLogo || '',
        download_url: defaultDownloadUrl,
        play_store_url: '',
        app_store_url: '',
        downloader_code: '',
        version: 'Latest',
        description: 'Download the official streaming application for your device.',
        app_category: 'direct_apk',
        device_type: 'android_tv',
        is_default: true,
      });
    }

    return list;
  }, [apps, activeReseller, brandName, brandLogo, defaultDownloadUrl]);

  const counts = useMemo(() => {
    return {
      all: allDisplayApps.length,
      play_store: allDisplayApps.filter(isPlayStoreApp).length,
      app_store: allDisplayApps.filter(isAppStoreApp).length,
      direct_apk: allDisplayApps.filter(isDirectApkApp).length,
      pc_laptop: allDisplayApps.filter(isPcApp).length,
      roku: allDisplayApps.filter(isRokuApp).length,
      smart_tv: allDisplayApps.filter(isSmartTvApp).length,
      fire_tv: allDisplayApps.filter(isFireTvApp).length,
    };
  }, [allDisplayApps]);

  const displayedApps = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allDisplayApps.filter((app) => {
      let matchesCat = true;
      if (selectedCategory === 'play_store') matchesCat = isPlayStoreApp(app);
      else if (selectedCategory === 'app_store') matchesCat = isAppStoreApp(app);
      else if (selectedCategory === 'direct_apk') matchesCat = isDirectApkApp(app);
      else if (selectedCategory === 'pc_laptop') matchesCat = isPcApp(app);
      else if (selectedCategory === 'roku') matchesCat = isRokuApp(app);
      else if (selectedCategory === 'smart_tv') matchesCat = isSmartTvApp(app);
      else if (selectedCategory === 'fire_tv') matchesCat = isFireTvApp(app);

      if (!matchesCat) return false;
      if (!q) return true;
      return (
        (app.name || '').toLowerCase().includes(q) ||
        (app.description || '').toLowerCase().includes(q) ||
        (app.downloader_code || '').toLowerCase().includes(q)
      );
    });
  }, [allDisplayApps, selectedCategory, searchQuery]);

  if (!isOpen) return null;

  // 8 Zero-Scroll Platform Columns:
  // Mobile/Tablet: crisp 4x2 symmetrical grid (all 8 sections visible at once, zero horizontal scrolling)
  // Desktop (lg+): sleek 8-column single row (all 8 sections in one bar)
  const tabs: {
    id: CategoryTab;
    mobileLabel: string;
    desktopLabel: string;
    count: number;
    icon: React.ReactNode;
    activeClass: string;
    inactiveIconClass: string;
  }[] = [
    {
      id: 'all',
      mobileLabel: 'All Apps',
      desktopLabel: 'All Apps',
      count: counts.all,
      icon: <LayoutGrid size={16} />,
      activeClass: 'bg-cyan-500 text-slate-950 border-cyan-400 shadow-sm',
      inactiveIconClass: 'text-cyan-400',
    },
    {
      id: 'play_store',
      mobileLabel: 'Play Store',
      desktopLabel: 'Play Store',
      count: counts.play_store,
      icon: <PlayStoreIcon className="w-[15px] h-[15px]" />,
      activeClass: 'bg-emerald-500 text-slate-950 border-emerald-400 shadow-sm',
      inactiveIconClass: 'text-emerald-400',
    },
    {
      id: 'app_store',
      mobileLabel: 'App Store',
      desktopLabel: 'App Store',
      count: counts.app_store,
      icon: <AppleIcon className="w-[17px] h-[17px]" />,
      activeClass: 'bg-sky-400 text-slate-950 border-sky-300 shadow-sm',
      inactiveIconClass: 'text-sky-300',
    },
    {
      id: 'direct_apk',
      mobileLabel: 'Direct APK',
      desktopLabel: 'Direct APK',
      count: counts.direct_apk,
      icon: <Smartphone size={16} />,
      activeClass: 'bg-amber-400 text-slate-950 border-amber-300 shadow-sm',
      inactiveIconClass: 'text-amber-400',
    },
    {
      id: 'pc_laptop',
      mobileLabel: 'PC & Mac',
      desktopLabel: 'PC & Mac',
      count: counts.pc_laptop,
      icon: <Laptop size={16} />,
      activeClass: 'bg-indigo-400 text-slate-950 border-indigo-300 shadow-sm',
      inactiveIconClass: 'text-indigo-300',
    },
    {
      id: 'roku',
      mobileLabel: 'Roku',
      desktopLabel: 'Roku',
      count: counts.roku,
      icon: <Cast size={16} />,
      activeClass: 'bg-purple-400 text-slate-950 border-purple-300 shadow-sm',
      inactiveIconClass: 'text-purple-400',
    },
    {
      id: 'smart_tv',
      mobileLabel: 'Smart TV',
      desktopLabel: 'LG & Samsung',
      count: counts.smart_tv,
      icon: <Tv size={16} />,
      activeClass: 'bg-rose-400 text-slate-950 border-rose-300 shadow-sm',
      inactiveIconClass: 'text-rose-400',
    },
    {
      id: 'fire_tv',
      mobileLabel: 'Fire TV',
      desktopLabel: 'Fire TV & Vega',
      count: counts.fire_tv,
      icon: <Flame size={16} />,
      activeClass: 'bg-orange-400 text-slate-950 border-orange-300 shadow-sm',
      inactiveIconClass: 'text-orange-400',
    },
  ];

  const renderAppIcon = (app: AppDownloadItem, sizeClass: string, textClass: string) => {
    const safeLogo = getSafeExternalUrl(app.logo_url);
    const logoKey = `${app.id || app.name}_${safeLogo}`;
    const hasValidLogo = Boolean(safeLogo) && !failedLogos[logoKey];

    if (hasValidLogo) {
      return (
        <div
          className={`${sizeClass} rounded-2xl bg-slate-900/90 border border-white/10 p-1.5 flex items-center justify-center overflow-hidden shrink-0 shadow-md`}
        >
          <img
            src={safeLogo}
            alt={app.name}
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain rounded-xl"
            onError={() => {
              setFailedLogos((prev) => ({ ...prev, [logoKey]: true }));
            }}
          />
        </div>
      );
    }

    return (
      <div
        className={`${sizeClass} rounded-2xl bg-gradient-to-br ${getMonogramGradient(
          app.name || 'App'
        )} border border-white/15 flex items-center justify-center shrink-0 shadow-md`}
      >
        <span className={`${textClass} font-extrabold text-white tracking-tight select-none`}>
          {getAppInitials(app.name)}
        </span>
      </div>
    );
  };

  const renderStoreCard = ({
    keyId,
    title,
    availableSubtitle,
    missingSubtitle,
    url,
    buttonLabel,
    icon,
    iconBgClass,
    statusTextClass,
    buttonClass,
  }: {
    keyId: string;
    title: string;
    availableSubtitle: string;
    missingSubtitle: string;
    url: string;
    buttonLabel: string;
    icon: React.ReactNode;
    iconBgClass: string;
    statusTextClass: string;
    buttonClass: string;
  }) => {
    const hasLink = url !== '';
    const isCopied = copiedKey === keyId;
    return (
      <div key={keyId} className="p-4 rounded-2xl bg-[#111726] border border-white/[0.08] space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                hasLink
                  ? iconBgClass
                  : 'bg-white/[0.04] text-slate-500 border-white/[0.06]'
              }`}
            >
              {icon}
            </div>
            <div className="min-w-0">
              <div className="text-sm font-semibold text-white">{title}</div>
              <div className="text-xs text-slate-400">
                {hasLink ? availableSubtitle : missingSubtitle}
              </div>
            </div>
          </div>

          {hasLink ? (
            <span className={`text-xs font-semibold shrink-0 ${statusTextClass}`}>Available</span>
          ) : (
            <span className="text-xs text-slate-500 shrink-0">Not listed</span>
          )}
        </div>

        {hasLink && (
          <div className="flex items-center gap-2">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className={`flex-1 min-h-[46px] px-4 rounded-xl font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer ${buttonClass}`}
            >
              {icon}
              <span>{buttonLabel}</span>
              <ExternalLink size={14} />
            </a>
            <button
              type="button"
              onClick={() => handleCopy(url, keyId)}
              className="min-h-[46px] min-w-[46px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
              title={`Copy ${title} Link`}
            >
              {isCopied ? <Check size={16} className="text-emerald-400" /> : <Copy size={16} />}
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[250] flex items-end sm:items-center justify-center sm:p-5">
        {/* Backdrop */}
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
          className="fixed inset-0 bg-black/85 backdrop-blur-md"
        />

        {/* Full-bleed Mobile Sheet / Spacious Desktop Modal */}
        <motion.div
          initial={{ opacity: 0, y: 24, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: 24, scale: 0.98 }}
          transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
          onClick={(e) => e.stopPropagation()}
          className="relative z-10 w-full h-[100dvh] sm:h-auto sm:max-h-[90vh] sm:max-w-4xl lg:max-w-5xl xl:max-w-6xl flex flex-col bg-[#0a0e17] sm:rounded-3xl border-0 sm:border sm:border-white/10 shadow-2xl overflow-hidden"
        >
          {/* Compact Top Header */}
          <header className="shrink-0 flex items-center justify-between gap-3 px-4 sm:px-6 h-14 sm:h-16 border-b border-white/[0.08] bg-[#0d1320]/95 backdrop-blur-md">
            {selectedApp ? (
              <button
                type="button"
                onClick={() => setSelectedApp(null)}
                className="min-h-[44px] -ml-2 px-2.5 flex items-center gap-2 rounded-xl text-slate-200 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer whitespace-nowrap"
              >
                <ArrowLeft size={18} />
                <span className="text-sm font-semibold">All Apps</span>
              </button>
            ) : (
              <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                {getSafeExternalUrl(brandLogo) && !failedLogos['brand_logo'] ? (
                  <img
                    src={getSafeExternalUrl(brandLogo)}
                    alt={brandName}
                    referrerPolicy="no-referrer"
                    className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl object-contain bg-white/[0.06] border border-white/10 p-1 shrink-0"
                    onError={() => setFailedLogos((prev) => ({ ...prev, brand_logo: true }))}
                  />
                ) : (
                  <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-xl bg-cyan-500/15 border border-cyan-400/25 flex items-center justify-center text-cyan-400 shrink-0">
                    <Download size={17} />
                  </div>
                )}
                <div className="min-w-0">
                  <h2 className="text-[15px] sm:text-lg font-bold text-white truncate leading-tight">
                    {brandName} Apps
                  </h2>
                  <p className="text-[11px] sm:text-xs text-slate-400 truncate">
                    Android · iPhone · PC/Mac · Roku · Smart TV · Fire TV
                  </p>
                </div>
              </div>
            )}

            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={() => setShowInstructions((prev) => !prev)}
                className={`min-h-[40px] px-2.5 sm:px-3 rounded-xl text-xs font-medium flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                  showInstructions
                    ? 'bg-cyan-500/15 text-cyan-300 border border-cyan-500/30'
                    : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                }`}
                title="Downloader Guide"
              >
                <HelpCircle size={16} />
                <span className="hidden sm:inline">Downloader Guide</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                aria-label="Close"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl text-slate-300 hover:text-white hover:bg-white/[0.08] transition-colors cursor-pointer"
              >
                <X size={20} />
              </button>
            </div>
          </header>

          {/* Optional Collapsible FireStick Guide */}
          <AnimatePresence>
            {showInstructions && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="shrink-0 overflow-hidden border-b border-white/[0.08] bg-[#101827]"
              >
                <div className="px-4 sm:px-6 py-4 text-xs text-slate-300 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="font-semibold text-white flex items-center gap-2 text-sm">
                      <Flame size={15} className="text-amber-400" />
                      <span>FireStick &amp; Android TV Downloader Guide</span>
                    </h4>
                    <button
                      type="button"
                      onClick={() => setShowInstructions(false)}
                      className="text-xs text-cyan-400 hover:text-cyan-300 cursor-pointer"
                    >
                      Hide
                    </button>
                  </div>
                  <ol className="list-decimal list-inside space-y-1 text-slate-400 leading-relaxed">
                    <li>Open the <strong className="text-slate-200">Downloader</strong> app on your FireStick or Android TV.</li>
                    <li>Enter the app&apos;s <strong className="text-slate-200">Downloader Code</strong> into the URL bar and press <strong className="text-slate-200">GO</strong>.</li>
                    <li>Wait for the APK to download, then tap <strong className="text-slate-200">Install</strong> and sign in with your credentials.</li>
                  </ol>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Body: Switch cleanly between App Grid View and App Details View */}
          <AnimatePresence mode="wait">
            {!selectedApp ? (
              <motion.div
                key="apps-grid-view"
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -12 }}
                transition={{ duration: 0.16 }}
                className="flex-1 flex flex-col min-h-0"
              >
                {/* ZERO-SCROLL 8-COLUMN PLATFORM BAR (4x2 crisp grid on mobile, 8-in-1 row on desktop) */}
                <div className="shrink-0 px-3 sm:px-6 pt-3 pb-3 border-b border-white/[0.07] bg-[#0c111d] space-y-2.5">
                  <div
                    role="tablist"
                    aria-label="Application platform categories"
                    className="grid grid-cols-4 lg:grid-cols-8 gap-1.5 sm:gap-2"
                  >
                    {tabs.map((tab) => {
                      const active = selectedCategory === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => setSelectedCategory(tab.id)}
                          className={`relative flex flex-col items-center justify-center gap-1 py-2 px-1 sm:py-2.5 sm:px-1.5 min-h-[54px] sm:min-h-[60px] rounded-2xl border transition-all duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${
                            active
                              ? tab.activeClass
                              : 'bg-[#111726] border-white/[0.07] text-slate-300 hover:bg-[#161f33] hover:text-white'
                          }`}
                        >
                          {/* Quiet tabular count at top-right */}
                          <span
                            className={`absolute top-1.5 right-1.5 sm:top-1.5 sm:right-2 text-[9px] sm:text-[10px] font-bold tabular-nums leading-none ${
                              active ? 'text-slate-950/75' : 'text-slate-400'
                            }`}
                          >
                            {tab.count}
                          </span>

                          {/* Platform Icon */}
                          <span className={active ? 'text-slate-950' : tab.inactiveIconClass}>
                            {tab.icon}
                          </span>

                          {/* Crisp single-line label */}
                          <span className="text-[10px] sm:text-[11px] font-semibold leading-none tracking-tight whitespace-nowrap truncate max-w-full px-0.5">
                            <span className="xl:hidden">{tab.mobileLabel}</span>
                            <span className="hidden xl:inline">{tab.desktopLabel}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Quick search when portal has 6+ apps */}
                  {allDisplayApps.length >= 6 && (
                    <div className="relative">
                      <Search
                        size={15}
                        className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
                      />
                      <input
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search app name or downloader code..."
                        className="w-full h-10 pl-10 pr-9 rounded-xl bg-white/[0.04] border border-white/[0.08] text-xs sm:text-sm text-white placeholder-slate-400 focus:outline-none focus:border-cyan-500/60"
                      />
                      {searchQuery && (
                        <button
                          type="button"
                          onClick={() => setSearchQuery('')}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white cursor-pointer"
                          aria-label="Clear search"
                        >
                          <X size={14} />
                        </button>
                      )}
                    </div>
                  )}
                </div>

                {/* Scrollable App Store Grid */}
                <div className="flex-1 overflow-y-auto px-3.5 sm:px-6 py-4 sm:py-5">
                  {displayedApps.length === 0 ? (
                    <div className="flex flex-col items-center justify-center text-center py-14 px-4 rounded-2xl bg-white/[0.02] border border-white/[0.06]">
                      <div className="w-12 h-12 rounded-2xl bg-white/[0.05] flex items-center justify-center text-slate-400 mb-3">
                        {selectedCategory === 'pc_laptop' ? (
                          <Laptop size={22} />
                        ) : selectedCategory === 'app_store' ? (
                          <AppleIcon className="w-5 h-5" />
                        ) : selectedCategory === 'play_store' ? (
                          <PlayStoreIcon className="w-5 h-5" />
                        ) : selectedCategory === 'roku' ? (
                          <Cast size={22} />
                        ) : selectedCategory === 'smart_tv' ? (
                          <Tv size={22} />
                        ) : selectedCategory === 'fire_tv' ? (
                          <Flame size={22} />
                        ) : (
                          <Download size={22} />
                        )}
                      </div>
                      <h3 className="text-sm sm:text-base font-semibold text-white mb-1">
                        No applications in this section
                      </h3>
                      <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
                        {searchQuery
                          ? 'Try a different keyword or switch back to All Apps.'
                          : 'No apps have been added for this device platform yet.'}
                      </p>
                      {(selectedCategory !== 'all' || searchQuery) && (
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedCategory('all');
                            setSearchQuery('');
                          }}
                          className="mt-4 min-h-[40px] px-4 rounded-xl bg-white/[0.08] hover:bg-white/[0.12] text-xs font-semibold text-white transition-colors cursor-pointer"
                        >
                          Show All Apps
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <p className="text-[11px] sm:text-xs text-slate-400 mb-3">
                        Tap any app to view store links, direct download, and Downloader code.
                      </p>

                      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                        {displayedApps.map((app, idx) => (
                          <button
                            key={app.id || idx}
                            type="button"
                            onClick={() => setSelectedApp(app)}
                            className="group flex flex-col items-center text-center p-2.5 sm:p-3.5 rounded-2xl bg-[#111726] hover:bg-[#161f33] border border-white/[0.07] hover:border-cyan-400/40 transition-all duration-150 active:scale-[0.97] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400"
                          >
                            {/* App Logo */}
                            <div className="mb-2 sm:mb-2.5 group-hover:scale-[1.04] transition-transform duration-150">
                              {renderAppIcon(app, 'w-14 h-14 sm:w-16 sm:h-16', 'text-lg sm:text-xl')}
                            </div>

                            {/* App Name */}
                            <h3 className="text-[11.5px] sm:text-[13px] font-semibold text-white leading-snug line-clamp-2 min-h-[2.1rem] sm:min-h-[2.25rem] flex items-center justify-center w-full break-words">
                              {app.name}
                            </h3>

                            {/* Quiet unboxed caption */}
                            <span className="mt-1 text-[10px] sm:text-[11px] text-slate-400 truncate max-w-full tabular-nums">
                              {getPrimaryCategoryLabel(app)}
                            </span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              </motion.div>
            ) : (
              /* Dedicated App Details Screen */
              <motion.div
                key={`app-detail-${selectedApp.id}`}
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: 16 }}
                transition={{ duration: 0.16 }}
                className="flex-1 overflow-y-auto px-4 sm:px-6 py-5 sm:py-6"
              >
                <div className="max-w-2xl mx-auto space-y-5">
                  {/* App Identity Hero */}
                  <div className="flex items-start gap-4 sm:gap-5">
                    {renderAppIcon(selectedApp, 'w-20 h-20 sm:w-24 sm:h-24', 'text-2xl sm:text-3xl')}

                    <div className="flex-1 min-w-0 pt-0.5">
                      <h3 className="text-xl sm:text-2xl font-bold text-white leading-tight break-words">
                        {selectedApp.name}
                      </h3>

                      {/* Clean unboxed metadata row */}
                      <div className="mt-1.5 flex items-center flex-wrap gap-x-2 gap-y-1 text-xs text-slate-400">
                        <span>{getPlatformSummaryText(selectedApp)}</span>
                        {selectedApp.version && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-slate-300 font-medium">{selectedApp.version}</span>
                          </>
                        )}
                      </div>

                      <p className="mt-2.5 text-xs sm:text-sm text-slate-300 leading-relaxed">
                        {selectedApp.description?.trim() ||
                          'Official streaming player with smooth live TV, movies, and series playback.'}
                      </p>
                    </div>
                  </div>

                  {/* Divider */}
                  <div className="h-px bg-white/[0.08]" />

                  {/* Download & Official Store Options */}
                  <div className="space-y-3">
                    <h4 className="text-xs font-semibold text-slate-400 tracking-wide">
                      Download &amp; Store Options
                    </h4>

                    {/* ROKU CHANNEL STORE */}
                    {(getSafeExternalUrl(selectedApp.roku_url) !== '' || selectedApp.app_category === 'roku') &&
                      renderStoreCard({
                        keyId: `roku_${selectedApp.id}`,
                        title: 'Roku Channel Store',
                        availableSubtitle: 'Official channel available for Roku TV & Streaming Sticks',
                        missingSubtitle: 'Roku store link not added yet',
                        url: getSafeExternalUrl(selectedApp.roku_url),
                        buttonLabel: 'Open on Roku Store',
                        icon: <Cast size={17} />,
                        iconBgClass: 'bg-purple-500/15 text-purple-300 border-purple-400/30',
                        statusTextClass: 'text-purple-300',
                        buttonClass: 'bg-purple-400 hover:bg-purple-300 text-slate-950',
                      })}

                    {/* SMART TV (LG & SAMSUNG) */}
                    {(getSafeExternalUrl(selectedApp.smart_tv_url) !== '' || selectedApp.app_category === 'smart_tv') &&
                      renderStoreCard({
                        keyId: `smart_tv_${selectedApp.id}`,
                        title: 'Smart TV Store (LG & Samsung)',
                        availableSubtitle: 'Official app for LG webOS & Samsung Tizen Smart TVs',
                        missingSubtitle: 'Smart TV store link not added yet',
                        url: getSafeExternalUrl(selectedApp.smart_tv_url),
                        buttonLabel: 'Open Smart TV Store',
                        icon: <Tv size={17} />,
                        iconBgClass: 'bg-rose-500/15 text-rose-300 border-rose-400/30',
                        statusTextClass: 'text-rose-300',
                        buttonClass: 'bg-rose-400 hover:bg-rose-300 text-slate-950',
                      })}

                    {/* AMAZON FIRE TV & VEGA */}
                    {(getSafeExternalUrl(selectedApp.fire_tv_url) !== '' || selectedApp.app_category === 'fire_tv') &&
                      renderStoreCard({
                        keyId: `fire_tv_${selectedApp.id}`,
                        title: 'Amazon Fire TV & Vega Appstore',
                        availableSubtitle: 'Official app available on Amazon Fire TV & Vega OS',
                        missingSubtitle: 'Amazon Appstore link not added yet',
                        url: getSafeExternalUrl(selectedApp.fire_tv_url),
                        buttonLabel: 'Open on Amazon Appstore',
                        icon: <Flame size={17} />,
                        iconBgClass: 'bg-orange-500/15 text-orange-300 border-orange-400/30',
                        statusTextClass: 'text-orange-300',
                        buttonClass: 'bg-orange-400 hover:bg-orange-300 text-slate-950',
                      })}

                    {/* PC (WINDOWS) & MAC (macOS) DEDICATED SECTION: Microsoft Store, Mac App Store, Direct .EXE & Direct .DMG */}
                    {isPcApp(selectedApp) && (() => {
                      const winStoreUrl = getWindowsStoreUrl(selectedApp);
                      const macStoreUrl = getMacStoreUrl(selectedApp);
                      const winExeUrl = getWindowsDirectUrl(selectedApp);
                      const macDmgUrl = getMacDirectUrl(selectedApp);

                      const hasAnyWin = Boolean(winStoreUrl || winExeUrl);
                      const hasAnyMac = Boolean(macStoreUrl || macDmgUrl);

                      return (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          {/* WINDOWS PC CARD */}
                          <div className="p-4 rounded-2xl bg-[#111726] border border-white/[0.08] flex flex-col justify-between gap-3.5">
                            <div className="flex items-center justify-between gap-2.5">
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                                    hasAnyWin
                                      ? 'bg-indigo-500/15 text-indigo-300 border-indigo-400/30'
                                      : 'bg-white/[0.04] text-slate-500 border-white/[0.06]'
                                  }`}
                                >
                                  <WindowsIcon className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-white">Windows PC</div>
                                  <div className="text-[11px] text-slate-400">Microsoft Store · Direct .EXE</div>
                                </div>
                              </div>
                              <span
                                className={`text-[11px] font-semibold shrink-0 ${
                                  hasAnyWin ? 'text-indigo-300' : 'text-slate-500'
                                }`}
                              >
                                {hasAnyWin ? 'Available' : 'Not added'}
                              </span>
                            </div>

                            <div className="space-y-2">
                              {/* Microsoft Store Link */}
                              {winStoreUrl ? (
                                <div className="flex items-center gap-1.5">
                                  <a
                                    href={winStoreUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-indigo-400 hover:bg-indigo-300 text-slate-950 font-bold text-xs sm:text-[13px] flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    <WindowsIcon className="w-3.5 h-3.5" />
                                    <span>Microsoft Store</span>
                                    <ExternalLink size={13} />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => handleCopy(winStoreUrl, `win_store_${selectedApp.id}`)}
                                    className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                                    title="Copy Microsoft Store Link"
                                  >
                                    {copiedKey === `win_store_${selectedApp.id}` ? (
                                      <Check size={15} className="text-emerald-400" />
                                    ) : (
                                      <Copy size={15} />
                                    )}
                                  </button>
                                </div>
                              ) : (
                                <div className="min-h-[40px] px-3 rounded-xl bg-white/[0.025] border border-white/[0.05] flex items-center justify-between text-xs text-slate-500">
                                  <span>Microsoft Store</span>
                                  <span>Not listed</span>
                                </div>
                              )}

                              {/* Direct .EXE Download Link */}
                              {winExeUrl ? (
                                <div className="flex items-center gap-1.5">
                                  <a
                                    href={winExeUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs sm:text-[13px] flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    <Download size={15} />
                                    <span>Direct Download (.EXE)</span>
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => handleCopy(winExeUrl, `win_exe_${selectedApp.id}`)}
                                    className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                                    title="Copy Windows .EXE Link"
                                  >
                                    {copiedKey === `win_exe_${selectedApp.id}` ? (
                                      <Check size={15} className="text-emerald-400" />
                                    ) : (
                                      <Copy size={15} />
                                    )}
                                  </button>
                                </div>
                              ) : (
                                <div className="min-h-[40px] px-3 rounded-xl bg-white/[0.025] border border-white/[0.05] flex items-center justify-between text-xs text-slate-500">
                                  <span>Direct Installer (.EXE)</span>
                                  <span>Unavailable</span>
                                </div>
                              )}
                            </div>
                          </div>

                          {/* APPLE MAC / MACBOOK CARD */}
                          <div className="p-4 rounded-2xl bg-[#111726] border border-white/[0.08] flex flex-col justify-between gap-3.5">
                            <div className="flex items-center justify-between gap-2.5">
                              <div className="flex items-center gap-3 min-w-0">
                                <div
                                  className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border ${
                                    hasAnyMac
                                      ? 'bg-sky-500/15 text-sky-300 border-sky-400/30'
                                      : 'bg-white/[0.04] text-slate-500 border-white/[0.06]'
                                  }`}
                                >
                                  <AppleIcon className="w-4 h-4" />
                                </div>
                                <div className="min-w-0">
                                  <div className="text-sm font-semibold text-white">Apple Mac (macOS)</div>
                                  <div className="text-[11px] text-slate-400">Mac App Store · Direct .DMG</div>
                                </div>
                              </div>
                              <span
                                className={`text-[11px] font-semibold shrink-0 ${
                                  hasAnyMac ? 'text-sky-300' : 'text-slate-500'
                                }`}
                              >
                                {hasAnyMac ? 'Available' : 'Not added'}
                              </span>
                            </div>

                            <div className="space-y-2">
                              {/* Mac App Store Link */}
                              {macStoreUrl ? (
                                <div className="flex items-center gap-1.5">
                                  <a
                                    href={macStoreUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-sky-400 hover:bg-sky-300 text-slate-950 font-bold text-xs sm:text-[13px] flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    <AppleIcon className="w-4 h-4" />
                                    <span>Mac App Store</span>
                                    <ExternalLink size={13} />
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => handleCopy(macStoreUrl, `mac_store_${selectedApp.id}`)}
                                    className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                                    title="Copy Mac App Store Link"
                                  >
                                    {copiedKey === `mac_store_${selectedApp.id}` ? (
                                      <Check size={15} className="text-emerald-400" />
                                    ) : (
                                      <Copy size={15} />
                                    )}
                                  </button>
                                </div>
                              ) : (
                                <div className="min-h-[40px] px-3 rounded-xl bg-white/[0.025] border border-white/[0.05] flex items-center justify-between text-xs text-slate-500">
                                  <span>Mac App Store</span>
                                  <span>Not listed</span>
                                </div>
                              )}

                              {/* Direct .DMG Download Link */}
                              {macDmgUrl ? (
                                <div className="flex items-center gap-1.5">
                                  <a
                                    href={macDmgUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="flex-1 min-h-[44px] px-3.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-xs sm:text-[13px] flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap"
                                  >
                                    <Download size={15} />
                                    <span>Direct Download (.DMG)</span>
                                  </a>
                                  <button
                                    type="button"
                                    onClick={() => handleCopy(macDmgUrl, `mac_dmg_${selectedApp.id}`)}
                                    className="min-h-[44px] min-w-[44px] px-2.5 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                                    title="Copy Mac .DMG Link"
                                  >
                                    {copiedKey === `mac_dmg_${selectedApp.id}` ? (
                                      <Check size={15} className="text-emerald-400" />
                                    ) : (
                                      <Copy size={15} />
                                    )}
                                  </button>
                                </div>
                              ) : (
                                <div className="min-h-[40px] px-3 rounded-xl bg-white/[0.025] border border-white/[0.05] flex items-center justify-between text-xs text-slate-500">
                                  <span>Direct Installer (.DMG)</span>
                                  <span>Unavailable</span>
                                </div>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })()}

                    {/* APPLE APP STORE (iPhone / iPad / Apple TV) */}
                    {(getSafeExternalUrl(selectedApp.app_store_url) !== '' || selectedApp.app_category === 'app_store') &&
                      renderStoreCard({
                        keyId: `ios_${selectedApp.id}`,
                        title: 'Apple App Store (iPhone & iPad)',
                        availableSubtitle: 'Official iOS app available on Apple App Store',
                        missingSubtitle: 'Not listed on Apple App Store',
                        url: getSafeExternalUrl(selectedApp.app_store_url),
                        buttonLabel: 'Open on App Store',
                        icon: <AppleIcon className="w-4 h-4" />,
                        iconBgClass: 'bg-sky-500/15 text-sky-300 border-sky-400/30',
                        statusTextClass: 'text-sky-300',
                        buttonClass: 'bg-sky-400 hover:bg-sky-300 text-slate-950',
                      })}

                    {/* GOOGLE PLAY STORE */}
                    {(getSafeExternalUrl(selectedApp.play_store_url) !== '' ||
                      !['roku', 'smart_tv', 'pc_laptop', 'app_store'].includes(selectedApp.app_category || '')) &&
                      renderStoreCard({
                        keyId: `play_${selectedApp.id}`,
                        title: 'Google Play Store',
                        availableSubtitle: 'Official Android app available on Play Store',
                        missingSubtitle: 'Not available on Google Play Store',
                        url: getSafeExternalUrl(selectedApp.play_store_url),
                        buttonLabel: 'Open on Play Store',
                        icon: <PlayStoreIcon className="w-4 h-4" />,
                        iconBgClass: 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30',
                        statusTextClass: 'text-emerald-400',
                        buttonClass: 'bg-emerald-500 hover:bg-emerald-400 text-slate-950',
                      })}

                    {/* DIRECT DOWNLOAD OPTION (Android APK — hidden for pure PC/Mac apps since Windows .EXE & Mac .DMG are shown above) */}
                    {(() => {
                      const directUrl = getSafeExternalUrl(selectedApp.download_url);
                      const hasDirect = directUrl !== '';
                      if (selectedApp.app_category === 'pc_laptop') return null;
                      const isNonDirectStore =
                        !hasDirect &&
                        ['roku', 'smart_tv', 'app_store'].includes(selectedApp.app_category || '');
                      if (isNonDirectStore) return null;

                      const isCopied = copiedKey === `direct_${selectedApp.id}`;
                      return (
                        <div className="p-4 rounded-2xl bg-[#111726] border border-white/[0.08] space-y-3">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                  hasDirect
                                    ? 'bg-cyan-500/15 text-cyan-400 border border-cyan-500/25'
                                    : 'bg-white/[0.04] text-slate-500 border border-white/[0.06]'
                                }`}
                              >
                                <Download size={18} />
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-white">Direct APK Download</div>
                                <div className="text-xs text-slate-400">
                                  {hasDirect
                                    ? 'Direct APK file for Android Phone, Tablet & TV'
                                    : 'Direct download link not added for this app'}
                                </div>
                              </div>
                            </div>

                            {hasDirect ? (
                              <span className="text-xs font-semibold text-cyan-400 shrink-0">Ready</span>
                            ) : (
                              <span className="text-xs text-slate-500 shrink-0">Unavailable</span>
                            )}
                          </div>

                          {hasDirect && (
                            <div className="flex items-center gap-2">
                              <a
                                href={directUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="flex-1 min-h-[48px] px-4 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-bold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer shadow-sm"
                              >
                                <Download size={17} />
                                <span>Direct Download APK</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => handleCopy(directUrl, `direct_${selectedApp.id}`)}
                                className="min-h-[48px] min-w-[48px] px-3 rounded-xl bg-white/[0.06] hover:bg-white/[0.1] border border-white/[0.08] text-slate-200 flex items-center justify-center transition-colors cursor-pointer"
                                title="Copy Direct Download Link"
                              >
                                {isCopied ? (
                                  <Check size={16} className="text-emerald-400" />
                                ) : (
                                  <Copy size={16} />
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* FIRESTICK / TV DOWNLOADER CODE OPTION */}
                    {(() => {
                      const code = (selectedApp.downloader_code || '').trim();
                      const hasCode = code !== '';
                      const hideWhenEmpty =
                        !hasCode &&
                        ['roku', 'smart_tv', 'pc_laptop', 'app_store'].includes(selectedApp.app_category || '');
                      if (hideWhenEmpty) return null;

                      const isCopied = copiedKey === `code_${selectedApp.id}`;
                      return (
                        <div className="p-4 rounded-2xl bg-[#111726] border border-white/[0.08] space-y-3">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              <div
                                className={`w-10 h-10 rounded-xl flex items-center justify-center shrink-0 ${
                                  hasCode
                                    ? 'bg-amber-500/15 text-amber-400 border border-amber-500/25'
                                    : 'bg-white/[0.04] text-slate-500 border border-white/[0.06]'
                                }`}
                              >
                                <Flame size={18} />
                              </div>
                              <div className="min-w-0">
                                <div className="text-sm font-semibold text-white">
                                  Downloader Code (FireStick &amp; TV)
                                </div>
                                <div className="text-xs text-slate-400">
                                  {hasCode
                                    ? 'Enter this code inside the Downloader app'
                                    : 'No Downloader code assigned for this app'}
                                </div>
                              </div>
                            </div>

                            {!hasCode && (
                              <span className="text-xs text-slate-500 shrink-0">None</span>
                            )}
                          </div>

                          {hasCode && (
                            <div className="flex items-center justify-between gap-3 p-3.5 rounded-xl bg-amber-500/[0.08] border border-amber-500/25">
                              <div className="min-w-0">
                                <div className="text-[11px] font-medium text-amber-300/80">
                                  Short Code
                                </div>
                                <div className="font-mono tabular-nums text-xl sm:text-2xl font-bold text-white tracking-[0.18em] truncate">
                                  {code}
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => handleCopy(code, `code_${selectedApp.id}`)}
                                className={`min-h-[44px] px-4 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-colors shrink-0 cursor-pointer ${
                                  isCopied
                                    ? 'bg-emerald-500 text-slate-950'
                                    : 'bg-amber-400 hover:bg-amber-300 text-slate-950'
                                }`}
                              >
                                {isCopied ? (
                                  <>
                                    <Check size={15} />
                                    <span>Copied</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy size={15} />
                                    <span>Copy Code</span>
                                  </>
                                )}
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>

                  {/* Quick bottom button to return to grid */}
                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={() => setSelectedApp(null)}
                      className="w-full min-h-[46px] rounded-xl bg-white/[0.05] hover:bg-white/[0.09] border border-white/[0.08] text-slate-200 text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <ArrowLeft size={16} />
                      <span>Back to Applications Grid</span>
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Clean Quiet Footer */}
          <footer className="shrink-0 px-4 sm:px-6 py-2.5 sm:py-3 bg-[#080b12] border-t border-white/[0.06] flex items-center justify-between gap-3 text-[11px] text-slate-400">
            <div className="flex items-center gap-1.5 min-w-0">
              <ShieldCheck size={14} className="text-emerald-400 shrink-0" />
              <span className="truncate">Verified Official Links</span>
            </div>
            <span className="shrink-0 truncate max-w-[160px]">{brandName}</span>
          </footer>
        </motion.div>
      </div>
    </AnimatePresence>
  );
};

export default DownloadAppsModal;
