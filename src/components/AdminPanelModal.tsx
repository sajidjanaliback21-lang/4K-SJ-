import React, { useState, useMemo, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  X, Settings, Film, Tv, Radio, Users, MessageSquare, Plus, Trash2, Edit2, 
  Save, RefreshCw, Upload, Check, Copy, ExternalLink, Shield, Sparkles, Key, 
  Layers, Globe, CheckCircle2, AlertCircle, Search, Eye, Download, Smartphone, Flame, Loader2,
  BarChart3, Activity, TrendingUp, Calendar, Clock, ArrowUpRight, UserCheck, History, Play, Filter,
  CheckCircle, ChevronDown, ChevronUp, Zap, Database, Clapperboard, Laptop, Monitor, Lock
} from 'lucide-react';
import { doc, setDoc, addDoc, updateDoc, deleteDoc, collection } from 'firebase/firestore';
import { db } from '../firebase';
import { fetchTmdbDetailsById } from '../lib/tmdb';
import { xtreamApi } from '../lib/api';

interface AdminPanelModalProps {
  isOpen: boolean;
  onClose: () => void;
  appSettings: any;
  setAppSettings: (settings: any) => void;
  freeMovies: any[];
  freeSeries: any[];
  liveEvents: any[];
  resellers: any[];
  mediaRequests?: any[];
  appDownloads?: any[];
  userActivities?: any[];
  mediaStats?: any[];
  playbackLogs?: any[];
  resellerVisits?: any[];
}

export const AdminPanelModal: React.FC<AdminPanelModalProps> = ({
  isOpen,
  onClose,
  appSettings,
  setAppSettings,
  freeMovies,
  freeSeries,
  liveEvents,
  resellers,
  mediaRequests = [],
  appDownloads = [],
  userActivities = [],
  mediaStats = [],
  playbackLogs = [],
  resellerVisits = [],
}) => {
  const [activeTab, setActiveTab] = useState<'app' | 'analytics' | 'free_movies' | 'free_series' | 'live_events' | 'resellers' | 'requests' | 'apps'>('app');
  
  // Analytics State
  const [analyticsSubTab, setAnalyticsSubTab] = useState<'most_watched' | 'resellers_traffic' | 'live_logs' | 'users'>('most_watched');
  const [analyticsCategoryFilter, setAnalyticsCategoryFilter] = useState<'all' | 'movie' | 'series' | 'live_event'>('all');
  const [analyticsSearchQuery, setAnalyticsSearchQuery] = useState('');
  const [expandedUsersId, setExpandedUsersId] = useState<string | null>(null);
  const [selectedMediaViewers, setSelectedMediaViewers] = useState<{ title: string; category: string; views: number; users: string[] } | null>(null);

  // Helper to calculate total views, viewers count, and viewers list for any movie, series, or live event
  const getMediaViewsInfo = (item: any, category: 'movie' | 'series' | 'live_event') => {
    const directId = item.id ? String(item.id).toLowerCase() : '';
    const tmdbId = item.tmdb_id ? String(item.tmdb_id).toLowerCase() : '';
    const rawName = (item.name || item.title || '').trim().toLowerCase();

    let totalPlays = 0;
    const userSet = new Set<string>();
    let lastPlayedTime: string | null = null;

    mediaStats.forEach((st: any) => {
      if (st.category !== category) return;
      const sItemId = String(st.itemId || '').toLowerCase();
      const sItemName = String(st.itemName || '').trim().toLowerCase();

      const isMatch =
        (directId && (sItemId === directId || sItemId === `${category}_${directId}`)) ||
        (tmdbId && (sItemId === tmdbId || sItemId === `${category}_${tmdbId}`)) ||
        (rawName && (sItemName === rawName || sItemName.startsWith(rawName) || rawName.startsWith(sItemName)));

      if (isMatch) {
        totalPlays += (Number(st.totalPlays) || 0);
        if (st.users && typeof st.users === 'object') {
          Object.keys(st.users).forEach((u) => {
            if (u && u !== 'null' && u !== 'undefined' && u !== 'anonymous') userSet.add(u);
          });
        }
        if (st.lastPlayed) {
          if (!lastPlayedTime || new Date(st.lastPlayed) > new Date(lastPlayedTime)) {
            lastPlayedTime = st.lastPlayed;
          }
        }
      }
    });

    const directCount = Number(item.views || item.watch_count || 0);
    if (directCount > totalPlays) {
      totalPlays = directCount;
    }

    const usersList = Array.from(userSet);

    return {
      views: totalPlays,
      usersCount: usersList.length,
      usersList,
      lastPlayed: lastPlayedTime
    };
  };
  
  // App Settings state
  const [currentAppSettings, setCurrentAppSettings] = useState({ ...appSettings });
  const [isSavingSettings, setIsSavingSettings] = useState(false);
  const [saveSuccessMsg, setSaveSuccessMsg] = useState<string | null>(null);

  // Movie Form State
  const [editingMovieId, setEditingMovieId] = useState<string | null>(null);
  const [movieForm, setMovieForm] = useState({
    tmdb_id: '',
    name: '',
    poster_url: '',
    play_url: '',
    download_url: '',
    is_embed: false,
    is_webpage: false,
    sandbox_disabled: false,
    iframe_cropping: false,
    show_live_viewer_count: false,
    password: '',
    available_for_resellers: true,
    expires_at: '',
    duration_days: 'none', // 'none', '1', '2', '3', '4', '7', '14', '30', 'custom'
    release_at: '',
    release_duration_hours: 'none', // 'none', '0.5', '1', '2', '3', '5', '6', '12', '24', '48', '72', '168', 'custom'
    featured_on_home: false
  });
  const [isFetchingMovieTmdb, setIsFetchingMovieTmdb] = useState(false);
  const [movieSearchQuery, setMovieSearchQuery] = useState('');

  // Series Form State
  const [editingSeriesId, setEditingSeriesId] = useState<string | null>(null);
  const [seriesForm, setSeriesForm] = useState({
    tmdb_id: '',
    name: '',
    poster_url: '',
    play_url: '',
    download_url: '',
    playlist_url: '',
    is_embed: false,
    is_webpage: false,
    sandbox_disabled: false,
    iframe_cropping: false,
    show_live_viewer_count: false,
    password: '',
    available_for_resellers: true,
    expires_at: '',
    duration_days: 'none',
    release_at: '',
    release_duration_hours: 'none',
    featured_on_home: false,
    episodes: [] as Array<{ id: string; season: string; episode_num: string; title: string; play_url: string; download_url?: string }>
  });
  const [isFetchingSeriesTmdb, setIsFetchingSeriesTmdb] = useState(false);
  const [manualEpisode, setManualEpisode] = useState({ season: '1', episode_num: '1', title: '', play_url: '', download_url: '' });
  const [seriesSearchQuery, setSeriesSearchQuery] = useState('');

  // Live Event Form State
  const [editingLiveEventId, setEditingLiveEventId] = useState<string | null>(null);
  const [liveEventForm, setLiveEventForm] = useState<{
    name: string;
    poster_url: string;
    available_for_resellers: boolean;
    featured_on_home?: boolean;
    channels: Array<{ 
      name: string; 
      play_url: string; 
      is_embed?: boolean; 
      is_mpd?: boolean; 
      is_webpage?: boolean; 
      sandbox_disabled?: boolean; 
      iframe_cropping?: boolean; 
      show_live_viewer_count?: boolean; 
      drm_license_url?: string;
    }>;
  }>({
    name: '',
    poster_url: '',
    available_for_resellers: true,
    featured_on_home: false,
    channels: [{ name: 'Urdu', play_url: '', is_embed: false, is_mpd: false, is_webpage: false, sandbox_disabled: false, iframe_cropping: false, show_live_viewer_count: false, drm_license_url: '' }]
  });

  // Reseller Form State
  const [editingResellerId, setEditingResellerId] = useState<string | null>(null);
  const [resellerForm, setResellerForm] = useState({
    subdomain: '',
    brand_name: '',
    tagline: '',
    whatsapp_number: '',
    whatsapp_group_link: '',
    whatsapp_channel_link: '',
    logo_url: '',
    server_url: '',
    download_url: '',
    proxy_url: '',
    app_link: '',
    password: '',
    license_type: '1 Year'
  });

  // App Downloads Form State
  type AdminAppCategory = 'direct_apk' | 'play_store' | 'app_store' | 'pc_laptop' | 'roku' | 'smart_tv' | 'fire_tv';
  type StoreFieldKey =
    | 'universal'
    | 'play_store_url'
    | 'app_store_url'
    | 'windows_store_url'
    | 'mac_store_url'
    | 'roku_url'
    | 'smart_tv_url'
    | 'fire_tv_url';

  const [editingAppId, setEditingAppId] = useState<string | null>(null);
  const [appForm, setAppForm] = useState({
    name: '',
    logo_url: '',
    download_url: '',
    play_store_url: '',
    app_store_url: '',
    pc_store_url: '',
    windows_store_url: '',
    mac_store_url: '',
    windows_download_url: '',
    mac_download_url: '',
    roku_url: '',
    smart_tv_url: '',
    fire_tv_url: '',
    downloader_code: '',
    version: '',
    description: '',
    app_category: 'direct_apk' as AdminAppCategory,
    device_type: 'android_tv',
    is_default: true,
    visibility_scope: 'global' as 'global' | 'main_only' | 'main_and_selected' | 'reseller_exclusive',
    allowed_reseller_ids: [] as string[]
  });
  const [isSavingApp, setIsSavingApp] = useState(false);
  const [appSaveMsg, setAppSaveMsg] = useState<string | null>(null);
  const [appFormError, setAppFormError] = useState<string | null>(null);
  const [appFilterPortal, setAppFilterPortal] = useState<string>('all'); // 'all' | 'main' | resellerId
  const [appFilterCategory, setAppFilterCategory] = useState<'all' | AdminAppCategory>('all');
  const [confirmDeleteAppId, setConfirmDeleteAppId] = useState<string | null>(null);

  // Universal Store Metadata Auto-Fetch State (Play Store, App/Mac Store, Microsoft Store, Roku, Smart TV, Fire TV)
  const [quickStoreUrl, setQuickStoreUrl] = useState('');
  const [fetchingStoreMeta, setFetchingStoreMeta] = useState<StoreFieldKey | null>(null);
  const [storeFetchStatus, setStoreFetchStatus] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const lastFetchedUrlRef = useRef<string>('');

  const isSupportedStoreUrl = (rawUrl: string): boolean => {
    const u = rawUrl.trim();
    if (!u || u.length < 15) return false;
    try {
      const parsed = new URL(u);
      const h = parsed.hostname.toLowerCase();
      if (h === 'play.google.com') return /id=[a-zA-Z0-9._-]+/i.test(parsed.search);
      if (h === 'apps.apple.com' || h === 'itunes.apple.com') return /id\d{5,15}/i.test(parsed.pathname + parsed.search);
      if (h === 'apps.microsoft.com' || h === 'www.microsoft.com' || h === 'microsoft.com') {
        return /\/(?:detail|productId|p\/[^/]+)\/[A-Z0-9]{10,16}|\/(?:9[A-Z0-9]{11}|XP[A-Z0-9]{10,14})/i.test(parsed.pathname + parsed.search);
      }
      if (h === 'channelstore.roku.com') return /\/details\/[a-zA-Z0-9_-]+/i.test(parsed.pathname);
      if (h === 'us.lgappstv.com' || h === 'lgappstv.com' || /^[a-z]{2}\.lgappstv\.com$/.test(h) || h === 'www.lg.com' || h === 'lg.com') {
        return parsed.pathname.length > 4 || parsed.search.includes('appId=');
      }
      if (h === 'galaxystore.samsung.com' || h === 'apps.samsung.com' || h === 'www.samsung.com' || h === 'samsung.com') {
        return parsed.pathname.length > 4;
      }
      if (/^(www\.)?amazon\.(com|co\.uk|de|ca|in|fr|es|it|ae|sa|com\.au|co\.jp)$/.test(h)) {
        return /\/(?:dp|gp\/product|gp\/aw\/d)\/[A-Z0-9]{10}/i.test(parsed.pathname);
      }
      return false;
    } catch {
      return false;
    }
  };

  const handleFetchStoreMetadata = async (
    rawUrl: string,
    sourceKey: StoreFieldKey,
    forceOverwrite = false
  ) => {
    const url = rawUrl.trim();
    if (!url) return;
    if (!forceOverwrite && lastFetchedUrlRef.current === url) return;

    setFetchingStoreMeta(sourceKey);
    setStoreFetchStatus(null);
    lastFetchedUrlRef.current = url;

    try {
      const res = await fetch(`/api/fetch-store-metadata?url=${encodeURIComponent(url)}`);
      const data = await res.json();
      if (!res.ok) {
        setStoreFetchStatus({
          type: 'error',
          message: data?.error || 'Could not fetch details from store link.'
        });
        return;
      }

      // If admin explicitly pasted into Windows Store or Mac Store field, keep category as pc_laptop
      const isPcSpecificSource = sourceKey === 'windows_store_url' || sourceKey === 'mac_store_url';
      const detectedStore: AdminAppCategory = isPcSpecificSource
        ? 'pc_laptop'
        : ((data.store || 'play_store') as AdminAppCategory);

      const targetField = isPcSpecificSource
        ? sourceKey
        : (data.targetField as
            | 'play_store_url'
            | 'app_store_url'
            | 'windows_store_url'
            | 'mac_store_url'
            | 'roku_url'
            | 'smart_tv_url'
            | 'fire_tv_url'
            | undefined);

      setAppForm((prev) => {
        const nextCategory: AdminAppCategory =
          sourceKey === 'universal' ||
          isPcSpecificSource ||
          (prev.app_category === 'direct_apk' && !prev.download_url.trim())
            ? detectedStore
            : prev.app_category;

        const derivedDevice =
          nextCategory === 'pc_laptop'
            ? 'windows'
            : nextCategory === 'app_store'
            ? 'ios'
            : nextCategory === 'roku'
            ? 'roku'
            : nextCategory === 'smart_tv'
            ? 'smart_tv'
            : nextCategory === 'fire_tv'
            ? 'fire_tv'
            : nextCategory === 'play_store'
            ? 'mobile'
            : prev.device_type;

        return {
          ...prev,
          ...(targetField && (!prev[targetField]?.trim() || sourceKey === 'universal') ? { [targetField]: url } : {}),
          name: forceOverwrite || !prev.name.trim() ? data.name || prev.name : prev.name,
          logo_url: forceOverwrite || !prev.logo_url.trim() ? data.logo_url || prev.logo_url : prev.logo_url,
          description:
            forceOverwrite || !prev.description.trim()
              ? data.description || prev.description
              : prev.description,
          version: forceOverwrite || !prev.version.trim() ? data.version || prev.version : prev.version,
          app_category: nextCategory,
          device_type: derivedDevice,
        };
      });

      setStoreFetchStatus({
        type: 'success',
        message: `Auto-fetched logo & details from ${
          sourceKey === 'mac_store_url' ? 'Mac App Store' : data.storeLabel || 'Official Store'
        }!`
      });
    } catch {
      setStoreFetchStatus({
        type: 'error',
        message: 'Network error while fetching store details.'
      });
    } finally {
      setFetchingStoreMeta(null);
    }
  };

  // Auto-trigger metadata fetch when a valid official store link is pasted into ANY store field
  useEffect(() => {
    if (!isOpen || activeTab !== 'apps') return;
    const candidates: { url: string; key: StoreFieldKey }[] = [
      { url: quickStoreUrl.trim(), key: 'universal' },
      { url: appForm.play_store_url.trim(), key: 'play_store_url' },
      { url: appForm.app_store_url.trim(), key: 'app_store_url' },
      { url: appForm.windows_store_url.trim(), key: 'windows_store_url' },
      { url: appForm.mac_store_url.trim(), key: 'mac_store_url' },
      { url: appForm.roku_url.trim(), key: 'roku_url' },
      { url: appForm.smart_tv_url.trim(), key: 'smart_tv_url' },
      { url: appForm.fire_tv_url.trim(), key: 'fire_tv_url' },
    ];
    const match = candidates.find((c) => c.url && c.url !== lastFetchedUrlRef.current && isSupportedStoreUrl(c.url));
    if (!match) return;

    const timer = setTimeout(() => {
      handleFetchStoreMetadata(match.url, match.key, match.key === 'universal');
    }, 450);
    return () => clearTimeout(timer);
  }, [
    quickStoreUrl,
    appForm.play_store_url,
    appForm.app_store_url,
    appForm.windows_store_url,
    appForm.mac_store_url,
    appForm.roku_url,
    appForm.smart_tv_url,
    appForm.fire_tv_url,
    isOpen,
    activeTab
  ]);

  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  if (!isOpen) return null;

  const handleCopy = (text: string, key: string) => {
    navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 2000);
  };

  // Save Global Settings
  const handleSaveGlobalSettings = async () => {
    setIsSavingSettings(true);
    try {
      const docRef = doc(db, 'settings', 'app');
      await setDoc(docRef, { ...currentAppSettings, updatedAt: new Date().toISOString() });
      setAppSettings(currentAppSettings);
      setSaveSuccessMsg('App settings successfully updated globally!');
      setTimeout(() => setSaveSuccessMsg(null), 3000);
    } catch (err: any) {
      console.error('Settings update error:', err);
      alert('Failed to update settings: ' + err.message);
    } finally {
      setIsSavingSettings(false);
    }
  };

  // TMDB fetch for movie
  const handleFetchMovieTmdb = async () => {
    if (!movieForm.tmdb_id?.trim()) {
      alert('Please enter a TMDB ID first');
      return;
    }
    setIsFetchingMovieTmdb(true);
    try {
      const details = await fetchTmdbDetailsById(movieForm.tmdb_id.trim(), false);
      if (details) {
        setMovieForm(prev => ({
          ...prev,
          name: details.name || prev.name,
          poster_url: details.poster_url || prev.poster_url
        }));
      } else {
        alert('No details found on TMDB for this ID.');
      }
    } catch (e) {
      alert('Error fetching from TMDB.');
    } finally {
      setIsFetchingMovieTmdb(false);
    }
  };

  // TMDB fetch for series
  const handleFetchSeriesTmdb = async () => {
    if (!seriesForm.tmdb_id?.trim()) {
      alert('Please enter a TMDB ID first');
      return;
    }
    setIsFetchingSeriesTmdb(true);
    try {
      const details = await fetchTmdbDetailsById(seriesForm.tmdb_id.trim(), true);
      if (details) {
        setSeriesForm(prev => ({
          ...prev,
          name: details.name || prev.name,
          poster_url: details.poster_url || prev.poster_url
        }));
      } else {
        alert('No details found on TMDB for this ID.');
      }
    } catch (e) {
      alert('Error fetching from TMDB.');
    } finally {
      setIsFetchingSeriesTmdb(false);
    }
  };

  // Convert ISO timestamp to local YYYY-MM-DDTHH:mm string for <input type="datetime-local">
  const toLocalDateTimeInput = (isoOrLocal?: string): string => {
    if (!isoOrLocal) return '';
    try {
      const d = new Date(isoOrLocal);
      if (isNaN(d.getTime())) return '';
      const pad = (n: number) => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
    } catch {
      return '';
    }
  };

  // Add / Edit Movie
  const handleSaveMovie = async () => {
    const hasUpcomingTimer =
      (movieForm.release_duration_hours && movieForm.release_duration_hours !== 'none') ||
      Boolean(movieForm.release_at);

    if (!movieForm.name || !movieForm.poster_url || (!movieForm.play_url && !hasUpcomingTimer)) {
      alert('Please fill Name, Poster URL, and Play URL (Play URL can be left empty if an Upcoming Timer is set).');
      return;
    }
    try {
      let finalExpiresAt = movieForm.expires_at || '';
      
      // Calculate expires_at if duration_days preset was selected
      if (movieForm.duration_days && movieForm.duration_days !== 'none' && movieForm.duration_days !== 'custom') {
        const days = parseFloat(movieForm.duration_days);
        if (!isNaN(days) && days > 0) {
          finalExpiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
        }
      } else if (movieForm.duration_days === 'none') {
        finalExpiresAt = '';
      }

      let finalReleaseAt = movieForm.release_at || '';
      if (movieForm.release_duration_hours && movieForm.release_duration_hours !== 'none' && movieForm.release_duration_hours !== 'custom') {
        const hrs = parseFloat(movieForm.release_duration_hours);
        if (!isNaN(hrs) && hrs > 0) {
          finalReleaseAt = new Date(Date.now() + hrs * 60 * 60 * 1000).toISOString();
        }
      } else if (movieForm.release_duration_hours === 'none') {
        finalReleaseAt = '';
      }

      const moviePayload = {
        ...movieForm,
        expires_at: finalExpiresAt,
        release_at: finalReleaseAt,
        featured_on_home: !!movieForm.featured_on_home
      };

      if (editingMovieId) {
        await updateDoc(doc(db, 'free_movies', editingMovieId), {
          ...moviePayload,
          updatedAt: new Date().toISOString()
        });
        setEditingMovieId(null);
      } else {
        await addDoc(collection(db, 'free_movies'), {
          ...moviePayload,
          createdAt: new Date().toISOString()
        });
      }
      setMovieForm({
        tmdb_id: '',
        name: '',
        poster_url: '',
        play_url: '',
        download_url: '',
        is_embed: false,
        is_webpage: false,
        sandbox_disabled: false,
        iframe_cropping: false,
        show_live_viewer_count: false,
        password: '',
        available_for_resellers: true,
        expires_at: '',
        duration_days: 'none',
        release_at: '',
        release_duration_hours: 'none',
        featured_on_home: false
      });
      alert(editingMovieId ? 'Movie updated!' : 'Movie added!');
    } catch (err: any) {
      alert('Failed to save movie: ' + err.message);
    }
  };

  const handleEditMovieClick = (movie: any) => {
    setEditingMovieId(movie.id);
    let durationSetting = movie.duration_days || (movie.expires_at ? 'custom' : 'none');
    let releaseDurationSetting = movie.release_at ? 'custom' : (movie.release_duration_hours || 'none');
    setMovieForm({
      tmdb_id: movie.tmdb_id || '',
      name: movie.name || '',
      poster_url: movie.poster_url || '',
      play_url: movie.play_url || '',
      download_url: movie.download_url || '',
      is_embed: !!(movie.is_embed || movie.is_webpage),
      is_webpage: !!(movie.is_webpage || movie.is_embed),
      sandbox_disabled: !!movie.sandbox_disabled,
      iframe_cropping: !!movie.iframe_cropping,
      show_live_viewer_count: !!movie.show_live_viewer_count,
      password: movie.password || '',
      available_for_resellers: movie.available_for_resellers !== false,
      expires_at: movie.expires_at || '',
      duration_days: durationSetting,
      release_at: movie.release_at || '',
      release_duration_hours: releaseDurationSetting,
      featured_on_home: !!movie.featured_on_home
    });
  };

  const handleDeleteMovieClick = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this movie?')) return;
    try {
      await deleteDoc(doc(db, 'free_movies', id));
    } catch (err: any) {
      alert('Failed to delete movie: ' + err.message);
    }
  };

  // Add / Edit Series
  const handleAddManualEpisode = () => {
    if (!manualEpisode.play_url) {
      alert('Episode play URL is required');
      return;
    }
    const episodeNum = manualEpisode.episode_num || '1';
    const seasonVal = manualEpisode.season || '1';
    const titleVal = manualEpisode.title.trim() || `Episode ${episodeNum}`;
    const newEpId = `ep_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
    
    const newEp = {
      id: newEpId,
      season: seasonVal,
      episode_num: episodeNum,
      title: titleVal,
      play_url: manualEpisode.play_url.trim(),
      download_url: manualEpisode.download_url?.trim() || ''
    };
    
    const updatedEpisodes = [...(seriesForm.episodes || []), newEp];
    updatedEpisodes.sort((a, b) => {
      const sA = Number(a.season) || 1;
      const sB = Number(b.season) || 1;
      if (sA !== sB) return sA - sB;
      return (Number(a.episode_num) || 1) - (Number(b.episode_num) || 1);
    });
    
    setSeriesForm({ ...seriesForm, episodes: updatedEpisodes });
    const nextEpNum = (Number(episodeNum) + 1).toString();
    setManualEpisode({
      season: seasonVal,
      episode_num: nextEpNum,
      title: '',
      play_url: '',
      download_url: ''
    });
  };

  const handleRemoveManualEpisode = (epId: string) => {
    setSeriesForm({
      ...seriesForm,
      episodes: (seriesForm.episodes || []).filter(ep => ep.id !== epId)
    });
  };

  const handleSaveSeries = async () => {
    const hasManualEpisodes = seriesForm.episodes && seriesForm.episodes.length > 0;
    const hasUpcomingTimer =
      (seriesForm.release_duration_hours && seriesForm.release_duration_hours !== 'none') ||
      Boolean(seriesForm.release_at);

    if (!seriesForm.name || !seriesForm.poster_url || (!seriesForm.play_url && !seriesForm.playlist_url && !hasManualEpisodes && !hasUpcomingTimer)) {
      alert('Please fill Name, Poster URL, and either Streaming Link, Playlist M3U URL, 1 Manual Episode, or set an Upcoming Timer');
      return;
    }
    try {
      let finalExpiresAt = seriesForm.expires_at || '';
      
      // Calculate expires_at if duration_days preset was selected
      if (seriesForm.duration_days && seriesForm.duration_days !== 'none' && seriesForm.duration_days !== 'custom') {
        const days = parseFloat(seriesForm.duration_days);
        if (!isNaN(days) && days > 0) {
          finalExpiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
        }
      } else if (seriesForm.duration_days === 'none') {
        finalExpiresAt = '';
      }

      let finalReleaseAt = seriesForm.release_at || '';
      if (seriesForm.release_duration_hours && seriesForm.release_duration_hours !== 'none' && seriesForm.release_duration_hours !== 'custom') {
        const hrs = parseFloat(seriesForm.release_duration_hours);
        if (!isNaN(hrs) && hrs > 0) {
          finalReleaseAt = new Date(Date.now() + hrs * 60 * 60 * 1000).toISOString();
        }
      } else if (seriesForm.release_duration_hours === 'none') {
        finalReleaseAt = '';
      }

      const finalSeries = {
        ...seriesForm,
        expires_at: finalExpiresAt,
        release_at: finalReleaseAt,
        featured_on_home: !!seriesForm.featured_on_home,
        episodes: (seriesForm.playlist_url && seriesForm.playlist_url.trim() !== '') ? [] : seriesForm.episodes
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
      setSeriesForm({
        tmdb_id: '',
        name: '',
        poster_url: '',
        play_url: '',
        download_url: '',
        playlist_url: '',
        is_embed: false,
        is_webpage: false,
        sandbox_disabled: false,
        iframe_cropping: false,
        show_live_viewer_count: false,
        password: '',
        available_for_resellers: true,
        expires_at: '',
        duration_days: 'none',
        release_at: '',
        release_duration_hours: 'none',
        featured_on_home: false,
        episodes: []
      });
      alert(editingSeriesId ? 'Series updated!' : 'Series added!');
    } catch (err: any) {
      alert('Failed to save series: ' + err.message);
    }
  };

  const handleEditSeriesClick = (series: any) => {
    setEditingSeriesId(series.id);
    let durationSetting = series.duration_days || (series.expires_at ? 'custom' : 'none');
    let releaseDurationSetting = series.release_at ? 'custom' : (series.release_duration_hours || 'none');
    setSeriesForm({
      tmdb_id: series.tmdb_id || '',
      name: series.name || '',
      poster_url: series.poster_url || '',
      play_url: series.play_url || '',
      download_url: series.download_url || '',
      playlist_url: series.playlist_url || '',
      is_embed: !!(series.is_embed || series.is_webpage),
      is_webpage: !!(series.is_webpage || series.is_embed),
      sandbox_disabled: !!series.sandbox_disabled,
      iframe_cropping: !!series.iframe_cropping,
      show_live_viewer_count: !!series.show_live_viewer_count,
      password: series.password || '',
      available_for_resellers: series.available_for_resellers !== false,
      expires_at: series.expires_at || '',
      duration_days: durationSetting,
      release_at: series.release_at || '',
      release_duration_hours: releaseDurationSetting,
      featured_on_home: !!series.featured_on_home,
      episodes: Array.isArray(series.episodes) ? series.episodes : []
    });
  };

  const handleDeleteSeriesClick = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this series?')) return;
    try {
      await deleteDoc(doc(db, 'free_series', id));
    } catch (err: any) {
      alert('Failed to delete series: ' + err.message);
    }
  };

  // Add / Edit Live Event
  const handleSaveLiveEvent = async () => {
    if (!liveEventForm.name || !liveEventForm.poster_url) {
      alert('Please fill Event Name and Poster URL');
      return;
    }
    const validChannels = liveEventForm.channels
      .filter((ch) => ch.play_url && ch.play_url.trim() !== '')
      .map((ch) => ({
        name: ch.name || 'Server',
        play_url: ch.play_url.trim(),
        is_embed: !!ch.is_embed,
        is_mpd: !!ch.is_mpd,
        is_webpage: !!ch.is_embed || !!ch.is_webpage,
        sandbox_disabled: !!ch.sandbox_disabled,
        iframe_cropping: !!ch.iframe_cropping,
        show_live_viewer_count: !!ch.show_live_viewer_count,
        drm_license_url: ch.drm_license_url || ''
      }));

    if (validChannels.length === 0) {
      alert('Please add at least one channel with a stream link.');
      return;
    }
    try {
      if (editingLiveEventId) {
        await updateDoc(doc(db, 'live_events', editingLiveEventId), {
          name: liveEventForm.name,
          poster_url: liveEventForm.poster_url,
          channels: validChannels,
          available_for_resellers: liveEventForm.available_for_resellers !== false,
          featured_on_home: !!liveEventForm.featured_on_home,
          updatedAt: new Date().toISOString()
        });
        setEditingLiveEventId(null);
      } else {
        await addDoc(collection(db, 'live_events'), {
          name: liveEventForm.name,
          poster_url: liveEventForm.poster_url,
          channels: validChannels,
          available_for_resellers: liveEventForm.available_for_resellers !== false,
          featured_on_home: !!liveEventForm.featured_on_home,
          createdAt: new Date().toISOString()
        });
      }
      setLiveEventForm({
        name: '',
        poster_url: '',
        available_for_resellers: true,
        featured_on_home: false,
        channels: [{ name: 'Urdu', play_url: '', is_embed: false, is_mpd: false, is_webpage: false, sandbox_disabled: false, iframe_cropping: false, show_live_viewer_count: false, drm_license_url: '' }]
      });
      alert(editingLiveEventId ? 'Live Event updated!' : 'Live Event added!');
    } catch (err: any) {
      alert('Failed to save live event: ' + err.message);
    }
  };

  const handleEditLiveEventClick = (event: any) => {
    setEditingLiveEventId(event.id);
    setLiveEventForm({
      name: event.name || '',
      poster_url: event.poster_url || '',
      available_for_resellers: event.available_for_resellers !== false,
      featured_on_home: !!event.featured_on_home,
      channels: Array.isArray(event.channels) && event.channels.length > 0 
        ? event.channels.map((c: any) => ({
            name: c.name || 'Server',
            play_url: c.play_url || '',
            is_embed: c.is_embed !== undefined ? !!c.is_embed : (c.is_webpage !== undefined ? !!c.is_webpage : false),
            is_mpd: !!c.is_mpd,
            is_webpage: c.is_webpage !== undefined ? !!c.is_webpage : (c.is_embed !== undefined ? !!c.is_embed : false),
            sandbox_disabled: !!c.sandbox_disabled,
            iframe_cropping: !!c.iframe_cropping,
            show_live_viewer_count: !!c.show_live_viewer_count,
            drm_license_url: c.drm_license_url || ''
          }))
        : [{ name: 'Urdu', play_url: '', is_embed: false, is_mpd: false, is_webpage: false, sandbox_disabled: false, iframe_cropping: false, show_live_viewer_count: false, drm_license_url: '' }]
    });
  };

  const handleDeleteLiveEventClick = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this live event?')) return;
    try {
      await deleteDoc(doc(db, 'live_events', id));
    } catch (err: any) {
      alert('Failed to delete live event: ' + err.message);
    }
  };

  // Add / Edit Reseller
  const handleSaveReseller = async () => {
    if (!resellerForm.subdomain || !resellerForm.brand_name) {
      alert('Please fill Subdomain Keyword and Brand Name');
      return;
    }
    try {
      if (editingResellerId) {
        await updateDoc(doc(db, 'resellers', editingResellerId), {
          ...resellerForm,
          updatedAt: new Date().toISOString()
        });
        setEditingResellerId(null);
      } else {
        await addDoc(collection(db, 'resellers'), {
          ...resellerForm,
          createdAt: new Date().toISOString()
        });
      }
      setResellerForm({
        subdomain: '',
        brand_name: '',
        tagline: '',
        whatsapp_number: '',
        whatsapp_group_link: '',
        whatsapp_channel_link: '',
        logo_url: '',
        server_url: '',
        download_url: '',
        proxy_url: '',
        app_link: '',
        password: '',
        license_type: '1 Year'
      });
      alert(editingResellerId ? 'Reseller updated!' : 'Reseller license created!');
    } catch (err: any) {
      alert('Failed to save reseller: ' + err.message);
    }
  };

  const handleEditResellerClick = (r: any) => {
    setEditingResellerId(r.id);
    setResellerForm({
      subdomain: r.subdomain || '',
      brand_name: r.brand_name || '',
      tagline: r.tagline || '',
      whatsapp_number: r.whatsapp_number || '',
      whatsapp_group_link: r.whatsapp_group_link || '',
      whatsapp_channel_link: r.whatsapp_channel_link || '',
      logo_url: r.logo_url || '',
      server_url: r.server_url || '',
      download_url: r.download_url || '',
      proxy_url: r.proxy_url || '',
      app_link: r.app_link || '',
      password: r.password || '',
      license_type: r.license_type || '1 Year'
    });
  };

  const handleDeleteResellerClick = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this reseller?')) return;
    try {
      await deleteDoc(doc(db, 'resellers', id));
    } catch (err: any) {
      alert('Failed to delete reseller: ' + err.message);
    }
  };

  // Media requests
  const handleDeleteRequest = async (id: string) => {
    if (!window.confirm('Are you sure you want to delete this request?')) return;
    try {
      await deleteDoc(doc(db, 'media_requests', id));
    } catch (err: any) {
      alert('Failed to delete request: ' + err.message);
    }
  };

  const handleQuickAddMovieFromRequest = (req: any) => {
    setActiveTab('free_movies');
    setMovieForm(prev => ({
      ...prev,
      tmdb_id: req.tmdbId ? String(req.tmdbId) : '',
      name: req.title || '',
      poster_url: req.posterUrl || ''
    }));
  };

  const handleQuickAddSeriesFromRequest = (req: any) => {
    setActiveTab('free_series');
    setSeriesForm(prev => ({
      ...prev,
      tmdb_id: req.tmdbId ? String(req.tmdbId) : '',
      name: req.title || '',
      poster_url: req.posterUrl || ''
    }));
  };

  // Helper: Resolve app visibility scope (handles legacy docs smoothly)
  const getAppVisibilityScope = (app: any): 'global' | 'main_only' | 'main_and_selected' | 'reseller_exclusive' => {
    if (app.visibility_scope) return app.visibility_scope;
    if (app.show_on_main_site === false) return 'reseller_exclusive';
    if (app.is_default !== false) return 'global';
    const allowed = Array.isArray(app.allowed_reseller_ids) ? app.allowed_reseller_ids : [];
    return allowed.length > 0 ? 'main_and_selected' : 'main_only';
  };

  // Helper: Check if an app has ANY official store link
  const hasAnyOfficialStoreLink = (app: any): boolean =>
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

  // Helper: Resolve app category (handles legacy docs smoothly and never classifies store apps as direct_apk)
  const getAppCategory = (app: any): AdminAppCategory => {
    if (
      app.app_category === 'pc_laptop' ||
      app.app_category === 'play_store' ||
      app.app_category === 'app_store' ||
      app.app_category === 'roku' ||
      app.app_category === 'smart_tv' ||
      app.app_category === 'fire_tv'
    ) {
      return app.app_category;
    }
    if (app.play_store_url && app.play_store_url.trim() !== '') return 'play_store';
    if (app.app_store_url && app.app_store_url.trim() !== '') return 'app_store';
    if (app.roku_url && app.roku_url.trim() !== '') return 'roku';
    if (app.smart_tv_url && app.smart_tv_url.trim() !== '') return 'smart_tv';
    if (app.fire_tv_url && app.fire_tv_url.trim() !== '') return 'fire_tv';
    if (
      app.device_type === 'windows' ||
      app.device_type === 'pc' ||
      app.device_type === 'mac' ||
      (app.pc_store_url && app.pc_store_url.trim() !== '') ||
      (app.windows_store_url && app.windows_store_url.trim() !== '') ||
      (app.mac_store_url && app.mac_store_url.trim() !== '') ||
      (app.windows_download_url && app.windows_download_url.trim() !== '') ||
      (app.mac_download_url && app.mac_download_url.trim() !== '')
    ) {
      return 'pc_laptop';
    }
    if (app.device_type === 'ios') {
      return 'app_store';
    }
    return 'direct_apk';
  };

  // Helper: Check if an app is assigned/visible to a specific reseller
  const doesAppMatchReseller = (app: any, reseller: any, includeGlobal = false): boolean => {
    const scope = getAppVisibilityScope(app);
    if (scope === 'main_only') return false;
    if (scope === 'global') return includeGlobal;
    const allowed = Array.isArray(app.allowed_reseller_ids) ? app.allowed_reseller_ids : [];
    const resId = String(reseller.id || '').trim().toLowerCase();
    const resSub = String(reseller.subdomain || '').trim().toLowerCase();
    const resName = String(reseller.brand_name || '').trim().toLowerCase();
    return allowed.some((id: string) => {
      const clean = String(id || '').trim().toLowerCase();
      return clean === 'all' || (resId && clean === resId) || (resSub && clean === resSub) || (resName && clean === resName);
    });
  };

  // Quick jump from Resellers Tab -> Manage Apps exclusively for that reseller
  const handleManageResellerApps = (reseller: any) => {
    const ids = [reseller.id, reseller.subdomain].filter(Boolean) as string[];
    setEditingAppId(null);
    setAppFormError(null);
    setStoreFetchStatus(null);
    setQuickStoreUrl('');
    lastFetchedUrlRef.current = '';
    setAppFilterPortal(reseller.id);
    setAppFilterCategory('all');
    setAppForm({
      name: '',
      logo_url: '',
      download_url: '',
      play_store_url: '',
      app_store_url: '',
      pc_store_url: '',
      windows_store_url: '',
      mac_store_url: '',
      windows_download_url: '',
      mac_download_url: '',
      roku_url: '',
      smart_tv_url: '',
      fire_tv_url: '',
      downloader_code: '',
      version: '',
      description: '',
      app_category: 'direct_apk',
      device_type: 'android_tv',
      is_default: false,
      visibility_scope: 'reseller_exclusive',
      allowed_reseller_ids: ids
    });
    setActiveTab('apps');
  };

  // App Downloads CRUD
  const handleSaveApp = async (e: React.FormEvent) => {
    e.preventDefault();
    setAppFormError(null);

    const cleanName = appForm.name.trim();
    const cleanDownloadUrl = appForm.download_url.trim();
    const cleanPlayStoreUrl = appForm.play_store_url.trim();
    const cleanAppStoreUrl = appForm.app_store_url.trim();
    const cleanWindowsStoreUrl = appForm.windows_store_url.trim();
    const cleanMacStoreUrl = appForm.mac_store_url.trim();
    const cleanWindowsDownloadUrl = appForm.windows_download_url.trim();
    const cleanMacDownloadUrl = appForm.mac_download_url.trim();
    const cleanPcStoreUrl = cleanWindowsStoreUrl || cleanMacStoreUrl || appForm.pc_store_url.trim();
    const cleanRokuUrl = appForm.roku_url.trim();
    const cleanSmartTvUrl = appForm.smart_tv_url.trim();
    const cleanFireTvUrl = appForm.fire_tv_url.trim();
    const cleanCode = appForm.downloader_code.trim();

    if (!cleanName) {
      setAppFormError('Please enter an Application Name.');
      return;
    }
    if (
      !cleanDownloadUrl &&
      !cleanPlayStoreUrl &&
      !cleanAppStoreUrl &&
      !cleanWindowsStoreUrl &&
      !cleanMacStoreUrl &&
      !cleanWindowsDownloadUrl &&
      !cleanMacDownloadUrl &&
      !cleanRokuUrl &&
      !cleanSmartTvUrl &&
      !cleanFireTvUrl &&
      !cleanCode
    ) {
      setAppFormError('Please provide at least one store link, direct download link (.APK/.EXE/.DMG), or Downloader Code.');
      return;
    }
    if (
      (appForm.visibility_scope === 'reseller_exclusive' || appForm.visibility_scope === 'main_and_selected') &&
      appForm.allowed_reseller_ids.length === 0
    ) {
      setAppFormError('Please select at least one reseller for this visibility mode.');
      return;
    }

    const derivedIsDefault = appForm.visibility_scope === 'global';
    const derivedShowOnMain = appForm.visibility_scope !== 'reseller_exclusive';
    const derivedAllowedIds =
      appForm.visibility_scope === 'global' || appForm.visibility_scope === 'main_only'
        ? []
        : appForm.allowed_reseller_ids;
    // If an official store link is present, never leave app_category as 'direct_apk'
    const effectiveCategory: AdminAppCategory =
      appForm.app_category !== 'direct_apk'
        ? appForm.app_category
        : cleanPlayStoreUrl
        ? 'play_store'
        : cleanAppStoreUrl
        ? 'app_store'
        : cleanWindowsStoreUrl || cleanMacStoreUrl || cleanWindowsDownloadUrl || cleanMacDownloadUrl
        ? 'pc_laptop'
        : cleanRokuUrl
        ? 'roku'
        : cleanSmartTvUrl
        ? 'smart_tv'
        : cleanFireTvUrl
        ? 'fire_tv'
        : 'direct_apk';

    const derivedDeviceType =
      effectiveCategory === 'pc_laptop'
        ? 'windows'
        : effectiveCategory === 'app_store'
        ? 'ios'
        : effectiveCategory === 'roku'
        ? 'roku'
        : effectiveCategory === 'smart_tv'
        ? 'smart_tv'
        : effectiveCategory === 'fire_tv'
        ? 'fire_tv'
        : effectiveCategory === 'play_store'
        ? 'mobile'
        : appForm.device_type || 'android_tv';

    const payload = {
      name: cleanName,
      logo_url: appForm.logo_url.trim(),
      download_url: cleanDownloadUrl,
      play_store_url: cleanPlayStoreUrl,
      app_store_url: cleanAppStoreUrl,
      pc_store_url: cleanPcStoreUrl,
      windows_store_url: cleanWindowsStoreUrl,
      mac_store_url: cleanMacStoreUrl,
      windows_download_url: cleanWindowsDownloadUrl,
      mac_download_url: cleanMacDownloadUrl,
      roku_url: cleanRokuUrl,
      smart_tv_url: cleanSmartTvUrl,
      fire_tv_url: cleanFireTvUrl,
      downloader_code: cleanCode,
      version: appForm.version.trim(),
      description: appForm.description.trim(),
      app_category: effectiveCategory,
      device_type: derivedDeviceType,
      is_default: derivedIsDefault,
      show_on_main_site: derivedShowOnMain,
      visibility_scope: appForm.visibility_scope,
      allowed_reseller_ids: derivedAllowedIds,
      updatedAt: new Date().toISOString()
    };

    setIsSavingApp(true);
    try {
      if (editingAppId) {
        await updateDoc(doc(db, 'app_downloads', editingAppId), payload);
        setAppSaveMsg('Application updated successfully!');
      } else {
        await addDoc(collection(db, 'app_downloads'), {
          ...payload,
          createdAt: new Date().toISOString()
        });
        setAppSaveMsg('Application added successfully!');
      }
      setTimeout(() => setAppSaveMsg(null), 3000);

      // Preserve reseller_exclusive selection when adding multiple apps (8-10 apps) for the same reseller
      const keepScope = !editingAppId && appForm.visibility_scope === 'reseller_exclusive';
      const keptResellerIds = keepScope ? appForm.allowed_reseller_ids : [];

      setEditingAppId(null);
      setStoreFetchStatus(null);
      setQuickStoreUrl('');
      lastFetchedUrlRef.current = '';
      setAppForm({
        name: '',
        logo_url: '',
        download_url: '',
        play_store_url: '',
        app_store_url: '',
        pc_store_url: '',
        windows_store_url: '',
        mac_store_url: '',
        windows_download_url: '',
        mac_download_url: '',
        roku_url: '',
        smart_tv_url: '',
        fire_tv_url: '',
        downloader_code: '',
        version: '',
        description: '',
        app_category: 'direct_apk',
        device_type: 'android_tv',
        is_default: !keepScope,
        visibility_scope: keepScope ? 'reseller_exclusive' : 'global',
        allowed_reseller_ids: keptResellerIds
      });
    } catch (err: any) {
      console.error('Error saving app download:', err);
      setAppFormError('Failed to save application: ' + err.message);
    } finally {
      setIsSavingApp(false);
    }
  };

  const handleEditApp = (app: any) => {
    const scope = getAppVisibilityScope(app);
    const cat = getAppCategory(app);
    const legacyPcStore = (app.pc_store_url || '').trim();
    const isLegacyMacStore = /apple\.com/i.test(legacyPcStore);
    const resolvedWinStore = (app.windows_store_url || (!isLegacyMacStore ? legacyPcStore : '')).trim();
    const resolvedMacStore = (app.mac_store_url || (isLegacyMacStore ? legacyPcStore : '')).trim();

    const legacyDirect = cat === 'pc_laptop' ? (app.download_url || '').trim() : '';
    const isLegacyDmg = /\.(dmg|pkg)(\?.*)?$/i.test(legacyDirect);
    const resolvedWinExe = (app.windows_download_url || (!isLegacyDmg ? legacyDirect : '')).trim();
    const resolvedMacDmg = (app.mac_download_url || (isLegacyDmg ? legacyDirect : '')).trim();

    setAppFormError(null);
    setStoreFetchStatus(null);
    setQuickStoreUrl('');
    lastFetchedUrlRef.current =
      app.play_store_url ||
      app.app_store_url ||
      resolvedWinStore ||
      resolvedMacStore ||
      app.roku_url ||
      app.smart_tv_url ||
      app.fire_tv_url ||
      '';
    setEditingAppId(app.id);
    setAppForm({
      name: app.name || '',
      logo_url: app.logo_url || '',
      download_url: cat === 'pc_laptop' ? '' : (app.download_url || ''),
      play_store_url: app.play_store_url || '',
      app_store_url: app.app_store_url || '',
      pc_store_url: app.pc_store_url || '',
      windows_store_url: resolvedWinStore,
      mac_store_url: resolvedMacStore,
      windows_download_url: resolvedWinExe,
      mac_download_url: resolvedMacDmg,
      roku_url: app.roku_url || '',
      smart_tv_url: app.smart_tv_url || '',
      fire_tv_url: app.fire_tv_url || '',
      downloader_code: app.downloader_code || '',
      version: app.version || '',
      description: app.description || '',
      app_category: cat,
      device_type: app.device_type || (cat === 'pc_laptop' ? 'windows' : cat === 'app_store' ? 'ios' : 'android_tv'),
      is_default: scope === 'global',
      visibility_scope: scope,
      allowed_reseller_ids: Array.isArray(app.allowed_reseller_ids) ? app.allowed_reseller_ids : []
    });
  };

  const handleDeleteApp = async (appId: string) => {
    try {
      await deleteDoc(doc(db, 'app_downloads', appId));
      setConfirmDeleteAppId(null);
      setAppSaveMsg('Application deleted.');
      setTimeout(() => setAppSaveMsg(null), 2500);
    } catch (err: any) {
      console.error('Error deleting application:', err);
      setAppFormError('Failed to delete application: ' + err.message);
    }
  };

  const handleCancelEditApp = () => {
    setEditingAppId(null);
    setAppFormError(null);
    setStoreFetchStatus(null);
    setQuickStoreUrl('');
    lastFetchedUrlRef.current = '';
    setAppForm({
      name: '',
      logo_url: '',
      download_url: '',
      play_store_url: '',
      app_store_url: '',
      pc_store_url: '',
      windows_store_url: '',
      mac_store_url: '',
      windows_download_url: '',
      mac_download_url: '',
      roku_url: '',
      smart_tv_url: '',
      fire_tv_url: '',
      downloader_code: '',
      version: '',
      description: '',
      app_category: 'direct_apk',
      device_type: 'android_tv',
      is_default: true,
      visibility_scope: 'global',
      allowed_reseller_ids: []
    });
  };

  const toggleResellerForApp = (resellerId: string, subdomain?: string) => {
    setAppForm(prev => {
      const idsToCheck = [resellerId, subdomain].filter(Boolean) as string[];
      const exists = idsToCheck.some(id => prev.allowed_reseller_ids.includes(id));
      return {
        ...prev,
        allowed_reseller_ids: exists
          ? prev.allowed_reseller_ids.filter(id => !idsToCheck.includes(id))
          : Array.from(new Set([...prev.allowed_reseller_ids, ...idsToCheck]))
      };
    });
  };

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center p-2 sm:p-4 md:p-6 overflow-hidden">
      {/* Backdrop */}
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        onClick={onClose}
        className="absolute inset-0 bg-black/90 backdrop-blur-xl"
      />

      {/* Main Container */}
      <motion.div
        initial={{ opacity: 0, scale: 0.95, y: 20 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, scale: 0.95, y: 20 }}
        className="relative w-full max-w-6xl h-[92vh] max-h-[900px] bg-[#0c0d12] border border-cyan-500/30 rounded-2xl md:rounded-[2rem] shadow-[0_0_60px_rgba(6,182,212,0.2)] flex flex-col overflow-hidden text-white z-10"
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 sm:px-6 py-4 border-b border-white/10 bg-slate-900/80 backdrop-blur-md shrink-0">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 flex items-center justify-center shadow-[0_0_15px_rgba(6,182,212,0.5)]">
              <Shield size={22} className="text-white" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-xl font-black tracking-tight text-white uppercase">
                  Admin Master Control
                </h2>
                <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 text-[9px] font-black tracking-wider uppercase">
                  Super Admin
                </span>
              </div>
              <p className="text-[11px] text-white/50">
                Manage global settings, content databases, live events & resellers
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className="p-2 rounded-full bg-white/5 hover:bg-rose-500/20 hover:text-rose-400 text-white/70 transition-all border border-white/10 cursor-pointer"
            title="Close Admin Panel"
          >
            <X size={18} />
          </button>
        </div>

        {/* Navigation Tabs Bar */}
        <div className="flex items-center gap-1.5 px-3 sm:px-6 py-2.5 bg-black/40 border-b border-white/5 overflow-x-auto no-scrollbar shrink-0">
          {[
            { id: 'app', label: 'App Settings', icon: Settings, count: null },
            { id: 'analytics', label: 'Watch & Traffic Analytics', icon: BarChart3, count: mediaStats.length },
            { id: 'free_movies', label: 'Free Movies', icon: Film, count: freeMovies.length },
            { id: 'free_series', label: 'Web Series', icon: Tv, count: freeSeries.length },
            { id: 'live_events', label: 'Live Events', icon: Radio, count: liveEvents.length },
            { id: 'resellers', label: 'Resellers', icon: Users, count: resellers.length },
            { id: 'apps', label: 'App Downloads', icon: Download, count: appDownloads.length },
            { id: 'requests', label: 'User Requests', icon: MessageSquare, count: mediaRequests.length },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-all whitespace-nowrap cursor-pointer ${
                  isActive
                    ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-[0_0_15px_rgba(6,182,212,0.4)] border border-cyan-400/40'
                    : 'bg-white/5 text-white/60 hover:text-white hover:bg-white/10 border border-white/5'
                }`}
              >
                <Icon size={14} className={isActive ? 'text-white' : 'text-cyan-400/70'} />
                <span>{tab.label}</span>
                {tab.count !== null && (
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-black ${
                    isActive ? 'bg-black/30 text-white' : 'bg-white/10 text-white/60'
                  }`}>
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Tab Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          
          {/* TAB 1: GLOBAL APP SETTINGS */}
          {activeTab === 'app' && (
            <div className="max-w-4xl mx-auto space-y-6">
              {saveSuccessMsg && (
                <div className="p-4 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-xs font-bold flex items-center gap-2">
                  <CheckCircle2 size={16} />
                  <span>{saveSuccessMsg}</span>
                </div>
              )}

              {/* Module Toggles */}
              <div className="p-5 rounded-2xl bg-slate-900/60 border border-white/10 space-y-4">
                <h3 className="text-sm font-black uppercase tracking-wider text-cyan-400 flex items-center gap-2">
                  <Layers size={16} />
                  <span>Feature Module Visibility</span>
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3">
                  {[
                    { key: 'free_movies_enabled', label: 'Free Movies Hub', desc: 'Enable free movie section' },
                    { key: 'free_series_enabled', label: 'Web Series Hub', desc: 'Enable free series section' },
                    { key: 'live_events_enabled', label: 'Live Events Hub', desc: 'Enable live cricket/sports' },
                    { key: 'anti_popup_enabled', label: 'Anti-Popup AdBlock', desc: 'Auto block popups on embeds' },
                  ].map((item) => (
                    <label
                      key={item.key}
                      className={`p-3.5 rounded-xl border flex flex-col justify-between cursor-pointer transition-all ${
                        currentAppSettings[item.key]
                          ? 'bg-cyan-500/10 border-cyan-500/40 text-white'
                          : 'bg-white/5 border-white/10 text-white/50'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-bold">{item.label}</span>
                        <input
                          type="checkbox"
                          checked={!!currentAppSettings[item.key]}
                          onChange={(e) =>
                            setCurrentAppSettings({
                              ...currentAppSettings,
                              [item.key]: e.target.checked
                            })
                          }
                          className="w-4 h-4 rounded text-cyan-500 focus:ring-0 cursor-pointer accent-cyan-500"
                        />
                      </div>
                      <span className="text-[10px] text-white/40">{item.desc}</span>
                    </label>
                  ))}
                </div>
              </div>

              {/* Titles and Display Labels */}
              <div className="p-5 rounded-2xl bg-slate-900/60 border border-white/10 space-y-4">
                <h3 className="text-sm font-black uppercase tracking-wider text-cyan-400 flex items-center gap-2">
                  <Film size={16} />
                  <span>Section Titles & Badges</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="text-[11px] font-bold text-white/70 uppercase">Free Movies Title</label>
                    <input
                      type="text"
                      value={currentAppSettings.free_movies_title || ''}
                      onChange={(e) => setCurrentAppSettings({ ...currentAppSettings, free_movies_title: e.target.value })}
                      placeholder="FREE CINEMA"
                      className="w-full mt-1.5 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-cyan-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-white/70 uppercase">Web Series Title</label>
                    <input
                      type="text"
                      value={currentAppSettings.free_series_title || ''}
                      onChange={(e) => setCurrentAppSettings({ ...currentAppSettings, free_series_title: e.target.value })}
                      placeholder="WEB SERIES"
                      className="w-full mt-1.5 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-cyan-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-white/70 uppercase">Live Events Title</label>
                    <input
                      type="text"
                      value={currentAppSettings.live_events_title || ''}
                      onChange={(e) => setCurrentAppSettings({ ...currentAppSettings, live_events_title: e.target.value })}
                      placeholder="LIVE EVENTS"
                      className="w-full mt-1.5 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-cyan-400 outline-none"
                    />
                  </div>
                </div>
              </div>

              {/* Server URLs & Download Links */}
              <div className="p-5 rounded-2xl bg-slate-900/60 border border-white/10 space-y-4">
                <h3 className="text-sm font-black uppercase tracking-wider text-cyan-400 flex items-center gap-2">
                  <Globe size={16} />
                  <span>Default Server URLs & App Downloads</span>
                </h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-[11px] font-bold text-white/70 uppercase">Default Xtream Server URL</label>
                    <input
                      type="text"
                      value={currentAppSettings.default_server_url || ''}
                      onChange={(e) => setCurrentAppSettings({ ...currentAppSettings, default_server_url: e.target.value })}
                      placeholder="http://server.example.com:8080"
                      className="w-full mt-1.5 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-cyan-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-white/70 uppercase">Default Download URL</label>
                    <input
                      type="text"
                      value={currentAppSettings.default_download_url || ''}
                      onChange={(e) => setCurrentAppSettings({ ...currentAppSettings, default_download_url: e.target.value })}
                      placeholder="https://..."
                      className="w-full mt-1.5 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-cyan-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-white/70 uppercase">WhatsApp Group Link</label>
                    <input
                      type="text"
                      value={currentAppSettings.whatsapp_group_link || ''}
                      onChange={(e) => setCurrentAppSettings({ ...currentAppSettings, whatsapp_group_link: e.target.value })}
                      placeholder="https://chat.whatsapp.com/..."
                      className="w-full mt-1.5 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-cyan-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[11px] font-bold text-white/70 uppercase">WhatsApp Channel Link</label>
                    <input
                      type="text"
                      value={currentAppSettings.whatsapp_channel_link || ''}
                      onChange={(e) => setCurrentAppSettings({ ...currentAppSettings, whatsapp_channel_link: e.target.value })}
                      placeholder="https://whatsapp.com/channel/..."
                      className="w-full mt-1.5 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-cyan-400 outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2">
                    <label className="text-[11px] font-bold text-white/70 uppercase flex items-center justify-between">
                      <span>Video Stream Proxy URL (Auto-applied to all active users)</span>
                      <span className="text-cyan-400 font-medium text-[10px] uppercase tracking-wider">Live Real-time Sync</span>
                    </label>
                    <input
                      type="text"
                      value={currentAppSettings.default_proxy_url || ''}
                      onChange={(e) => setCurrentAppSettings({ ...currentAppSettings, default_proxy_url: e.target.value })}
                      placeholder="https://lb3.hdsj.store:2053/?url="
                      className="w-full mt-1.5 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-cyan-400 outline-none font-mono"
                    />
                    <p className="text-[10px] text-white/40 mt-1">Jab bhi aap naya server URL ya proxy URL update karenge, sabhi users (chahe wo pehle se login hon) ke paas bina logout kiye foran live apply ho jayega.</p>
                  </div>
                </div>
              </div>

              {/* Save Button */}
              <div className="flex justify-end pt-2">
                <button
                  onClick={handleSaveGlobalSettings}
                  disabled={isSavingSettings}
                  className="px-6 py-3 rounded-xl bg-gradient-to-r from-cyan-500 to-blue-600 hover:from-cyan-400 hover:to-blue-500 text-white font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-[0_0_20px_rgba(6,182,212,0.4)] cursor-pointer disabled:opacity-50"
                >
                  {isSavingSettings ? <RefreshCw className="animate-spin" size={16} /> : <Save size={16} />}
                  <span>Save App Settings Globally</span>
                </button>
              </div>
            </div>
          )}

          {/* TAB: WATCH & TRAFFIC ANALYTICS */}
          {activeTab === 'analytics' && (
            <div className="space-y-6">
              {/* KPI Counters Grid */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {/* 1. Total Media Views */}
                <div className="p-4 rounded-2xl bg-gradient-to-br from-cyan-950/40 via-slate-900/60 to-slate-950/80 border border-cyan-500/30 flex flex-col justify-between relative overflow-hidden group shadow-lg">
                  <div className="absolute top-0 right-0 p-3 opacity-15 text-cyan-400 group-hover:opacity-25 transition-opacity">
                    <Play size={44} />
                  </div>
                  <div className="flex items-center gap-2 text-cyan-400 text-xs font-bold uppercase tracking-wider mb-2">
                    <TrendingUp size={15} />
                    <span>Total Stream Plays</span>
                  </div>
                  <div>
                    <div className="text-2xl sm:text-3xl font-black text-white">
                      {mediaStats.reduce((acc, curr) => acc + (Number(curr.totalPlays) || 0), 0).toLocaleString()}
                    </div>
                    <p className="text-[10px] text-white/50 mt-1">Across all movies, series & events</p>
                  </div>
                </div>

                {/* 2. Reseller Today Visits */}
                <div className="p-4 rounded-2xl bg-gradient-to-br from-emerald-950/40 via-slate-900/60 to-slate-950/80 border border-emerald-500/30 flex flex-col justify-between relative overflow-hidden group shadow-lg">
                  <div className="absolute top-0 right-0 p-3 opacity-15 text-emerald-400 group-hover:opacity-25 transition-opacity">
                    <Activity size={44} />
                  </div>
                  <div className="flex items-center gap-2 text-emerald-400 text-xs font-bold uppercase tracking-wider mb-2">
                    <Activity size={15} className="animate-pulse" />
                    <span>Reseller Today Visits</span>
                  </div>
                  <div>
                    <div className="text-2xl sm:text-3xl font-black text-emerald-400">
                      {resellerVisits.reduce((acc, curr) => {
                        const todayStr = new Date().toISOString().split('T')[0];
                        const todayCount = (curr.todayDate === todayStr) ? (Number(curr.todayVisits) || 0) : 0;
                        return acc + todayCount;
                      }, 0).toLocaleString()}
                    </div>
                    <p className="text-[10px] text-white/50 mt-1">Daily active domain traffic</p>
                  </div>
                </div>

                {/* 3. Reseller Total Visits */}
                <div className="p-4 rounded-2xl bg-gradient-to-br from-blue-950/40 via-slate-900/60 to-slate-950/80 border border-blue-500/30 flex flex-col justify-between relative overflow-hidden group shadow-lg">
                  <div className="absolute top-0 right-0 p-3 opacity-15 text-blue-400 group-hover:opacity-25 transition-opacity">
                    <Globe size={44} />
                  </div>
                  <div className="flex items-center gap-2 text-blue-400 text-xs font-bold uppercase tracking-wider mb-2">
                    <Globe size={15} />
                    <span>Total Reseller Visits</span>
                  </div>
                  <div>
                    <div className="text-2xl sm:text-3xl font-black text-cyan-300">
                      {resellerVisits.reduce((acc, curr) => acc + (Number(curr.totalVisits) || 0), 0).toLocaleString()}
                    </div>
                    <p className="text-[10px] text-white/50 mt-1">Kul visits across all portals</p>
                  </div>
                </div>

                {/* 4. Active User Accounts */}
                <div className="p-4 rounded-2xl bg-gradient-to-br from-purple-950/40 via-slate-900/60 to-slate-950/80 border border-purple-500/30 flex flex-col justify-between relative overflow-hidden group shadow-lg">
                  <div className="absolute top-0 right-0 p-3 opacity-15 text-purple-400 group-hover:opacity-25 transition-opacity">
                    <Users size={44} />
                  </div>
                  <div className="flex items-center gap-2 text-purple-400 text-xs font-bold uppercase tracking-wider mb-2">
                    <Users size={15} />
                    <span>Active Users</span>
                  </div>
                  <div>
                    <div className="text-2xl sm:text-3xl font-black text-purple-300">
                      {userActivities.length.toLocaleString()}
                    </div>
                    <p className="text-[10px] text-white/50 mt-1">Logged-in user profiles</p>
                  </div>
                </div>
              </div>

              {/* Sub-Tab Navigation Header */}
              <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-2xl bg-black/40 border border-white/10">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    onClick={() => setAnalyticsSubTab('most_watched')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
                      analyticsSubTab === 'most_watched'
                        ? 'bg-gradient-to-r from-cyan-500 to-blue-600 text-white shadow-[0_0_15px_rgba(6,182,212,0.3)]'
                        : 'bg-white/5 text-white/60 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Flame size={14} className={analyticsSubTab === 'most_watched' ? 'text-amber-300' : 'text-white/40'} />
                    <span>Most Watched & Viewers</span>
                    <span className="px-1.5 py-0.2 rounded-full bg-black/30 text-[10px]">{mediaStats.length}</span>
                  </button>

                  <button
                    onClick={() => setAnalyticsSubTab('resellers_traffic')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
                      analyticsSubTab === 'resellers_traffic'
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-600 text-white shadow-[0_0_15px_rgba(16,185,129,0.3)]'
                        : 'bg-white/5 text-white/60 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <Globe size={14} className={analyticsSubTab === 'resellers_traffic' ? 'text-emerald-300' : 'text-white/40'} />
                    <span>Reseller Traffic (Domains)</span>
                    <span className="px-1.5 py-0.2 rounded-full bg-black/30 text-[10px]">{resellers.length}</span>
                  </button>

                  <button
                    onClick={() => setAnalyticsSubTab('live_logs')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
                      analyticsSubTab === 'live_logs'
                        ? 'bg-gradient-to-r from-purple-500 to-pink-600 text-white shadow-[0_0_15px_rgba(168,85,247,0.3)]'
                        : 'bg-white/5 text-white/60 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <History size={14} className={analyticsSubTab === 'live_logs' ? 'text-pink-300' : 'text-white/40'} />
                    <span>Recent Watch History</span>
                    <span className="px-1.5 py-0.2 rounded-full bg-black/30 text-[10px]">{playbackLogs.length}</span>
                  </button>

                  <button
                    onClick={() => setAnalyticsSubTab('users')}
                    className={`px-3.5 py-2 rounded-xl text-xs font-black transition-all flex items-center gap-2 cursor-pointer ${
                      analyticsSubTab === 'users'
                        ? 'bg-gradient-to-r from-amber-500 to-orange-600 text-white shadow-[0_0_15px_rgba(245,158,11,0.3)]'
                        : 'bg-white/5 text-white/60 hover:text-white hover:bg-white/10'
                    }`}
                  >
                    <UserCheck size={14} className={analyticsSubTab === 'users' ? 'text-amber-300' : 'text-white/40'} />
                    <span>User Accounts</span>
                    <span className="px-1.5 py-0.2 rounded-full bg-black/30 text-[10px]">{userActivities.length}</span>
                  </button>
                </div>

                {/* Search Bar for Analytics */}
                <div className="relative w-full sm:w-64">
                  <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-white/40" />
                  <input
                    type="text"
                    value={analyticsSearchQuery}
                    onChange={(e) => setAnalyticsSearchQuery(e.target.value)}
                    placeholder="Search by title, domain, user..."
                    className="w-full pl-9 pr-3 py-1.5 bg-black/50 border border-white/15 rounded-xl text-xs text-white placeholder-white/40 focus:border-cyan-400 outline-none"
                  />
                </div>
              </div>

              {/* SUB-PANEL 1: MOST WATCHED MEDIA & VIEWERS */}
              {analyticsSubTab === 'most_watched' && (
                <div className="space-y-4">
                  {/* Category Filter Chips */}
                  <div className="flex flex-wrap items-center gap-2">
                    {[
                      { id: 'all', label: 'All Content' },
                      { id: 'movie', label: 'Movies' },
                      { id: 'series', label: 'Web Series' },
                      { id: 'live_event', label: 'Live Events & TV' },
                    ].map((f) => (
                      <button
                        key={f.id}
                        onClick={() => setAnalyticsCategoryFilter(f.id as any)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                          analyticsCategoryFilter === f.id
                            ? 'bg-cyan-500 text-black font-black shadow-md'
                            : 'bg-white/5 text-white/60 hover:text-white hover:bg-white/10 border border-white/5'
                        }`}
                      >
                        {f.label}
                      </button>
                    ))}
                  </div>

                  {/* List / Cards of Most Watched Content */}
                  {(() => {
                    const filtered = mediaStats
                      .filter((st) => {
                        if (analyticsCategoryFilter !== 'all' && st.category !== analyticsCategoryFilter) return false;
                        if (!analyticsSearchQuery) return true;
                        const q = analyticsSearchQuery.toLowerCase();
                        const titleMatch = (st.itemName || '').toLowerCase().includes(q);
                        const userKeys = st.users ? Object.keys(st.users) : [];
                        const userMatch = userKeys.some((u) => u.toLowerCase().includes(q));
                        return titleMatch || userMatch;
                      })
                      .sort((a, b) => (Number(b.totalPlays) || 0) - (Number(a.totalPlays) || 0));

                    if (filtered.length === 0) {
                      return (
                        <div className="p-8 text-center rounded-2xl bg-white/5 border border-white/10 space-y-2">
                          <Eye size={32} className="mx-auto text-white/30" />
                          <p className="text-sm font-bold text-white/60">No media playback stats found</p>
                          <p className="text-xs text-white/40">Watch count will automatically appear here when users play movies, web series, or live TV events.</p>
                        </div>
                      );
                    }

                    return (
                      <div className="space-y-3">
                        {filtered.map((st, index) => {
                          const usersMap = st.users && typeof st.users === 'object' ? st.users : {};
                          const usersList = Object.keys(usersMap).filter((u) => u && u !== 'null' && u !== 'undefined' && u !== 'anonymous');
                          const isExpanded = expandedUsersId === (st.itemId || index.toString());

                          // Rank styles
                          let rankBadgeClass = "bg-white/10 text-white/70 border-white/15";
                          if (index === 0) rankBadgeClass = "bg-amber-400 text-black border-amber-300 font-black shadow-[0_0_12px_rgba(251,191,36,0.5)]";
                          else if (index === 1) rankBadgeClass = "bg-slate-300 text-black border-slate-200 font-black";
                          else if (index === 2) rankBadgeClass = "bg-amber-700 text-white border-amber-600 font-black";

                          return (
                            <div
                              key={st.itemId || index}
                              className="p-4 rounded-2xl bg-slate-900/60 border border-white/10 hover:border-cyan-500/40 transition-all space-y-3"
                            >
                              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <div className="flex items-center gap-3 min-w-0">
                                  {/* Rank Badge */}
                                  <div className={`w-8 h-8 rounded-xl flex items-center justify-center text-xs border shrink-0 ${rankBadgeClass}`}>
                                    #{index + 1}
                                  </div>

                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <h5 className="text-sm font-black text-white truncate">{st.itemName || 'Untitled Media'}</h5>
                                      <span className={`px-2 py-0.5 rounded-full text-[9px] font-black uppercase tracking-wider shrink-0 ${
                                        st.category === 'movie' ? 'bg-cyan-500/20 text-cyan-300 border border-cyan-500/30' :
                                        st.category === 'series' ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30' :
                                        'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                      }`}>
                                        {st.category === 'movie' ? 'Movie' : st.category === 'series' ? 'Web Series' : 'Live Event'}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-white/40 mt-0.5">
                                      Last played: {st.lastPlayed ? new Date(st.lastPlayed).toLocaleString() : 'Recently'}
                                    </p>
                                  </div>
                                </div>

                                {/* Counts */}
                                <div className="flex items-center gap-3 shrink-0">
                                  <div className="px-3.5 py-1.5 rounded-xl bg-cyan-500/15 border border-cyan-500/30 text-cyan-300 flex items-center gap-1.5">
                                    <Play size={13} className="text-cyan-400 fill-cyan-400" />
                                    <span className="text-sm font-black">{st.totalPlays || 0}</span>
                                    <span className="text-[10px] text-cyan-400/80 font-bold uppercase">Plays</span>
                                  </div>

                                  <div className="px-3.5 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 flex items-center gap-1.5">
                                    <Users size={13} className="text-emerald-400" />
                                    <span className="text-sm font-black">{usersList.length}</span>
                                    <span className="text-[10px] text-emerald-400/80 font-bold uppercase">{usersList.length === 1 ? 'Viewer' : 'Viewers'}</span>
                                  </div>
                                </div>
                              </div>

                              {/* Viewers Usernames Section */}
                              <div className="pt-2 border-t border-white/5">
                                <div className="flex items-center justify-between mb-1.5">
                                  <span className="text-[10px] font-black uppercase tracking-wider text-white/50 flex items-center gap-1">
                                    <UserCheck size={12} className="text-emerald-400" />
                                    <span>Users Who Watched This ({usersList.length}):</span>
                                  </span>

                                  {usersList.length > 6 && (
                                    <button
                                      onClick={() => setExpandedUsersId(isExpanded ? null : (st.itemId || index.toString()))}
                                      className="text-[10px] font-bold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
                                    >
                                      <span>{isExpanded ? 'Show Less' : `View All ${usersList.length} Users`}</span>
                                      {isExpanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                                    </button>
                                  )}
                                </div>

                                {usersList.length === 0 ? (
                                  <p className="text-[11px] text-white/40 italic">Watched anonymously or before user authentication tracking.</p>
                                ) : (
                                  <div className="flex flex-wrap gap-1.5">
                                    {(isExpanded ? usersList : usersList.slice(0, 8)).map((username, uIdx) => (
                                      <span
                                        key={uIdx}
                                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-black/40 border border-white/10 text-white text-xs font-mono font-semibold hover:border-cyan-400/40 transition-colors"
                                      >
                                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400"></span>
                                        <span>@{username}</span>
                                      </span>
                                    ))}
                                    {!isExpanded && usersList.length > 8 && (
                                      <button
                                        onClick={() => setExpandedUsersId(st.itemId || index.toString())}
                                        className="inline-flex items-center px-2 py-1 rounded-lg bg-cyan-500/20 text-cyan-300 text-xs font-bold hover:bg-cyan-500/30 cursor-pointer"
                                      >
                                        +{usersList.length - 8} more
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    );
                  })()}
                </div>
              )}

              {/* SUB-PANEL 2: RESELLER DOMAIN TRAFFIC */}
              {analyticsSubTab === 'resellers_traffic' && (
                <div className="space-y-4">
                  <div className="p-4 rounded-xl bg-cyan-500/10 border border-cyan-500/20 text-cyan-300 text-xs flex items-center gap-2">
                    <Globe size={18} className="shrink-0 text-cyan-400" />
                    <span>
                      Har reseller ke custom domain ya portal URL (jaise <b>filex.online</b>) ke through aane wale daily visitors aur kul (total) visits yahan live update hote hain.
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {resellers
                      .filter((r) => !analyticsSearchQuery || r.brand_name?.toLowerCase().includes(analyticsSearchQuery.toLowerCase()) || r.subdomain?.toLowerCase().includes(analyticsSearchQuery.toLowerCase()))
                      .map((r) => {
                        const visitData = resellerVisits?.find(v => v.resellerId === r.id || v.id === r.id || v.subdomain === r.subdomain);
                        const todayStr = new Date().toISOString().split('T')[0];
                        const todayVisits = (visitData?.todayDate === todayStr) ? (Number(visitData?.todayVisits) || 0) : 0;
                        const totalVisits = Number(visitData?.totalVisits) || 0;
                        const portalUrl = `${window.location.origin}?r=${r.subdomain}`;

                        return (
                          <div
                            key={r.id}
                            className="p-4 rounded-2xl bg-slate-900/60 border border-white/10 hover:border-emerald-500/40 transition-all space-y-3"
                          >
                            <div className="flex items-start justify-between gap-3">
                              <div>
                                <div className="flex items-center gap-2">
                                  <h5 className="text-sm font-black text-white">{r.brand_name}</h5>
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px] font-bold">
                                    {r.license_type || 'Active License'}
                                  </span>
                                </div>
                                <p className="text-xs text-cyan-400 font-mono mt-0.5">
                                  Domain / Subdomain: <b>{r.subdomain}</b>
                                </p>
                              </div>
                            </div>

                            {/* Traffic Counters */}
                            <div className="grid grid-cols-2 gap-3 p-3 rounded-xl bg-black/50 border border-white/10">
                              <div className="flex flex-col">
                                <span className="text-[10px] font-black text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                                  <Activity size={12} className="animate-pulse" />
                                  <span>Today's Visits (Aaj)</span>
                                </span>
                                <span className="text-xl font-black text-white mt-1">
                                  {todayVisits.toLocaleString()}
                                </span>
                                <span className="text-[9px] text-white/40 mt-0.5">Visitors today</span>
                              </div>

                              <div className="flex flex-col">
                                <span className="text-[10px] font-black text-cyan-400 uppercase tracking-wider flex items-center gap-1">
                                  <Globe size={12} />
                                  <span>Total Visits (Kul)</span>
                                </span>
                                <span className="text-xl font-black text-cyan-300 mt-1">
                                  {totalVisits.toLocaleString()}
                                </span>
                                <span className="text-[9px] text-white/40 mt-0.5">All-time portal traffic</span>
                              </div>
                            </div>

                            {/* Portal URL and Quick Copy */}
                            <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-white/5 border border-white/5">
                              <span className="text-[11px] font-mono text-white/70 truncate">{portalUrl}</span>
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(portalUrl);
                                  alert("Portal link copied to clipboard!");
                                }}
                                className="px-2 py-1 rounded bg-cyan-500/20 text-cyan-300 hover:bg-cyan-500/30 text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                              >
                                <Copy size={11} />
                                <span>Copy Link</span>
                              </button>
                            </div>

                            {/* Additional Info */}
                            <div className="text-[10px] text-white/40 flex items-center justify-between pt-1 border-t border-white/5">
                              <span>Last active: {visitData?.lastVisit ? new Date(visitData.lastVisit).toLocaleString() : 'No visits recorded yet'}</span>
                              {r.server_url && <span className="truncate max-w-[150px] font-mono">Server: {r.server_url}</span>}
                            </div>
                          </div>
                        );
                      })}
                  </div>
                </div>
              )}

              {/* SUB-PANEL 3: LIVE PLAYBACK HISTORY LOGS */}
              {analyticsSubTab === 'live_logs' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-white/60">
                      Recent Playback Logs ({playbackLogs.length})
                    </h4>
                    <span className="text-[10px] text-white/40 font-mono">Real-time watch stream</span>
                  </div>

                  {playbackLogs.length === 0 ? (
                    <div className="p-8 text-center rounded-2xl bg-white/5 border border-white/10 space-y-2">
                      <History size={32} className="mx-auto text-white/30" />
                      <p className="text-sm font-bold text-white/60">No recent watch events recorded</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-2xl border border-white/10 bg-slate-900/60">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-black/40 text-white/50 uppercase tracking-wider font-bold border-b border-white/10">
                          <tr>
                            <th className="p-3">User</th>
                            <th className="p-3">Media Title</th>
                            <th className="p-3">Category</th>
                            <th className="p-3">Feed / Channel</th>
                            <th className="p-3">Timestamp</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {playbackLogs
                            .filter(l => !analyticsSearchQuery || l.username?.toLowerCase().includes(analyticsSearchQuery.toLowerCase()) || l.itemName?.toLowerCase().includes(analyticsSearchQuery.toLowerCase()))
                            .map((log) => (
                              <tr key={log.id} className="hover:bg-white/5 transition-colors">
                                <td className="p-3 font-mono font-bold text-cyan-300">
                                  @{log.username || 'anonymous'}
                                </td>
                                <td className="p-3 font-bold text-white max-w-xs truncate">
                                  {log.itemName || 'Untitled'}
                                </td>
                                <td className="p-3">
                                  <span className={`px-2 py-0.5 rounded text-[9px] font-bold uppercase ${
                                    log.category === 'movie' ? 'bg-cyan-500/20 text-cyan-300' :
                                    log.category === 'series' ? 'bg-purple-500/20 text-purple-300' :
                                    'bg-rose-500/20 text-rose-300'
                                  }`}>
                                    {log.category}
                                  </span>
                                </td>
                                <td className="p-3 text-white/60">
                                  {log.channelName || '-'}
                                </td>
                                <td className="p-3 text-white/40 whitespace-nowrap">
                                  {log.timestamp ? new Date(log.timestamp).toLocaleString() : 'Recently'}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}

              {/* SUB-PANEL 4: USER ACCOUNTS ACTIVITY */}
              {analyticsSubTab === 'users' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-white/60">
                      User Accounts ({userActivities.length})
                    </h4>
                  </div>

                  {userActivities.length === 0 ? (
                    <div className="p-8 text-center rounded-2xl bg-white/5 border border-white/10 space-y-2">
                      <Users size={32} className="mx-auto text-white/30" />
                      <p className="text-sm font-bold text-white/60">No user activity accounts registered</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto rounded-2xl border border-white/10 bg-slate-900/60">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-black/40 text-white/50 uppercase tracking-wider font-bold border-b border-white/10">
                          <tr>
                            <th className="p-3">Username</th>
                            <th className="p-3">Login Count</th>
                            <th className="p-3">First Seen</th>
                            <th className="p-3">Last Active</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                          {userActivities
                            .filter(u => !analyticsSearchQuery || u.username?.toLowerCase().includes(analyticsSearchQuery.toLowerCase()))
                            .map((usr, uIdx) => (
                              <tr key={uIdx} className="hover:bg-white/5 transition-colors">
                                <td className="p-3 font-mono font-bold text-white flex items-center gap-2">
                                  <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                                  <span>@{usr.username}</span>
                                </td>
                                <td className="p-3">
                                  <span className="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 font-bold text-[10px]">
                                    {usr.loginCount || 1} logins
                                  </span>
                                </td>
                                <td className="p-3 text-white/50">
                                  {usr.firstActive ? new Date(usr.firstActive).toLocaleDateString() : '-'}
                                </td>
                                <td className="p-3 text-white/70">
                                  {usr.lastLogin ? new Date(usr.lastLogin).toLocaleString() : 'Active'}
                                </td>
                              </tr>
                            ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* TAB 2: FREE MOVIES */}
          {activeTab === 'free_movies' && (
            <div className="space-y-6">
              {/* Add / Edit Movie Box */}
              <div className="p-5 rounded-2xl bg-slate-900/70 border border-cyan-500/30 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black uppercase tracking-wider text-cyan-400 flex items-center gap-2">
                    <Film size={16} />
                    <span>{editingMovieId ? 'Edit Free Movie' : 'Add New Free Movie'}</span>
                  </h3>
                  {editingMovieId && (
                    <button
                      onClick={() => {
                        setEditingMovieId(null);
                        setMovieForm({
                          tmdb_id: '',
                          name: '',
                          poster_url: '',
                          play_url: '',
                          download_url: '',
                          is_embed: false,
                          is_webpage: false,
                          sandbox_disabled: false,
                          iframe_cropping: false,
                          show_live_viewer_count: false,
                          password: '',
                          available_for_resellers: true,
                          expires_at: '',
                          duration_days: 'none',
                          release_at: '',
                          release_duration_hours: 'none',
                          featured_on_home: false
                        });
                      }}
                      className="text-xs text-rose-400 hover:underline font-bold"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                {/* TMDB Quick Autofill */}
                <div className="flex items-center gap-2 p-3 bg-black/40 rounded-xl border border-white/10">
                  <Sparkles size={16} className="text-amber-400 shrink-0" />
                  <input
                    type="text"
                    placeholder="Enter TMDB Movie ID (e.g. 1022789) for auto title & poster"
                    value={movieForm.tmdb_id}
                    onChange={(e) => setMovieForm({ ...movieForm, tmdb_id: e.target.value })}
                    className="flex-1 bg-transparent border-0 text-xs text-white placeholder:text-white/30 outline-none"
                  />
                  <button
                    onClick={handleFetchMovieTmdb}
                    disabled={isFetchingMovieTmdb}
                    className="px-3 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 text-xs font-bold border border-cyan-500/30 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isFetchingMovieTmdb ? <RefreshCw size={12} className="animate-spin" /> : <Search size={12} />}
                    <span>Auto Fetch TMDB</span>
                  </button>
                </div>

                {/* Form Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Movie Name *</label>
                    <input
                      type="text"
                      placeholder="e.g. Inception (2010)"
                      value={movieForm.name}
                      onChange={(e) => setMovieForm({ ...movieForm, name: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-cyan-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Poster Image URL *</label>
                    <input
                      type="text"
                      placeholder="https://..."
                      value={movieForm.poster_url}
                      onChange={(e) => setMovieForm({ ...movieForm, poster_url: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-cyan-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Play Stream URL / Embed Link *</label>
                    <input
                      type="text"
                      placeholder="https://... (m3u8, mp4, iframe url)"
                      value={movieForm.play_url}
                      onChange={(e) => setMovieForm({ ...movieForm, play_url: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-cyan-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Direct Download URL (Optional)</label>
                    <input
                      type="text"
                      placeholder="https://..."
                      value={movieForm.download_url}
                      onChange={(e) => setMovieForm({ ...movieForm, download_url: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-cyan-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Password Protection (Optional)</label>
                    <input
                      type="text"
                      placeholder="Leave blank for public access"
                      value={movieForm.password}
                      onChange={(e) => setMovieForm({ ...movieForm, password: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-cyan-400 outline-none"
                    />
                  </div>
                </div>

                {/* Expiry Timer Controls (Timer / Availability Setting) */}
                <div className="p-3.5 rounded-xl bg-gradient-to-r from-amber-500/10 via-cyan-500/10 to-blue-500/10 border border-amber-500/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase text-amber-300 flex items-center gap-1.5 tracking-wider">
                      <Clock size={14} className="text-amber-400" />
                      <span>Availability Duration / Expiry Timer (Self-Destruct Timer)</span>
                    </span>
                    <span className="text-[10px] text-white/50">
                      Timer khatam hone par ye movie users se automatic invisible ho jayegi
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 items-end">
                    <div className="md:col-span-2">
                      <label className="text-[10px] font-bold text-white/80 uppercase">Preset Duration (Days Timer)</label>
                      <select
                        value={movieForm.duration_days}
                        onChange={(e) => {
                          const val = e.target.value;
                          let exp = movieForm.expires_at;
                          if (val !== 'none' && val !== 'custom') {
                            const d = parseFloat(val);
                            if (!isNaN(d) && d > 0) {
                              exp = new Date(Date.now() + d * 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
                            }
                          } else if (val === 'none') {
                            exp = '';
                          }
                          setMovieForm({ ...movieForm, duration_days: val, expires_at: exp });
                        }}
                        className="w-full mt-1 px-3 py-2 bg-black/60 border border-amber-500/30 rounded-xl text-xs text-white focus:border-cyan-400 outline-none cursor-pointer"
                      >
                        <option value="none">Permanent (No Expiry / Hamesha Rahegi)</option>
                        <option value="1">1 Day (24 Hours / 1 Din)</option>
                        <option value="2">2 Days (48 Hours / 2 Din)</option>
                        <option value="3">3 Days (72 Hours / 3 Din)</option>
                        <option value="4">4 Days (96 Hours / 4 Din)</option>
                        <option value="7">7 Days (1 Week / 1 Hafta)</option>
                        <option value="14">14 Days (2 Weeks)</option>
                        <option value="30">30 Days (1 Month)</option>
                        <option value="custom">Custom Date & Time (Apni marzi ki tareekh)</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="text-[10px] font-bold text-white/80 uppercase">Exact Expiry Date & Time</label>
                      <input
                        type="datetime-local"
                        value={movieForm.expires_at ? (movieForm.expires_at.includes('T') ? movieForm.expires_at.slice(0, 16) : movieForm.expires_at) : ''}
                        onChange={(e) => {
                          setMovieForm({
                            ...movieForm,
                            expires_at: e.target.value ? new Date(e.target.value).toISOString() : '',
                            duration_days: 'custom'
                          });
                        }}
                        placeholder="Select expiry date"
                        className="w-full mt-1 px-3 py-2 bg-black/60 border border-amber-500/30 rounded-xl text-xs text-white focus:border-cyan-400 outline-none"
                      />
                    </div>
                  </div>

                  {movieForm.expires_at && (
                    <div className="flex items-center gap-2 text-[11px] text-amber-200 bg-amber-500/10 px-3 py-1.5 rounded-lg border border-amber-500/20">
                      <Clock size={12} className="text-amber-400 shrink-0" />
                      <span>
                        Movie will expire and hide on: <strong className="text-white font-mono">{new Date(movieForm.expires_at).toLocaleString()}</strong>
                      </span>
                    </div>
                  )}
                </div>

                {/* Upcoming Release Timer Controls (Show Now, Unlock Later) */}
                <div className="p-3.5 rounded-xl bg-gradient-to-r from-violet-500/10 via-indigo-500/10 to-emerald-500/10 border border-violet-400/35 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-xs font-black uppercase text-violet-300 flex items-center gap-1.5 tracking-wider">
                      <Lock size={14} className="text-violet-400" />
                      <span>Upcoming Release Timer (Watch After X Hours)</span>
                    </span>
                    <span className="text-[10px] text-white/55">
                      Movie users ko show hogi, lekin timer khatam hone ke baad play hogi
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 items-end">
                    <div className="md:col-span-2">
                      <label className="text-[10px] font-bold text-white/80 uppercase">Preset Unlock Delay (Hours Timer)</label>
                      <select
                        value={movieForm.release_duration_hours}
                        onChange={(e) => {
                          const val = e.target.value;
                          let rel = movieForm.release_at;
                          if (val !== 'none' && val !== 'custom') {
                            const h = parseFloat(val);
                            if (!isNaN(h) && h > 0) {
                              rel = new Date(Date.now() + h * 60 * 60 * 1000).toISOString();
                            }
                          } else if (val === 'none') {
                            rel = '';
                          }
                          setMovieForm({ ...movieForm, release_duration_hours: val, release_at: rel });
                        }}
                        className="w-full mt-1 px-3 py-2 bg-black/60 border border-violet-400/30 rounded-xl text-xs text-white focus:border-violet-400 outline-none cursor-pointer"
                      >
                        <option value="none">Instant Play (No Wait / Abhi Dekh Sakte Hain)</option>
                        <option value="0.5">30 Minutes (Aadha Ghanta)</option>
                        <option value="1">1 Hour (1 Ghanta)</option>
                        <option value="2">2 Hours (2 Ghante)</option>
                        <option value="3">3 Hours (3 Ghante)</option>
                        <option value="5">5 Hours (5 Ghante)</option>
                        <option value="6">6 Hours (6 Ghante)</option>
                        <option value="12">12 Hours (12 Ghante)</option>
                        <option value="24">24 Hours (1 Day / 1 Din)</option>
                        <option value="48">48 Hours (2 Days / 2 Din)</option>
                        <option value="72">72 Hours (3 Days / 3 Din)</option>
                        <option value="168">7 Days (1 Week / 1 Hafta)</option>
                        <option value="custom">Custom Date & Time (Apni marzi ka waqt)</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="text-[10px] font-bold text-white/80 uppercase">Exact Release / Unlock Date & Time</label>
                      <input
                        type="datetime-local"
                        value={toLocalDateTimeInput(movieForm.release_at)}
                        onChange={(e) => {
                          setMovieForm({
                            ...movieForm,
                            release_at: e.target.value ? new Date(e.target.value).toISOString() : '',
                            release_duration_hours: e.target.value ? 'custom' : 'none'
                          });
                        }}
                        className="w-full mt-1 px-3 py-2 bg-black/60 border border-violet-400/30 rounded-xl text-xs text-white focus:border-violet-400 outline-none"
                      />
                    </div>
                  </div>

                  {movieForm.release_at && (
                    <div className="flex items-center gap-2 text-[11px] text-violet-200 bg-violet-500/10 px-3 py-1.5 rounded-lg border border-violet-400/25">
                      <Sparkles size={12} className="text-violet-300 shrink-0" />
                      <span>
                        Movie users ko show hogi aur play karne ke liye unlock hogi on:{' '}
                        <strong className="text-white font-mono">{new Date(movieForm.release_at).toLocaleString()}</strong>
                      </span>
                    </div>
                  )}
                </div>

                {/* Checkbox Options */}
                <div className="flex flex-wrap gap-4 pt-1">
                  <label className="flex items-center gap-2 text-xs text-white/75 cursor-pointer hover:text-white">
                    <input
                      type="checkbox"
                      checked={!!(movieForm.is_embed || movieForm.is_webpage)}
                      onChange={(e) => setMovieForm({ ...movieForm, is_embed: e.target.checked, is_webpage: e.target.checked })}
                      className="w-3.5 h-3.5 rounded accent-cyan-500"
                    />
                    <span>Embed / Webpage</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-white/70 cursor-pointer hover:text-white" title="Crops 90px top frame to hide website banners, headers, and ads">
                    <input
                      type="checkbox"
                      checked={movieForm.iframe_cropping}
                      onChange={(e) => setMovieForm({ ...movieForm, iframe_cropping: e.target.checked })}
                      className="w-3.5 h-3.5 rounded accent-amber-500"
                    />
                    <span className="text-amber-300 font-semibold">Crop Video Frame (Hide Headers/Ads)</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-white/70 cursor-pointer hover:text-white" title="Sandbox mode blocks popup ads and unwanted redirects inside embed/webpage streams">
                    <input
                      type="checkbox"
                      checked={!movieForm.sandbox_disabled}
                      onChange={(e) => setMovieForm({ ...movieForm, sandbox_disabled: !e.target.checked })}
                      className="w-3.5 h-3.5 rounded accent-emerald-500"
                    />
                    <span className="text-emerald-400 font-semibold">Anti-Ad Sandbox (Ads Off)</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-white/70 cursor-pointer hover:text-white">
                    <input
                      type="checkbox"
                      checked={movieForm.available_for_resellers}
                      onChange={(e) => setMovieForm({ ...movieForm, available_for_resellers: e.target.checked })}
                      className="w-3.5 h-3.5 rounded accent-cyan-500"
                    />
                    <span>Available to Resellers</span>
                  </label>
                </div>

                {/* Add to Home Page (Free Section) Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-gradient-to-r from-emerald-950/45 via-slate-900/60 to-amber-950/30 border border-emerald-500/25">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={!!movieForm.featured_on_home}
                      onChange={(e) => setMovieForm({ ...movieForm, featured_on_home: e.target.checked })}
                      className="w-4 h-4 accent-emerald-400 rounded"
                    />
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Sparkles size={14} className="text-amber-400" />
                      <span className="text-xs font-bold text-white">Add to Home Page (Show in Free Section)</span>
                      <span className="text-[10px] text-emerald-300/80 font-medium">— Home screen par ye movie directly nazar aayegi</span>
                    </div>
                  </label>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    onClick={handleSaveMovie}
                    className="px-5 py-2.5 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-black font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-[0_0_15px_rgba(6,182,212,0.4)] cursor-pointer"
                  >
                    {editingMovieId ? <Save size={14} /> : <Plus size={14} />}
                    <span>{editingMovieId ? 'Update Movie' : 'Add Free Movie'}</span>
                  </button>
                </div>
              </div>

              {/* Movie List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase text-white/60">
                    Existing Free Movies ({freeMovies.length})
                  </h4>
                  <div className="w-64">
                    <input
                      type="text"
                      placeholder="Search movies..."
                      value={movieSearchQuery}
                      onChange={(e) => setMovieSearchQuery(e.target.value)}
                      className="w-full px-3 py-1.5 bg-black/40 border border-white/10 rounded-lg text-xs text-white outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {freeMovies
                    .filter(m => !movieSearchQuery || m.name?.toLowerCase().includes(movieSearchQuery.toLowerCase()))
                    .map((m) => (
                      <div
                        key={m.id}
                        className="p-3 rounded-xl bg-slate-900/50 border border-white/10 hover:border-cyan-500/40 flex items-center justify-between gap-3 transition-all"
                      >
                        <img
                          src={m.poster_url || 'https://picsum.photos/seed/movie/100/150'}
                          alt={m.name}
                          className="w-12 h-16 rounded-lg object-cover bg-black/50 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                        <div className="flex-1 min-w-0">
                          <h5 className="text-xs font-bold text-white truncate">{m.name}</h5>
                          <div className="flex items-center gap-2 text-[10px] text-white/50 mt-1 flex-wrap">
                            {(m.is_embed || m.is_webpage) && <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[9px] font-bold">{m.is_webpage ? 'EMBED / WEBPAGE' : 'EMBED'}</span>}
                            {m.password && <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold">LOCK</span>}
                            {m.available_for_resellers !== false && <span className="text-emerald-400">Reseller OK</span>}
                            {m.release_at && new Date(m.release_at).getTime() > Date.now() && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-violet-500/20 text-violet-300 border border-violet-400/35">
                                <Lock size={10} />
                                Upcoming: {new Date(m.release_at).toLocaleString()}
                              </span>
                            )}
                            {m.expires_at ? (
                              (() => {
                                const isExp = new Date(m.expires_at).getTime() <= Date.now();
                                return (
                                  <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                    isExp 
                                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30' 
                                      : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                  }`}>
                                    <Clock size={10} />
                                    {isExp ? 'EXPIRED (Hidden)' : `Expires: ${new Date(m.expires_at).toLocaleDateString()}`}
                                  </span>
                                );
                              })()
                            ) : (
                              <span className="text-white/30 text-[9px]">Permanent</span>
                            )}
                          </div>
                          {/* Live Views Counter & Viewers Badge */}
                          {(() => {
                            const viewInfo = getMediaViewsInfo(m, 'movie');
                            return (
                              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 text-[10px] font-black tracking-wide">
                                  <Eye size={11} className="text-cyan-400" />
                                  <span>{viewInfo.views} {viewInfo.views === 1 ? 'View' : 'Views'}</span>
                                </span>
                                {viewInfo.usersCount > 0 ? (
                                  <button
                                    onClick={() => setSelectedMediaViewers({
                                      title: m.name,
                                      category: 'Movie',
                                      views: viewInfo.views,
                                      users: viewInfo.usersList
                                    })}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold cursor-pointer transition-colors"
                                    title={`Click to view user list (${viewInfo.usersList.join(', ')})`}
                                  >
                                    <Users size={10} className="text-emerald-400" />
                                    <span>{viewInfo.usersCount} {viewInfo.usersCount === 1 ? 'User' : 'Users'}</span>
                                  </button>
                                ) : (
                                  <span className="text-[9px] text-white/30 italic">No users yet</span>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                        <div className="flex flex-col items-end gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              try {
                                await updateDoc(doc(db, 'free_movies', m.id), {
                                  featured_on_home: !m.featured_on_home
                                });
                              } catch (err: any) {
                                alert('Failed to update home status: ' + err.message);
                              }
                            }}
                            className={`px-2 py-1 rounded-lg text-[9.5px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer ${
                              m.featured_on_home
                                ? 'bg-gradient-to-r from-emerald-500 to-cyan-500 text-black shadow-[0_0_12px_rgba(16,185,129,0.45)] border border-emerald-300'
                                : 'bg-white/5 hover:bg-white/10 text-white/55 hover:text-white border border-white/10'
                            }`}
                            title={m.featured_on_home ? 'Shown on Home Page Free Section (Click to Remove)' : 'Click to Add this movie to Home Page Free Section'}
                          >
                            <Sparkles size={10} className={m.featured_on_home ? 'text-black' : 'text-white/40'} />
                            <span>{m.featured_on_home ? 'ON HOME' : 'Add to Home'}</span>
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleEditMovieClick(m)}
                              className="p-1.5 rounded-lg bg-white/5 hover:bg-cyan-500/20 text-white/70 hover:text-cyan-400 cursor-pointer"
                              title="Edit Movie"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              onClick={() => handleDeleteMovieClick(m.id)}
                              className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-white/70 hover:text-rose-400 cursor-pointer"
                              title="Delete Movie"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 3: FREE WEB SERIES */}
          {activeTab === 'free_series' && (
            <div className="space-y-6">
              {/* Add / Edit Series Box */}
              <div className="p-5 rounded-2xl bg-slate-900/70 border border-purple-500/30 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black uppercase tracking-wider text-purple-400 flex items-center gap-2">
                    <Tv size={16} />
                    <span>{editingSeriesId ? 'Edit Web Series' : 'Add New Web Series'}</span>
                  </h3>
                  {editingSeriesId && (
                    <button
                      onClick={() => {
                        setEditingSeriesId(null);
                        setSeriesForm({
                          tmdb_id: '',
                          name: '',
                          poster_url: '',
                          play_url: '',
                          download_url: '',
                          playlist_url: '',
                          is_embed: false,
                          is_webpage: false,
                          sandbox_disabled: false,
                          iframe_cropping: false,
                          show_live_viewer_count: false,
                          password: '',
                          available_for_resellers: true,
                          expires_at: '',
                          duration_days: 'none',
                          release_at: '',
                          release_duration_hours: 'none',
                          featured_on_home: false,
                          episodes: []
                        });
                      }}
                      className="text-xs text-rose-400 hover:underline font-bold"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                {/* TMDB Quick Autofill */}
                <div className="flex items-center gap-2 p-3 bg-black/40 rounded-xl border border-white/10">
                  <Sparkles size={16} className="text-purple-400 shrink-0" />
                  <input
                    type="text"
                    placeholder="Enter TMDB Series ID (e.g. 1399 for Game of Thrones) for auto title & poster"
                    value={seriesForm.tmdb_id}
                    onChange={(e) => setSeriesForm({ ...seriesForm, tmdb_id: e.target.value })}
                    className="flex-1 bg-transparent border-0 text-xs text-white placeholder:text-white/30 outline-none"
                  />
                  <button
                    onClick={handleFetchSeriesTmdb}
                    disabled={isFetchingSeriesTmdb}
                    className="px-3 py-1.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 text-xs font-bold border border-purple-500/30 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    {isFetchingSeriesTmdb ? <RefreshCw size={12} className="animate-spin" /> : <Search size={12} />}
                    <span>Auto Fetch TMDB</span>
                  </button>
                </div>

                {/* Main Series Fields */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Series Name *</label>
                    <input
                      type="text"
                      placeholder="e.g. Mirzapur Season 3"
                      value={seriesForm.name}
                      onChange={(e) => setSeriesForm({ ...seriesForm, name: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-purple-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Poster Image URL *</label>
                    <input
                      type="text"
                      placeholder="https://..."
                      value={seriesForm.poster_url}
                      onChange={(e) => setSeriesForm({ ...seriesForm, poster_url: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-purple-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Direct Stream / Embed Link</label>
                    <input
                      type="text"
                      placeholder="Single video URL or leave empty if using episodes"
                      value={seriesForm.play_url}
                      onChange={(e) => setSeriesForm({ ...seriesForm, play_url: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-purple-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Playlist M3U URL (Optional)</label>
                    <input
                      type="text"
                      placeholder="https://...playlist.m3u"
                      value={seriesForm.playlist_url}
                      onChange={(e) => setSeriesForm({ ...seriesForm, playlist_url: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-purple-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Password Protection (Optional)</label>
                    <input
                      type="text"
                      placeholder="Leave blank for public access"
                      value={seriesForm.password}
                      onChange={(e) => setSeriesForm({ ...seriesForm, password: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-purple-400 outline-none"
                    />
                  </div>
                </div>

                {/* Expiry Timer Controls (Timer / Availability Setting for Series) */}
                <div className="p-3.5 rounded-xl bg-gradient-to-r from-purple-500/10 via-pink-500/10 to-indigo-500/10 border border-purple-500/30 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-black uppercase text-purple-300 flex items-center gap-1.5 tracking-wider">
                      <Clock size={14} className="text-purple-400" />
                      <span>Availability Duration / Expiry Timer (Self-Destruct Timer)</span>
                    </span>
                    <span className="text-[10px] text-white/50">
                      Timer khatam hone par ye web series users se automatic invisible ho jayegi
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 items-end">
                    <div className="md:col-span-2">
                      <label className="text-[10px] font-bold text-white/80 uppercase">Preset Duration (Days Timer)</label>
                      <select
                        value={seriesForm.duration_days}
                        onChange={(e) => {
                          const val = e.target.value;
                          let exp = seriesForm.expires_at;
                          if (val !== 'none' && val !== 'custom') {
                            const d = parseFloat(val);
                            if (!isNaN(d) && d > 0) {
                              exp = new Date(Date.now() + d * 24 * 60 * 60 * 1000).toISOString().slice(0, 16);
                            }
                          } else if (val === 'none') {
                            exp = '';
                          }
                          setSeriesForm({ ...seriesForm, duration_days: val, expires_at: exp });
                        }}
                        className="w-full mt-1 px-3 py-2 bg-black/60 border border-purple-500/30 rounded-xl text-xs text-white focus:border-purple-400 outline-none cursor-pointer"
                      >
                        <option value="none">Permanent (No Expiry / Hamesha Rahegi)</option>
                        <option value="1">1 Day (24 Hours / 1 Din)</option>
                        <option value="2">2 Days (48 Hours / 2 Din)</option>
                        <option value="3">3 Days (72 Hours / 3 Din)</option>
                        <option value="4">4 Days (96 Hours / 4 Din)</option>
                        <option value="7">7 Days (1 Week / 1 Hafta)</option>
                        <option value="14">14 Days (2 Weeks)</option>
                        <option value="30">30 Days (1 Month)</option>
                        <option value="custom">Custom Date & Time (Apni marzi ki tareekh)</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="text-[10px] font-bold text-white/80 uppercase">Exact Expiry Date & Time</label>
                      <input
                        type="datetime-local"
                        value={seriesForm.expires_at ? (seriesForm.expires_at.includes('T') ? seriesForm.expires_at.slice(0, 16) : seriesForm.expires_at) : ''}
                        onChange={(e) => {
                          setSeriesForm({
                            ...seriesForm,
                            expires_at: e.target.value ? new Date(e.target.value).toISOString() : '',
                            duration_days: 'custom'
                          });
                        }}
                        placeholder="Select expiry date"
                        className="w-full mt-1 px-3 py-2 bg-black/60 border border-purple-500/30 rounded-xl text-xs text-white focus:border-purple-400 outline-none"
                      />
                    </div>
                  </div>

                  {seriesForm.expires_at && (
                    <div className="flex items-center gap-2 text-[11px] text-purple-200 bg-purple-500/10 px-3 py-1.5 rounded-lg border border-purple-500/20">
                      <Clock size={12} className="text-purple-400 shrink-0" />
                      <span>
                        Series will expire and hide on: <strong className="text-white font-mono">{new Date(seriesForm.expires_at).toLocaleString()}</strong>
                      </span>
                    </div>
                  )}
                </div>

                {/* Upcoming Release Timer Controls for Series (Show Now, Unlock Later) */}
                <div className="p-3.5 rounded-xl bg-gradient-to-r from-violet-500/10 via-indigo-500/10 to-emerald-500/10 border border-violet-400/35 space-y-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <span className="text-xs font-black uppercase text-violet-300 flex items-center gap-1.5 tracking-wider">
                      <Lock size={14} className="text-violet-400" />
                      <span>Upcoming Release Timer (Watch After X Hours)</span>
                    </span>
                    <span className="text-[10px] text-white/55">
                      Series users ko show hogi, lekin timer khatam hone ke baad play hogi
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-3 items-end">
                    <div className="md:col-span-2">
                      <label className="text-[10px] font-bold text-white/80 uppercase">Preset Unlock Delay (Hours Timer)</label>
                      <select
                        value={seriesForm.release_duration_hours}
                        onChange={(e) => {
                          const val = e.target.value;
                          let rel = seriesForm.release_at;
                          if (val !== 'none' && val !== 'custom') {
                            const h = parseFloat(val);
                            if (!isNaN(h) && h > 0) {
                              rel = new Date(Date.now() + h * 60 * 60 * 1000).toISOString();
                            }
                          } else if (val === 'none') {
                            rel = '';
                          }
                          setSeriesForm({ ...seriesForm, release_duration_hours: val, release_at: rel });
                        }}
                        className="w-full mt-1 px-3 py-2 bg-black/60 border border-violet-400/30 rounded-xl text-xs text-white focus:border-violet-400 outline-none cursor-pointer"
                      >
                        <option value="none">Instant Play (No Wait / Abhi Dekh Sakte Hain)</option>
                        <option value="0.5">30 Minutes (Aadha Ghanta)</option>
                        <option value="1">1 Hour (1 Ghanta)</option>
                        <option value="2">2 Hours (2 Ghante)</option>
                        <option value="3">3 Hours (3 Ghante)</option>
                        <option value="5">5 Hours (5 Ghante)</option>
                        <option value="6">6 Hours (6 Ghante)</option>
                        <option value="12">12 Hours (12 Ghante)</option>
                        <option value="24">24 Hours (1 Day / 1 Din)</option>
                        <option value="48">48 Hours (2 Days / 2 Din)</option>
                        <option value="72">72 Hours (3 Days / 3 Din)</option>
                        <option value="168">7 Days (1 Week / 1 Hafta)</option>
                        <option value="custom">Custom Date & Time (Apni marzi ka waqt)</option>
                      </select>
                    </div>

                    <div className="md:col-span-2">
                      <label className="text-[10px] font-bold text-white/80 uppercase">Exact Release / Unlock Date & Time</label>
                      <input
                        type="datetime-local"
                        value={toLocalDateTimeInput(seriesForm.release_at)}
                        onChange={(e) => {
                          setSeriesForm({
                            ...seriesForm,
                            release_at: e.target.value ? new Date(e.target.value).toISOString() : '',
                            release_duration_hours: e.target.value ? 'custom' : 'none'
                          });
                        }}
                        className="w-full mt-1 px-3 py-2 bg-black/60 border border-violet-400/30 rounded-xl text-xs text-white focus:border-violet-400 outline-none"
                      />
                    </div>
                  </div>

                  {seriesForm.release_at && (
                    <div className="flex items-center gap-2 text-[11px] text-violet-200 bg-violet-500/10 px-3 py-1.5 rounded-lg border border-violet-400/25">
                      <Sparkles size={12} className="text-violet-300 shrink-0" />
                      <span>
                        Series users ko show hogi aur play karne ke liye unlock hogi on:{' '}
                        <strong className="text-white font-mono">{new Date(seriesForm.release_at).toLocaleString()}</strong>
                      </span>
                    </div>
                  )}
                </div>

                {/* Manual Episode Builder */}
                <div className="p-4 rounded-xl bg-black/50 border border-white/10 space-y-3">
                  <h4 className="text-xs font-black uppercase tracking-wider text-purple-300 flex items-center justify-between">
                    <span>Manual Episode Manager ({seriesForm.episodes?.length || 0} episodes)</span>
                  </h4>
                  <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                    <input
                      type="number"
                      placeholder="Season"
                      value={manualEpisode.season}
                      onChange={(e) => setManualEpisode({ ...manualEpisode, season: e.target.value })}
                      className="px-2.5 py-1.5 bg-slate-900 border border-white/10 rounded-lg text-xs text-white outline-none"
                    />
                    <input
                      type="number"
                      placeholder="Ep #"
                      value={manualEpisode.episode_num}
                      onChange={(e) => setManualEpisode({ ...manualEpisode, episode_num: e.target.value })}
                      className="px-2.5 py-1.5 bg-slate-900 border border-white/10 rounded-lg text-xs text-white outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Title (Optional)"
                      value={manualEpisode.title}
                      onChange={(e) => setManualEpisode({ ...manualEpisode, title: e.target.value })}
                      className="px-2.5 py-1.5 bg-slate-900 border border-white/10 rounded-lg text-xs text-white outline-none"
                    />
                    <input
                      type="text"
                      placeholder="Stream Play URL *"
                      value={manualEpisode.play_url}
                      onChange={(e) => setManualEpisode({ ...manualEpisode, play_url: e.target.value })}
                      className="px-2.5 py-1.5 bg-slate-900 border border-white/10 rounded-lg text-xs text-white outline-none"
                    />
                    <button
                      type="button"
                      onClick={handleAddManualEpisode}
                      className="px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 text-white font-bold text-xs flex items-center justify-center gap-1 cursor-pointer"
                    >
                      <Plus size={14} />
                      <span>Add Ep</span>
                    </button>
                  </div>

                  {/* List of episodes */}
                  {seriesForm.episodes && seriesForm.episodes.length > 0 && (
                    <div className="max-h-36 overflow-y-auto space-y-1 pr-1">
                      {seriesForm.episodes.map((ep) => (
                        <div
                          key={ep.id}
                          className="flex items-center justify-between px-3 py-1.5 bg-white/5 rounded-lg text-xs text-white/80"
                        >
                          <span className="font-mono text-purple-400 font-bold">
                            S{ep.season}:E{ep.episode_num}
                          </span>
                          <span className="truncate max-w-[200px] text-white/90">{ep.title}</span>
                          <span className="truncate max-w-[150px] text-white/40 font-mono text-[10px]">{ep.play_url}</span>
                          <button
                            type="button"
                            onClick={() => handleRemoveManualEpisode(ep.id)}
                            className="text-rose-400 hover:text-rose-300 p-1"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Checkbox Options */}
                <div className="flex flex-wrap gap-4 pt-1">
                  <label className="flex items-center gap-2 text-xs text-white/75 cursor-pointer hover:text-white">
                    <input
                      type="checkbox"
                      checked={!!(seriesForm.is_embed || seriesForm.is_webpage)}
                      onChange={(e) => setSeriesForm({ ...seriesForm, is_embed: e.target.checked, is_webpage: e.target.checked })}
                      className="w-3.5 h-3.5 rounded accent-purple-500"
                    />
                    <span>Embed / Webpage</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-white/70 cursor-pointer hover:text-white" title="Crops 90px top frame to hide website banners, headers, and ads">
                    <input
                      type="checkbox"
                      checked={seriesForm.iframe_cropping}
                      onChange={(e) => setSeriesForm({ ...seriesForm, iframe_cropping: e.target.checked })}
                      className="w-3.5 h-3.5 rounded accent-amber-500"
                    />
                    <span className="text-amber-300 font-semibold">Crop Video Frame (Hide Headers/Ads)</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-white/70 cursor-pointer hover:text-white" title="Sandbox mode blocks popup ads and unwanted redirects inside embed/webpage streams">
                    <input
                      type="checkbox"
                      checked={!seriesForm.sandbox_disabled}
                      onChange={(e) => setSeriesForm({ ...seriesForm, sandbox_disabled: !e.target.checked })}
                      className="w-3.5 h-3.5 rounded accent-emerald-500"
                    />
                    <span className="text-emerald-400 font-semibold">Anti-Ad Sandbox (Ads Off)</span>
                  </label>
                  <label className="flex items-center gap-2 text-xs text-white/70 cursor-pointer hover:text-white">
                    <input
                      type="checkbox"
                      checked={seriesForm.available_for_resellers}
                      onChange={(e) => setSeriesForm({ ...seriesForm, available_for_resellers: e.target.checked })}
                      className="w-3.5 h-3.5 rounded accent-purple-500"
                    />
                    <span>Available to Resellers</span>
                  </label>
                </div>

                {/* Add to Home Page (Free Section) Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-gradient-to-r from-purple-950/45 via-slate-900/60 to-emerald-950/30 border border-purple-400/25">
                  <label className="flex items-center gap-2.5 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={!!seriesForm.featured_on_home}
                      onChange={(e) => setSeriesForm({ ...seriesForm, featured_on_home: e.target.checked })}
                      className="w-4 h-4 accent-purple-400 rounded"
                    />
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <Sparkles size={14} className="text-amber-400" />
                      <span className="text-xs font-bold text-white">Add to Home Page (Show in Free Section)</span>
                      <span className="text-[10px] text-purple-200/80 font-medium">— Home screen par ye web series directly nazar aayegi</span>
                    </div>
                  </label>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    onClick={handleSaveSeries}
                    className="px-5 py-2.5 rounded-xl bg-purple-600 hover:bg-purple-500 text-white font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-[0_0_15px_rgba(168,85,247,0.4)] cursor-pointer"
                  >
                    {editingSeriesId ? <Save size={14} /> : <Plus size={14} />}
                    <span>{editingSeriesId ? 'Update Series' : 'Add Web Series'}</span>
                  </button>
                </div>
              </div>

              {/* Series List */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-black uppercase text-white/60">
                    Existing Web Series ({freeSeries.length})
                  </h4>
                  <div className="w-64">
                    <input
                      type="text"
                      placeholder="Search series..."
                      value={seriesSearchQuery}
                      onChange={(e) => setSeriesSearchQuery(e.target.value)}
                      className="w-full px-3 py-1.5 bg-black/40 border border-white/10 rounded-lg text-xs text-white outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {freeSeries
                    .filter(s => !seriesSearchQuery || s.name?.toLowerCase().includes(seriesSearchQuery.toLowerCase()))
                    .map((s) => (
                      <div
                        key={s.id}
                        className="p-3 rounded-xl bg-slate-900/50 border border-white/10 hover:border-purple-500/40 flex items-center justify-between gap-3 transition-all"
                      >
                        <img
                          src={s.poster_url || 'https://picsum.photos/seed/series/100/150'}
                          alt={s.name}
                          className="w-12 h-16 rounded-lg object-cover bg-black/50 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                        <div className="flex-1 min-w-0">
                          <h5 className="text-xs font-bold text-white truncate">{s.name}</h5>
                          <div className="flex items-center gap-2 text-[10px] text-white/50 mt-1 flex-wrap">
                            {(s.is_embed || s.is_webpage) && <span className="px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 text-[9px] font-bold">{s.is_webpage ? 'EMBED / WEBPAGE' : 'EMBED'}</span>}
                            {s.episodes?.length > 0 && <span className="text-purple-400 font-bold">{s.episodes.length} Episodes</span>}
                            {s.playlist_url && <span className="text-cyan-400 font-bold">M3U Playlist</span>}
                            {s.password && <span className="px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 text-[9px] font-bold">LOCK</span>}
                            {s.release_at && new Date(s.release_at).getTime() > Date.now() && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-violet-500/20 text-violet-300 border border-violet-400/35">
                                <Lock size={10} />
                                Upcoming: {new Date(s.release_at).toLocaleString()}
                              </span>
                            )}
                            {s.expires_at ? (
                              (() => {
                                const isExp = new Date(s.expires_at).getTime() <= Date.now();
                                return (
                                  <span className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9px] font-bold ${
                                    isExp 
                                      ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30' 
                                      : 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                                  }`}>
                                    <Clock size={10} />
                                    {isExp ? 'EXPIRED (Hidden)' : `Expires: ${new Date(s.expires_at).toLocaleDateString()}`}
                                  </span>
                                );
                              })()
                            ) : (
                              <span className="text-white/30 text-[9px]">Permanent</span>
                            )}
                          </div>
                          {/* Live Views Counter & Viewers Badge */}
                          {(() => {
                            const viewInfo = getMediaViewsInfo(s, 'series');
                            return (
                              <div className="flex flex-wrap items-center gap-1.5 mt-2">
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 border border-purple-500/30 text-[10px] font-black tracking-wide">
                                  <Eye size={11} className="text-purple-400" />
                                  <span>{viewInfo.views} {viewInfo.views === 1 ? 'View' : 'Views'}</span>
                                </span>
                                {viewInfo.usersCount > 0 ? (
                                  <button
                                    onClick={() => setSelectedMediaViewers({
                                      title: s.name,
                                      category: 'Web Series',
                                      views: viewInfo.views,
                                      users: viewInfo.usersList
                                    })}
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold cursor-pointer transition-colors"
                                    title={`Click to view user list (${viewInfo.usersList.join(', ')})`}
                                  >
                                    <Users size={10} className="text-emerald-400" />
                                    <span>{viewInfo.usersCount} {viewInfo.usersCount === 1 ? 'User' : 'Users'}</span>
                                  </button>
                                ) : (
                                  <span className="text-[9px] text-white/30 italic">No users yet</span>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                        <div className="flex flex-col items-end gap-2 shrink-0">
                          <button
                            type="button"
                            onClick={async (e) => {
                              e.stopPropagation();
                              try {
                                await updateDoc(doc(db, 'free_series', s.id), {
                                  featured_on_home: !s.featured_on_home
                                });
                              } catch (err: any) {
                                alert('Failed to update home status: ' + err.message);
                              }
                            }}
                            className={`px-2 py-1 rounded-lg text-[9.5px] font-black uppercase tracking-wider flex items-center gap-1 transition-all cursor-pointer ${
                              s.featured_on_home
                                ? 'bg-gradient-to-r from-purple-500 to-emerald-400 text-black shadow-[0_0_12px_rgba(168,85,247,0.45)] border border-purple-300'
                                : 'bg-white/5 hover:bg-white/10 text-white/55 hover:text-white border border-white/10'
                            }`}
                            title={s.featured_on_home ? 'Shown on Home Page Free Section (Click to Remove)' : 'Click to Add this series to Home Page Free Section'}
                          >
                            <Sparkles size={10} className={s.featured_on_home ? 'text-black' : 'text-white/40'} />
                            <span>{s.featured_on_home ? 'ON HOME' : 'Add to Home'}</span>
                          </button>
                          <div className="flex items-center gap-1">
                            <button
                              onClick={() => handleEditSeriesClick(s)}
                              className="p-1.5 rounded-lg bg-white/5 hover:bg-purple-500/20 text-white/70 hover:text-purple-400 cursor-pointer"
                              title="Edit Series"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              onClick={() => handleDeleteSeriesClick(s.id)}
                              className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-white/70 hover:text-rose-400 cursor-pointer"
                              title="Delete Series"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 4: LIVE EVENTS */}
          {activeTab === 'live_events' && (
            <div className="space-y-6">
              {/* Add / Edit Live Event */}
              <div className="p-5 rounded-2xl bg-slate-900/70 border border-rose-500/30 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black uppercase tracking-wider text-rose-400 flex items-center gap-2">
                    <Radio size={16} />
                    <span>{editingLiveEventId ? 'Edit Live Event' : 'Add New Live Event / Sports Stream'}</span>
                  </h3>
                  {editingLiveEventId && (
                    <button
                      onClick={() => {
                        setEditingLiveEventId(null);
                        setLiveEventForm({
                          name: '',
                          poster_url: '',
                          available_for_resellers: true,
                          channels: [{ name: 'Urdu', play_url: '', is_embed: false, is_mpd: false, is_webpage: false, sandbox_disabled: false, iframe_cropping: false, show_live_viewer_count: false }]
                        });
                      }}
                      className="text-xs text-rose-400 hover:underline font-bold"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Event Title *</label>
                    <input
                      type="text"
                      placeholder="e.g. PAK vs IND Live T20"
                      value={liveEventForm.name}
                      onChange={(e) => setLiveEventForm({ ...liveEventForm, name: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-rose-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Event Poster / Banner Image URL *</label>
                    <input
                      type="text"
                      placeholder="https://..."
                      value={liveEventForm.poster_url}
                      onChange={(e) => setLiveEventForm({ ...liveEventForm, poster_url: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-rose-400 outline-none"
                    />
                  </div>
                </div>

                {/* 1-Click Feature on Home Screen Toggle */}
                <div className="flex flex-wrap items-center justify-between gap-3 p-3 rounded-xl bg-gradient-to-r from-rose-950/40 via-slate-900/60 to-amber-950/30 border border-white/10">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={!!liveEventForm.featured_on_home}
                      onChange={(e) => setLiveEventForm({ ...liveEventForm, featured_on_home: e.target.checked })}
                      className="w-4 h-4 accent-amber-500 rounded"
                    />
                    <div className="flex items-center gap-1.5">
                      <Sparkles size={14} className="text-amber-400 animate-pulse" />
                      <span className="text-xs font-bold text-white">Add to Home Page (Show in Free Section)</span>
                    </div>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={liveEventForm.available_for_resellers !== false}
                      onChange={(e) => setLiveEventForm({ ...liveEventForm, available_for_resellers: e.target.checked })}
                      className="w-3.5 h-3.5 accent-rose-500 rounded"
                    />
                    <span className="text-xs text-white/70">Available for Resellers</span>
                  </label>
                </div>

                {/* Multi Channels */}
                <div className="p-4 rounded-xl bg-black/50 border border-white/10 space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-white/80">
                      Multi-Audio / Multi-Server Channels ({liveEventForm.channels.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setLiveEventForm({
                          ...liveEventForm,
                          channels: [
                            ...liveEventForm.channels,
                            { name: `Server ${liveEventForm.channels.length + 1}`, play_url: '', is_embed: false, is_mpd: false, is_webpage: false, sandbox_disabled: false, iframe_cropping: false, show_live_viewer_count: false, drm_license_url: '' }
                          ]
                        });
                      }}
                      className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 text-[11px] font-bold border border-rose-500/30 flex items-center gap-1 cursor-pointer"
                    >
                      <Plus size={12} />
                      <span>Add Channel</span>
                    </button>
                  </div>

                  <div className="space-y-2">
                    {liveEventForm.channels.map((ch, idx) => (
                      <div key={idx} className="p-3 bg-white/5 rounded-xl border border-white/5 space-y-2">
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            placeholder="Channel Name (e.g. Urdu HD, Hindi, PTV Sports)"
                            value={ch.name}
                            onChange={(e) => {
                              const updated = [...liveEventForm.channels];
                              updated[idx].name = e.target.value;
                              setLiveEventForm({ ...liveEventForm, channels: updated });
                            }}
                            className="w-1/3 px-2.5 py-1.5 bg-slate-900 border border-white/10 rounded-lg text-xs text-white outline-none"
                          />
                          <input
                            type="text"
                            placeholder="Stream URL (m3u8, mpd, embed url)"
                            value={ch.play_url}
                            onChange={(e) => {
                              const updated = [...liveEventForm.channels];
                              updated[idx].play_url = e.target.value;
                              setLiveEventForm({ ...liveEventForm, channels: updated });
                            }}
                            className="flex-1 px-2.5 py-1.5 bg-slate-900 border border-white/10 rounded-lg text-xs text-white outline-none"
                          />
                          {liveEventForm.channels.length > 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                setLiveEventForm({
                                  ...liveEventForm,
                                  channels: liveEventForm.channels.filter((_, i) => i !== idx)
                                });
                              }}
                              className="text-rose-400 p-1 hover:text-rose-300"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>

                        {/* Channel Options */}
                        <div className="flex flex-wrap items-center gap-3 text-[11px] text-white/70 pt-1">
                          <label className="flex items-center gap-1.5 cursor-pointer hover:text-white">
                            <input
                              type="checkbox"
                              checked={!!ch.is_embed}
                              onChange={(e) => {
                                const updated = [...liveEventForm.channels];
                                updated[idx].is_embed = e.target.checked;
                                updated[idx].is_webpage = e.target.checked;
                                setLiveEventForm({ ...liveEventForm, channels: updated });
                              }}
                              className="w-3.5 h-3.5 accent-rose-500 rounded"
                            />
                            <span>Embed / Webpage</span>
                          </label>

                          <label className="flex items-center gap-1.5 cursor-pointer hover:text-white">
                            <input
                              type="checkbox"
                              checked={!!ch.is_mpd}
                              onChange={(e) => {
                                const updated = [...liveEventForm.channels];
                                updated[idx].is_mpd = e.target.checked;
                                setLiveEventForm({ ...liveEventForm, channels: updated });
                              }}
                              className="w-3.5 h-3.5 accent-rose-500 rounded"
                            />
                            <span>MPD (Dash)</span>
                          </label>

                          {/* Crop Video Frame Option (Hide Ads/Headers) */}
                          <label className="flex items-center gap-1.5 cursor-pointer hover:text-white" title="Crops 90px top frame to hide website banners, headers, and ads">
                            <input
                              type="checkbox"
                              checked={!!ch.iframe_cropping}
                              onChange={(e) => {
                                const updated = [...liveEventForm.channels];
                                updated[idx].iframe_cropping = e.target.checked;
                                setLiveEventForm({ ...liveEventForm, channels: updated });
                              }}
                              className="w-3.5 h-3.5 accent-amber-500 rounded"
                            />
                            <span className="text-amber-300 font-semibold">Crop Video (Hide Ads/Headers)</span>
                          </label>

                          {/* Anti-Ad Sandbox Option (Ads Off) */}
                          <label className="flex items-center gap-1.5 cursor-pointer hover:text-white" title="Sandbox mode blocks popup ads and unwanted redirects inside iframe streams">
                            <input
                              type="checkbox"
                              checked={!ch.sandbox_disabled}
                              onChange={(e) => {
                                const updated = [...liveEventForm.channels];
                                updated[idx].sandbox_disabled = !e.target.checked;
                                setLiveEventForm({ ...liveEventForm, channels: updated });
                              }}
                              className="w-3.5 h-3.5 accent-emerald-500 rounded"
                            />
                            <span className="text-emerald-400 font-semibold">Anti-Ad Sandbox (Ads Off)</span>
                          </label>

                          <label className="flex items-center gap-1.5 cursor-pointer hover:text-white">
                            <input
                              type="checkbox"
                              checked={!!ch.show_live_viewer_count}
                              onChange={(e) => {
                                const updated = [...liveEventForm.channels];
                                updated[idx].show_live_viewer_count = e.target.checked;
                                setLiveEventForm({ ...liveEventForm, channels: updated });
                              }}
                              className="w-3.5 h-3.5 accent-rose-500 rounded"
                            />
                            <span>Live Viewer Counter</span>
                          </label>
                        </div>

                        {/* Optional DRM License URL when MPD is selected */}
                        {ch.is_mpd && (
                          <div className="pt-1.5">
                            <input
                              type="text"
                              placeholder="DRM License URL / ClearKey (Optional for MPD/Dash)"
                              value={ch.drm_license_url || ''}
                              onChange={(e) => {
                                const updated = [...liveEventForm.channels];
                                updated[idx].drm_license_url = e.target.value;
                                setLiveEventForm({ ...liveEventForm, channels: updated });
                              }}
                              className="w-full px-2.5 py-1.5 bg-slate-900 border border-white/10 rounded-lg text-xs text-white placeholder:text-white/30 outline-none"
                            />
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    onClick={handleSaveLiveEvent}
                    className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-[0_0_15px_rgba(244,63,94,0.4)] cursor-pointer"
                  >
                    {editingLiveEventId ? <Save size={14} /> : <Plus size={14} />}
                    <span>{editingLiveEventId ? 'Update Live Event' : 'Add Live Event'}</span>
                  </button>
                </div>
              </div>

              {/* Live Events List */}
              <div className="space-y-3">
                <h4 className="text-xs font-black uppercase text-white/60">
                  Existing Live Events ({liveEvents.length})
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {liveEvents.map((evt) => (
                    <div
                      key={evt.id}
                      className="p-3 rounded-xl bg-slate-900/50 border border-white/10 hover:border-rose-500/40 flex items-center justify-between gap-3 transition-all"
                    >
                      <img
                        src={evt.poster_url || 'https://picsum.photos/seed/live/100/150'}
                        alt={evt.name}
                        className="w-14 h-16 rounded-lg object-cover bg-black/50 shrink-0"
                        referrerPolicy="no-referrer"
                      />
                      <div className="flex-1 min-w-0">
                        <h5 className="text-xs font-bold text-white truncate">{evt.name}</h5>
                        <p className="text-[10px] text-rose-400 font-bold mt-1">
                          {evt.channels?.length || 1} Channels
                        </p>
                        {/* Live Views Counter & Viewers Badge */}
                        {(() => {
                          const viewInfo = getMediaViewsInfo(evt, 'live_event');
                          return (
                            <div className="flex flex-wrap items-center gap-1.5 mt-2">
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-rose-500/20 text-rose-300 border border-rose-500/30 text-[10px] font-black tracking-wide">
                                <Eye size={11} className="text-rose-400" />
                                <span>{viewInfo.views} {viewInfo.views === 1 ? 'Stream View' : 'Stream Views'}</span>
                              </span>
                              {viewInfo.usersCount > 0 ? (
                                <button
                                  onClick={() => setSelectedMediaViewers({
                                    title: evt.name,
                                    category: 'Live Event / TV',
                                    views: viewInfo.views,
                                    users: viewInfo.usersList
                                  })}
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 border border-amber-500/30 text-[10px] font-bold cursor-pointer transition-colors"
                                  title={`Click to view user list (${viewInfo.usersList.join(', ')})`}
                                >
                                  <Users size={10} className="text-amber-400" />
                                  <span>{viewInfo.usersCount} {viewInfo.usersCount === 1 ? 'User' : 'Users'}</span>
                                </button>
                              ) : (
                                <span className="text-[9px] text-white/30 italic">No users yet</span>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                      <div className="flex flex-col items-end gap-2 shrink-0">
                        {/* 1-Click Feature on Home Screen Toggle */}
                        <button
                          type="button"
                          onClick={async (e) => {
                            e.stopPropagation();
                            try {
                              const nextVal = !evt.featured_on_home;
                              await updateDoc(doc(db, 'live_events', evt.id), {
                                featured_on_home: nextVal
                              });
                            } catch (err: any) {
                              alert('Failed to update home status: ' + err.message);
                            }
                          }}
                          className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer ${
                            evt.featured_on_home
                              ? 'bg-gradient-to-r from-amber-500 to-rose-600 text-white shadow-[0_0_12px_rgba(245,158,11,0.5)] border border-amber-400'
                              : 'bg-white/5 hover:bg-white/10 text-white/50 hover:text-white border border-white/10'
                          }`}
                          title={evt.featured_on_home ? "Active on Home Screen (Click to Unpin)" : "Click to Pin on Home Screen above trending"}
                        >
                          <Sparkles size={11} className={evt.featured_on_home ? "text-amber-200 animate-pulse" : "text-white/40"} />
                          <span>{evt.featured_on_home ? "★ ON HOME" : "Pin to Home"}</span>
                        </button>

                        <div className="flex items-center gap-1">
                          <button
                            onClick={() => handleEditLiveEventClick(evt)}
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-white/70 hover:text-rose-400 cursor-pointer"
                            title="Edit Event"
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            onClick={() => handleDeleteLiveEventClick(evt.id)}
                            className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-white/70 hover:text-rose-400 cursor-pointer"
                            title="Delete Event"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* TAB 5: RESELLERS MANAGEMENT */}
          {activeTab === 'resellers' && (
            <div className="space-y-6">
              {/* Add / Edit Reseller */}
              <div className="p-5 rounded-2xl bg-slate-900/70 border border-emerald-500/30 space-y-4">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black uppercase tracking-wider text-emerald-400 flex items-center gap-2">
                    <Users size={16} />
                    <span>{editingResellerId ? 'Edit Reseller License' : 'Create New Reseller License'}</span>
                  </h3>
                  {editingResellerId && (
                    <button
                      onClick={() => {
                        setEditingResellerId(null);
                        setResellerForm({
                          subdomain: '',
                          brand_name: '',
                          tagline: '',
                          whatsapp_number: '',
                          whatsapp_group_link: '',
                          whatsapp_channel_link: '',
                          logo_url: '',
                          server_url: '',
                          download_url: '',
                          proxy_url: '',
                          app_link: '',
                          password: '',
                          license_type: '1 Year'
                        });
                      }}
                      className="text-xs text-rose-400 hover:underline font-bold"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Subdomain / Domain Keyword *</label>
                    <input
                      type="text"
                      placeholder="e.g. star4k (accessed via ?r=star4k or domain)"
                      value={resellerForm.subdomain}
                      onChange={(e) => setResellerForm({ ...resellerForm, subdomain: e.target.value.toLowerCase().trim() })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-emerald-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Brand Name *</label>
                    <input
                      type="text"
                      placeholder="e.g. Star IPTV 4K"
                      value={resellerForm.brand_name}
                      onChange={(e) => setResellerForm({ ...resellerForm, brand_name: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-emerald-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Reseller Login Password *</label>
                    <input
                      type="text"
                      placeholder="Password for reseller login portal"
                      value={resellerForm.password}
                      onChange={(e) => setResellerForm({ ...resellerForm, password: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-emerald-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Tagline / Slogan</label>
                    <input
                      type="text"
                      placeholder="e.g. Premium HD Streaming"
                      value={resellerForm.tagline}
                      onChange={(e) => setResellerForm({ ...resellerForm, tagline: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-emerald-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">WhatsApp Number</label>
                    <input
                      type="text"
                      placeholder="+923001234567"
                      value={resellerForm.whatsapp_number}
                      onChange={(e) => setResellerForm({ ...resellerForm, whatsapp_number: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-emerald-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase flex items-center justify-between">
                      <span>WhatsApp Group / Community Link</span>
                      <span className="text-[9px] text-cyan-400 font-semibold lowercase">optional</span>
                    </label>
                    <input
                      type="url"
                      placeholder="https://chat.whatsapp.com/..."
                      value={resellerForm.whatsapp_group_link}
                      onChange={(e) => setResellerForm({ ...resellerForm, whatsapp_group_link: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-emerald-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase flex items-center justify-between">
                      <span>WhatsApp Channel Link</span>
                      <span className="text-[9px] text-emerald-400 font-semibold lowercase">optional</span>
                    </label>
                    <input
                      type="url"
                      placeholder="https://whatsapp.com/channel/..."
                      value={resellerForm.whatsapp_channel_link}
                      onChange={(e) => setResellerForm({ ...resellerForm, whatsapp_channel_link: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-emerald-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">License Duration</label>
                    <select
                      value={resellerForm.license_type}
                      onChange={(e) => setResellerForm({ ...resellerForm, license_type: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-emerald-400 outline-none"
                    >
                      <option value="1 Month">1 Month</option>
                      <option value="3 Months">3 Months</option>
                      <option value="6 Months">6 Months</option>
                      <option value="1 Year">1 Year</option>
                      <option value="Lifetime">Lifetime</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Custom Xtream Server URL</label>
                    <input
                      type="text"
                      placeholder="http://server.reseller.com:8080"
                      value={resellerForm.server_url}
                      onChange={(e) => setResellerForm({ ...resellerForm, server_url: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-emerald-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Custom Movie Download Server URL</label>
                    <input
                      type="text"
                      placeholder="https://download.reseller.com"
                      value={resellerForm.download_url}
                      onChange={(e) => setResellerForm({ ...resellerForm, download_url: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-emerald-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Custom APK / App Link</label>
                    <input
                      type="text"
                      placeholder="https://..."
                      value={resellerForm.app_link}
                      onChange={(e) => setResellerForm({ ...resellerForm, app_link: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-emerald-400 outline-none"
                    />
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-white/70 uppercase">Custom Brand Logo URL</label>
                    <input
                      type="text"
                      placeholder="https://..."
                      value={resellerForm.logo_url}
                      onChange={(e) => setResellerForm({ ...resellerForm, logo_url: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-emerald-400 outline-none"
                    />
                  </div>
                  <div className="sm:col-span-2 md:col-span-3">
                    <label className="text-[10px] font-bold text-white/70 uppercase flex items-center justify-between">
                      <span>Custom Video Streaming Proxy URL (Optional)</span>
                      <span className="text-white/40 font-normal lowercase text-[9px]">Leave empty to use global proxy</span>
                    </label>
                    <input
                      type="text"
                      placeholder="https://lb3.hdsj.store:2053/?url="
                      value={resellerForm.proxy_url || ''}
                      onChange={(e) => setResellerForm({ ...resellerForm, proxy_url: e.target.value })}
                      className="w-full mt-1 px-3 py-2 bg-black/50 border border-white/15 rounded-xl text-xs text-white focus:border-emerald-400 outline-none font-mono"
                    />
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    onClick={handleSaveReseller}
                    className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs uppercase tracking-wider flex items-center gap-2 shadow-[0_0_15px_rgba(16,185,129,0.4)] cursor-pointer"
                  >
                    {editingResellerId ? <Save size={14} /> : <Plus size={14} />}
                    <span>{editingResellerId ? 'Update Reseller' : 'Create Reseller'}</span>
                  </button>
                </div>
              </div>

              {/* Reseller List */}
              <div className="space-y-3">
                <h4 className="text-xs font-black uppercase text-white/60">
                  Active Resellers ({resellers.length})
                </h4>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {resellers.map((r) => {
                    const resellerPortalUrl = `${window.location.origin}?r=${r.subdomain}`;
                    return (
                      <div
                        key={r.id}
                        className="p-4 rounded-xl bg-slate-900/60 border border-white/10 hover:border-emerald-500/40 space-y-3 transition-all"
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <div className="flex items-center gap-2">
                              <h5 className="text-sm font-black text-white">{r.brand_name}</h5>
                              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[9px] font-bold">
                                {r.license_type || '1 Year'}
                              </span>
                            </div>
                            <p className="text-xs text-cyan-400 font-mono mt-0.5">
                              Subdomain Keyword: <b>{r.subdomain}</b>
                            </p>
                          </div>

                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleManageResellerApps(r)}
                              className="px-2 py-1.5 rounded-lg bg-cyan-500/15 hover:bg-cyan-500/25 text-cyan-300 border border-cyan-500/30 text-[10px] font-bold flex items-center gap-1 cursor-pointer whitespace-nowrap"
                              title="Add / Manage Separate Apps for this Reseller"
                            >
                              <Download size={12} />
                              <span>
                                Apps ({appDownloads.filter((a) => doesAppMatchReseller(a, r, false)).length})
                              </span>
                            </button>
                            <button
                              onClick={() => handleEditResellerClick(r)}
                              className="p-1.5 rounded-lg bg-white/5 hover:bg-emerald-500/20 text-white/70 hover:text-emerald-400 cursor-pointer"
                              title="Edit Reseller"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              onClick={() => handleDeleteResellerClick(r.id)}
                              className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-white/70 hover:text-rose-400 cursor-pointer"
                              title="Delete Reseller"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </div>

                        {/* Details */}
                        <div className="text-[11px] space-y-1.5 text-white/70 bg-black/40 p-3 rounded-xl border border-white/5 font-mono">
                          <div className="flex items-center justify-between">
                            <span className="text-white/40">Password:</span>
                            <span className="text-white font-bold">{r.password || 'Not set'}</span>
                          </div>
                          {r.whatsapp_number && (
                            <div className="flex items-center justify-between">
                              <span className="text-white/40">WhatsApp:</span>
                              <a 
                                href={`https://wa.me/${r.whatsapp_number.replace(/[^0-9]/g, '')}`} 
                                target="_blank" 
                                rel="noopener noreferrer" 
                                className="text-emerald-400 hover:underline font-bold flex items-center gap-1"
                              >
                                <span>{r.whatsapp_number}</span>
                                <ExternalLink size={10} />
                              </a>
                            </div>
                          )}
                          {r.whatsapp_group_link && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-white/40 shrink-0">Group/Community:</span>
                              <a 
                                href={r.whatsapp_group_link} 
                                target="_blank" 
                                rel="noopener noreferrer" 
                                className="text-cyan-400 hover:underline truncate max-w-[180px] font-bold flex items-center gap-1"
                                title={r.whatsapp_group_link}
                              >
                                <span className="truncate">{r.whatsapp_group_link}</span>
                                <ExternalLink size={10} className="shrink-0" />
                              </a>
                            </div>
                          )}
                          {r.whatsapp_channel_link && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-white/40 shrink-0">Channel:</span>
                              <a 
                                href={r.whatsapp_channel_link} 
                                target="_blank" 
                                rel="noopener noreferrer" 
                                className="text-emerald-300 hover:underline truncate max-w-[180px] font-bold flex items-center gap-1"
                                title={r.whatsapp_channel_link}
                              >
                                <span className="truncate">{r.whatsapp_channel_link}</span>
                                <ExternalLink size={10} className="shrink-0" />
                              </a>
                            </div>
                          )}
                          {r.server_url && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-white/40 shrink-0">Server:</span>
                              <span className="text-purple-300 truncate max-w-[180px]">{r.server_url}</span>
                            </div>
                          )}
                          {r.download_url && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-white/40 shrink-0">Download Host:</span>
                              <span className="text-pink-300 truncate max-w-[180px]">{r.download_url}</span>
                            </div>
                          )}
                          {r.app_link && (
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-white/40 shrink-0">App Link:</span>
                              <a 
                                href={r.app_link} 
                                target="_blank" 
                                rel="noopener noreferrer" 
                                className="text-amber-300 hover:underline truncate max-w-[180px] flex items-center gap-1"
                                title={r.app_link}
                              >
                                <span className="truncate">{r.app_link}</span>
                                <ExternalLink size={10} className="shrink-0" />
                              </a>
                            </div>
                          )}
                        </div>

                        {/* Portal Link Copy */}
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            readOnly
                            value={resellerPortalUrl}
                            className="flex-1 px-2.5 py-1.5 bg-black/60 border border-white/10 rounded-lg text-[10px] text-cyan-300 font-mono outline-none"
                          />
                          <button
                            onClick={() => handleCopy(resellerPortalUrl, `reseller_${r.id}`)}
                            className="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 text-xs font-bold border border-cyan-500/30 flex items-center gap-1 cursor-pointer"
                          >
                            {copiedKey === `reseller_${r.id}` ? <Check size={12} className="text-emerald-400" /> : <Copy size={12} />}
                            <span>{copiedKey === `reseller_${r.id}` ? 'Copied' : 'Copy'}</span>
                          </button>
                        </div>

                        {/* Reseller Traffic Stats Box (Daily & Total Visits) */}
                        {(() => {
                          const visitData = resellerVisits?.find(v => v.resellerId === r.id || v.id === r.id || v.subdomain === r.subdomain);
                          const todayStr = new Date().toISOString().split('T')[0];
                          const todayVisits = (visitData?.todayDate === todayStr) ? (Number(visitData?.todayVisits) || 0) : 0;
                          const totalVisits = Number(visitData?.totalVisits) || 0;
                          return (
                            <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
                              <div className="flex flex-col">
                                <span className="text-[9px] font-black text-emerald-400 uppercase tracking-wider flex items-center gap-1">
                                  <Activity size={10} className="animate-pulse" />
                                  <span>Today's Visits (Aaj)</span>
                                </span>
                                <span className="text-sm font-black text-white mt-0.5">{todayVisits.toLocaleString()}</span>
                              </div>
                              <div className="flex flex-col">
                                <span className="text-[9px] font-black text-cyan-400 uppercase tracking-wider flex items-center gap-1">
                                  <Globe size={10} />
                                  <span>Total Visits (Kul)</span>
                                </span>
                                <span className="text-sm font-black text-cyan-300 mt-0.5">{totalVisits.toLocaleString()}</span>
                              </div>
                            </div>
                          );
                        })()}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* TAB 7: APP DOWNLOADS & DOWNLOADER CODES */}
          {activeTab === 'apps' && (
            <div className="space-y-6">
              {/* Header Info */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-white/5">
                <div>
                  <h3 className="text-sm font-black uppercase tracking-wider text-cyan-400 flex items-center gap-2">
                    <Download size={16} />
                    <span>Manage Applications &amp; Reseller Apps ({appDownloads.length})</span>
                  </h3>
                  <p className="text-xs text-white/50 mt-0.5">
                    Add unlimited Play Store apps, Direct APKs, PC/Laptop software &amp; Downloader codes globally or separately for any reseller.
                  </p>
                </div>

                {appSaveMsg && (
                  <motion.div
                    initial={{ opacity: 0, scale: 0.9 }}
                    animate={{ opacity: 1, scale: 1 }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-emerald-500/20 text-emerald-400 text-xs font-bold border border-emerald-500/30"
                  >
                    <CheckCircle2 size={14} />
                    <span>{appSaveMsg}</span>
                  </motion.div>
                )}
              </div>

              {/* Form Container */}
              <form onSubmit={handleSaveApp} className="p-4 sm:p-5 rounded-2xl bg-slate-900/60 border border-white/10 space-y-4">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-xs font-bold uppercase tracking-wider text-white flex items-center gap-2">
                    {editingAppId ? <Edit2 size={14} className="text-amber-400" /> : <Plus size={14} className="text-cyan-400" />}
                    <span>{editingAppId ? 'Edit Application Details' : 'Add New Application'}</span>
                  </h4>
                  {editingAppId && (
                    <button
                      type="button"
                      onClick={handleCancelEditApp}
                      className="text-xs text-white/50 hover:text-white underline cursor-pointer"
                    >
                      Cancel Edit
                    </button>
                  )}
                </div>

                {appFormError && (
                  <div className="flex items-center gap-2 px-3.5 py-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold">
                    <AlertCircle size={15} className="shrink-0" />
                    <span>{appFormError}</span>
                  </div>
                )}

                {storeFetchStatus && (
                  <div
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-xl border text-xs font-semibold ${
                      storeFetchStatus.type === 'success'
                        ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
                        : 'bg-amber-500/15 border-amber-500/30 text-amber-300'
                    }`}
                  >
                    {storeFetchStatus.type === 'success' ? (
                      <CheckCircle2 size={14} className="shrink-0" />
                    ) : (
                      <AlertCircle size={14} className="shrink-0" />
                    )}
                    <span>{storeFetchStatus.message}</span>
                  </div>
                )}

                {/* Universal 1-Click Store Link Auto-Fill Bar */}
                <div className="p-3.5 rounded-xl bg-cyan-500/[0.06] border border-cyan-500/25 space-y-2">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <label className="text-[11px] font-bold text-cyan-300 uppercase flex items-center gap-1.5">
                      <Sparkles size={12} />
                      <span>Smart Auto-Fill: Paste Any Official Store Link</span>
                    </label>
                    {fetchingStoreMeta === 'universal' && (
                      <span className="text-[11px] text-cyan-300 flex items-center gap-1">
                        <Loader2 size={11} className="animate-spin" />
                        Fetching Logo &amp; Details...
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="url"
                      placeholder="Play Store, App Store, Microsoft Store, Mac Store, Roku, LG/Samsung TV, or Amazon Fire TV link..."
                      value={quickStoreUrl}
                      onChange={(e) => setQuickStoreUrl(e.target.value)}
                      className="flex-1 px-3 py-2 bg-black/60 border border-cyan-500/30 rounded-xl text-xs text-white placeholder-white/35 focus:border-cyan-400 focus:outline-none"
                    />
                    {quickStoreUrl.trim() && (
                      <button
                        type="button"
                        onClick={() => handleFetchStoreMetadata(quickStoreUrl, 'universal', true)}
                        disabled={fetchingStoreMeta !== null}
                        className="px-3.5 py-2 rounded-xl bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-bold shrink-0 cursor-pointer disabled:opacity-50"
                      >
                        Auto-Fill
                      </button>
                    )}
                  </div>
                  <p className="text-[10px] text-white/45">
                    Link paste karte hi App Name, HD Logo, Description, Category aur Store Link khud fill ho jayega.
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 sm:gap-4">
                  {/* Category Selector */}
                  <div>
                    <label className="block text-[11px] font-bold text-cyan-300 uppercase mb-1">
                      App Category / Column *
                    </label>
                    <select
                      value={appForm.app_category}
                      onChange={(e) => {
                        const cat = e.target.value as AdminAppCategory;
                        setAppForm({
                          ...appForm,
                          app_category: cat,
                          device_type:
                            cat === 'pc_laptop'
                              ? 'windows'
                              : cat === 'app_store'
                              ? 'ios'
                              : cat === 'roku'
                              ? 'roku'
                              : cat === 'smart_tv'
                              ? 'smart_tv'
                              : cat === 'fire_tv'
                              ? 'fire_tv'
                              : cat === 'play_store'
                              ? 'mobile'
                              : 'android_tv'
                        });
                      }}
                      className="w-full px-3 py-2 bg-black/60 border border-cyan-500/30 rounded-xl text-xs text-white focus:border-cyan-400 focus:outline-none"
                    >
                      <option value="direct_apk">Direct APK (Android / TV / FireStick)</option>
                      <option value="play_store">Play Store (Android)</option>
                      <option value="app_store">App Store (iPhone / iPad / Apple TV)</option>
                      <option value="pc_laptop">PC &amp; Mac (Windows / MacBook)</option>
                      <option value="roku">Roku (Roku TV &amp; Stick)</option>
                      <option value="smart_tv">Smart TV (LG &amp; Samsung)</option>
                      <option value="fire_tv">Amazon Fire TV &amp; Vega</option>
                    </select>
                  </div>

                  {/* Play Store Link */}
                  <div>
                    <label className="block text-[11px] font-bold text-emerald-400 uppercase mb-1 flex items-center justify-between gap-1">
                      <span className="flex items-center gap-1">
                        <Play size={11} />
                        <span>Play Store Link (Auto-Fill)</span>
                      </span>
                      {fetchingStoreMeta === 'play_store_url' && (
                        <Loader2 size={10} className="animate-spin text-emerald-300" />
                      )}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="url"
                        placeholder="https://play.google.com/store/apps/details?id=..."
                        value={appForm.play_store_url}
                        onChange={(e) => setAppForm({ ...appForm, play_store_url: e.target.value })}
                        className="flex-1 px-3 py-2 bg-black/60 border border-emerald-500/30 rounded-xl text-xs text-white placeholder-white/30 focus:border-emerald-400 focus:outline-none"
                      />
                      {appForm.play_store_url.trim() && (
                        <button
                          type="button"
                          onClick={() => handleFetchStoreMetadata(appForm.play_store_url, 'play_store_url', true)}
                          disabled={fetchingStoreMeta !== null}
                          className="px-2.5 py-2 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/30 text-[10px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          Fetch
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Apple App Store Link (iPhone / iOS) */}
                  <div>
                    <label className="block text-[11px] font-bold text-sky-400 uppercase mb-1 flex items-center justify-between gap-1">
                      <span className="flex items-center gap-1">
                        <Smartphone size={11} />
                        <span>App Store / iPhone Link (Auto-Fill)</span>
                      </span>
                      {fetchingStoreMeta === 'app_store_url' && (
                        <Loader2 size={10} className="animate-spin text-sky-300" />
                      )}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="url"
                        placeholder="https://apps.apple.com/..."
                        value={appForm.app_store_url}
                        onChange={(e) => setAppForm({ ...appForm, app_store_url: e.target.value })}
                        className="flex-1 px-3 py-2 bg-black/60 border border-sky-500/30 rounded-xl text-xs text-white placeholder-white/30 focus:border-sky-400 focus:outline-none"
                      />
                      {appForm.app_store_url.trim() && (
                        <button
                          type="button"
                          onClick={() => handleFetchStoreMetadata(appForm.app_store_url, 'app_store_url', true)}
                          disabled={fetchingStoreMeta !== null}
                          className="px-2.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 text-[10px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          Fetch
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Dedicated PC (Windows) & Mac (MacBook) 4-Option Box */}
                  <div className="sm:col-span-2 lg:col-span-3 p-3.5 rounded-xl bg-indigo-500/[0.06] border border-indigo-400/25 space-y-3">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] font-bold text-indigo-300 uppercase flex items-center gap-1.5">
                        <Laptop size={12} />
                        <span>PC &amp; Mac Links (Windows Microsoft Store / .EXE &amp; Mac App Store / .DMG)</span>
                      </span>
                      <span className="text-[10px] text-white/45">
                        Ek hi app me Windows aur Mac dono ke Store + Direct links ek saath add karein
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Windows Microsoft Store Link */}
                      <div>
                        <label className="block text-[11px] font-bold text-indigo-300 uppercase mb-1 flex items-center justify-between gap-1">
                          <span>Windows — Microsoft Store (Auto-Fill)</span>
                          {fetchingStoreMeta === 'windows_store_url' && (
                            <Loader2 size={10} className="animate-spin text-indigo-300" />
                          )}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="url"
                            placeholder="https://apps.microsoft.com/detail/..."
                            value={appForm.windows_store_url}
                            onChange={(e) => setAppForm({ ...appForm, windows_store_url: e.target.value })}
                            className="flex-1 px-3 py-2 bg-black/60 border border-indigo-500/30 rounded-xl text-xs text-white placeholder-white/30 focus:border-indigo-400 focus:outline-none"
                          />
                          {appForm.windows_store_url.trim() && (
                            <button
                              type="button"
                              onClick={() => handleFetchStoreMetadata(appForm.windows_store_url, 'windows_store_url', true)}
                              disabled={fetchingStoreMeta !== null}
                              className="px-2.5 py-2 rounded-xl bg-indigo-500/20 hover:bg-indigo-500/30 text-indigo-300 border border-indigo-500/30 text-[10px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                            >
                              Fetch
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Mac App Store Link */}
                      <div>
                        <label className="block text-[11px] font-bold text-sky-300 uppercase mb-1 flex items-center justify-between gap-1">
                          <span>Mac — Mac App Store (Auto-Fill)</span>
                          {fetchingStoreMeta === 'mac_store_url' && (
                            <Loader2 size={10} className="animate-spin text-sky-300" />
                          )}
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="url"
                            placeholder="https://apps.apple.com/us/app/... (MacBook)"
                            value={appForm.mac_store_url}
                            onChange={(e) => setAppForm({ ...appForm, mac_store_url: e.target.value })}
                            className="flex-1 px-3 py-2 bg-black/60 border border-sky-500/30 rounded-xl text-xs text-white placeholder-white/30 focus:border-sky-400 focus:outline-none"
                          />
                          {appForm.mac_store_url.trim() && (
                            <button
                              type="button"
                              onClick={() => handleFetchStoreMetadata(appForm.mac_store_url, 'mac_store_url', true)}
                              disabled={fetchingStoreMeta !== null}
                              className="px-2.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 text-sky-300 border border-sky-500/30 text-[10px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                            >
                              Fetch
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Windows Direct .EXE Download Link */}
                      <div>
                        <label className="block text-[11px] font-bold text-cyan-300 uppercase mb-1 flex items-center gap-1">
                          <Download size={11} />
                          <span>Windows — Direct Download (.EXE)</span>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="url"
                            placeholder="https://example.com/setup.exe"
                            value={appForm.windows_download_url}
                            onChange={(e) => setAppForm({ ...appForm, windows_download_url: e.target.value })}
                            className="flex-1 px-3 py-2 bg-black/60 border border-cyan-500/30 rounded-xl text-xs text-white placeholder-white/30 focus:border-cyan-400 focus:outline-none"
                          />
                          {appForm.windows_download_url.trim() && (
                            <a
                              href={appForm.windows_download_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-cyan-300 border border-white/10 shrink-0"
                              title="Test Windows .EXE Link"
                            >
                              <ExternalLink size={14} />
                            </a>
                          )}
                        </div>
                      </div>

                      {/* Mac Direct .DMG Download Link */}
                      <div>
                        <label className="block text-[11px] font-bold text-teal-300 uppercase mb-1 flex items-center gap-1">
                          <Download size={11} />
                          <span>Mac — Direct Download (.DMG)</span>
                        </label>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="url"
                            placeholder="https://example.com/app-mac.dmg"
                            value={appForm.mac_download_url}
                            onChange={(e) => setAppForm({ ...appForm, mac_download_url: e.target.value })}
                            className="flex-1 px-3 py-2 bg-black/60 border border-teal-500/30 rounded-xl text-xs text-white placeholder-white/30 focus:border-teal-400 focus:outline-none"
                          />
                          {appForm.mac_download_url.trim() && (
                            <a
                              href={appForm.mac_download_url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-teal-300 border border-white/10 shrink-0"
                              title="Test Mac .DMG Link"
                            >
                              <ExternalLink size={14} />
                            </a>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Roku Channel Store Link */}
                  <div>
                    <label className="block text-[11px] font-bold text-purple-300 uppercase mb-1 flex items-center justify-between gap-1">
                      <span className="flex items-center gap-1">
                        <Tv size={11} />
                        <span>Roku Store Link (Auto-Fill)</span>
                      </span>
                      {fetchingStoreMeta === 'roku_url' && (
                        <Loader2 size={10} className="animate-spin text-purple-300" />
                      )}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="url"
                        placeholder="https://channelstore.roku.com/details/..."
                        value={appForm.roku_url}
                        onChange={(e) => setAppForm({ ...appForm, roku_url: e.target.value })}
                        className="flex-1 px-3 py-2 bg-black/60 border border-purple-500/30 rounded-xl text-xs text-white placeholder-white/30 focus:border-purple-400 focus:outline-none"
                      />
                      {appForm.roku_url.trim() && (
                        <button
                          type="button"
                          onClick={() => handleFetchStoreMetadata(appForm.roku_url, 'roku_url', true)}
                          disabled={fetchingStoreMeta !== null}
                          className="px-2.5 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 text-purple-300 border border-purple-500/30 text-[10px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          Fetch
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Smart TV (LG & Samsung) Link */}
                  <div>
                    <label className="block text-[11px] font-bold text-rose-300 uppercase mb-1 flex items-center justify-between gap-1">
                      <span className="flex items-center gap-1">
                        <Monitor size={11} />
                        <span>Smart TV LG/Samsung Link (Auto-Fill)</span>
                      </span>
                      {fetchingStoreMeta === 'smart_tv_url' && (
                        <Loader2 size={10} className="animate-spin text-rose-300" />
                      )}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="url"
                        placeholder="lgappstv.com or samsung.com / galaxystore..."
                        value={appForm.smart_tv_url}
                        onChange={(e) => setAppForm({ ...appForm, smart_tv_url: e.target.value })}
                        className="flex-1 px-3 py-2 bg-black/60 border border-rose-500/30 rounded-xl text-xs text-white placeholder-white/30 focus:border-rose-400 focus:outline-none"
                      />
                      {appForm.smart_tv_url.trim() && (
                        <button
                          type="button"
                          onClick={() => handleFetchStoreMetadata(appForm.smart_tv_url, 'smart_tv_url', true)}
                          disabled={fetchingStoreMeta !== null}
                          className="px-2.5 py-2 rounded-xl bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 text-[10px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          Fetch
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Amazon Fire TV & Vega Link */}
                  <div>
                    <label className="block text-[11px] font-bold text-orange-300 uppercase mb-1 flex items-center justify-between gap-1">
                      <span className="flex items-center gap-1">
                        <Flame size={11} />
                        <span>Amazon Fire TV &amp; Vega Link (Auto-Fill)</span>
                      </span>
                      {fetchingStoreMeta === 'fire_tv_url' && (
                        <Loader2 size={10} className="animate-spin text-orange-300" />
                      )}
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="url"
                        placeholder="https://www.amazon.com/App-Name/dp/B0..."
                        value={appForm.fire_tv_url}
                        onChange={(e) => setAppForm({ ...appForm, fire_tv_url: e.target.value })}
                        className="flex-1 px-3 py-2 bg-black/60 border border-orange-500/30 rounded-xl text-xs text-white placeholder-white/30 focus:border-orange-400 focus:outline-none"
                      />
                      {appForm.fire_tv_url.trim() && (
                        <button
                          type="button"
                          onClick={() => handleFetchStoreMetadata(appForm.fire_tv_url, 'fire_tv_url', true)}
                          disabled={fetchingStoreMeta !== null}
                          className="px-2.5 py-2 rounded-xl bg-orange-500/20 hover:bg-orange-500/30 text-orange-300 border border-orange-500/30 text-[10px] font-bold shrink-0 cursor-pointer disabled:opacity-50"
                        >
                          Fetch
                        </button>
                      )}
                    </div>
                  </div>

                  {/* App Name */}
                  <div>
                    <label className="block text-[11px] font-bold text-white/70 uppercase mb-1">
                      Application Name *
                    </label>
                    <input
                      type="text"
                      required
                      placeholder="Auto-fills from store link or type name"
                      value={appForm.name}
                      onChange={(e) => setAppForm({ ...appForm, name: e.target.value })}
                      className="w-full px-3 py-2 bg-black/60 border border-white/10 rounded-xl text-xs text-white placeholder-white/30 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>

                  {/* Logo URL */}
                  <div>
                    <label className="block text-[11px] font-bold text-white/70 uppercase mb-1">
                      App Logo / Icon URL
                    </label>
                    <div className="flex items-center gap-2">
                      <input
                        type="url"
                        placeholder="Auto-fills from store link or paste URL"
                        value={appForm.logo_url}
                        onChange={(e) => setAppForm({ ...appForm, logo_url: e.target.value })}
                        className="flex-1 px-3 py-2 bg-black/60 border border-white/10 rounded-xl text-xs text-white placeholder-white/30 focus:border-cyan-500 focus:outline-none"
                      />
                      {appForm.logo_url && (
                        <img
                          src={appForm.logo_url}
                          alt="preview"
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-lg object-contain bg-black/50 border border-white/10 shrink-0"
                          onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                        />
                      )}
                    </div>
                  </div>

                  {/* Direct Download Link */}
                  <div>
                    <label className="block text-[11px] font-bold text-cyan-300 uppercase mb-1 flex items-center gap-1">
                      <Download size={11} />
                      <span>Direct Download Link (APK / PC)</span>
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="url"
                        placeholder={appForm.app_category === 'pc_laptop' ? 'https://example.com/setup.exe' : 'https://example.com/app.apk'}
                        value={appForm.download_url}
                        onChange={(e) => setAppForm({ ...appForm, download_url: e.target.value })}
                        className="flex-1 px-3 py-2 bg-black/60 border border-white/10 rounded-xl text-xs text-white placeholder-white/30 focus:border-cyan-500 focus:outline-none"
                      />
                      {appForm.download_url && (
                        <a
                          href={appForm.download_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="p-2 rounded-xl bg-white/5 hover:bg-white/15 text-cyan-300 border border-white/10 shrink-0"
                          title="Test Direct Link"
                        >
                          <ExternalLink size={14} />
                        </a>
                      )}
                    </div>
                  </div>

                  {/* FireStick Downloader Code */}
                  <div>
                    <label className="block text-[11px] font-bold text-amber-400 uppercase mb-1 flex items-center gap-1">
                      <Flame size={12} className="text-amber-400" />
                      <span>Downloader Code (Optional)</span>
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. 3171418"
                      value={appForm.downloader_code}
                      onChange={(e) => setAppForm({ ...appForm, downloader_code: e.target.value })}
                      className="w-full px-3 py-2 bg-black/60 border border-amber-500/30 rounded-xl text-xs text-amber-300 font-mono font-bold placeholder-white/30 focus:border-amber-400 focus:outline-none"
                    />
                  </div>

                  {/* Version / Tag */}
                  <div>
                    <label className="block text-[11px] font-bold text-white/70 uppercase mb-1">
                      Version / Tag (Optional)
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. v3.5 or Login in 3 Sec"
                      value={appForm.version}
                      onChange={(e) => setAppForm({ ...appForm, version: e.target.value })}
                      className="w-full px-3 py-2 bg-black/60 border border-white/10 rounded-xl text-xs text-white placeholder-white/30 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>

                  {/* Description */}
                  <div className="sm:col-span-2">
                    <label className="block text-[11px] font-bold text-white/70 uppercase mb-1">
                      App Details / Installation Notes
                    </label>
                    <input
                      type="text"
                      placeholder="e.g. Fast IPTV player with live EPG. Login with your username & password."
                      value={appForm.description}
                      onChange={(e) => setAppForm({ ...appForm, description: e.target.value })}
                      className="w-full px-3 py-2 bg-black/60 border border-white/10 rounded-xl text-xs text-white placeholder-white/30 focus:border-cyan-500 focus:outline-none"
                    />
                  </div>
                </div>

                {/* Visibility / Separate Reseller Assignment Controls */}
                <div className="pt-3 border-t border-white/5 space-y-3">
                  <div className="space-y-2">
                    <label className="block text-[11px] font-bold text-white/70 uppercase">
                      Where Should This Application Appear?
                    </label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2">
                      {[
                        {
                          id: 'global' as const,
                          title: 'Global (All Portals)',
                          desc: 'Main site + all resellers',
                        },
                        {
                          id: 'main_only' as const,
                          title: 'Main Website Only',
                          desc: 'Hidden from resellers',
                        },
                        {
                          id: 'main_and_selected' as const,
                          title: 'Main + Selected Resellers',
                          desc: 'Main site + chosen resellers',
                        },
                        {
                          id: 'reseller_exclusive' as const,
                          title: 'Specific Reseller Only',
                          desc: 'Separate apps for reseller(s)',
                        },
                      ].map((opt) => {
                        const active = appForm.visibility_scope === opt.id;
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() =>
                              setAppForm((prev) => ({
                                ...prev,
                                visibility_scope: opt.id,
                                is_default: opt.id === 'global',
                                allowed_reseller_ids:
                                  opt.id === 'global' || opt.id === 'main_only' ? [] : prev.allowed_reseller_ids,
                              }))
                            }
                            className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                              active
                                ? 'bg-cyan-500/15 border-cyan-400/60 text-white'
                                : 'bg-black/40 border-white/10 text-white/60 hover:text-white hover:border-white/20'
                            }`}
                          >
                            <div className="text-xs font-bold">{opt.title}</div>
                            <div className="text-[10px] text-white/45 mt-0.5">{opt.desc}</div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Selective Resellers Picker */}
                  {(appForm.visibility_scope === 'reseller_exclusive' ||
                    appForm.visibility_scope === 'main_and_selected') && (
                    <div className="p-3.5 rounded-xl bg-black/40 border border-cyan-500/25 space-y-2.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <label className="text-xs font-bold text-cyan-300 uppercase tracking-wider flex items-center gap-1.5">
                          <Users size={13} />
                          <span>
                            {appForm.visibility_scope === 'reseller_exclusive'
                              ? 'Select Reseller(s) for Separate Apps:'
                              : 'Select Resellers Also Allowed:'}
                          </span>
                        </label>

                        {resellers.length > 0 && (
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                setAppForm({
                                  ...appForm,
                                  allowed_reseller_ids: Array.from(
                                    new Set(resellers.flatMap((r) => [r.id, r.subdomain].filter(Boolean)))
                                  ),
                                })
                              }
                              className="text-[10px] text-cyan-400 hover:underline cursor-pointer"
                            >
                              Select All
                            </button>
                            <span className="text-white/20">•</span>
                            <button
                              type="button"
                              onClick={() => setAppForm({ ...appForm, allowed_reseller_ids: [] })}
                              className="text-[10px] text-white/40 hover:underline cursor-pointer"
                            >
                              Clear
                            </button>
                          </div>
                        )}
                      </div>

                      {appForm.visibility_scope === 'reseller_exclusive' && (
                        <p className="text-[11px] text-emerald-300/80">
                          Tip: After saving an app here, your selected reseller stays checked so you can rapidly add 8–10 apps one after another.
                        </p>
                      )}

                      {resellers.length === 0 ? (
                        <p className="text-xs text-white/40 py-2">
                          No resellers created yet. Add resellers in the Resellers tab first.
                        </p>
                      ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2 pt-1 max-h-48 overflow-y-auto pr-1">
                          {resellers.map((r) => {
                            const resId = r.id || r.subdomain;
                            const isChecked =
                              appForm.allowed_reseller_ids.includes(resId) ||
                              (r.subdomain && appForm.allowed_reseller_ids.includes(r.subdomain));
                            const resellerAppCount = appDownloads.filter((a) =>
                              doesAppMatchReseller(a, r, false)
                            ).length;
                            return (
                              <label
                                key={r.id}
                                className={`flex items-center justify-between gap-2 p-2.5 rounded-lg border text-xs cursor-pointer transition-colors ${
                                  isChecked
                                    ? 'bg-cyan-500/15 border-cyan-500/50 text-white font-semibold'
                                    : 'bg-black/30 border-white/5 text-white/60 hover:text-white'
                                }`}
                              >
                                <div className="flex items-center gap-2 min-w-0">
                                  <input
                                    type="checkbox"
                                    checked={Boolean(isChecked)}
                                    onChange={() => toggleResellerForApp(r.id, r.subdomain)}
                                    className="rounded border-white/20 text-cyan-500 focus:ring-0 shrink-0"
                                  />
                                  <span className="truncate">{r.brand_name || r.subdomain}</span>
                                </div>
                                <span className="text-[10px] text-white/45 shrink-0 font-mono">
                                  {resellerAppCount} apps
                                </span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Form Buttons */}
                <div className="flex items-center justify-end gap-3 pt-2">
                  {editingAppId && (
                    <button
                      type="button"
                      onClick={handleCancelEditApp}
                      className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-white/70 text-xs font-bold transition-all cursor-pointer"
                    >
                      Cancel
                    </button>
                  )}
                  <button
                    type="submit"
                    disabled={isSavingApp}
                    className="flex items-center gap-2 px-6 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-600 hover:from-emerald-400 hover:to-cyan-500 text-white font-bold text-xs shadow-lg shadow-cyan-500/30 transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isSavingApp ? (
                      <Loader2 size={14} className="animate-spin" />
                    ) : (
                      <Save size={14} />
                    )}
                    <span>{editingAppId ? 'Update Application' : 'Save Application'}</span>
                  </button>
                </div>
              </form>

              {/* Filter & List of Configured Applications */}
              {(() => {
                const filteredAdminApps = appDownloads.filter((app) => {
                  const scope = getAppVisibilityScope(app);
                  const cat = getAppCategory(app);

                  if (appFilterPortal === 'main') {
                    if (scope === 'reseller_exclusive') return false;
                  } else if (appFilterPortal !== 'all') {
                    const targetReseller = resellers.find((r) => r.id === appFilterPortal);
                    if (targetReseller && !doesAppMatchReseller(app, targetReseller, true)) {
                      return false;
                    }
                  }

                  if (appFilterCategory !== 'all') {
                    if (appFilterCategory === 'play_store') {
                      if (cat !== 'play_store' && !(app.play_store_url && app.play_store_url.trim() !== '')) return false;
                    } else if (appFilterCategory === 'app_store') {
                      if (cat !== 'app_store' && !(app.app_store_url && app.app_store_url.trim() !== '')) return false;
                    } else if (appFilterCategory === 'pc_laptop') {
                      if (
                        cat !== 'pc_laptop' &&
                        !(app.pc_store_url && app.pc_store_url.trim() !== '') &&
                        !(app.windows_store_url && app.windows_store_url.trim() !== '') &&
                        !(app.mac_store_url && app.mac_store_url.trim() !== '') &&
                        !(app.windows_download_url && app.windows_download_url.trim() !== '') &&
                        !(app.mac_download_url && app.mac_download_url.trim() !== '')
                      ) {
                        return false;
                      }
                    } else if (appFilterCategory === 'roku') {
                      if (cat !== 'roku' && !(app.roku_url && app.roku_url.trim() !== '')) return false;
                    } else if (appFilterCategory === 'smart_tv') {
                      if (cat !== 'smart_tv' && !(app.smart_tv_url && app.smart_tv_url.trim() !== '')) return false;
                    } else if (appFilterCategory === 'fire_tv') {
                      if (cat !== 'fire_tv' && !(app.fire_tv_url && app.fire_tv_url.trim() !== '')) return false;
                    } else if (appFilterCategory === 'direct_apk') {
                      const hasDirectOnly =
                        !hasAnyOfficialStoreLink(app) &&
                        cat === 'direct_apk' &&
                        Boolean(
                          (app.download_url && app.download_url.trim() !== '') ||
                            (app.downloader_code && app.downloader_code.trim() !== '')
                        );
                      if (!hasDirectOnly) {
                        return false;
                      }
                    }
                  }
                  return true;
                });

                return (
                  <div className="space-y-3">
                    {/* Portal & Reseller Filter Bar */}
                    <div className="flex flex-col gap-2.5 p-3.5 rounded-2xl bg-black/40 border border-white/10">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <span className="text-xs font-bold uppercase tracking-wider text-white/70">
                          Filter by Portal / Reseller ({filteredAdminApps.length} shown)
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {[
                            { id: 'all' as const, label: 'All Types' },
                            { id: 'play_store' as const, label: 'Play Store' },
                            { id: 'app_store' as const, label: 'App Store' },
                            { id: 'direct_apk' as const, label: 'Direct APK' },
                            { id: 'pc_laptop' as const, label: 'PC & Mac' },
                            { id: 'roku' as const, label: 'Roku' },
                            { id: 'smart_tv' as const, label: 'Smart TV' },
                            { id: 'fire_tv' as const, label: 'Fire TV' },
                          ].map((c) => (
                            <button
                              key={c.id}
                              type="button"
                              onClick={() => setAppFilterCategory(c.id)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                                appFilterCategory === c.id
                                  ? 'bg-cyan-500 text-black'
                                  : 'bg-white/5 text-white/60 hover:text-white hover:bg-white/10'
                              }`}
                            >
                              {c.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 overflow-x-auto pb-1 no-scrollbar">
                        <button
                          type="button"
                          onClick={() => setAppFilterPortal('all')}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                            appFilterPortal === 'all'
                              ? 'bg-white text-black'
                              : 'bg-white/5 text-white/60 hover:text-white'
                          }`}
                        >
                          All Apps ({appDownloads.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => setAppFilterPortal('main')}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                            appFilterPortal === 'main'
                              ? 'bg-emerald-500 text-black'
                              : 'bg-white/5 text-white/60 hover:text-white'
                          }`}
                        >
                          Main Website ({appDownloads.filter((a) => getAppVisibilityScope(a) !== 'reseller_exclusive').length})
                        </button>
                        {resellers.map((r) => {
                          const assignedCount = appDownloads.filter((a) => doesAppMatchReseller(a, r, true)).length;
                          const exclusiveCount = appDownloads.filter((a) => doesAppMatchReseller(a, r, false)).length;
                          return (
                            <button
                              key={r.id}
                              type="button"
                              onClick={() => setAppFilterPortal(r.id)}
                              className={`px-3 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap cursor-pointer transition-colors ${
                                appFilterPortal === r.id
                                  ? 'bg-purple-500 text-white'
                                  : 'bg-white/5 text-white/60 hover:text-white'
                              }`}
                            >
                              {r.brand_name || r.subdomain} ({exclusiveCount} custom / {assignedCount} total)
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {filteredAdminApps.length === 0 ? (
                      <div className="p-8 text-center bg-slate-900/30 rounded-2xl border border-white/5 text-white/40 text-xs">
                        No applications match this filter. Use the form above to add apps for this portal or reseller.
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                        {filteredAdminApps.map((app) => {
                          const hasPlayStore = Boolean(app.play_store_url && app.play_store_url.trim() !== '');
                          const hasAppStore = Boolean(app.app_store_url && app.app_store_url.trim() !== '');
                          const legacyPcStore = (app.pc_store_url || '').trim();
                          const hasWinStore = Boolean(
                            (app.windows_store_url && app.windows_store_url.trim() !== '') ||
                              (legacyPcStore && !/apple\.com/i.test(legacyPcStore))
                          );
                          const hasMacStore = Boolean(
                            (app.mac_store_url && app.mac_store_url.trim() !== '') ||
                              (legacyPcStore && /apple\.com/i.test(legacyPcStore))
                          );
                          const hasWinExe = Boolean(app.windows_download_url && app.windows_download_url.trim() !== '');
                          const hasMacDmg = Boolean(app.mac_download_url && app.mac_download_url.trim() !== '');
                          const hasRoku = Boolean(app.roku_url && app.roku_url.trim() !== '');
                          const hasSmartTv = Boolean(app.smart_tv_url && app.smart_tv_url.trim() !== '');
                          const hasFireTv = Boolean(app.fire_tv_url && app.fire_tv_url.trim() !== '');
                          const hasDirectUrl = Boolean(app.download_url && app.download_url.trim() !== '');
                          const hasDownloaderCode = Boolean(app.downloader_code && app.downloader_code.trim() !== '');
                          const scope = getAppVisibilityScope(app);
                          const cat = getAppCategory(app);

                          const matchedResellerNames = resellers
                            .filter((r) => doesAppMatchReseller(app, r, false))
                            .map((r) => r.brand_name || r.subdomain);

                          return (
                            <div
                              key={app.id}
                              className="p-4 rounded-xl bg-slate-900/60 border border-white/10 flex flex-col justify-between gap-3 hover:border-cyan-500/30 transition-all"
                            >
                              <div className="flex items-start gap-3">
                                {app.logo_url ? (
                                  <img
                                    src={app.logo_url}
                                    alt={app.name}
                                    referrerPolicy="no-referrer"
                                    className="w-12 h-12 rounded-xl object-contain bg-black/60 border border-white/15 p-1 shrink-0"
                                    onError={(e) => { (e.target as HTMLElement).style.display = 'none'; }}
                                  />
                                ) : (
                                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-cyan-600 to-blue-600 flex items-center justify-center text-white font-black text-lg shrink-0">
                                    {app.name?.charAt(0) || 'A'}
                                  </div>
                                )}

                                <div className="flex-1 min-w-0">
                                  <div className="flex items-center gap-2 flex-wrap">
                                    <h5 className="text-xs font-bold text-white truncate">{app.name}</h5>
                                    <span className="px-1.5 py-0.5 rounded bg-white/10 text-slate-300 text-[10px] font-semibold">
                                      {cat === 'pc_laptop'
                                        ? 'PC & Mac'
                                        : cat === 'app_store'
                                        ? 'App Store (iOS)'
                                        : cat === 'play_store'
                                        ? 'Play Store'
                                        : cat === 'roku'
                                        ? 'Roku'
                                        : cat === 'smart_tv'
                                        ? 'Smart TV'
                                        : cat === 'fire_tv'
                                        ? 'Fire TV & Vega'
                                        : 'Direct APK'}
                                    </span>
                                    {app.version && (
                                      <span className="px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 text-[10px] font-mono">
                                        {app.version}
                                      </span>
                                    )}
                                  </div>

                                  <p className="text-[11px] text-white/45 line-clamp-1 mt-0.5">
                                    {app.description || 'No description provided.'}
                                  </p>

                                  {/* Option Availability Summary */}
                                  <div className="mt-2 flex items-center gap-1.5 flex-wrap text-[10px] font-semibold">
                                    {hasPlayStore && (
                                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300">
                                        Play Store ✓
                                      </span>
                                    )}
                                    {hasAppStore && (
                                      <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300">
                                        App Store ✓
                                      </span>
                                    )}
                                    {hasWinStore && (
                                      <span className="px-2 py-0.5 rounded bg-indigo-500/15 border border-indigo-500/30 text-indigo-300">
                                        Win Store ✓
                                      </span>
                                    )}
                                    {hasMacStore && (
                                      <span className="px-2 py-0.5 rounded bg-sky-500/15 border border-sky-500/30 text-sky-300">
                                        Mac Store ✓
                                      </span>
                                    )}
                                    {hasWinExe && (
                                      <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
                                        Win .EXE ✓
                                      </span>
                                    )}
                                    {hasMacDmg && (
                                      <span className="px-2 py-0.5 rounded bg-teal-500/15 border border-teal-500/30 text-teal-300">
                                        Mac .DMG ✓
                                      </span>
                                    )}
                                    {hasRoku && (
                                      <span className="px-2 py-0.5 rounded bg-purple-500/15 border border-purple-500/30 text-purple-300">
                                        Roku ✓
                                      </span>
                                    )}
                                    {hasSmartTv && (
                                      <span className="px-2 py-0.5 rounded bg-rose-500/15 border border-rose-500/30 text-rose-300">
                                        Smart TV ✓
                                      </span>
                                    )}
                                    {hasFireTv && (
                                      <span className="px-2 py-0.5 rounded bg-orange-500/15 border border-orange-500/30 text-orange-300">
                                        Fire TV ✓
                                      </span>
                                    )}
                                    {hasDirectUrl && (
                                      <span className="px-2 py-0.5 rounded bg-cyan-500/15 border border-cyan-500/30 text-cyan-300">
                                        Direct APK ✓
                                      </span>
                                    )}
                                    {hasDownloaderCode && (
                                      <span className="px-2 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-amber-300 font-mono">
                                        Code: {app.downloader_code}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {/* Reseller Permissions Status & Actions */}
                              <div className="flex items-center justify-between gap-2 border-t border-white/5 pt-2.5 text-xs">
                                <div className="min-w-0 flex-1">
                                  {scope === 'global' ? (
                                    <span className="text-[10px] font-bold text-emerald-300">
                                      Global · Main Site + All Resellers
                                    </span>
                                  ) : scope === 'main_only' ? (
                                    <span className="text-[10px] font-bold text-slate-300">
                                      Main Website Only
                                    </span>
                                  ) : scope === 'reseller_exclusive' ? (
                                    <span className="text-[10px] font-bold text-purple-300 truncate block" title={matchedResellerNames.join(', ')}>
                                      Reseller Only · {matchedResellerNames.length > 0 ? matchedResellerNames.join(', ') : `${app.allowed_reseller_ids?.length || 0} Reseller(s)`}
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-bold text-cyan-300 truncate block" title={matchedResellerNames.join(', ')}>
                                      Main + {matchedResellerNames.length > 0 ? matchedResellerNames.join(', ') : `${app.allowed_reseller_ids?.length || 0} Reseller(s)`}
                                    </span>
                                  )}
                                </div>

                                <div className="flex items-center gap-1.5 shrink-0">
                                  {confirmDeleteAppId === app.id ? (
                                    <div className="flex items-center gap-1">
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteApp(app.id)}
                                        className="px-2 py-1 rounded-lg bg-rose-500 text-white text-[10px] font-bold cursor-pointer"
                                      >
                                        Confirm
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteAppId(null)}
                                        className="px-2 py-1 rounded-lg bg-white/10 text-white/70 text-[10px] font-bold cursor-pointer"
                                      >
                                        No
                                      </button>
                                    </div>
                                  ) : (
                                    <>
                                      {(app.download_url || app.play_store_url || app.app_store_url) && (
                                        <a
                                          href={app.download_url || app.play_store_url || app.app_store_url}
                                          target="_blank"
                                          rel="noopener noreferrer"
                                          className="p-1.5 rounded-lg bg-white/5 hover:bg-cyan-500/20 text-white/50 hover:text-cyan-300 border border-white/5 cursor-pointer"
                                          title="Open Link"
                                        >
                                          <ExternalLink size={13} />
                                        </a>
                                      )}
                                      <button
                                        type="button"
                                        onClick={() => handleEditApp(app)}
                                        className="p-1.5 rounded-lg bg-white/5 hover:bg-amber-500/20 text-white/50 hover:text-amber-400 border border-white/5 cursor-pointer"
                                        title="Edit App"
                                      >
                                        <Edit2 size={13} />
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setConfirmDeleteAppId(app.id)}
                                        className="p-1.5 rounded-lg bg-white/5 hover:bg-rose-500/20 text-white/50 hover:text-rose-400 border border-white/5 cursor-pointer"
                                        title="Delete App"
                                      >
                                        <Trash2 size={13} />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>
          )}

          {/* TAB 6: USER REQUESTS */}
          {activeTab === 'requests' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-black uppercase tracking-wider text-cyan-400 flex items-center gap-2">
                  <MessageSquare size={16} />
                  <span>User Media Requests ({mediaRequests.length})</span>
                </h3>
              </div>

              {mediaRequests.length === 0 ? (
                <div className="p-8 text-center bg-slate-900/30 rounded-2xl border border-white/5 text-white/40 text-xs">
                  No active requests from users currently.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                  {mediaRequests.map((req) => (
                    <div
                      key={req.id}
                      className="p-3.5 rounded-xl bg-slate-900/60 border border-white/10 flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <img
                          src={req.posterUrl || 'https://picsum.photos/seed/req/100/150'}
                          alt={req.title}
                          className="w-12 h-16 rounded-lg object-cover bg-black/50 shrink-0"
                          referrerPolicy="no-referrer"
                        />
                        <div className="flex-1 min-w-0">
                          <h5 className="text-xs font-bold text-white truncate">{req.title}</h5>
                          <span className="inline-block mt-1 px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 text-[9px] font-black uppercase">
                            {req.mediaType === 'tv' ? 'Series' : 'Movie'}
                          </span>
                          <p className="text-[10px] text-white/40 mt-1">Requested by: {req.username || 'User'}</p>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-2 border-t border-white/5 pt-2">
                        <button
                          onClick={() => req.mediaType === 'tv' ? handleQuickAddSeriesFromRequest(req) : handleQuickAddMovieFromRequest(req)}
                          className="px-2.5 py-1 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 text-[10px] font-bold border border-cyan-500/30 flex items-center gap-1 cursor-pointer"
                        >
                          <Plus size={12} />
                          <span>Quick Add</span>
                        </button>
                        <button
                          onClick={() => handleDeleteRequest(req.id)}
                          className="p-1 rounded-lg bg-white/5 hover:bg-rose-500/20 text-white/50 hover:text-rose-400 cursor-pointer"
                          title="Delete Request"
                        >
                          <Trash2 size={12} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

        </div>

        {/* Viewers Usernames Detail Modal */}
        <AnimatePresence>
          {selectedMediaViewers && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="w-full max-w-lg bg-[#0e111a] border border-cyan-500/30 rounded-2xl p-5 shadow-[0_0_50px_rgba(0,0,0,0.8)] space-y-4"
              >
                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div className="flex items-center gap-2.5">
                    <div className="p-2 rounded-xl bg-cyan-500/20 text-cyan-400">
                      <UserCheck size={18} />
                    </div>
                    <div>
                      <h4 className="text-sm font-black text-white line-clamp-1">{selectedMediaViewers.title}</h4>
                      <p className="text-[10px] text-cyan-400 font-bold uppercase tracking-wider">
                        {selectedMediaViewers.category} • {selectedMediaViewers.views} Total Plays • {selectedMediaViewers.users.length} Users
                      </p>
                    </div>
                  </div>
                  <button
                    onClick={() => setSelectedMediaViewers(null)}
                    className="p-1.5 rounded-full bg-white/5 hover:bg-white/10 text-white/60 hover:text-white transition-colors cursor-pointer"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="space-y-2">
                  <p className="text-xs text-white/60">
                    Neeche un sabhi registered users ke usernames hain jinhone is media ko play ya watch kiya hai:
                  </p>
                  
                  {selectedMediaViewers.users.length === 0 ? (
                    <div className="p-6 text-center rounded-xl bg-black/40 border border-white/5 text-white/40 text-xs italic">
                      No usernames recorded yet (played anonymously or before user login tracking).
                    </div>
                  ) : (
                    <div className="max-h-60 overflow-y-auto space-y-1.5 pr-1">
                      {selectedMediaViewers.users.map((username, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between p-2.5 rounded-xl bg-white/5 border border-white/5 hover:border-cyan-500/30 transition-all"
                        >
                          <div className="flex items-center gap-2">
                            <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                            <span className="text-xs font-mono font-bold text-white">@{username}</span>
                          </div>
                          <span className="text-[10px] font-bold text-emerald-400/80 bg-emerald-500/10 px-2 py-0.5 rounded-md border border-emerald-500/20">
                            Verified Viewer
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex justify-end pt-2 border-t border-white/10">
                  <button
                    onClick={() => setSelectedMediaViewers(null)}
                    className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-bold transition-colors cursor-pointer"
                  >
                    Close
                  </button>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </motion.div>
    </div>
  );
};

export default AdminPanelModal;
