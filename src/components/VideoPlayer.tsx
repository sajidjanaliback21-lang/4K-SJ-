import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import Artplayer from 'artplayer';
import { io } from 'socket.io-client';
import Hls from 'hls.js';
import mpegts from 'mpegts.js';
import * as dashjs from 'dashjs';
// @ts-ignore
import shaka from 'shaka-player';
import { motion, AnimatePresence } from 'motion/react';
import { ShieldCheck, Shield, Cpu, Globe, Sliders, X, SkipForward, List, Tv, Download, Gauge, RotateCcw, Pencil, Check, Zap, ExternalLink } from 'lucide-react';
import { resolveEpisodeInfo } from '../lib/tmdb';
import { getActiveVideoProxy } from '../lib/streamProxy';

interface VideoPlayerProps {
  proxyUrl?: string;
  options: {
    sources: { src: string; type: string }[];
    autoplay?: boolean;
    controls?: boolean;
    poster?: string;
    is_embed?: boolean;
    is_webpage?: boolean;
    skipProxy?: boolean;
    isLive?: boolean;
    isFree?: boolean;
    initialTime?: number;
    resumeTime?: number;
    drm_license_url?: string;
    sandbox_disabled?: boolean;
    iframe_cropping?: boolean;
    show_live_viewer_count?: boolean;
  };
  isFree?: boolean;
  initialTime?: number;
  resumeTime?: number;
  onProgressUpdate?: (currentTime: number, duration: number) => void;
  onReady?: (player: Artplayer) => void;
  onClose?: () => void;
  playingEpisode?: any;
  nextEpisode?: any;
  onPlayNext?: () => void;
  episodesMap?: Record<string, any[]>;
  onSelectEpisode?: (episode: any, seasonNum: string) => void;
  onDownloadEpisode?: (episode: any) => void;
  tmdbEpisodesMap?: Record<string, Record<number, any>> | Record<number, any>;
  tmdbId?: number | string;
}

const parseDRMUrl = (url: string) => {
  let cleanUrl = url;
  let clearKeys: Record<string, string> = {};
  let isDrm = false;

  const pipeIdx = url.indexOf('|');
  let scheme: string | null = null;
  let license: string | null = null;

  if (pipeIdx !== -1) {
    isDrm = true;
    cleanUrl = url.substring(0, pipeIdx);
    if (cleanUrl.endsWith('?')) {
      cleanUrl = cleanUrl.substring(0, cleanUrl.length - 1);
    }
    const drmStr = url.substring(pipeIdx + 1);
    const params = new URLSearchParams(drmStr);
    scheme = params.get('drmScheme') || params.get('scheme');
    license = params.get('drmLicense') || params.get('license');
  } else {
    const questionIdx = url.indexOf('?');
    if (questionIdx !== -1) {
      const searchStr = url.substring(questionIdx + 1);
      if (searchStr.includes('drmScheme') || searchStr.includes('drmLicense')) {
        isDrm = true;
        cleanUrl = url.substring(0, questionIdx);
        const params = new URLSearchParams(searchStr);
        scheme = params.get('drmScheme') || params.get('scheme');
        license = params.get('drmLicense') || params.get('license');
      }
    }
  }

  if (scheme && license) {
    const lowerScheme = scheme.toLowerCase();
    if (lowerScheme === 'clearkey' && license.includes(':')) {
      const pairs = license.split(',');
      pairs.forEach(pair => {
        const [kid, k] = pair.split(':');
        if (kid && k) {
          clearKeys[kid.trim()] = k.trim();
        }
      });
    }
  }
  return { cleanUrl, clearKeys, isDrm };
};

const setupShakaLiveDvr = (video: HTMLVideoElement, shakaPlayer: any, art: any) => {
  if (!shakaPlayer || art.option.isLive) {
    return;
  }

  const originalCurrentTimeDescriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
  const originalDurationDescriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'duration');

  if (!originalCurrentTimeDescriptor || !originalDurationDescriptor) return;

  const originalCurrentTimeGetter = originalCurrentTimeDescriptor.get;
  const originalCurrentTimeSetter = originalCurrentTimeDescriptor.set;
  const originalDurationGetter = originalDurationDescriptor.get;

  if (!originalCurrentTimeGetter || !originalCurrentTimeSetter || !originalDurationGetter) return;

  Object.defineProperty(video, 'duration', {
    configurable: true,
    enumerable: true,
    get: function () {
      try {
        const range = shakaPlayer.seekRange();
        if (range && typeof range.start === 'number' && typeof range.end === 'number') {
          const total = range.end - range.start;
          if (total > 0) return total;
        }
      } catch (_) {}
      return originalDurationGetter.call(video);
    }
  });

  Object.defineProperty(video, 'currentTime', {
    configurable: true,
    enumerable: true,
    get: function () {
      const realTime = originalCurrentTimeGetter.call(video);
      try {
        const stack = new Error().stack || '';
        if (stack.toLowerCase().includes('shaka')) {
          return realTime;
        }
        const range = shakaPlayer.seekRange();
        if (range && typeof range.start === 'number' && typeof range.end === 'number') {
          const total = range.end - range.start;
          if (total > 0) {
            return Math.max(0, realTime - range.start);
          }
        }
      } catch (_) {}
      return realTime;
    },
    set: function (value: number) {
      try {
        const range = shakaPlayer.seekRange();
        if (range && typeof range.start === 'number' && typeof range.end === 'number') {
          const total = range.end - range.start;
          if (total > 0) {
            const stack = new Error().stack || '';
            if (stack.toLowerCase().includes('shaka')) {
              originalCurrentTimeSetter.call(video, value);
              return;
            } else {
              const absoluteTime = range.start + value;
              originalCurrentTimeSetter.call(video, absoluteTime);
              return;
            }
          }
        }
      } catch (_) {}
      originalCurrentTimeSetter.call(video, value);
    }
  });

  const originalDestroy = shakaPlayer.destroy.bind(shakaPlayer);
  shakaPlayer.destroy = async () => {
    try {
      Object.defineProperty(video, 'duration', originalDurationDescriptor);
      Object.defineProperty(video, 'currentTime', originalCurrentTimeDescriptor);
    } catch (_) {}
    return originalDestroy();
  };
};

const VideoPlayer: React.FC<VideoPlayerProps> = ({ 
  options, 
  isFree,
  initialTime,
  resumeTime,
  onProgressUpdate,
  onReady, 
  onClose, 
  playingEpisode, 
  nextEpisode, 
  onPlayNext,
  episodesMap,
  onSelectEpisode,
  onDownloadEpisode,
  tmdbEpisodesMap,
  tmdbId,
  proxyUrl
}) => {
  const artRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<Artplayer | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const mpegtsRef = useRef<any>(null);
  const dashRef = useRef<any>(null);
  const shakaRef = useRef<any>(null);
  const latestUrlRef = useRef<string | null>(null);
  const keepAliveIntervalRef = useRef<any>(null);
  const lastClickTimeRef = useRef<number>(0);
  const userSelectedSpeedRef = useRef<number>(1.0);
  const hasCompletedInitialLoad = useRef<boolean>(false);
  const [isLoading, setIsLoading] = useState(true);
  const [loadingText, setLoadingText] = useState('LOADING VIDEO...');
  const [showEqPanel, setShowEqPanel] = useState(false);
  const [showEpisodesPanel, setShowEpisodesPanel] = useState(false);
  const [showSpeedPanel, setShowSpeedPanel] = useState(false);
  const [currentSpeed, setCurrentSpeed] = useState(1.0);
  const [isEditingSpeed, setIsEditingSpeed] = useState(false);
  const [manualSpeedInput, setManualSpeedInput] = useState('1.00');
  const [panelSeason, setPanelSeason] = useState<string>('');
  const [bassGain, setBassGain] = useState(0);
  const [midGain, setMidGain] = useState(0);
  const [trebleGain, setTrebleGain] = useState(0);
  const [volumeBoost, setVolumeBoost] = useState(1.0);
  const [liveViewers, setLiveViewers] = useState<number | null>(null);
  const [embedLoading, setEmbedLoading] = useState(true);
  const [embedTimedOut, setEmbedTimedOut] = useState(false);
  const [embedAttempt, setEmbedAttempt] = useState(0);
  const [bypassSandboxLocal, setBypassSandboxLocal] = useState(false);
  const embedLoadTimerRef = useRef<any>(null);

  useEffect(() => {
    if (!options.show_live_viewer_count) {
      setLiveViewers(null);
      return;
    }

    console.log('[Socket] Connecting to socket server https://api.xyzcloud3.xyz:2083');
    const socket = io('https://api.xyzcloud3.xyz:2083', {
      transports: ['websocket'],
      reconnectionAttempts: 10,
      reconnectionDelay: 2000,
    });

    socket.on('connect', () => {
      console.log('[Socket] Connected to server');
    });

    socket.on('viewerUpdate', (data: any) => {
      console.log('[Socket] Received viewerUpdate:', data);
      if (typeof data === 'number') {
        setLiveViewers(data);
      } else if (data && typeof data === 'object') {
        if (typeof data.count === 'number') {
          setLiveViewers(data.count);
        } else if (typeof data.viewers === 'number') {
          setLiveViewers(data.viewers);
        }
      }
    });

    socket.on('connect_error', (err) => {
      console.warn('[Socket] Connection error:', err);
    });

    socket.on('disconnect', (reason) => {
      console.log('[Socket] Disconnected:', reason);
    });

    return () => {
      console.log('[Socket] Cleaning up socket connection');
      socket.disconnect();
    };
  }, [options.show_live_viewer_count]);

  const handleVolumeBoostChange = (val: number) => {
    const rounded = Number(val.toFixed(2));
    setVolumeBoost(rounded);
    if (playerRef.current) {
      try {
        const graph = getAudioGraph(playerRef.current);
        if (graph && graph.gainNode) {
          graph.gainNode.gain.value = rounded;
          playerRef.current.notice.show = `Volume Boost: ${Math.round(rounded * 100)}%`;
        }
      } catch (e) {
        console.error('Volume boost write error:', e);
      }
    }
  };
  const [eqPortalTarget, setEqPortalTarget] = useState<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const areControlsShown = controlsVisible && !showEqPanel && !showSpeedPanel && !showEpisodesPanel && isFullscreen;

  useEffect(() => {
    const originalConsoleError = console.error;
    const originalConsoleWarn = console.warn;
    const originalConsoleLog = console.log;

    const filterMessage = (args: any[]) => {
      if (args && args.length > 0) {
        for (const arg of args) {
          if (typeof arg === 'string' && arg.includes('Expected MediaSource to be open during init')) {
            return true;
          }
          if (arg && typeof arg === 'object' && arg.message && typeof arg.message === 'string' && arg.message.includes('Expected MediaSource to be open during init')) {
            return true;
          }
        }
      }
      return false;
    };

    console.error = function (...args: any[]) {
      if (filterMessage(args)) return;
      originalConsoleError.apply(console, args);
    };

    console.warn = function (...args: any[]) {
      if (filterMessage(args)) return;
      originalConsoleWarn.apply(console, args);
    };

    console.log = function (...args: any[]) {
      if (filterMessage(args)) return;
      originalConsoleLog.apply(console, args);
    };

    return () => {
      console.error = originalConsoleError;
      console.warn = originalConsoleWarn;
      console.log = originalConsoleLog;
    };
  }, []);

  const updatePlaybackSpeed = (speed: number) => {
    const clamped = Math.max(0.25, Math.min(4.0, Number(speed)));
    const formatted = Number(clamped.toFixed(2));
    setCurrentSpeed(formatted);
    userSelectedSpeedRef.current = formatted;
    setManualSpeedInput(clamped.toFixed(2));
    if (playerRef.current) {
      playerRef.current.playbackRate = formatted;
      playerRef.current.notice.show = `Speed: ${clamped.toFixed(2)}x`;
    }
  };

  const openEpisodesPanel = () => {
    if (episodesMap) {
      const currentSeason = playingEpisode?.season || Object.keys(episodesMap).sort((a, b) => Number(a) - Number(b))[0] || '';
      setPanelSeason(currentSeason);
    }
    setShowEpisodesPanel(true);
  };

  const getAudioGraph = (artPlayer: Artplayer) => {
    // @ts-ignore
    if (artPlayer.audioCtx) {
      return {
        // @ts-ignore
        audioCtx: artPlayer.audioCtx,
        // @ts-ignore
        gainNode: artPlayer.gainNode,
        // @ts-ignore
        eqFilters: artPlayer.eqFilters
      };
    }

    const video = artPlayer.video;
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    const audioCtx = new AudioCtx();
    const sNode = audioCtx.createMediaElementSource(video);

    const f1 = audioCtx.createBiquadFilter();
    f1.type = 'lowshelf';
    f1.frequency.value = 150; // Bass
    f1.gain.value = 0;

    const f2 = audioCtx.createBiquadFilter();
    f2.type = 'peaking';
    f2.frequency.value = 1000; // Mids
    f2.Q.value = 1;
    f2.gain.value = 0;

    const f3 = audioCtx.createBiquadFilter();
    f3.type = 'highshelf';
    f3.frequency.value = 6000; // Treble
    f3.gain.value = 0;

    const gainNode = audioCtx.createGain();
    gainNode.gain.value = 1;

    sNode.connect(f1);
    f1.connect(f2);
    f2.connect(f3);
    f3.connect(gainNode);
    gainNode.connect(audioCtx.destination);

    // Store references
    // @ts-ignore
    artPlayer.audioCtx = audioCtx;
    // @ts-ignore
    artPlayer.gainNode = gainNode;
    // @ts-ignore
    artPlayer.eqFilters = { bass: f1, mid: f2, treble: f3 };

    return { audioCtx, gainNode, eqFilters: { bass: f1, mid: f2, treble: f3 } };
  };

  const openEqPanel = () => {
    if (playerRef.current) {
      try {
        const graph = getAudioGraph(playerRef.current);
        if (graph) {
          if (graph.eqFilters) {
            setBassGain(graph.eqFilters.bass.gain.value);
            setMidGain(graph.eqFilters.mid.gain.value);
            setTrebleGain(graph.eqFilters.treble.gain.value);
          }
          if (graph.gainNode) {
            setVolumeBoost(graph.gainNode.gain.value);
          }
        }
      } catch (e) {
        console.error('Failed to initialize AudioContext for EQ:', e);
      }
    }
    setShowEqPanel(true);
  };

  const handleEqChange = (type: 'bass' | 'mid' | 'treble', val: number) => {
    if (type === 'bass') setBassGain(val);
    if (type === 'mid') setMidGain(val);
    if (type === 'treble') setTrebleGain(val);

    if (playerRef.current) {
      try {
        const graph = getAudioGraph(playerRef.current);
        if (graph && graph.eqFilters) {
          const filter = graph.eqFilters[type];
          if (filter) {
            filter.gain.value = val;
          }
        }
      } catch (e) {
        console.error('EQ write error:', e);
      }
    }
  };

  const applyPreset = (presetName: string) => {
    let b = 0, m = 0, t = 0;
    if (presetName === 'flat') {
      b = 0; m = 0; t = 0;
    } else if (presetName === 'bass') {
      b = 8; m = 0; t = 2;
    } else if (presetName === 'vocal') {
      b = -4; m = 6; t = 2;
    } else if (presetName === 'cinema') {
      b = 5; m = -2; t = 4;
    } else if (presetName === 'loudness') {
      b = 4; m = 3; t = 4;
    }

    setBassGain(b);
    setMidGain(m);
    setTrebleGain(t);

    if (playerRef.current) {
      try {
        const graph = getAudioGraph(playerRef.current);
        if (graph && graph.eqFilters) {
          graph.eqFilters.bass.gain.value = b;
          graph.eqFilters.mid.gain.value = m;
          graph.eqFilters.treble.gain.value = t;
        }
      } catch (e) {
        console.error('EQ apply preset error:', e);
      }
    }
  };

  const isEmbed = options.is_embed || false;

  const isEmbeddable = (url: string) => {
    if (isEmbed || options.is_embed || options.is_webpage) return true;
    if (!url || typeof url !== 'string') return false;
    const lowerUrl = url.toLowerCase();
    return lowerUrl.includes('blogger.com') || 
           lowerUrl.includes('youtube.com/embed') || 
           lowerUrl.includes('dailymotion.com/embed') ||
           lowerUrl.includes('vimeo.com/video') ||
           lowerUrl.includes('/embed/');
  };

  const getProxiedUrl = (url: string) => {
    if (!url || typeof url !== 'string') return '';
    const trimmed = url.trim();
    if (!trimmed) return '';

    // Do not proxy if it's an iframe embed (YouTube, Vimeo, Blogger) or configured as embed / webpage
    if (isEmbeddable(trimmed) || options.is_embed || options.is_webpage) {
      return trimmed;
    }

    // Do not proxy local blobs or data URIs
    if (trimmed.startsWith('blob:') || trimmed.startsWith('data:')) {
      return trimmed;
    }

    // NEVER proxy Live TV channels, live streams, or HLS/DASH manifests
    // Live TV streams must play directly from the server
    const lower = trimmed.toLowerCase();
    if (
      options.isLive ||
      lower.includes('/live/') ||
      lower.includes('.m3u8') ||
      lower.includes('.mpd') ||
      lower.includes('.ts') ||
      source?.type === 'application/x-mpegURL' ||
      source?.type === 'video/mp2t' ||
      source?.type === 'application/dash+xml' ||
      source?.type === 'dash'
    ) {
      return trimmed;
    }

    const currentProxy = (proxyUrl || (typeof window !== 'undefined' && (window as any).activeVideoProxyUrl) || getActiveVideoProxy() || 'https://lb3.hdsj.store:2053/?url=').trim();

    // If already routed through our active proxy URL, return as-is
    if (trimmed.startsWith(currentProxy)) {
      return trimmed;
    }

    // If already wrapped by another/previous proxy URL, extract raw URL
    if (trimmed.includes('?url=')) {
      const actualMediaUrl = trimmed.substring(trimmed.indexOf('?url=') + 5);
      if (actualMediaUrl.startsWith('http://')) {
        return `${currentProxy}${actualMediaUrl}`;
      } else {
        return actualMediaUrl;
      }
    }

    // STRICT USER DIRECTIVE:
    // Proxy ONLY applies to http:// links!
    if (trimmed.startsWith('http://')) {
      return `${currentProxy}${trimmed}`;
    }

    // Direct https:// stream -> NEVER wrap with proxy! Direct playback with original link!
    if (trimmed.startsWith('https://')) {
      return trimmed;
    }

    return trimmed;
  };

  const getAutoplayUrl = (url: string) => {
    if (!url) return '';
    const trimmed = url.trim();
    // Never mutate webpage links or custom drive/embed links with arbitrary query parameters (breaks WAF/token checks)
    if (options.is_webpage) {
      return trimmed;
    }
    try {
      let fullUrl = trimmed;
      if (!trimmed.startsWith('http://') && !trimmed.startsWith('https://') && !trimmed.startsWith('//')) {
        fullUrl = 'https://' + trimmed;
      }
      const parsedUrl = new URL(fullUrl);
      const host = parsedUrl.hostname.toLowerCase();

      if (host.includes('youtube.com') || host.includes('youtu.be')) {
        parsedUrl.searchParams.set('autoplay', '1');
        parsedUrl.searchParams.set('playsinline', '1');
        return parsedUrl.toString();
      }
      if (host.includes('vimeo.com')) {
        parsedUrl.searchParams.set('autoplay', '1');
        parsedUrl.searchParams.set('playsinline', '1');
        return parsedUrl.toString();
      }
      if (host.includes('dailymotion.com')) {
        parsedUrl.searchParams.set('autoplay', '1');
        return parsedUrl.toString();
      }
      if (host.includes('blogger.com')) {
        parsedUrl.searchParams.set('autoplay', 'true');
        return parsedUrl.toString();
      }
      // Custom embed servers: keep original URL & signed parameters clean
      return fullUrl;
    } catch {
      return trimmed;
    }
  };

  const source = options.sources[0];
  const originalUrl = source?.src || '';
  const sourceUrl = getProxiedUrl(originalUrl);
  const isEmbedMode = isEmbeddable(originalUrl) || !!options.is_webpage;

  useEffect(() => {
    if (!isEmbedMode) return;
    setEmbedLoading(true);
    setEmbedTimedOut(false);

    if (embedLoadTimerRef.current) {
      clearTimeout(embedLoadTimerRef.current);
    }
    const timeoutId = setTimeout(() => {
      setEmbedTimedOut(true);
    }, 8500);
    embedLoadTimerRef.current = timeoutId;

    return () => {
      clearTimeout(timeoutId);
    };
  }, [originalUrl, isEmbedMode, embedAttempt, bypassSandboxLocal]);

  const handleIframeLoad = () => {
    if (embedLoadTimerRef.current) {
      clearTimeout(embedLoadTimerRef.current);
      embedLoadTimerRef.current = null;
    }
    setTimeout(() => {
      setEmbedLoading(false);
      setEmbedTimedOut(false);
    }, 350);
  };

  const handleRetryEmbed = (disableSandbox = false) => {
    if (disableSandbox) {
      setBypassSandboxLocal(true);
    }
    setEmbedLoading(true);
    setEmbedTimedOut(false);
    setEmbedAttempt((prev) => prev + 1);
  };

  const [isAntiPopupActive, setIsAntiPopupActive] = useState(() => {
    const saved = localStorage.getItem('anti_popup_enabled');
    return saved !== 'false';
  });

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

  const isLiveStream = React.useMemo(() => {
    const isHls = originalUrl.toLowerCase().includes('.m3u8') || source?.type === 'application/x-mpegURL';
    const isTs = originalUrl.toLowerCase().includes('.ts') || source?.type === 'video/mp2t';
    const isMpd = originalUrl.toLowerCase().includes('.mpd') || source?.type === 'application/dash+xml' || source?.type === 'dash';
    return !!(options.isLive || isHls || isTs || isMpd || originalUrl?.includes('/live/'));
  }, [originalUrl, options.isLive, source]);

  const cleanAllActivePlayers = async () => {
    // Clear Keep-Alive Interval if active
    if (keepAliveIntervalRef.current) {
      clearInterval(keepAliveIntervalRef.current);
      keepAliveIntervalRef.current = null;
    }

    // 1. Destroy HLS
    if (hlsRef.current) {
      try {
        hlsRef.current.destroy();
      } catch (e) {
        console.warn('Error destroying HLS:', e);
      }
      hlsRef.current = null;
    }

    // 2. Destroy mpeg-ts
    if (mpegtsRef.current) {
      try {
        mpegtsRef.current.unload();
        mpegtsRef.current.detachMediaElement();
        mpegtsRef.current.destroy();
      } catch (e) {
        console.warn('Error destroying mpegts:', e);
      }
      mpegtsRef.current = null;
    }

    // 3. Destroy dash.js
    if (dashRef.current) {
      try {
        dashRef.current.destroy();
      } catch (e) {
        console.warn('Error destroying dash:', e);
      }
      dashRef.current = null;
    }

    // 4. Destroy Shaka Player and await its asynchronous cleanup
    if (shakaRef.current) {
      const shakaToDestroy = shakaRef.current;
      shakaRef.current = null;
      try {
        await shakaToDestroy.destroy();
      } catch (e) {
        console.warn('Error destroying shaka:', e);
      }
    }
    (window as any).globalShakaPlayer = null;

    // 5. Cleanly reset the video element's source and decryption sessions to prevent MediaSource state conflicts
    const video = artRef.current?.template?.$video;
    if (video) {
      try {
        video.pause();
        video.src = '';
        video.removeAttribute('src');
        if (video.srcObject) {
          video.srcObject = null;
        }
        if (typeof video.load === 'function') {
          video.load();
        }
        if (typeof video.setMediaKeys === 'function') {
          await video.setMediaKeys(null).catch(() => {});
        }
      } catch (e) {
        console.warn('Error resetting video element during cleanAllActivePlayers:', e);
      }

      // Wait for the video element's readyState to drop to 0 (HAVE_NOTHING)
      try {
        let waitCount = 0;
        while (video.readyState !== 0 && waitCount < 10) {
          await new Promise((resolve) => setTimeout(resolve, 50));
          waitCount++;
        }
      } catch (_) {}
    }

    // 6. Wait for a short duration to let the browser process the video element reset
    await new Promise((resolve) => setTimeout(resolve, 150));
  };

  const onCloseRef = useRef(onClose);
  const onReadyRef = useRef(onReady);
  const onPlayNextRef = useRef(onPlayNext);
  const onProgressUpdateRef = useRef(onProgressUpdate);
  const optionsRef = useRef(options);

  useEffect(() => {
    onCloseRef.current = onClose;
    onReadyRef.current = onReady;
    onPlayNextRef.current = onPlayNext;
    onProgressUpdateRef.current = onProgressUpdate;
    optionsRef.current = options;
  });

  useEffect(() => {
    if (!artRef.current || !sourceUrl || isEmbeddable(originalUrl) || options.is_webpage) return;

    let dropTime = initialTime || resumeTime || options.initialTime || options.resumeTime || 0;

    latestUrlRef.current = sourceUrl;
    hasCompletedInitialLoad.current = false;

    const isHls = originalUrl.toLowerCase().includes('.m3u8') || source.type === 'application/x-mpegURL';
    const isTs = originalUrl.toLowerCase().includes('.ts') || source.type === 'video/mp2t';
    const isMkv = originalUrl.toLowerCase().includes('.mkv');
    const isMpd = originalUrl.toLowerCase().includes('.mpd') || source.type === 'application/dash+xml' || source.type === 'dash';
    const initMpdOrDash = (video: HTMLVideoElement, url: string, art: Artplayer) => {
      // Track latest load to prevent race conditions or overlapping loads
      latestUrlRef.current = url;

      const initMpdPlayer = async () => {
        // Verify if this is still the latest requested URL
        if (latestUrlRef.current !== url) return;

        // Clean all active players to prevent simultaneous active decoders/loaders
        await cleanAllActivePlayers();

        if (latestUrlRef.current !== url) return;

        const { cleanUrl, clearKeys } = parseDRMUrl(url);

        shaka.polyfill.installAll();
        if (shaka.Player.isBrowserSupported()) {
          const shakaPlayer = new shaka.Player();
          shakaRef.current = shakaPlayer;
          (window as any).globalShakaPlayer = shakaPlayer;

          const shakaConfig: any = {
            manifest: {
              dash: {
                ignoreMinBufferTime: true,
                autoCorrectDrift: true,
                initialSegmentLimit: 2
              }
            },
            streaming: {
              rebufferingGoal: 1.0,
              bufferingGoal: 2.5,
              lowLatencyMode: true,
              safeSeekOffset: 5,
              stallEnabled: true,
              stallThreshold: 1.0,
              stallSkip: 0.1,
              ignoreTextStreamFailures: true,
              inaccurateManifestTolerance: 2
            },
            abr: {
              enabled: true,
              defaultBandwidthEstimate: 1000000
            }
          };

          if (Object.keys(clearKeys).length > 0) {
            shakaConfig.drm = {
              clearKeys: clearKeys,
              delayLicenseRequestUntilPlayed: false
            };
          }

          shakaPlayer.configure(shakaConfig);

          // Prevent manifest caching safely on MPD without breaking signed URLs or throwing import exceptions
          shakaPlayer.getNetworkingEngine().registerRequestFilter((type: any, request: any) => {
            let isManifest = false;
            try {
              if (shaka && shaka.net && shaka.net.NetworkingEngine && shaka.net.NetworkingEngine.RequestType) {
                isManifest = type === shaka.net.NetworkingEngine.RequestType.MANIFEST;
              } else {
                isManifest = type === 0;
              }
            } catch (_) {
              isManifest = type === 0;
            }

            if (isManifest && request && request.uris) {
              request.uris = request.uris.map((uri: string) => {
                if (!uri) return uri;
                const lower = uri.toLowerCase();
                const isSigned = lower.includes('token=') || 
                                 lower.includes('sign=') || 
                                 lower.includes('hash=') || 
                                 lower.includes('auth=') || 
                                 lower.includes('expires=') || 
                                 lower.includes('hdnts=') ||
                                 lower.includes('security=');
                if (isSigned) {
                  return uri;
                }
                const separator = uri.indexOf('?') === -1 ? '?' : '&';
                return uri + separator + '_ts=' + Date.now();
              });
            }
          });

          const setupShakaQuality = () => {
            const tracks = shakaPlayer.getVariantTracks();
            const uniqueTracksByHeight: Record<number, any> = {};
            tracks.forEach((track: any) => {
              if (track.height) {
                const existing = uniqueTracksByHeight[track.height];
                if (!existing || track.bandwidth > existing.bandwidth) {
                  uniqueTracksByHeight[track.height] = track;
                }
              }
            });
            const sortedHeights = Object.keys(uniqueTracksByHeight)
              .map(Number)
              .sort((a, b) => b - a);

            if (sortedHeights.length > 0) {
              const qualityItems = sortedHeights.map((height) => {
                const track = uniqueTracksByHeight[height];
                const isActive = track.active;
                return {
                  default: isActive,
                  html: `${height}P`,
                  value: track.id,
                };
              });

              const isAbrEnabled = shakaPlayer.getConfiguration().abr.enabled;
              qualityItems.unshift({
                default: isAbrEnabled,
                html: 'Auto',
                value: -1,
              } as any);

              art.setting.update({
                name: 'quality',
                html: 'Quality',
                width: 150,
                selector: qualityItems,
                onSelect: (item: any) => {
                  if (item.value === -1) {
                    shakaPlayer.configure({ abr: { enabled: true } });
                  } else {
                    shakaPlayer.configure({ abr: { enabled: false } });
                    const targetTrack = tracks.find((t: any) => t.id === item.value);
                    if (targetTrack) {
                      shakaPlayer.selectVariantTrack(targetTrack, true);
                    }
                  }
                  return item.html;
                }
              });
            }
          };

          const startShakaLoad = async () => {
            try {
              // Wait for asynchronous attachment before starting load to ensure perfect readyState transition!
              await shakaPlayer.attach(video);
              if (latestUrlRef.current !== url) {
                shakaPlayer.destroy();
                return;
              }

              await shakaPlayer.load(cleanUrl);
              if (latestUrlRef.current !== url) {
                shakaPlayer.destroy();
                return;
              }

              setupShakaQuality();
              setupShakaLiveDvr(video, shakaPlayer, art);
            } catch (err: any) {
              if (latestUrlRef.current !== url) return;
              console.warn('Shaka player MPD load warning details:', err);
              art.notice.show = `MPD Stream Error: ${err ? err.code : 'unknown'}`;
            }
          };

          startShakaLoad();

          shakaPlayer.addEventListener('error', (event: any) => {
            console.error('Shaka Player Error:', event);
          });
        } else {
          console.warn('Shaka player is not supported. Falling back to dash.js');
          const player: any = dashjs.MediaPlayer().create();
          dashRef.current = player;
          if (Object.keys(clearKeys).length > 0) {
            const hxeToBase64Url = (hex: string): string => {
              const cleanHex = hex.trim().replace(/^0x/i, '');
              if (cleanHex.length % 2 !== 0) return hex;
              try {
                const bytes = new Uint8Array(cleanHex.length / 2);
                for (let i = 0; i < cleanHex.length; i += 2) {
                  bytes[i / 2] = parseInt(cleanHex.substring(i, i + 2), 16);
                }
                let binary = '';
                for (let i = 0; i < bytes.byteLength; i++) {
                  binary += String.fromCharCode(bytes[i]);
                }
                return btoa(binary)
                  .replace(/\+/g, '-')
                  .replace(/\//g, '_')
                  .replace(/=+$/, '');
              } catch (e) {
                return hex;
              }
            };
            const clearkeys: any = {};
            Object.entries(clearKeys).forEach(([kid, k]) => {
              clearkeys[hxeToBase64Url(kid)] = hxeToBase64Url(k);
            });
            player.setProtectionData({
              'org.w3.clearkey': { clearkeys }
            });
          }

          player.on(dashjs.MediaPlayer.events.STREAM_INITIALIZED, () => {
            const list = player.getBitrateInfoListFor('video');
            if (list && list.length > 0) {
              const uniqueByHeight: Record<number, any> = {};
              list.forEach((info: any) => {
                if (info.height) {
                  const existing = uniqueByHeight[info.height];
                  if (!existing || info.bitrate > existing.bitrate) {
                    uniqueByHeight[info.height] = info;
                  }
                }
              });
              const sortedHeights = Object.keys(uniqueByHeight)
                .map(Number)
                .sort((a, b) => b - a);

              if (sortedHeights.length > 0) {
                const currentQualityIndex = player.getQualityFor('video');
                const qualityItems = sortedHeights.map((height) => {
                   const info = uniqueByHeight[height];
                   return {
                     default: info.qualityIndex === currentQualityIndex,
                     html: `${height}P`,
                     value: info.qualityIndex,
                   };
                });

                const settings = player.getSettings();
                const isAuto = settings && settings.streaming && settings.streaming.abr && settings.streaming.abr.autoSwitchBitrate && settings.streaming.abr.autoSwitchBitrate.video;

                qualityItems.unshift({
                  default: !!isAuto,
                  html: 'Auto',
                  value: -1,
                } as any);

                art.setting.update({
                  name: 'quality',
                  html: 'Quality',
                  width: 150,
                  selector: qualityItems,
                  onSelect: (item: any) => {
                    if (item.value === -1) {
                      player.updateSettings({
                        streaming: {
                          abr: {
                            autoSwitchBitrate: {
                              video: true
                            }
                          }
                        }
                      });
                    } else {
                      player.updateSettings({
                        streaming: {
                          abr: {
                            autoSwitchBitrate: {
                              video: false
                            }
                          }
                        }
                      });
                      player.setQualityFor('video', item.value);
                    }
                    return item.html;
                  }
                });
              }
            }
          });

          player.initialize(video, cleanUrl, options.autoplay || false);
        }
      };

      initMpdPlayer();
    };

    const isLive = options.isLive !== undefined ? options.isLive : (isHls || isTs || isMpd);

    const art = new Artplayer({
      container: artRef.current,
      url: sourceUrl,
      crossOrigin: 'anonymous',
      type: isHls ? 'm3u8' : 
            (isMpd ? 'mpd' :
            (originalUrl.toLowerCase().includes('.mp4') ? 'mp4' : 
            (originalUrl.toLowerCase().includes('.webm') ? 'webm' : 
            (isMkv ? 'mkv' : (isTs ? 'ts' : undefined))))),
      isLive: isLive,
      poster: options.poster || '',
      autoplay: true,
      autoSize: false,
      autoMini: false,
      loop: false,
      flip: false,
      playbackRate: false, 
      aspectRatio: false,
      setting: true,
      pip: true,
      fullscreen: true,
      fullscreenWeb: true, // Enable web fullscreen
      subtitleOffset: true,
      miniProgressBar: true,
      mutex: true,
      backdrop: true,
      playsInline: true,
      autoOrientation: true,
      airplay: true,
      lock: true,
      autoPlayback: !isMpd && !isLiveStream && !isLive,
      fastForward: false,
      gesture: false, // Disable default gestures (swipe to seek, volume, brightness)
      hotkey: false, // Disable default hotkeys to prevent conflict
      click: false, // Disable default play/pause on main screen clicks
      theme: '#00D1FF', 
      moreVideoAttr: {
        crossOrigin: 'anonymous',
        playsInline: true,
        'webkit-playsinline': true,
        'x5-video-player-type': 'h5',
        'x5-video-orientation': 'landscape|portrait',
        controlsList: 'nodownload nofullscreen noremoteplayback',
        disablePictureInPicture: false,
      } as any,
      subtitle: {
        url: '',
        type: 'vtt',
        style: {
          color: '#00D1FF',
          fontSize: '20px',
        },
        encoding: 'utf-8',
      },
      controls: [
        {
          name: 'back',
          position: 'left',
          html: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg>',
          tooltip: 'Close Player',
          click: function() {
            if (art.fullscreen) {
              art.fullscreen = false;
            }
            if (art.fullscreenWeb) {
              art.fullscreenWeb = false;
            }
            if (document.fullscreenElement) {
              try {
                document.exitFullscreen().catch(() => {});
              } catch (_) {}
            }
            if (onCloseRef.current) onCloseRef.current();
          },
        },
      ],
      settings: [
        {
          html: 'Aspect Ratio',
          width: 150,
          tooltip: 'Default',
          selector: [
            { html: 'Default', value: 'default' },
            { html: 'Stretch (16:9)', value: '16:9' },
            { html: 'Fit Screen (Cover)', value: 'cover' },
            { html: 'Full Screen', value: 'fill' },
          ],
          onSelect: (item: any) => {
            if (item.value === 'fill') {
              art.video.style.objectFit = 'fill';
            } else if (item.value === 'cover') {
              art.video.style.objectFit = 'cover';
            } else {
              art.video.style.objectFit = 'contain';
              art.aspectRatio = item.value;
            }
            return item.html;
          },
        }
      ],
      layers: [
        {
          name: 'back-button',
          html: '<div style="padding: 10px; background: rgba(0,0,0,0.5); border-radius: 50%; width: 40px; height: 40px; display: flex; items-center; justify-content: center; backdrop-filter: blur(4px); border: 1px solid rgba(255,255,255,0.1); cursor: pointer;"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#00D1FF" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line></svg></div>',
          style: {
            position: 'absolute',
            top: '20px',
            left: '20px',
            display: 'none',
            zIndex: '20',
          },
          click: function() {
            if (art.fullscreen) {
              art.fullscreen = false;
            }
            if (art.fullscreenWeb) {
              art.fullscreenWeb = false;
            }
            if (document.fullscreenElement) {
              try {
                document.exitFullscreen().catch(() => {});
              } catch (_) {}
            }
            if (onCloseRef.current) onCloseRef.current();
          },
        },
        {
          name: 'react-portal-layer',
          html: '<div class="react-portal-layer-container" style="position: absolute; inset: 0; width: 100%; height: 100%; pointer-events: none;"></div>',
          style: {
            position: 'absolute',
            inset: '0',
            width: '100%',
            height: '100%',
            pointerEvents: 'none',
            zIndex: '99',
          }
        }
      ],
      customType: {
        ts: function (video: HTMLVideoElement, url: string, art: Artplayer) {
          latestUrlRef.current = url;
          if (mpegts.isSupported()) {
            let tsRetryCount = 0;
            const maxTsRetries = 3;
            let onPlayAttemptTs: (() => void) | null = null;

            const initMpegTs = async (startTime?: number) => {
              await cleanAllActivePlayers();

              if (latestUrlRef.current !== url) return;

              const isLive = options.isLive !== undefined ? options.isLive : (originalUrl.toLowerCase().includes('.m3u8') || originalUrl.toLowerCase().includes('.ts') || originalUrl.toLowerCase().includes('.mpd'));

              const player = mpegts.createPlayer({
                type: 'mse',
                isLive: isLive,
                url: url,
              }, {
                enableWorker: true,
                stashInitialSize: isLive ? 128 : 512, // 512KB for non-live files to buffer robustly
                lazyLoadMaxDuration: isLive ? 3 * 60 : 5 * 60, // 5 minutes buffer ahead for VOD
                seekType: 'range',
                enableStashBuffer: true,
              });

              mpegtsRef.current = player;
              player.attachMediaElement(video);
              player.load();

              if (startTime && startTime > 0) {
                video.currentTime = startTime;
              }

              player.on(mpegts.Events.ERROR, (type, detail, data) => {
                console.error('MPEGTS Error:', type, detail, data);
                const currentTime = video.currentTime;
                
                if (tsRetryCount < maxTsRetries) {
                  tsRetryCount++;
                  art.notice.show = 'Restoring stream...';
                  dropTime = art.currentTime;
                  setTimeout(() => {
                    initMpegTs(currentTime);
                  }, 1000);
                } else {
                  art.notice.show = 'Connection lost. Please try reloading.';
                }
              });

              // Play listener for dry buffer
              if (onPlayAttemptTs) {
                video.removeEventListener('play', onPlayAttemptTs);
              }
              onPlayAttemptTs = () => {
                if (!isLive) {
                  const buffered = video.buffered;
                  let inBuffer = false;
                  for (let i = 0; i < buffered.length; i++) {
                    if (video.currentTime >= buffered.start(i) && video.currentTime <= buffered.end(i)) {
                      inBuffer = true;
                      break;
                    }
                  }
                  if (!inBuffer && video.currentTime > 0) {
                    console.warn('Play clicked but buffer is dry for TS. Reconnecting mpegts...');
                    art.notice.show = 'Restoring connection...';
                    dropTime = art.currentTime;
                    initMpegTs(video.currentTime);
                  }
                }
              };
              video.addEventListener('play', onPlayAttemptTs);

              // Override destroy to clean up listener
              const originalDestroy = player.destroy.bind(player);
              player.destroy = () => {
                if (onPlayAttemptTs) {
                  video.removeEventListener('play', onPlayAttemptTs);
                }
                originalDestroy();
              };

              const playPromise = player.play() as any;
              if (playPromise && typeof playPromise.catch === 'function') {
                playPromise.catch(() => {
                  if (isLive) {
                    art.notice.show = 'Click to Play';
                  }
                });
              }
            };

            initMpegTs();
          } else {
            video.src = url;
          }
        },
        m3u8: function (video: HTMLVideoElement, url: string, art: Artplayer) {
          latestUrlRef.current = url;

          let lastRefreshTime = Date.now();
          let cachedRefreshedUrl = url;

          const fetchLatestPlayUrlFromFirestore = async (): Promise<string | null> => {
            try {
              const { doc, getDoc, collection, getDocs, query } = await import('firebase/firestore');
              const { db } = await import('../firebase');

              // 1. If options specify a channelId/collectionName, query directly
              if (options.channelId && options.collectionName) {
                const docRef = doc(db, options.collectionName, options.channelId);
                const docSnap = await getDoc(docRef);
                if (docSnap.exists()) {
                  const data = docSnap.data();
                  if (data && data.play_url) return data.play_url;
                }
              }

              // 2. Otherwise, auto-discover by searching collections
              const collectionsToSearch = ['fifa_channels', 'live_events', 'free_movies', 'free_series'];
              for (const colName of collectionsToSearch) {
                const currentBase = url.split('?')[0];

                const colRef = collection(db, colName);
                const q = query(colRef);
                const querySnapshot = await getDocs(q);
                
                for (const d of querySnapshot.docs) {
                  const data = d.data();
                  if (data && data.play_url) {
                    const playBase = data.play_url.split('?')[0];
                    if (playBase === currentBase) {
                      return data.play_url;
                    }
                  }
                }
              }
            } catch (err) {
              console.warn('Error fetching latest play_url from Firestore:', err);
            }
            return null;
          };

          const mergeTokens = (targetUrlStr: string, sourceUrlStr: string): string => {
            try {
              const targetUrl = new URL(targetUrlStr);
              const sourceUrlObj = new URL(sourceUrlStr);

              // Copy query parameters that are related to tokens/authorization
              const tokenParams = ['token', 'sign', 'hash', 'auth', 'expires', 'hdnts', 'security', 'exp', 'validuntil', 'time'];
              tokenParams.forEach(param => {
                const val = sourceUrlObj.searchParams.get(param);
                if (val !== null) {
                  targetUrl.searchParams.set(param, val);
                }
              });

              // Path-based Xtream credentials replacement if applicable
              const targetParts = targetUrl.pathname.split('/');
              const sourceParts = sourceUrlObj.pathname.split('/');
              if (targetParts[1] === 'live' && targetParts.length >= 5 && sourceParts[1] === 'live' && sourceParts.length >= 5) {
                targetParts[2] = sourceParts[2]; // username
                targetParts[3] = sourceParts[3]; // password
                targetUrl.pathname = targetParts.join('/');
              }

              return targetUrl.toString();
            } catch (_) {
              return targetUrlStr;
            }
          };

          const getRefreshedUrl = async (urlStr: string, forceRefresh = false): Promise<string> => {
            const lower = urlStr.toLowerCase();
            const hasToken = lower.includes('token=') || 
                             lower.includes('sign=') || 
                             lower.includes('hash=') || 
                             lower.includes('auth=') || 
                             lower.includes('expires=') || 
                             lower.includes('hdnts=') ||
                             lower.includes('security=') ||
                             lower.includes('/live/');

            if (!hasToken) {
              return urlStr;
            }

            const now = Date.now();
            const timeSinceLastRefresh = now - lastRefreshTime;
            
            // Refresh if more than 4 minutes (240000ms) has passed since last refresh, or if forced
            let needsRefresh = forceRefresh || (timeSinceLastRefresh > 240000);

            // Also check explicit expiration in parameters if present
            if (!needsRefresh) {
              try {
                const urlObj = new URL(urlStr);
                const expParam = urlObj.searchParams.get('exp') || 
                                 urlObj.searchParams.get('expires') || 
                                 urlObj.searchParams.get('expiration') ||
                                 urlObj.searchParams.get('validuntil') ||
                                 urlObj.searchParams.get('time');
                if (expParam) {
                  const expTime = parseInt(expParam, 10);
                  if (!isNaN(expTime)) {
                    const expMs = expTime < 10000000000 ? expTime * 1000 : expTime;
                    if (expMs - now < 120000) { // Less than 2 minutes left
                      needsRefresh = true;
                    }
                  }
                }
              } catch (_) {}
            }

            if (!needsRefresh) {
              return mergeTokens(urlStr, cachedRefreshedUrl);
            }

            console.log('HLS Token/Session close to expiring (or forced recovery), fetching fresh URL/token from database...');
            try {
              const freshUrl = await fetchLatestPlayUrlFromFirestore();
              if (freshUrl) {
                console.log('Successfully refreshed HLS URL from database:', freshUrl);
                cachedRefreshedUrl = freshUrl;
                lastRefreshTime = Date.now();
                return mergeTokens(urlStr, freshUrl);
              }
            } catch (err) {
              console.warn('Failed to fetch refreshed URL:', err);
            }

            return urlStr;
          };

          if (Hls.isSupported()) {
            let hlsRetryCount = 0;
            const maxHlsRetries = 3;
            let onPlayAttemptM3u8: (() => void) | null = null;

            const initHls = async (startTime?: number) => {
              await cleanAllActivePlayers();

              if (latestUrlRef.current !== url) return;

              const isLive = options.isLive !== undefined ? options.isLive : (originalUrl.toLowerCase().includes('.m3u8') || originalUrl.toLowerCase().includes('.ts') || originalUrl.toLowerCase().includes('.mpd'));
              
              // Dynamic HLS Configuration optimized for ultimate smoothness, stability, and continuous buffering
              const hlsConfig: any = {
                enableWorker: true,
                backBufferLength: isLive ? 30 : 120, // Keep played video in buffer for fast rewind
                maxBufferLength: 3600, // Force it to buffer up to an hour of VOD so it keeps downloading non-stop
                maxMaxBufferLength: 7200, // Stop hls.js from going to sleep
                maxBufferSize: 1024 * 1024 * 1024, // 1GB buffer capacity limit to allow massive buffering without constraints
                appendErrorMaxRetry: 10,
                // Advanced buffer & gap recovery settings
                maxBufferHole: 2, // Automatically skip over minor segment gaps up to 2 seconds instead of pausing
                nudgeMaxRetries: 10, // Try to nudge player past silent stalls up to 10 times
                nudgeDelay: 0.1, // Nudge forward in 100ms intervals to unfreeze quickly
                maxFragLookUpTolerance: 0.25,
                highBufferWatchdogDelay: 3, // Detect if playback is frozen even with high buffer and nudge it
                // Robust retry values to handle unstable/lossy network connections
                manifestLoadingMaxRetry: 6,
                manifestLoadingRetryDelay: 1000,
                levelLoadingMaxRetry: 6,
                levelLoadingRetryDelay: 1000,
                fragLoadingMaxRetry: 15, // VLC-style aggressive retries for chunks
                fragLoadingRetryDelay: 500, // Retry delay in ms
              };

              // Custom Loader for dynamic token refresh & URL intercept
              const CustomLoader = function (this: any, config: any) {
                const baseLoader = new (Hls as any).DefaultConfig.loader(config);
                
                Object.defineProperty(this, 'stats', {
                  get: () => baseLoader.stats,
                  set: (val) => { baseLoader.stats = val; }
                });

                this.load = async function (context: any, config: any, callbacks: any) {
                  try {
                    context.url = await getRefreshedUrl(context.url);
                  } catch (err) {
                    console.warn('Error in CustomLoader URL intercept:', err);
                  }
                  baseLoader.load(context, config, callbacks);
                };
                
                this.abort = function () {
                  baseLoader.abort();
                };
                
                this.destroy = function () {
                  baseLoader.destroy();
                };
              };

              hlsConfig.pLoader = CustomLoader;
              hlsConfig.fLoader = CustomLoader;

              // If resuming VOD, set startPosition
              if (!isLive && startTime && startTime > 0) {
                hlsConfig.startPosition = startTime;
              } else if (isLive) {
                // Ensure the player maintains a safe distance behind the live edge to preload sufficient buffer
                hlsConfig.liveSyncDuration = 15; // Maintain a solid 15-second buffer (typical standard players like VLC use this range)
                hlsConfig.liveMaxLatencyDuration = 120; // Allow the buffer to grow up to 120 seconds before needing to skip forward (completely prevents constant seeking/reloading!)
              }

              console.log(`Initializing HLS with config:`, { isLive, startTime, maxBufferLength: hlsConfig.maxBufferLength });

              const hls = new Hls(hlsConfig);
              hlsRef.current = hls;
              hls.loadSource(url);
              hls.attachMedia(video);

              let nativeRecoveryAttempts = 0;
              const maxNativeAttempts = 3;

              // Handle fatal loading/media errors by automatically recovering/retrying
              hls.on(Hls.Events.ERROR, (event, data) => {
                if (data.fatal) {
                  const currentTime = video.currentTime;
                  console.warn(`Fatal HLS error encountered: ${data.type} (${data.details}). Attempting native recovery (attempt ${nativeRecoveryAttempts + 1})...`);
                  
                  if (nativeRecoveryAttempts < maxNativeAttempts) {
                    nativeRecoveryAttempts++;
                    if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
                      console.warn('Fatal network-error encountered on HLS stream, starting load natively...');
                      hls.startLoad();
                    } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
                      console.warn('Fatal media-error encountered on HLS stream, attempting native recoverMediaError...');
                      hls.recoverMediaError();
                    } else {
                      // Other fatal errors (like manifest load error), attempt hard reconnect
                      console.warn('Other fatal error type, falling back to hard reconnect...');
                      if (hlsRetryCount < maxHlsRetries) {
                        hlsRetryCount++;
                        dropTime = art.currentTime;
                        setTimeout(() => {
                          initHls(currentTime);
                        }, 1000);
                      } else {
                        art.notice.show = 'Connection lost. Please try reloading.';
                      }
                    }
                  } else {
                    // Native recovery attempts exhausted, fall back to hard reconnect
                    console.warn('Native HLS recovery attempts exhausted. Falling back to hard reconnect...');
                    if (hlsRetryCount < maxHlsRetries) {
                      hlsRetryCount++;
                      dropTime = art.currentTime;
                      nativeRecoveryAttempts = 0; // reset for next cycle
                      setTimeout(() => {
                        initHls(currentTime);
                      }, 1000);
                    } else {
                      art.notice.show = 'Connection lost. Please try reloading.';
                    }
                  }
                }
              });

              hls.on(Hls.Events.MANIFEST_PARSED, () => {
                hlsRetryCount = 0; // reset retry count on success
                nativeRecoveryAttempts = 0; // reset native recovery attempts
                
                // If we have a startTime, double check seeking
                if (!isLive && startTime && startTime > 0) {
                  video.currentTime = startTime;
                }

                const quality = hls.levels.map((level, index) => ({
                  default: index === hls.currentLevel,
                  html: level.height ? `${level.height}P` : 'Auto',
                  value: index,
                }));
                
                quality.unshift({ default: true, html: 'Auto', value: -1 });

                art.setting.update({
                  name: 'quality',
                  html: 'Quality',
                  width: 150,
                  selector: quality,
                  onSelect: (item: any) => {
                    hls.currentLevel = item.value;
                    return item.html;
                  },
                });

                // Audio Tracks
                if (hls.audioTracks && hls.audioTracks.length > 1) {
                  const audios = hls.audioTracks.map((track, index) => ({
                    default: index === hls.audioTrack,
                    html: track.name || track.lang || `Track ${index + 1}`,
                    value: index,
                  }));

                  art.setting.update({
                    name: 'audio',
                    html: 'Audio Select',
                    width: 150,
                    selector: audios,
                    onSelect: (item: any) => {
                      hls.audioTrack = item.value;
                      return item.html;
                    },
                  });
                }
              });

              // Subtitle Tracks
              hls.on(Hls.Events.SUBTITLE_TRACKS_UPDATED, () => {
                if (hls.subtitleTracks && hls.subtitleTracks.length > 0) {
                  const subs = hls.subtitleTracks.map((track, index) => ({
                    html: track.name || track.lang || `Track ${index + 1}`,
                    value: index,
                  }));
                  subs.unshift({ html: 'Off', value: -1 });

                  art.setting.update({
                    name: 'subtitle-select',
                    html: 'Subtitles',
                    width: 150,
                    selector: subs,
                    onSelect: (item: any) => {
                      hls.subtitleTrack = item.value;
                      art.notice.show = `Subtitle: ${item.html}`;
                      return item.html;
                    },
                  });
                }
              });

              // Play listener for dry buffer
              if (onPlayAttemptM3u8) {
                video.removeEventListener('play', onPlayAttemptM3u8);
              }
              onPlayAttemptM3u8 = () => {
                if (!isLive) {
                  const buffered = video.buffered;
                  let inBuffer = false;
                  for (let i = 0; i < buffered.length; i++) {
                    if (video.currentTime >= buffered.start(i) && video.currentTime <= buffered.end(i)) {
                      inBuffer = true;
                      break;
                    }
                  }
                  if (!inBuffer && video.currentTime > 0) {
                    console.warn('Play clicked but buffer is dry for M3U8. Reconnecting HLS...');
                    art.notice.show = 'Restoring connection...';
                    dropTime = art.currentTime;
                    initHls(video.currentTime);
                  }
                }
              };
              video.addEventListener('play', onPlayAttemptM3u8);

              // Override destroy to clean up listener
              const originalDestroy = hls.destroy.bind(hls);
              hls.destroy = () => {
                if (onPlayAttemptM3u8) {
                  video.removeEventListener('play', onPlayAttemptM3u8);
                }
                originalDestroy();
              };
            };

            initHls();
          } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
            video.src = url;

            let currentStreamUrl = url;
            let tsSegmentUrl: string | null = null;
            let isSilentReconnecting = false;
            let lastReconnectTime = 0;
            let waitingTimeout: any = null;

            // Helper to parse .m3u8 and resolve the first actual .ts video segment URL
            const getTsSegmentUrl = async (m3u8Url: string): Promise<string | null> => {
              if (tsSegmentUrl) return tsSegmentUrl;
              try {
                const busterUrl = m3u8Url.includes('?') ? `${m3u8Url}&_cb=${Date.now()}` : `${m3u8Url}?_cb=${Date.now()}`;
                const res = await fetch(busterUrl);
                const text = await res.text();
                const lines = text.split('\n');
                for (let line of lines) {
                  line = line.trim();
                  if (line && !line.startsWith('#')) {
                    const resolved = new URL(line, m3u8Url).toString();
                    if (resolved.toLowerCase().includes('.ts') || resolved.toLowerCase().includes('.key') || !resolved.toLowerCase().includes('.m3u8')) {
                      tsSegmentUrl = resolved;
                      return resolved;
                    } else if (resolved.toLowerCase().includes('.m3u8')) {
                      const subRes = await fetch(resolved.includes('?') ? `${resolved}&_cb=${Date.now()}` : `${resolved}?_cb=${Date.now()}`);
                      const subText = await subRes.text();
                      const subLines = subText.split('\n');
                      for (let subLine of subLines) {
                        subLine = subLine.trim();
                        if (subLine && !subLine.startsWith('#')) {
                          const subResolved = new URL(subLine, resolved).toString();
                          tsSegmentUrl = subResolved;
                          return subResolved;
                        }
                      }
                    }
                  }
                }
              } catch (err) {
                console.warn('[iOS Heartbeat] Failed to resolve .ts segment URL:', err);
              }
              return null;
            };

            // M3U8 Keep-Alive Heartbeat every 15 seconds while playing on iOS
            // This constantly triggers a lightweight HEAD fetch (or GET fallback) to keep the IPTV panel session marked 'Online'
            // Uses a dynamic cache-buster query parameter to force Safari to bypass cache and hit the actual server
            const heartbeatInterval = setInterval(async () => {
              if (art.playing && !video.paused) {
                try {
                  let targetHeartbeatUrl = await getTsSegmentUrl(currentStreamUrl);
                  if (!targetHeartbeatUrl) {
                    targetHeartbeatUrl = currentStreamUrl;
                  }
                  const busterUrl = targetHeartbeatUrl.includes('?') 
                    ? `${targetHeartbeatUrl}&_cb=${Date.now()}` 
                    : `${targetHeartbeatUrl}?_cb=${Date.now()}`;
                  
                  console.log(`[iOS Heartbeat] Sending 15s keep-alive request to: ${busterUrl}`);
                  fetch(busterUrl, { method: 'HEAD', headers: { 'Accept': '*/*' } })
                    .then(() => console.log('[iOS Heartbeat] Keep-alive (HEAD) successful'))
                    .catch(() => {
                      // Fallback to GET if HEAD is rejected or not supported by the proxy/server
                      fetch(busterUrl, { headers: { 'Accept': '*/*' } })
                        .then(() => console.log('[iOS Heartbeat] Keep-alive (GET fallback) successful'))
                        .catch(e => console.warn('[iOS Heartbeat] Keep-alive failed:', e));
                    });
                } catch (err) {
                  console.warn('[iOS Heartbeat] Error in heartbeat fetch:', err);
                }
              }
            }, 15000);

            // Aggressive Seek Debounce (Speed-Breaker) for iOS to prevent multiple parallel connection flood
            const originalDescriptor = Object.getOwnPropertyDescriptor(HTMLMediaElement.prototype, 'currentTime');
            const originalSet = originalDescriptor?.set;
            const originalGet = originalDescriptor?.get;

            let seekDebounceTimeout: any = null;
            let pendingSeekTime: number | null = null;

            if (originalSet && originalGet) {
              Object.defineProperty(video, 'currentTime', {
                get() {
                  if (pendingSeekTime !== null) {
                    return pendingSeekTime;
                  }
                  return originalGet.call(video);
                },
                set(newTime: number) {
                  // If silent reconnecting, apply immediately to avoid blocking the recovery
                  if (isSilentReconnecting) {
                    originalSet.call(video, newTime);
                    return;
                  }

                  console.log(`[iOS Seek Intercept] Attempted seek to ${newTime}s. Debouncing for 1000ms...`);
                  pendingSeekTime = newTime;

                  if (seekDebounceTimeout) clearTimeout(seekDebounceTimeout);
                  seekDebounceTimeout = setTimeout(() => {
                    console.log(`[iOS Seek Intercept] Applying debounced seek to ${newTime}s`);
                    pendingSeekTime = null;
                    originalSet.call(video, newTime);
                  }, 1000);
                },
                configurable: true,
                enumerable: true
              });
            }

            const performSilentReconnect = async () => {
              if (isSilentReconnecting) return;
              const now = Date.now();
              if (now - lastReconnectTime < 2000) return; // limit to once per 2 seconds
              
              isSilentReconnecting = true;
              lastReconnectTime = now;
              
              const savedTime = art.currentTime;
              console.log(`[iOS Silent Reconnect] Stalled or dropped. Saving position ${savedTime}s and reconnecting silently...`);
              
              try {
                // Force a completely fresh URL from Firestore/backend
                const freshUrl = await getRefreshedUrl(currentStreamUrl, true);
                currentStreamUrl = freshUrl;
                tsSegmentUrl = null; // Clear cached segment url to force re-resolution on next heartbeat
                
                video.src = freshUrl;
                video.load();
                
                const onLoadedMetadata = () => {
                  video.currentTime = savedTime;
                  if (art.playing) {
                    video.play().catch(e => console.warn('[iOS Silent Reconnect] play() failed:', e));
                  }
                  video.removeEventListener('loadedmetadata', onLoadedMetadata);
                  video.removeEventListener('canplay', onCanPlay);
                  isSilentReconnecting = false;
                };

                const onCanPlay = () => {
                  video.currentTime = savedTime;
                  if (art.playing) {
                    video.play().catch(e => console.warn('[iOS Silent Reconnect] play() failed:', e));
                  }
                  video.removeEventListener('loadedmetadata', onLoadedMetadata);
                  video.removeEventListener('canplay', onCanPlay);
                  isSilentReconnecting = false;
                };

                video.addEventListener('loadedmetadata', onLoadedMetadata);
                video.addEventListener('canplay', onCanPlay);

                // Fallback timeout to reset flag in case load fails completely
                setTimeout(() => {
                  if (isSilentReconnecting) {
                    isSilentReconnecting = false;
                  }
                }, 5000);

              } catch (err) {
                console.error('[iOS Silent Reconnect] Error refreshing URL:', err);
                isSilentReconnecting = false;
              }
            };

            const onStalled = () => {
              if (art.playing && !isSilentReconnecting) {
                console.log('[iOS Silent Reconnect] stalled event triggered');
                performSilentReconnect();
              }
            };

            const onSuspend = () => {
              if (art.playing && !isSilentReconnecting) {
                // Check if time has stopped moving
                const timeBefore = video.currentTime;
                setTimeout(() => {
                  if (art.playing && video.currentTime === timeBefore && !isSilentReconnecting) {
                    console.log('[iOS Silent Reconnect] suspend event triggered and currentTime is frozen');
                    performSilentReconnect();
                  }
                }, 250);
              }
            };

            const onError = () => {
              if (art.playing && !isSilentReconnecting) {
                console.log('[iOS Silent Reconnect] error event triggered');
                performSilentReconnect();
              }
            };

            const onWaiting = () => {
              if (waitingTimeout) clearTimeout(waitingTimeout);
              if (art.playing && !isSilentReconnecting) {
                const stuckTime = video.currentTime;
                console.log(`[iOS Silent Reconnect] waiting event triggered at currentTime ${stuckTime}s. Setting 3s stuck check...`);
                waitingTimeout = setTimeout(() => {
                  if (art.playing && video.currentTime === stuckTime && !isSilentReconnecting) {
                    console.log('[iOS Silent Reconnect] waiting event triggered and currentTime remains stuck for 3 seconds');
                    performSilentReconnect();
                  }
                }, 3000);
              }
            };

            const onPlaying = () => {
              if (waitingTimeout) {
                clearTimeout(waitingTimeout);
                waitingTimeout = null;
              }
            };

            video.addEventListener('stalled', onStalled);
            video.addEventListener('suspend', onSuspend);
            video.addEventListener('error', onError);
            video.addEventListener('waiting', onWaiting);
            video.addEventListener('playing', onPlaying);
            video.addEventListener('timeupdate', onPlaying);

            art.on('destroy', () => {
              clearInterval(heartbeatInterval);
              if (waitingTimeout) clearTimeout(waitingTimeout);
              if (seekDebounceTimeout) clearTimeout(seekDebounceTimeout);
              
              // Restore original currentTime property descriptor
              if (originalDescriptor) {
                try {
                  Object.defineProperty(video, 'currentTime', originalDescriptor);
                } catch (_) {}
              }

              video.removeEventListener('stalled', onStalled);
              video.removeEventListener('suspend', onSuspend);
              video.removeEventListener('error', onError);
              video.removeEventListener('waiting', onWaiting);
              video.removeEventListener('playing', onPlaying);
              video.removeEventListener('timeupdate', onPlaying);
            });
          }
        },
        mpd: function (video: HTMLVideoElement, url: string, art: Artplayer) {
          initMpdOrDash(video, url, art);
        },
        dash: function (video: HTMLVideoElement, url: string, art: Artplayer) {
          initMpdOrDash(video, url, art);
        },
      },
    } as any);



    // Handle Loading State
    art.on('ready', () => {
      setLoadingText('CONNECTING...');
      if (art.video) {
        art.video.crossOrigin = 'anonymous';
      }
    });

    // Only hide the loading screen when the HTML5 <video> element fires the playing event.
    // The playing event fires when actual playback begins (after buffer is ready and DRM decryption is complete)
    art.on('video:playing', () => {
      if (isLiveStream) {
        setIsLoading(false);
        hasCompletedInitialLoad.current = true;
      } else {
        setLoadingText('SECURED');
        setTimeout(() => {
          setIsLoading(false);
          hasCompletedInitialLoad.current = true;
        }, 800);
      }
    });

    const restoreDropTime = () => {
      if (dropTime > 0) {
        console.log(`Restoring playback time to: ${dropTime}`);
        art.currentTime = dropTime;
        const mins = Math.floor(dropTime / 60);
        const secs = Math.floor(dropTime % 60);
        art.notice.show = `Resumed from ${mins}:${secs < 10 ? '0' : ''}${secs}`;
        dropTime = 0; // Clear the variable
      }
    };

    let lastProgressReportTime = 0;
    const reportProgress = () => {
      if (art && art.video && !options.isLive && typeof onProgressUpdateRef.current === 'function') {
        const cur = art.video.currentTime || art.currentTime || 0;
        const dur = art.video.duration || art.duration || 0;
        if (dur > 10 && cur > 3) {
          onProgressUpdateRef.current(cur, dur);
        }
      }
    };

    art.on('video:timeupdate', () => {
      const now = Date.now();
      if (now - lastProgressReportTime > 3000) {
        lastProgressReportTime = now;
        reportProgress();
      }
    });

    art.on('video:pause', () => {
      reportProgress();
    });

    art.on('video:ended', () => {
      reportProgress();
    });

    // Also hide loading indicator as soon as live stream video can start playing
    art.on('video:canplay', () => {
      if (isLiveStream) {
        setIsLoading(false);
        hasCompletedInitialLoad.current = true;
      }
      restoreDropTime();
    });

    art.on('video:loadedmetadata', () => {
      if (isLiveStream) {
        setIsLoading(false);
        hasCompletedInitialLoad.current = true;
      }
      restoreDropTime();
    });

    // Show loading screen if the video stops to buffer mid-stream or during startup (bypassed for active live streams)
    art.on('video:waiting', () => {
      if (!isLiveStream && !hasCompletedInitialLoad.current) {
        setLoadingText('BUFFERING...');
        setIsLoading(true);
      }
    });

    // Toggle back button layer visibility with controls
    art.on('control', (state: boolean) => {
      const layer = art.layers['back-button'];
      if (layer) {
        layer.style.display = state ? 'block' : 'none';
      }
    });

    // Prevent context menu to avoid "Download video" option aggressively
    const preventContext = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      return false;
    };
    
    art.template.$video.addEventListener('contextmenu', preventContext, true);
    art.template.$container.addEventListener('contextmenu', preventContext, true);
    art.on('view:contextmenu', (e: MouseEvent) => e.preventDefault());

    // Handle native HTML5 video errors for non-live streams dynamically to prevent resetting to 00:00
    let proxyFallbackAttempted = false;
    const onNativeVideoError = (e: Event) => {
      console.warn('Native video element error fired:', e);
      const video = art.template.$video;
      const error = video.error;
      const isLive = options.isLive !== undefined ? options.isLive : (originalUrl.toLowerCase().includes('.m3u8') || originalUrl.toLowerCase().includes('.ts') || originalUrl.toLowerCase().includes('.mpd'));
      
      const currentProxy = (proxyUrl || (typeof window !== 'undefined' && (window as any).activeVideoProxyUrl) || getActiveVideoProxy() || 'https://lb3.hdsj.store:2053/?url=').trim();
      const currentPlayingUrl = (art.url || sourceUrl || originalUrl || '').trim();
      const isAlreadyProxied = currentPlayingUrl.startsWith(currentProxy);

      // Smart Proxy Recovery:
      // If an unproxied direct HTTP stream fails due to browser Mixed Content block:
      // Wrap with proxy and resume playback!
      if (
        !isLive &&
        !proxyFallbackAttempted &&
        !isAlreadyProxied &&
        !isEmbeddable(originalUrl) &&
        !options.skipProxy &&
        originalUrl.startsWith('http://')
      ) {
        proxyFallbackAttempted = true;
        console.warn('[SmartProxy] Playback error on HTTP stream. Routing via proxy:', originalUrl);

        let cleanFirstLink = originalUrl;
        if (cleanFirstLink.includes('?url=')) {
          cleanFirstLink = cleanFirstLink.substring(cleanFirstLink.indexOf('?url=') + 5);
        }
        const proxiedFirstUrl = `${currentProxy}${cleanFirstLink}`;

        art.notice.show = 'Routing HTTP stream via Secure Proxy...';
        setLoadingText('SECURING CONNECTION PROXY...');
        setIsLoading(true);

        const savedTime = video.currentTime || dropTime || 0;
        art.switchUrl(proxiedFirstUrl).then(() => {
          if (savedTime > 0) {
            art.video.currentTime = savedTime;
          }
          art.play().catch(() => {});
        }).catch((err) => {
          console.error('[SmartProxy] Failed to switch to proxied stream:', err);
        });
        return;
      }

      if (error && !isLive && video.currentTime > 0) {
        console.warn(`Native error code ${error.code} detected. Recovering connection from second: ${video.currentTime}`);
        art.notice.show = 'Restoring connection...';
        const lastTime = video.currentTime;
        const currentUrl = art.url;
        
        dropTime = art.currentTime;
        art.switchUrl(currentUrl).then(() => {
          art.video.currentTime = lastTime;
          art.play().catch(() => {});
        }).catch((err) => {
          console.error('Failed to recover via switchUrl:', err);
        });
      }
    };
    art.template.$video.addEventListener('error', onNativeVideoError, true);
    art.on('video:error', onNativeVideoError);

    // Add Seek Indicators Layers with enhanced animations
    art.layers.add({
      name: 'seek-left',
      html: `
        <div class="seek-indicator left-indicator" style="display: none; flex-direction: column; align-items: center; justify-content: center; background: rgba(0,0,0,0.5); width: 110px; height: 110px; border-radius: 50%; color: white; backdrop-filter: blur(12px); border: 2px solid rgba(0, 209, 255, 0.4); box-shadow: 0 0 30px rgba(0, 209, 255, 0.2);">
          <style>
            @keyframes seekLeftAnim {
              0% { transform: translateX(5px); opacity: 0.3; }
              50% { transform: translateX(-5px); opacity: 1; }
              100% { transform: translateX(5px); opacity: 0.3; }
            }
            .left-indicator .seek-icon-anim svg { animation: seekLeftAnim 0.6s infinite; }
          </style>
          <div class="seek-icon-anim" style="display: flex; filter: drop-shadow(0 0 8px rgba(0, 209, 255, 0.5));">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="currentColor"><path d="M11 18V6l-8.5 6 8.5 6zm.5-6l8.5 6V6l-8.5 6z"/></svg>
          </div>
          <span style="font-size: 16px; font-weight: 900; margin-top: 6px; font-family: 'Space Grotesk', sans-serif; letter-spacing: 1px; color: #00D1FF;">10s</span>
        </div>
      `,
      style: {
        position: 'absolute',
        top: '50%',
        left: '25%',
        transform: 'translate(-50%, -50%)',
        zIndex: '40',
        pointerEvents: 'none',
        display: 'none',
        transition: 'all 0.3s ease',
      },
    });

    art.layers.add({
      name: 'seek-right',
      html: `
        <div class="seek-indicator right-indicator" style="display: none; flex-direction: column; align-items: center; justify-content: center; background: rgba(0,0,0,0.5); width: 110px; height: 110px; border-radius: 50%; color: white; backdrop-filter: blur(12px); border: 2px solid rgba(0, 209, 255, 0.4); box-shadow: 0 0 30px rgba(0, 209, 255, 0.2);">
          <style>
            @keyframes seekRightAnim {
              0% { transform: translateX(-5px); opacity: 0.3; }
              50% { transform: translateX(5px); opacity: 1; }
              100% { transform: translateX(-5px); opacity: 0.3; }
            }
            .right-indicator .seek-icon-anim svg { animation: seekRightAnim 0.6s infinite; }
          </style>
          <div class="seek-icon-anim" style="display: flex; filter: drop-shadow(0 0 8px rgba(0, 209, 255, 0.5));">
            <svg width="40" height="40" viewBox="0 0 24 24" fill="currentColor"><path d="M4 18l8.5-6L4 6v12zm9-12v12l8.5-6L13 6z"/></svg>
          </div>
          <span style="font-size: 16px; font-weight: 900; margin-top: 6px; font-family: 'Space Grotesk', sans-serif; letter-spacing: 1px; color: #00D1FF;">10s</span>
        </div>
      `,
      style: {
        position: 'absolute',
        top: '50%',
        right: '25%',
        transform: 'translate(50%, -50%)',
        zIndex: '40',
        pointerEvents: 'none',
        display: 'none',
        transition: 'all 0.3s ease',
      },
    });

    const showSeekIndicator = (side: 'left' | 'right') => {
      const layer = art.layers[`seek-${side}`];
      if (layer) {
        layer.style.display = 'block';
        const inner = layer.querySelector(`.seek-indicator.${side}-indicator`) as HTMLElement;
        if (inner) {
          inner.style.display = 'flex';
          inner.animate([
            { opacity: 0, transform: 'scale(0.5)' },
            { opacity: 1, transform: 'scale(1)' },
            { opacity: 0, transform: 'scale(1.5)' }
          ], { duration: 600, easing: 'cubic-bezier(0.4, 0, 0.2, 1)' });
        }

        setTimeout(() => {
          layer.style.display = 'none';
        }, 600);
      }
    };

    // Custom 2x Speed Indicator Layer
    art.layers.add({
      name: 'speed-indicator',
      html: `
        <div class="speed-indicator-container" style="display: none; align-items: center; gap: 10px; background: rgba(0,0,0,0.6); padding: 10px 20px; border-radius: 40px; backdrop-filter: blur(12px); border: 1px solid rgba(0, 209, 255, 0.3); color: #00D1FF; font-weight: 800; font-family: 'Space Grotesk', sans-serif; pointer-events: none; box-shadow: 0 0 20px rgba(0, 209, 255, 0.2); transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);">
          <div class="speed-icon-wrapper" style="display: flex;">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" style="filter: drop-shadow(0 0 4px rgba(0, 209, 255, 0.6));">
              <polyline points="13 17 18 12 13 7"></polyline>
              <polyline points="6 17 11 12 6 7"></polyline>
            </svg>
          </div>
          <span style="font-size: 16px; letter-spacing: 0.1em; text-shadow: 0 0 10px rgba(0, 209, 255, 0.4);">2X SPEED</span>
        </div>
      `,
      style: {
        position: 'absolute',
        top: '15%',
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: '30',
        pointerEvents: 'none',
        display: 'none',
        transition: 'opacity 0.2s ease',
      },
    });

    let longPressTimer: any = null;
    let isFastForwarding = false;

    const startFastForward = () => {
      if (isLive) return;
      isFastForwarding = true;
      art.playbackRate = 2;
      art.controls.show = false; // Hide controls during fast forward
      const indicator = art.layers['speed-indicator'];
      if (indicator) {
        indicator.style.display = 'block';
        const container = indicator.querySelector('.speed-indicator-container') as HTMLElement;
        if (container) container.style.display = 'flex';
      }
      art.notice.show = '2X Speed Active';
      
      // Haptic feedback if available
      if (window.navigator && window.navigator.vibrate) {
        window.navigator.vibrate(50);
      }
    };

    const stopFastForward = () => {
      if (!isFastForwarding) return;
      isFastForwarding = false;
      const originalSpeed = userSelectedSpeedRef.current;
      art.playbackRate = originalSpeed;
      art.controls.show = true; // Show controls again
      const indicator = art.layers['speed-indicator'];
      if (indicator) {
        indicator.style.display = 'none';
        const container = indicator.querySelector('.speed-indicator-container') as HTMLElement;
        if (container) container.style.display = 'none';
      }
      art.notice.show = originalSpeed === 1.0 ? 'Normal Speed' : `Speed: ${originalSpeed.toFixed(2)}x`;
    };

    // Use native listeners for long press reliability and gesture blocking
    const video = art.template.$video;
    const container = art.template.$container;
    const mask = art.template.$mask;
    
    // Prevent swipe-to-seek on the video surface
    let startX = 0;
    let startY = 0;
    const handleTouchStart = (e: TouchEvent) => {
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      onStart(e);
    };

    const handleTouchMove = (e: TouchEvent) => {
      // If we are not interacting with controls, check if it's a horizontal movement
      const target = e.target as HTMLElement;
      if (!target.closest('.art-controls') && 
          !target.closest('.art-control') && 
          !target.closest('.art-settings') &&
          !target.closest('.art-layers')) {
        const currentX = e.touches[0].clientX;
        const currentY = e.touches[0].clientY;
        const deltaX = Math.abs(currentX - startX);
        const deltaY = Math.abs(currentY - startY);
        
        // Block horizontal movement to stop any residual swipe seek gestures
        if (deltaX > 3) {
          if (e.cancelable) e.preventDefault();
          e.stopPropagation();
        }
      }
    };

    const onStart = (e: Event) => {
      if (isLive) return;
      
      // Ignore long press if touching ANYTHING related to controls or overlays
      const target = e.target as HTMLElement;
      if (target.closest('.art-controls') || 
          target.closest('.art-control') || 
          target.closest('.art-settings') ||
          target.closest('.art-layers') ||
          target.closest('.art-mask')) { // Mask clicks can also trigger UI, so ignore long press on it if it's active
        return;
      }
      
      clearTimeout(longPressTimer);
      longPressTimer = setTimeout(startFastForward, 400);
    };

    const onEnd = () => {
      clearTimeout(longPressTimer);
      stopFastForward();
    };

    const handleSeekClick = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      // ONLY handle if clicking the video service/mask, not controls
      if (target.closest('.art-controls') || 
          target.closest('.art-control') || 
          target.closest('.art-settings')) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();

      const now = Date.now();
      const delay = now - lastClickTimeRef.current;
      
      if (delay > 0 && delay < 350) {
        if (isLive) return;

        const rect = art.template.$video.getBoundingClientRect();
        const x = event.clientX - rect.left;
        const width = rect.width;

        if (x < width * 0.45) {
          art.seek = Math.max(0, art.currentTime - 10);
          showSeekIndicator('left');
          if (window.navigator?.vibrate) window.navigator.vibrate(40);
        } else if (x > width * 0.55) {
          art.seek = Math.min(art.duration, art.currentTime + 10);
          showSeekIndicator('right');
          if (window.navigator?.vibrate) window.navigator.vibrate(40);
        }
        
        lastClickTimeRef.current = 0;
      } else {
        lastClickTimeRef.current = now;
        // Toggle controls visibility on single click
        art.controls.show = !art.controls.show;
      }
    };

    // Apply listeners to both video and mask for maximum coverage
    const elementsToBind = [video, mask, container].filter(Boolean);
    
    elementsToBind.forEach(el => {
      el.addEventListener('touchstart', handleTouchStart as any, { passive: false });
      el.addEventListener('touchend', onEnd as any);
      el.addEventListener('touchcancel', onEnd as any);
      el.addEventListener('touchmove', handleTouchMove as any, { passive: false });
      
      if (el === video || el === mask) {
        el.addEventListener('mousedown', ((e: MouseEvent) => {
          if (e.button === 0) onStart(e);
        }) as any);
        el.addEventListener('mouseup', onEnd as any);
        el.addEventListener('mouseleave', onEnd as any);
        
        // Use native click for both double tap detection AND killing play/pause toggle
        el.addEventListener('click', handleSeekClick as any, true);
      }
    });

    playerRef.current = art;
    
    // Find our custom react portal layer container to safely anchor custom overlays and avoid clipping
    const portalLayer = art.template.$container.querySelector('.react-portal-layer-container') as HTMLDivElement;
    if (portalLayer) {
      setEqPortalTarget(portalLayer);
    } else {
      setEqPortalTarget(art.template.$container);
    }

    // Track state transitions to show overlays in full viewport or absolute layer correctly
    art.on('fullscreen', (state) => {
      setIsFullscreen(state);
      if (!state) {
        setShowEqPanel(false);
        setShowSpeedPanel(false);
        setShowEpisodesPanel(false);
      }
    });
    art.on('fullscreenWeb', (state) => {
      setIsFullscreen(state);
      if (!state) {
        setShowEqPanel(false);
        setShowSpeedPanel(false);
        setShowEpisodesPanel(false);
      }
    });
    art.on('control', (visible) => {
      setControlsVisible(visible);
    });

    art.on('video:ratechange', () => {
      setCurrentSpeed(art.playbackRate);
    });

    art.on('video:ended', () => {
      if (onPlayNextRef.current) {
        art.notice.show = "Playing next episode...";
        setTimeout(() => {
          onPlayNextRef.current?.();
        }, 1500);
      }
    });

    if (onReadyRef.current) onReadyRef.current(art);

    const handleSpacebar = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (
        target && (
          target.tagName === 'INPUT' || 
          target.tagName === 'TEXTAREA' || 
          target.contentEditable === 'true'
        )
      ) {
        return;
      }

      if (e.code === 'Space' || e.key === ' ' || e.keyCode === 32) {
        e.preventDefault();
        if (art) {
          if (art.playing) {
            art.pause();
          } else {
            art.play();
          }
        }
      }
    };
    window.addEventListener('keydown', handleSpacebar);

    return () => {
      reportProgress();
      window.removeEventListener('keydown', handleSpacebar);
      setEqPortalTarget(null);
      if (hlsRef.current) hlsRef.current.destroy();
      if (mpegtsRef.current) {
        mpegtsRef.current.unload();
        mpegtsRef.current.detachMediaElement();
        mpegtsRef.current.destroy();
        mpegtsRef.current = null;
      }
      if (dashRef.current) {
        try {
          dashRef.current.destroy();
        } catch (_) {}
        dashRef.current = null;
      }
      if (shakaRef.current) {
        try {
          shakaRef.current.destroy();
        } catch (_) {}
        shakaRef.current = null;
      }
      (window as any).globalShakaPlayer = null;
      if (playerRef.current) {
        art.template.$video.removeEventListener('contextmenu', preventContext, true);
        art.template.$container.removeEventListener('contextmenu', preventContext, true);
        art.template.$video.removeEventListener('error', onNativeVideoError, true);
        
        const elements = [video, mask, container].filter(Boolean);
        elements.forEach(el => {
          el.removeEventListener('touchstart', handleTouchStart as any);
          el.removeEventListener('touchend', onEnd as any);
          el.removeEventListener('touchcancel', onEnd as any);
          el.removeEventListener('touchmove', handleTouchMove as any);
          el.removeEventListener('click', handleSeekClick as any, true);
        });

        // Cleanup AudioContext for Volume Boost
        try {
          // @ts-ignore
          if (playerRef.current.audioCtx) {
            // @ts-ignore
            playerRef.current.audioCtx.close();
          }
        } catch (e) {
          console.error('AudioContext cleanup error:', e);
        }
        if (keepAliveIntervalRef.current) {
          clearInterval(keepAliveIntervalRef.current);
          keepAliveIntervalRef.current = null;
        }
        playerRef.current.destroy();
      }
    };
  }, []);

  // Listen for subsequent URL changes to switch player source dynamically
  // and preserve fullscreen state perfectly!
  const isFirstMount = useRef(true);
  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }
    if (playerRef.current && sourceUrl && !isEmbeddable(originalUrl) && !options.is_webpage) {
      hasCompletedInitialLoad.current = false;
      setIsLoading(true);
      setLoadingText('LOADING VIDEO...');
      
      const handleSwitch = async () => {
        latestUrlRef.current = sourceUrl;
        // Clean all active engines and clear the video element's MediaSource/MediaKeys first!
        await cleanAllActivePlayers();

        if (latestUrlRef.current !== sourceUrl) return;
        if (!playerRef.current) return;

        const checkUrl = (originalUrl || sourceUrl).toLowerCase();
        const newIsHls = checkUrl.includes('.m3u8') || (source?.type === 'application/x-mpegURL');
        const newIsTs = checkUrl.includes('.ts') || (source?.type === 'video/mp2t');
        const newIsMkv = checkUrl.includes('.mkv');
        const newIsMpd = checkUrl.includes('.mpd') || source?.type === 'application/dash+xml' || source?.type === 'dash';
        
        const newType = newIsHls ? 'm3u8' : 
                        (newIsMpd ? 'mpd' :
                        (checkUrl.includes('.mp4') ? 'mp4' : 
                        (checkUrl.includes('.webm') ? 'webm' : 
                        (newIsMkv ? 'mkv' : (newIsTs ? 'ts' : undefined)))));
        
        playerRef.current.switchUrl(sourceUrl, newType).then(() => {
          if (playerRef.current?.video) {
            playerRef.current.video.crossOrigin = 'anonymous';
          }
          console.log("Artplayer successfully switched source url:", sourceUrl);
        }).catch(err => {
          console.error("switchUrl error:", err);
        });
      };

      handleSwitch();
    }
  }, [sourceUrl]);

  return (
    <div className="w-full h-full relative bg-black overflow-hidden" style={{ minHeight: '100%' }}>
      {options.show_live_viewer_count && (isEmbeddable(originalUrl) || options.is_webpage) && (
        <div className="absolute top-4 right-4 z-[99] pointer-events-none flex items-center gap-2 bg-black/60 border border-white/10 px-3 py-1.5 rounded-full backdrop-blur-md animate-pulse-slow">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
          </span>
          <span className="text-[10px] text-white/95 font-mono font-bold uppercase tracking-wider">
            {liveViewers !== null ? `${liveViewers.toLocaleString()} Viewing` : 'Connecting...'}
          </span>
        </div>
      )}
      <AnimatePresence>
        {((!isEmbedMode && isLoading) || (isEmbedMode && embedLoading)) && (
          <motion.div 
            initial={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.55, ease: "easeInOut" }}
            className="absolute inset-0 z-[100] bg-[#060911] flex flex-col items-center justify-center p-4 text-center select-none"
          >
            {/* Minimal Ambient Glow */}
            <div className="absolute inset-0 pointer-events-none overflow-hidden">
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-full h-full max-w-[360px] max-h-[360px] bg-[#00D1FF]/10 blur-[80px] rounded-full animate-pulse" />
            </div>

            <div className="relative flex flex-col items-center gap-6 md:gap-8 w-full max-w-[340px]">
              {/* Premium Branding - Polished typography */}
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                className="flex flex-col items-center"
              >
                <div className="flex items-center gap-3 text-[#00D1FF] mb-1">
                  <ShieldCheck className="w-5 h-5 md:w-6 md:h-6 drop-shadow-[0_0_15px_rgba(0,209,255,0.5)]" />
                  <span className="text-2xl md:text-3xl font-black tracking-[0.3em] font-sans uppercase italic">
                    {(typeof window !== 'undefined' && (window as any).activeResellerBrandName) || '4K•SJ'}
                  </span>
                </div>
                
                <motion.div 
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 0.8 }}
                  transition={{ delay: 0.25 }}
                  className="text-[#00D1FF]/70 text-[9px] md:text-[10px] font-medium tracking-[0.6em] uppercase ml-2"
                >
                  {isEmbedMode ? 'THEATER VIDEO PLAYER' : 'PREMIUM EXPERIENCE'}
                </motion.div>

                <div className="h-[1px] w-24 bg-gradient-to-r from-transparent via-[#00D1FF]/30 to-transparent mt-3" />
              </motion.div>

              {/* Horizontal Equalizer Sequence Animation */}
              <div className="flex items-center gap-1.5 h-7">
                {[0, 1, 2, 3, 4, 5, 6].map((i) => (
                  <motion.div
                    key={i}
                    animate={{ 
                      height: [8, 26, 8],
                      opacity: [0.25, 1, 0.25],
                    }}
                    transition={{ 
                      duration: 0.95, 
                      repeat: Infinity, 
                      delay: i * 0.11,
                      ease: "easeInOut"
                    }}
                    className="w-[3px] bg-gradient-to-t from-cyan-500 to-[#00D1FF] rounded-full shadow-[0_0_10px_rgba(0,209,255,0.45)]"
                  />
                ))}
              </div>

              {/* Status Section */}
              <div className="flex flex-col items-center gap-2.5">
                <motion.span
                  key={isEmbedMode ? 'embed-loading' : loadingText}
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="text-white font-bold tracking-[0.22em] uppercase text-[11px] md:text-xs"
                >
                  {isEmbedMode
                    ? (embedTimedOut ? 'STILL CONNECTING STREAM...' : 'LOADING VIDEO PLAYER...')
                    : loadingText}
                </motion.span>
                
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 0.55 }}
                  transition={{ delay: 0.35 }}
                  className="text-white text-[9px] tracking-[0.12em] uppercase font-light"
                >
                  {isEmbedMode
                    ? (embedTimedOut ? 'Slow remote host response — you can retry or switch mode' : 'Connecting securely to stream source...')
                    : 'PLEASE WAIT 5 TO 10 SECONDS'}
                </motion.div>

                {isEmbedMode && embedTimedOut && (
                  <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
                    <button
                      type="button"
                      onClick={() => handleRetryEmbed(false)}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#00D1FF] text-black text-[10px] font-black uppercase tracking-wider hover:bg-cyan-300 transition-colors cursor-pointer"
                    >
                      <RotateCcw size={12} /> Reload Player
                    </button>
                    {!bypassSandboxLocal && !options.sandbox_disabled && (
                      <button
                        type="button"
                        onClick={() => handleRetryEmbed(true)}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[10px] font-black uppercase tracking-wider hover:bg-amber-500/30 transition-colors cursor-pointer"
                      >
                        <Zap size={12} /> Compatibility Mode
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setEmbedLoading(false)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white/10 text-white/80 text-[10px] font-bold uppercase tracking-wider hover:bg-white/20 transition-colors cursor-pointer"
                    >
                      Show Frame
                    </button>
                  </div>
                )}
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {isEmbedMode ? (
        <div className="absolute inset-0 w-full h-full bg-[#050811]">
          {options.iframe_cropping ? (
            <div style={{ position: 'relative', width: '100%', height: '100%', overflow: 'hidden', background: '#050811' }}>
              <iframe 
                key={`${originalUrl}-${embedAttempt}-${bypassSandboxLocal ? 'nosb' : 'sb'}`}
                src={getAutoplayUrl(originalUrl)} 
                onLoad={handleIframeLoad}
                style={{ position: 'absolute', top: '-90px', left: '0', width: '100%', height: 'calc(100% + 90px)', backgroundColor: '#050811', colorScheme: 'dark' }} 
                frameBorder="0" 
                allowFullScreen
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
                referrerPolicy="strict-origin-when-cross-origin"
                sandbox={
                  options.sandbox_disabled || bypassSandboxLocal
                    ? undefined
                    : (options.is_webpage || isAntiPopupActive
                        ? "allow-scripts allow-same-origin allow-presentation allow-forms allow-pointer-lock"
                        : undefined)
                }
              />
            </div>
          ) : (
            <iframe
              key={`${originalUrl}-${embedAttempt}-${bypassSandboxLocal ? 'nosb' : 'sb'}`}
              src={getAutoplayUrl(originalUrl)}
              onLoad={handleIframeLoad}
              style={{ backgroundColor: '#050811', colorScheme: 'dark' }}
              className="w-full h-full border-0 m-0 p-0"
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              sandbox={
                options.sandbox_disabled || bypassSandboxLocal
                  ? undefined
                  : (options.is_webpage || isAntiPopupActive
                      ? "allow-scripts allow-same-origin allow-presentation allow-forms allow-pointer-lock"
                      : undefined)
              }
            />
          )}
          {/* Floating Ad-Shield + Reload / Blank-Page Recovery Controls */}
          <div className="absolute top-[16px] left-[16px] z-[99] pointer-events-auto flex items-center gap-1.5">
            {!options.is_webpage && (
              <button
                type="button"
                onClick={toggleAntiPopup}
                className={`w-8 h-8 rounded-full flex items-center justify-center backdrop-blur-md border transition-all duration-300 shadow-lg cursor-pointer ${
                  isAntiPopupActive 
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400 hover:bg-emerald-500/25' 
                    : 'bg-rose-500/15 border-rose-500/30 text-rose-400 hover:bg-rose-500/25'
                }`}
                title={isAntiPopupActive ? "Disable Anti-Popup (If player fails)" : "Enable Anti-Popup AdBlocker"}
              >
                <Shield className={`w-4 h-4 ${isAntiPopupActive ? 'text-emerald-400' : 'text-rose-400 animate-pulse'}`} />
              </button>
            )}
            <button
              type="button"
              onClick={() => handleRetryEmbed(false)}
              className="w-8 h-8 rounded-full flex items-center justify-center bg-black/60 hover:bg-[#00D1FF]/20 text-white/80 hover:text-[#00D1FF] backdrop-blur-md border border-white/15 transition-all shadow-lg cursor-pointer"
              title="Reload Player"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            {!options.sandbox_disabled && (
              <button
                type="button"
                onClick={() => {
                  const next = !bypassSandboxLocal;
                  setBypassSandboxLocal(next);
                  setEmbedLoading(true);
                  setEmbedTimedOut(false);
                  setEmbedAttempt((prev) => prev + 1);
                }}
                className={`px-2.5 h-8 rounded-full flex items-center gap-1 backdrop-blur-md border text-[10px] font-bold uppercase tracking-wider transition-all shadow-lg cursor-pointer ${
                  bypassSandboxLocal
                    ? 'bg-amber-500/25 border-amber-400/50 text-amber-300'
                    : 'bg-black/60 border-white/15 text-white/75 hover:text-amber-300 hover:border-amber-400/40'
                }`}
                title="Fix blank/white screen by toggling compatibility mode"
              >
                <Zap className="w-3 h-3" />
                <span className="hidden sm:inline">{bypassSandboxLocal ? 'Compat On' : 'Fix Screen'}</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        <div 
          ref={artRef} 
          className={`w-full h-full artplayer-app ${
            (showEqPanel || showSpeedPanel || showEpisodesPanel) ? 'hide-player-controls' : ''
          }`} 
        />
      )}

      {/* Live Viewer Count Overlay inside our custom portal layer inside Artplayer (maintains visibility in fullscreen) */}
      {eqPortalTarget && options.show_live_viewer_count && createPortal(
        <div className="absolute top-4 right-4 z-[99] pointer-events-none flex items-center gap-2 bg-black/60 border border-white/10 px-3 py-1.5 rounded-full backdrop-blur-md animate-pulse-slow">
          <span className="relative flex h-2 w-2">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
            <span className="relative inline-flex rounded-full h-2 w-2 bg-red-500"></span>
          </span>
          <span className="text-[10px] text-white/95 font-mono font-bold uppercase tracking-wider">
            {liveViewers !== null ? `${liveViewers.toLocaleString()} Viewing` : 'Connecting...'}
          </span>
        </div>,
        eqPortalTarget
      )}

      {/* Floating EQ Toggle Button inside our custom portal layer inside Artplayer */}
      {eqPortalTarget && createPortal(
        <AnimatePresence>
          {areControlsShown && !isLoading && !isEmbeddable(originalUrl) && (
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              className="absolute top-[20px] right-[20px] z-[99] pointer-events-auto"
            >
              <button 
                type="button"
                onClick={openEqPanel}
                className="p-2.5 bg-black/55 hover:bg-[#00D1FF]/20 text-white hover:text-[#00D1FF] rounded-full flex items-center justify-center backdrop-blur-md border border-white/10 transition-all cursor-pointer shadow-lg shadow-black/30"
                title="Open Custom Equalizer"
              >
                <Sliders className="w-5 h-5" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>,
        eqPortalTarget
      )}

      {/* Floating Play Speed Button inside our custom portal layer inside Artplayer */}
      {eqPortalTarget && !isLiveStream && createPortal(
        <AnimatePresence>
          {areControlsShown && !isLoading && !isEmbeddable(originalUrl) && (
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              className="absolute top-[75px] right-[20px] z-[99] pointer-events-auto"
            >
              <button 
                type="button"
                onClick={() => {
                  setManualSpeedInput(currentSpeed.toFixed(2));
                  setIsEditingSpeed(false);
                  setShowSpeedPanel(true);
                }}
                className="flex items-center justify-center bg-black/65 hover:bg-[#00D1FF]/20 text-white hover:text-[#00D1FF] rounded-full backdrop-blur-md border border-white/10 hover:border-[#00D1FF]/40 transition-all duration-300 cursor-pointer shadow-lg shadow-black/40 gap-1.5 w-[85px] h-10 hover:scale-105 active:scale-95 px-2.5"
                title="Play Speed"
              >
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-[18px] h-[18px] text-[#00D1FF] drop-shadow-[0_0_5px_rgba(0,209,255,0.7)] flex-shrink-0 animate-pulse">
                  <path d="M4 15a8 8 0 1 1 1.05 4.5" />
                  <path d="M12 15h.01" strokeWidth="4" />
                  <path d="M12 15l2.5-4.5" stroke="currentColor" strokeWidth="2.5" />
                </svg>
                <span className="text-[11px] font-bold tracking-tight font-mono select-none text-white/90">
                  {currentSpeed.toFixed(2)}x
                </span>
              </button>
            </motion.div>
          )}
        </AnimatePresence>,
        eqPortalTarget
      )}
      {/* Floating Episodes Button inside our custom portal layer exactly below EQ button */}
      {eqPortalTarget && episodesMap && onSelectEpisode && createPortal(
        <AnimatePresence>
          {areControlsShown && !isLoading && !isEmbeddable(originalUrl) && (
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.8 }}
              className="absolute top-[130px] right-[20px] z-[99] pointer-events-auto"
            >
              <button 
                type="button"
                onClick={openEpisodesPanel}
                className="w-10 h-10 bg-black/65 hover:bg-[#00D1FF]/20 text-white hover:text-[#00D1FF] rounded-full flex items-center justify-center backdrop-blur-md border border-white/10 transition-all cursor-pointer shadow-lg shadow-black/30"
                title="Browse Episodes"
              >
                <List className="w-5 h-5" />
              </button>
            </motion.div>
          )}
        </AnimatePresence>,
        eqPortalTarget
      )}

      {/* Floating Episode Number Pill above bottom controls - only shown during controls visible & when web series is playing */}
      {eqPortalTarget && playingEpisode && createPortal(
        <AnimatePresence>
          {areControlsShown && !isLoading && (() => {
            const resolvedCurrent = resolveEpisodeInfo(playingEpisode, playingEpisode.season || panelSeason, tmdbEpisodesMap, tmdbId);
            return (
              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 15 }}
                className="absolute bottom-[65px] md:bottom-[75px] left-[15px] md:left-[24px] z-[99] pointer-events-none max-w-[70vw]"
              >
                <div className="flex items-center gap-2 px-3.5 py-1.5 bg-black/85 backdrop-blur-md rounded-full border border-white/10 shadow-[0_4px_25px_rgba(0,0,0,0.65)] truncate">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#00D1FF] animate-pulse shadow-[0_0_8px_#00D1FF] shrink-0" />
                  <span className="text-[8px] md:text-[10px] text-white/50 font-black uppercase tracking-[0.2em] font-sans shrink-0">
                    Now Playing
                  </span>
                  <span className="text-[9px] md:text-[11px] font-black uppercase tracking-wider text-[#00D1FF] drop-shadow-[0_0_6px_rgba(0,209,255,0.55)] truncate">
                    Ep {resolvedCurrent.episodeNum}{resolvedCurrent.hasTmdbMatch ? ` · ${resolvedCurrent.displayTitle}` : ''}
                  </span>
                </div>
              </motion.div>
            );
          })()}
        </AnimatePresence>,
        eqPortalTarget
      )}

      {/* Floating Next Episode Action Button - only shown during controls visible & when next episode is available */}
      {eqPortalTarget && nextEpisode && onPlayNext && createPortal(
        <AnimatePresence>
          {areControlsShown && !isLoading && (() => {
            const nextRawEp = nextEpisode.episode || nextEpisode;
            const nextSeason = nextEpisode.season || playingEpisode?.season || panelSeason;
            const resolvedNext = resolveEpisodeInfo(nextRawEp, nextSeason, tmdbEpisodesMap, tmdbId);
            return (
              <motion.div
                initial={{ opacity: 0, y: 15 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: 15 }}
                className="absolute bottom-[65px] md:bottom-[75px] right-[15px] md:right-[24px] z-[99] pointer-events-auto max-w-[50vw]"
              >
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onPlayNext();
                  }}
                  className="flex items-center gap-2 px-3 md:px-4 py-1.5 md:py-2 bg-gradient-to-r from-[#00D1FF] to-[#00bdf1] hover:from-[#00e1ff] hover:to-[#00D1FF] text-black font-black tracking-widest text-[9px] md:text-[11px] uppercase rounded-xl md:rounded-2xl border border-cyan-400/40 shadow-[0_0_20px_rgba(0,209,255,0.4)] cursor-pointer transition-all duration-300 hover:scale-105 active:scale-95 flex-row truncate"
                  title={`Play Next: Episode ${resolvedNext.episodeNum} - ${resolvedNext.displayTitle}`}
                >
                  <span className="truncate">Next: Ep {resolvedNext.episodeNum}{resolvedNext.hasTmdbMatch ? ` - ${resolvedNext.displayTitle}` : ''}</span>
                  <SkipForward className="w-3.5 h-3.5 md:w-4 md:h-4 fill-black text-black shrink-0" />
                </button>
              </motion.div>
            );
          })()}
        </AnimatePresence>,
        eqPortalTarget
      )}

      {/* Equalizer Panel Portal: Renders to document.body on normal screen (avoids overflow:hidden clipping) and eqPortalTarget in fullscreen */}
      {showEqPanel && (isFullscreen ? eqPortalTarget : (typeof document !== 'undefined' ? document.body : null)) && createPortal(
        <AnimatePresence>
          {showEqPanel && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className={`${isFullscreen ? 'absolute' : 'fixed'} inset-0 ${isFullscreen ? 'z-[199]' : 'z-[99999]'} bg-black/10 flex items-center justify-center landscape:justify-end md:justify-end p-3 sm:p-4 landscape:pr-8 md:pr-16 select-none pointer-events-auto`}
              onClick={() => setShowEqPanel(false)}
            >
              <div className="flex flex-row items-stretch gap-3" onClick={(e) => e.stopPropagation()}>
                {/* Column 1: Vertical Volume Boost Control */}
                <motion.div
                  initial={{ scale: 0.95, opacity: 0, x: isFullscreen ? -30 : -10 }}
                  animate={{ scale: 1, opacity: 1, x: 0 }}
                  exit={{ scale: 0.95, opacity: 0, x: isFullscreen ? -30 : -10 }}
                  transition={{ type: "spring", damping: 25, stiffness: 350 }}
                  className="w-[72px] sm:w-[80px] bg-[#0c0c0e]/95 backdrop-blur-2xl border border-amber-500/35 rounded-2xl p-3 shadow-[0_0_50px_rgba(245,158,11,0.25)] flex flex-col items-center gap-2.5 relative overflow-hidden select-none"
                >
                  {/* Glow effect */}
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-12 h-1 bg-amber-500/40 blur-lg rounded-full pointer-events-none" />

                  {/* Header info */}
                  <div className="flex flex-col items-center text-center shrink-0">
                    <Zap className="w-4 h-4 text-amber-400 animate-pulse drop-shadow-[0_0_6px_rgba(245,158,11,0.6)] mb-0.5" />
                    <span className="text-[7.5px] text-white/50 tracking-wider uppercase font-extrabold font-sans">
                      BOOST
                    </span>
                    <span className="text-xs font-mono font-black text-amber-400 mt-0.5">
                      {Math.round(volumeBoost * 100)}%
                    </span>
                  </div>

                  {/* High Quality Interactivity Area */}
                  <div 
                    className="flex-1 w-full flex flex-col items-center justify-between relative cursor-ns-resize group select-none py-1.5"
                    onPointerDown={(e) => {
                      const el = e.currentTarget;
                      el.setPointerCapture(e.pointerId);
                      
                      const handleDrag = (ev: PointerEvent) => {
                        const rect = el.getBoundingClientRect();
                        const val01 = Math.max(0, Math.min(1, (rect.bottom - ev.clientY) / rect.height));
                        handleVolumeBoostChange(1.0 + val01 * 3.0);
                      };
                      
                      const handleRelease = (ev: PointerEvent) => {
                        try {
                          el.releasePointerCapture(ev.pointerId);
                        } catch(err) {}
                        el.removeEventListener('pointermove', handleDrag);
                        el.removeEventListener('pointerup', handleRelease);
                        el.removeEventListener('pointercancel', handleRelease);
                      };
                      
                      el.addEventListener('pointermove', handleDrag);
                      el.addEventListener('pointerup', handleRelease);
                      el.addEventListener('pointercancel', handleRelease);
                      
                      const rect = el.getBoundingClientRect();
                      const val01 = Math.max(0, Math.min(1, (rect.bottom - e.clientY) / rect.height));
                      handleVolumeBoostChange(1.0 + val01 * 3.0);
                    }}
                  >
                    {/* Tick markers */}
                    <div className="absolute inset-y-1.5 left-1 sm:left-2 flex flex-col justify-between text-[6.5px] font-mono text-white/25 pointer-events-none h-full select-none">
                      <span>400</span>
                      <span>325</span>
                      <span>250</span>
                      <span>175</span>
                      <span>100</span>
                    </div>

                    {/* Visual slider track */}
                    <div className="w-2.5 h-full bg-white/5 border border-white/10 rounded-full relative overflow-hidden flex items-end ml-4 sm:ml-5 shadow-inner">
                      {/* Active level fill */}
                      <div 
                        className="w-full bg-gradient-to-t from-amber-600 via-amber-400 to-amber-300 shadow-[0_0_12px_rgba(245,158,11,0.6)] transition-all duration-75 origin-bottom" 
                        style={{ height: `${((volumeBoost - 1) / 3) * 100}%` }}
                      />
                      
                      {/* Draggable pointer head visual overlay */}
                      <div 
                        className="absolute left-0 right-0 h-1.5 bg-white border-y border-amber-500 shadow-[0_0_10px_rgba(255,255,255,0.9)] transition-all duration-75 cursor-ns-resize"
                        style={{ bottom: `calc(${((volumeBoost - 1) / 3) * 100}% - 3px)` }}
                      />
                    </div>
                  </div>

                  {/* Power status phrase */}
                  <div className="text-center shrink-0">
                    <span className="text-[7.5px] text-white/50 font-mono tracking-tighter uppercase block font-black">
                      {volumeBoost > 3.0 ? 'ULTRA BOOST' : volumeBoost > 2.0 ? 'EXTREME' : volumeBoost > 1.05 ? 'TURBO' : 'NORMAL'}
                    </span>
                  </div>
                </motion.div>

                {/* Column 2: The Main Custom Equalizer Box */}
                <motion.div
                  initial={{ scale: 0.95, opacity: 0, x: isFullscreen ? 50 : 20 }}
                  animate={{ scale: 1, opacity: 1, x: 0 }}
                  exit={{ scale: 0.95, opacity: 0, x: isFullscreen ? 50 : 20 }}
                  transition={{ type: "spring", damping: 25, stiffness: 350 }}
                  className="w-full max-w-[310px] bg-[#0c0c0e]/95 backdrop-blur-2xl border border-cyan-500/35 rounded-2xl p-4 shadow-[0_0_50px_rgba(0,209,255,0.35)] flex flex-col gap-3 relative overflow-hidden"
                >
                  {/* Glow background */}
                  <div className="absolute top-0 left-1/2 -translate-x-1/2 w-48 h-1.5 bg-[#00D1FF]/40 blur-xl rounded-full pointer-events-none" />
                  
                  {/* Header */}
                  <div className="flex items-center justify-between border-b border-white/5 pb-2 shrink-0">
                    <div className="flex items-center gap-2 text-[#00D1FF]">
                      <Sliders className="w-4 h-4 drop-shadow-[0_0_8px_rgba(0,209,255,0.55)]" />
                      <span className="font-extrabold tracking-[0.2em] text-[10px] uppercase font-sans">
                        CUSTOM EQUALIZER
                      </span>
                    </div>
                    <button 
                      type="button"
                      onClick={() => setShowEqPanel(false)}
                      className="text-white/60 hover:text-white bg-white/5 hover:bg-white/10 p-1 rounded-full transition-all cursor-pointer"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  {/* Scrollable Container */}
                  <div className="flex-1 overflow-y-auto pr-0.5 space-y-3.5 child-no-shrink touch-pan-y scrollbar-thin scrollbar-thumb-white/15 scrollbar-track-transparent">
                    {/* Slider Slates */}
                    <div className="flex flex-col gap-2.5 py-0.5">
                      {/* Bass Slider (Row Layout) */}
                      <div className="flex items-center justify-between gap-3 bg-white/[0.02] border border-white/5 rounded-xl p-2.5">
                        <div className="flex flex-col min-w-[70px]">
                          <span className="text-white/80 font-bold uppercase text-[9px] tracking-wider">Bass</span>
                          <span className="text-[8px] text-white/30 font-semibold uppercase font-sans">150Hz</span>
                        </div>
                        <div className="flex-1 flex items-center gap-2">
                          <input 
                            type="range"
                            min="-12"
                            max="12"
                            step="1"
                            value={bassGain}
                            onChange={(e) => handleEqChange('bass', Number(e.target.value))}
                            className="w-full h-1 bg-white/10 rounded-full appearance-none cursor-pointer accent-[#00D1FF] duration-150 focus:outline-none touch-none"
                          />
                          <span className={`text-[10px] font-mono font-bold min-w-[36px] text-right ${bassGain > 0 ? "text-[#00D1FF]" : bassGain < 0 ? "text-rose-500" : "text-white/40"}`}>
                            {bassGain > 0 ? `+${bassGain}` : bassGain}dB
                          </span>
                        </div>
                      </div>

                      {/* Mids Slider (Row Layout) */}
                      <div className="flex items-center justify-between gap-3 bg-white/[0.02] border border-white/5 rounded-xl p-2.5">
                        <div className="flex flex-col min-w-[70px]">
                          <span className="text-white/80 font-bold uppercase text-[9px] tracking-wider">Mids</span>
                          <span className="text-[8px] text-white/30 font-semibold uppercase font-sans">1kHz</span>
                        </div>
                        <div className="flex-1 flex items-center gap-2">
                          <input 
                            type="range"
                            min="-12"
                            max="12"
                            step="1"
                            value={midGain}
                            onChange={(e) => handleEqChange('mid', Number(e.target.value))}
                            className="w-full h-1 bg-white/10 rounded-full appearance-none cursor-pointer accent-[#00D1FF] duration-150 focus:outline-none touch-none"
                          />
                          <span className={`text-[10px] font-mono font-bold min-w-[36px] text-right ${midGain > 0 ? "text-[#00D1FF]" : midGain < 0 ? "text-rose-500" : "text-white/40"}`}>
                            {midGain > 0 ? `+${midGain}` : midGain}dB
                          </span>
                        </div>
                      </div>

                      {/* Treble Slider (Row Layout) */}
                      <div className="flex items-center justify-between gap-3 bg-white/[0.02] border border-white/5 rounded-xl p-2.5">
                        <div className="flex flex-col min-w-[70px]">
                          <span className="text-white/80 font-bold uppercase text-[9px] tracking-wider">Treble</span>
                          <span className="text-[8px] text-white/30 font-semibold uppercase font-sans">6kHz</span>
                        </div>
                        <div className="flex-1 flex items-center gap-2">
                          <input 
                            type="range"
                            min="-12"
                            max="12"
                            step="1"
                            value={trebleGain}
                            onChange={(e) => handleEqChange('treble', Number(e.target.value))}
                            className="w-full h-1 bg-white/10 rounded-full appearance-none cursor-pointer accent-[#00D1FF] duration-150 focus:outline-none touch-none"
                          />
                          <span className={`text-[10px] font-mono font-bold min-w-[36px] text-right ${trebleGain > 0 ? "text-[#00D1FF]" : trebleGain < 0 ? "text-rose-500" : "text-white/40"}`}>
                            {trebleGain > 0 ? `+${trebleGain}` : trebleGain}dB
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Presets Grid */}
                    <div className="space-y-1.5 pt-2 border-t border-white/5">
                      <span className="text-[9px] text-white/30 tracking-wider uppercase font-black block">
                        Presets Quick-Access
                      </span>
                      <div className="grid grid-cols-5 gap-1">
                        <button 
                          type="button"
                          onClick={() => applyPreset('flat')}
                          className={`py-1.5 rounded-lg border text-[8px] font-black transition-all uppercase tracking-widest cursor-pointer ${
                            bassGain === 0 && midGain === 0 && trebleGain === 0
                              ? "bg-[#00D1FF]/15 text-[#00D1FF] border-[#00D1FF]/40 shadow-[0_0_8px_rgba(0,209,255,0.1)]"
                              : "bg-white/5 text-white/60 border-transparent hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          Flat
                        </button>
                        <button 
                          type="button"
                          onClick={() => applyPreset('bass')}
                          className={`py-1.5 rounded-lg border text-[8px] font-black transition-all uppercase tracking-widest cursor-pointer ${
                            bassGain === 8 && midGain === 0 && trebleGain === 2
                              ? "bg-[#00D1FF]/15 text-[#00D1FF] border-[#00D1FF]/40 shadow-[0_0_8px_rgba(0,209,255,0.1)]"
                              : "bg-white/5 text-white/60 border-transparent hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          Bass
                        </button>
                        <button 
                          type="button"
                          onClick={() => applyPreset('vocal')}
                          className={`py-1.5 rounded-lg border text-[8px] font-black transition-all uppercase tracking-widest cursor-pointer ${
                            bassGain === -4 && midGain === 6 && trebleGain === 2
                              ? "bg-[#00D1FF]/15 text-[#00D1FF] border-[#00D1FF]/40 shadow-[0_0_8px_rgba(0,209,255,0.1)]"
                              : "bg-white/5 text-white/60 border-transparent hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          Vocal
                        </button>
                        <button 
                          type="button"
                          onClick={() => applyPreset('cinema')}
                          className={`py-1.5 rounded-lg border text-[8px] font-black transition-all uppercase tracking-widest cursor-pointer ${
                            bassGain === 5 && midGain === -2 && trebleGain === 4
                              ? "bg-[#00D1FF]/15 text-[#00D1FF] border-[#00D1FF]/40 shadow-[0_0_8px_rgba(0,209,255,0.1)]"
                              : "bg-white/5 text-white/60 border-transparent hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          Cine
                        </button>
                        <button 
                          type="button"
                          onClick={() => applyPreset('loudness')}
                          className={`py-1.5 rounded-lg border text-[8px] font-black transition-all uppercase tracking-widest cursor-pointer ${
                            bassGain === 4 && midGain === 3 && trebleGain === 4
                              ? "bg-[#00D1FF]/15 text-[#00D1FF] border-[#00D1FF]/40 shadow-[0_0_8px_rgba(0,209,255,0.15)]"
                              : "bg-white/5 text-white/60 border-transparent hover:bg-white/10 hover:text-white"
                          }`}
                        >
                          Loud
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Exit/Close trigger */}
                  <button 
                    type="button"
                    onClick={() => setShowEqPanel(false)}
                    className="w-full bg-[#00D1FF] hover:bg-[#00e1ff] text-black font-black tracking-widest text-[10px] uppercase py-2.5 rounded-xl transition-all shadow-lg shadow-[#00D1FF]/20 cursor-pointer shrink-0"
                  >
                    Done
                  </button>
                </motion.div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>,
        isFullscreen ? eqPortalTarget! : document.body
      )}

      {/* Custom Speed Panel Portal: Renders to document.body on normal screen and eqPortalTarget in fullscreen */}
      {showSpeedPanel && (isFullscreen ? eqPortalTarget : (typeof document !== 'undefined' ? document.body : null)) && createPortal(
        <AnimatePresence>
          {showSpeedPanel && (
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className={`${isFullscreen ? 'absolute' : 'fixed'} inset-0 ${isFullscreen ? 'z-[199]' : 'z-[99999]'} bg-black/10 flex items-center justify-center landscape:justify-end md:justify-end p-3 sm:p-4 landscape:pr-8 md:pr-16 select-none pointer-events-auto`}
              onClick={() => setShowSpeedPanel(false)}
            >
              <motion.div
                initial={{ scale: 0.95, opacity: 0, x: isFullscreen ? 50 : 20 }}
                animate={{ scale: 1, opacity: 1, x: 0 }}
                exit={{ scale: 0.95, opacity: 0, x: isFullscreen ? 50 : 20 }}
                transition={{ type: "spring", damping: 25, stiffness: 350 }}
                className="w-full max-w-[310px] bg-[#0c0c0e]/95 backdrop-blur-2xl border border-cyan-500/35 rounded-2xl p-4 shadow-[0_0_50px_rgba(0,209,255,0.35)] flex flex-col gap-3 relative overflow-hidden"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Visual Ambient Speed Glow Arc in the background */}
                <div className="absolute top-[-50px] left-1/2 -translate-x-1/2 w-64 h-32 bg-cyan-500/10 blur-[50px] rounded-full pointer-events-none" />

                {/* Header */}
                <div className="flex items-center justify-between border-b border-white/5 pb-2 shrink-0">
                  <div className="flex items-center gap-2 text-cyan-400">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 text-cyan-400">
                      <path d="M4 15a8 8 0 1 1 1.05 4.5" />
                      <path d="M12 15h.01" strokeWidth="4" />
                      <path d="M12 15l2.5-4.5" stroke="currentColor" strokeWidth="2.5" />
                    </svg>
                    <span className="font-extrabold tracking-[0.2em] text-[10px] uppercase font-sans">
                      PLAYBACK CONTROL
                    </span>
                  </div>
                  <button 
                    type="button"
                    onClick={() => setShowSpeedPanel(false)}
                    className="text-white/60 hover:text-white bg-white/5 hover:bg-white/10 p-1 rounded-full transition-all cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Main stack containing speed control options */}
                <div className="flex-1 space-y-3.5 flex flex-col justify-start overflow-y-auto pr-0.5 scrollbar-thin scrollbar-thumb-white/15 scrollbar-track-transparent">
                  
                  {/* Compact Speed Display Indicator Area */}
                  <div className="bg-[#060913]/65 border border-white/5 rounded-xl p-3 flex flex-col items-center justify-center min-h-[90px] relative overflow-hidden shrink-0">
                    <div className="absolute inset-0 bg-gradient-to-t from-cyan-500/5 to-transparent pointer-events-none" />
                    {isEditingSpeed ? (
                      <div className="flex items-center gap-1.5 bg-black/8 w-full max-w-[190px] justify-between p-1 px-2 border border-cyan-500/35 rounded-lg shadow-[0_0_15px_rgba(0,209,255,0.15)]">
                        <input
                          type="text"
                          value={manualSpeedInput}
                          onChange={(e) => setManualSpeedInput(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              const val = parseFloat(manualSpeedInput);
                              if (!isNaN(val)) updatePlaybackSpeed(val);
                              setIsEditingSpeed(false);
                            }
                          }}
                          className="bg-transparent text-[#00D1FF] text-center text-base outline-none font-black font-mono w-20 tracking-tight"
                          autoFocus
                        />
                        <button
                          type="button"
                          onClick={() => {
                            const val = parseFloat(manualSpeedInput);
                            if (!isNaN(val)) updatePlaybackSpeed(val);
                            setIsEditingSpeed(false);
                          }}
                          className="p-1 px-2.5 bg-[#00D1FF] hover:bg-cyan-400 text-black font-extrabold rounded-md transition-all cursor-pointer text-[9px] uppercase font-black"
                        >
                          SET
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setManualSpeedInput(currentSpeed.toFixed(2));
                          setIsEditingSpeed(true);
                        }}
                        className="flex flex-col items-center justify-center group cursor-pointer w-full"
                        title="Click to enter manual speed"
                      >
                        <span className="text-3xl font-black tracking-tighter text-transparent bg-clip-text bg-gradient-to-r from-white via-white to-cyan-400 drop-shadow-[0_0_12px_rgba(0,209,255,0.35)] font-mono leading-none">
                          {currentSpeed.toFixed(2)}x
                        </span>
                        
                        <div className="mt-2.5 px-3 py-1 bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-400/30 hover:border-cyan-400/60 rounded-full flex items-center justify-center gap-1.5 transition-all duration-300">
                          <Pencil className="w-3 h-3 text-cyan-400" />
                          <span className="text-[8px] text-[#00D1FF] font-black uppercase tracking-widest font-sans leading-none">
                            Type Custom Speed
                          </span>
                        </div>
                      </button>
                    )}
                  </div>

                  {/* Tactile Micro Adjuster Row */}
                  <div className="grid grid-cols-3 gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => updatePlaybackSpeed(currentSpeed - 0.05)}
                      className="py-1.5 rounded-xl bg-white/5 hover:bg-red-500/10 border border-white/5 hover:border-red-500/30 text-white/80 hover:text-red-400 flex flex-col items-center justify-center transition-all cursor-pointer active:scale-95"
                      title="Slow down 0.05x"
                    >
                      <span className="text-sm font-bold font-sans leading-none">&minus;</span>
                      <span className="text-[7.5px] uppercase tracking-wider text-white/30 font-black block mt-0.5 leading-none font-sans">0.05x Slow</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => updatePlaybackSpeed(1.0)}
                      className="py-1.5 rounded-xl bg-white/5 hover:bg-cyan-500/10 border border-white/5 hover:border-cyan-500/30 text-white/50 hover:text-cyan-400 flex flex-col items-center justify-center transition-all cursor-pointer active:scale-95 gap-0.5"
                      title="Reset to 1.00x"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span className="text-[7.5px] uppercase tracking-wider text-white/30 font-black block leading-none font-sans">Normal</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => updatePlaybackSpeed(currentSpeed + 0.05)}
                      className="py-1.5 rounded-xl bg-white/5 hover:bg-emerald-500/10 border border-white/5 hover:border-emerald-500/30 text-white/80 hover:text-emerald-400 flex flex-col items-center justify-center transition-all cursor-pointer active:scale-95"
                      title="Speed up 0.05x"
                    >
                      <span className="text-sm font-bold font-sans leading-none">&#x002B;</span>
                      <span className="text-[7.5px] uppercase tracking-wider text-white/30 font-black block mt-0.5 leading-none font-sans">0.05x Fast</span>
                    </button>
                  </div>

                  {/* Speed Presets Grid */}
                  <div className="space-y-1.5 shrink-0">
                    <span className="text-[9px] text-white/30 font-black uppercase tracking-wider block leading-none">
                      Speed Presets
                    </span>
                    <div className="grid grid-cols-4 gap-1">
                      {[0.5, 0.75, 1.0, 1.25, 1.5, 1.75, 2.0, 3.0].map((presetVal) => {
                        const isSelected = currentSpeed === presetVal;
                        return (
                          <button
                            key={presetVal}
                            type="button"
                            onClick={() => updatePlaybackSpeed(presetVal)}
                            className={`py-1.5 rounded-lg text-[9px] font-black font-mono tracking-tight transition-all duration-300 cursor-pointer text-center border active:scale-95 ${
                              isSelected
                                ? 'bg-gradient-to-r from-cyan-500 to-cyan-400 text-black border-cyan-400 shadow-[0_0_8px_rgba(0,209,255,0.2)]'
                                : 'bg-white/[0.03] hover:bg-white/[0.08] text-white/70 hover:text-white border-white/5 hover:border-white/10'
                            }`}
                            title={`Set speed to ${presetVal.toFixed(2)}x`}
                          >
                            {presetVal === 1.0 ? '1.0x' : `${presetVal}x`}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Fine-Tuning Slider */}
                  <div className="flex flex-col gap-1 bg-black/40 border border-white/5 rounded-xl p-2 shrink-0">
                    <div className="flex justify-between items-center text-[7.5px] text-white/30 uppercase tracking-widest font-black font-sans px-0.5">
                      <span>0.25x</span>
                      <span className="text-cyan-400 font-mono tracking-wider">Slide to Fine-Tune</span>
                      <span>4.00x</span>
                    </div>
                    <div className="relative flex items-center h-5 px-1 pb-0.5">
                      <div className="absolute left-1 right-1 h-0.5 bg-white/10 rounded-full pointer-events-none w-full">
                        <div 
                          className="absolute left-0 h-full bg-gradient-to-r from-cyan-500 to-[#00D1FF] rounded-full"
                          style={{ width: `${Math.max(0, Math.min(100, ((currentSpeed - 0.25) / 3.75) * 100))}%` }}
                        />
                      </div>
                      <input 
                        type="range"
                        min="0.25"
                        max="4.0"
                        step="0.05"
                        value={currentSpeed}
                        onChange={(e) => updatePlaybackSpeed(Number(e.target.value))}
                        className="w-full h-5 bg-transparent appearance-none cursor-pointer accent-[#00D1FF] outline-none relative z-20 touch-none"
                      />
                    </div>
                  </div>

                </div>

                {/* Confirm Done trigger */}
                <button 
                  type="button"
                  onClick={() => setShowSpeedPanel(false)}
                  className="w-full bg-[#00D1FF] hover:bg-[#00e1ff] text-black font-black tracking-widest text-[10px] uppercase py-2.5 rounded-xl transition-all shadow-lg shadow-[#00D1FF]/20 cursor-pointer shrink-0"
                >
                  Done
                </button>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>,
        isFullscreen ? eqPortalTarget! : document.body
      )}

      {/* Episodes Sliding Panel Drawer Portal: always render inside eqPortalTarget so it's fully responsive & works in full screen */}
      {showEpisodesPanel && episodesMap && onSelectEpisode && eqPortalTarget && createPortal(
        <AnimatePresence>
          {showEpisodesPanel && (
            <div className="absolute inset-0 z-[149] pointer-events-none select-none">
              {/* Back scrim clickable to close */}
              <motion.div 
                initial={{ opacity: 0 }}
                animate={{ opacity: 0.6 }}
                exit={{ opacity: 0 }}
                onClick={() => setShowEpisodesPanel(false)}
                className="absolute inset-0 bg-black/60 z-[149] pointer-events-auto cursor-pointer"
              />
              
              {/* Sliding drawer container */}
              <motion.div
                initial={{ x: "100%" }}
                animate={{ x: 0 }}
                exit={{ x: "100%" }}
                transition={{ type: "spring", damping: 30, stiffness: 220 }}
                className="absolute right-0 top-0 bottom-0 max-w-[90vw] w-[320px] md:w-[380px] h-full z-[150] bg-[#0c0c0e]/95 border-l border-white/10 shadow-[0_0_50px_rgba(0,0,0,0.95)] flex flex-col p-4 sm:p-5 pointer-events-auto select-none backdrop-blur-xl"
              >
                {/* Header */}
                <div className="flex items-center justify-between border-b border-white/5 pb-3 shrink-0">
                  <div className="flex items-center gap-2 text-[#00D1FF]">
                    <Tv className="w-4 h-4 drop-shadow-[0_0_8px_rgba(0,209,255,0.55)]" />
                    <span className="font-extrabold tracking-[0.2em] text-[10px] sm:text-xs uppercase font-sans">
                      Browse Episodes
                    </span>
                  </div>
                  <button 
                    type="button"
                    onClick={() => setShowEpisodesPanel(false)}
                    className="text-white/60 hover:text-white bg-white/5 hover:bg-white/10 p-1.5 rounded-full transition-all cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                {/* Seasons Toggle */}
                {Object.keys(episodesMap).length > 0 && (
                  <div className="flex items-center gap-1.5 overflow-x-auto py-2.5 border-b border-white/5 shrink-0 no-scrollbar">
                    {Object.keys(episodesMap).sort((a,b)=>Number(a)-Number(b)).map((seasonNum) => (
                      <button
                        key={`panel-season-${seasonNum}`}
                        type="button"
                        onClick={() => setPanelSeason(seasonNum)}
                        className={`px-3 py-1 rounded-full text-[9px] md:text-[10px] uppercase font-bold tracking-wider transition-all border shrink-0 cursor-pointer ${
                          panelSeason === seasonNum
                            ? "bg-[#00D1FF]/10 text-[#00D1FF] border-[#00D1FF]/40 shadow-[0_0_10px_rgba(0,209,255,0.2)]"
                            : "bg-white/5 text-white/50 border-white/5 hover:border-white/20 hover:text-white"
                        }`}
                      >
                        Season {seasonNum}
                      </button>
                    ))}
                  </div>
                )}

                {/* Episode Items */}
                <div className="flex-1 overflow-y-auto pr-1 py-3 space-y-2 no-scrollbar scroll-smooth">
                  {episodesMap[panelSeason || '']?.map((episode: any, idx: number) => {
                    const isCurrent = String(episode.id) === String(playingEpisode?.id);
                    const resolved = resolveEpisodeInfo(episode, panelSeason, tmdbEpisodesMap, tmdbId);
                    return (
                      <button
                        key={`panel-ep-${episode.id}-${idx}`}
                        type="button"
                        onClick={() => {
                          if (onSelectEpisode) {
                            onSelectEpisode(episode, panelSeason);
                          }
                          setShowEpisodesPanel(false);
                        }}
                        className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-left transition-all duration-300 transform hover:scale-[1.01] active:scale-[0.99] cursor-pointer group shrink-0 ${
                          isCurrent
                            ? "bg-gradient-to-r from-[#00D1FF]/15 to-cyan-500/5 text-white border-[#00D1FF]/45 shadow-[0_0_15px_rgba(0,209,255,0.15)]"
                            : "bg-white/5 text-white/80 border-white/5 hover:bg-white/10 hover:border-white/15"
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0 pr-2">
                          <div className={`w-8 h-8 rounded-lg flex items-center justify-center font-black text-[10px] md:text-xs shrink-0 transition-all ${
                            isCurrent 
                              ? "bg-[#00D1FF] text-black shadow-[0_0_10px_rgba(0,209,255,0.4)]" 
                              : "bg-white/10 text-white/80 group-hover:bg-white/20"
                          }`}>
                            {resolved.episodeNum}
                          </div>
                          <div className="flex flex-col min-w-0">
                            <span className={`text-[11px] md:text-xs font-bold line-clamp-1 transition-colors ${
                              isCurrent ? "text-[#00D1FF]" : "text-white group-hover:text-cyan-400"
                            }`}>
                              {resolved.displayTitle}
                            </span>
                            <span className="text-[8px] md:text-[9px] text-white/40 uppercase tracking-widest font-mono">
                              Episode {resolved.episodeNum}
                            </span>
                          </div>
                        </div>
                        
                        <div className="flex items-center gap-2 shrink-0">
                          {isCurrent && (
                            <span className="shrink-0 flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[#00D1FF]/10 text-[#00D1FF] border border-[#00D1FF]/20 text-[7px] md:text-[8px] font-black uppercase tracking-widest animate-pulse">
                              <span className="w-1 h-1 rounded-full bg-[#00D1FF]" />
                              Playing
                            </span>
                          )}

                          {onDownloadEpisode && (
                            <button
                              type="button"
                              title="Download Episode"
                              onClick={(e) => {
                                e.stopPropagation();
                                onDownloadEpisode({
                                  ...episode,
                                  season: panelSeason
                                });
                              }}
                              className="w-7 h-7 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/25 border border-emerald-500/25 hover:border-emerald-500/40 text-emerald-400 flex items-center justify-center transition-all cursor-pointer hover:scale-105 active:scale-95 shrink-0"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>,
        eqPortalTarget
      )}
    </div>
  );
};

export default VideoPlayer;
