export interface XtreamCredentials {
  host: string;
  username: string;
  password: string;
}

export interface Category {
  category_id: string;
  category_name: string;
  parent_id: number;
}

export interface Stream {
  num: number;
  name: string;
  stream_type: string;
  stream_id: string;
  stream_icon: string;
  rating: string;
  rating_5_control: number;
  added: string;
  category_id: string;
  container_extension: string;
  custom_sid: string;
  direct_source: string;
}

export interface LiveStream {
  num: number;
  name: string;
  stream_type: string;
  stream_id: string;
  stream_icon: string;
  epg_channel_id: string;
  added: string;
  category_id: string;
  custom_sid: string;
  tv_archive: number;
  direct_source: string;
  tv_archive_duration: number;
}

export interface Series {
  num: number;
  name: string;
  series_id: string;
  cover: string;
  plot: string;
  cast: string;
  director: string;
  genre: string;
  releaseDate: string;
  last_modified: string;
  rating: string;
  rating_5_control: number;
  backdrop_path: string[];
  youtube_trailer: string;
  episode_run_time: string;
  category_id: string;
}

export interface UserInfo {
  username: string;
  status: string;
  auth?: number;
  exp_date: string;
  is_trial: string;
  active_cons: string;
  max_connections: string;
  created_at: string;
  allowed_output_formats: string[];
}

export interface ServerInfo {
  url: string;
  port: string;
  https_port: string;
  server_protocol: string;
  rtmp_port: string;
  timezone: string;
  timestamp_now: number;
  time_now: string;
}

export interface LoginResponse {
  user_info: UserInfo;
  server_info: ServerInfo;
}

export interface ContinueWatchingItem {
  id: string;
  type: 'movie' | 'series' | 'free_movie' | 'free_series';
  title: string;
  subtitle?: string;
  poster_url?: string;
  backdrop_url?: string;
  currentTime: number;
  duration: number;
  percentage: number;
  lastWatched: number;
  itemData: any;
  episodeId?: string;
  episodeExt?: string;
  episodeNum?: number | string;
  seasonNum?: string;
  episodeTitle?: string;
  playUrl?: string;
}

export type AppCategoryType =
  | 'direct_apk'
  | 'play_store'
  | 'app_store'
  | 'pc_laptop'
  | 'roku'
  | 'smart_tv'
  | 'fire_tv';

export interface AppDownloadItem {
  id: string;
  name: string;
  logo_url: string;
  download_url?: string;
  play_store_url?: string;
  app_store_url?: string;
  pc_store_url?: string;
  windows_store_url?: string;
  mac_store_url?: string;
  windows_download_url?: string;
  mac_download_url?: string;
  roku_url?: string;
  smart_tv_url?: string;
  fire_tv_url?: string;
  downloader_code?: string;
  version?: string;
  description?: string;
  app_category?: AppCategoryType;
  device_type?: string;
  is_default?: boolean;
  show_on_main_site?: boolean;
  visibility_scope?: 'global' | 'main_only' | 'main_and_selected' | 'reseller_exclusive';
  allowed_reseller_ids?: string[];
  order?: number;
  createdAt?: string;
  updatedAt?: string;
}


