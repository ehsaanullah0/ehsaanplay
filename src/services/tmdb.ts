/**
 * TMDB API Service (The Movie Database) with Secret Integration
 * 
 * Securely proxies calls through /api/tmdb on the Express server
 * using server-side environment variables (TMDB_API_KEY, VITE_TMDB_API_KEY) or custom key overrides.
 */

import { MediaItem, MediaType, CastMember, CrewMember, WatchProvider, SeasonInfo, EpisodeDetail } from '../types/movie';

export const DEFAULT_TMDB_KEY = ''; // No embedded API key; configure a key in Settings or the server environment.

const TMDB_IMAGE_BASE_URL = 'https://image.tmdb.org/t/p/';

/**
 * Custom error class for TMDB operations
 */
export class TMDBError extends Error {
  statusCode?: number;
  endpoint?: string;

  constructor(message: string, statusCode?: number, endpoint?: string) {
    super(message);
    this.statusCode = statusCode;
    this.endpoint = endpoint;
    this.name = 'TMDBError';
  }
}

/**
 * Checks if TMDB API key is available
 */
export function isTMDBConfigured(): boolean {
  return true; // Always supported via server-side proxy
}

/**
 * Helper to get active TMDB key indicator
 */
export function getEffectiveTMDBKey(userKey?: string): string {
  if (userKey && userKey.trim().length > 0) return userKey.trim();
  const envKey = (import.meta as any).env?.VITE_TMDB_API_KEY;
  if (envKey && envKey.trim().length > 0) return envKey.trim();
  return DEFAULT_TMDB_KEY;
}

/**
 * Helper to construct TMDB image URLs safely
 */
export function getTMDBImageUrl(path: string | null | undefined, size: 'w300' | 'w500' | 'w1280' | 'h632' | 'original' = 'w500'): string {
  if (!path) return '';
  if (path.startsWith('http://') || path.startsWith('https://')) return path;
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  return `${TMDB_IMAGE_BASE_URL}${size}${cleanPath}`;
}

/**
 * Canonical TMDB Movie & TV Genre ID Map
 */
export const TMDB_GENRE_MAP: Record<number, string> = {
  28: 'Action',
  12: 'Adventure',
  16: 'Animation',
  35: 'Comedy',
  80: 'Crime',
  99: 'Documentary',
  18: 'Drama',
  10751: 'Family',
  14: 'Fantasy',
  36: 'History',
  27: 'Horror',
  10402: 'Music',
  9648: 'Mystery',
  10749: 'Romance',
  878: 'Sci-Fi',
  10770: 'TV Movie',
  53: 'Thriller',
  10752: 'War',
  37: 'Western',
  10759: 'Action', // Action & Adventure (TV)
  10762: 'Kids',
  10763: 'News',
  10764: 'Reality',
  10765: 'Sci-Fi', // Sci-Fi & Fantasy (TV)
  10766: 'Drama', // Soap
  10767: 'Talk',
  10768: 'War', // War & Politics (TV)
};

function normalizeGenreLabel(name: string): string {
  const trimmed = name.trim();
  if (trimmed === 'Science Fiction') return 'Sci-Fi';
  if (trimmed === 'Action & Adventure') return 'Action';
  if (trimmed === 'Sci-Fi & Fantasy') return 'Sci-Fi';
  if (trimmed === 'War & Politics') return 'War';
  return trimmed;
}

/**
 * Internal helper to send request via /api/tmdb server proxy
 * Falls back to server-side default/env key if a custom user key fails with 401/403.
 */
async function tmdbFetch(
  endpoint: string,
  params: Record<string, string> = {},
  customKey?: string,
  allowServerFallback = true
): Promise<any> {
  const urlParams = new URLSearchParams(params);
  urlParams.set('endpoint', endpoint);

  const headers: Record<string, string> = {};
  const trimmedCustom = customKey && customKey.trim() ? customKey.trim() : undefined;
  const activeKey = trimmedCustom || (import.meta as any).env?.VITE_TMDB_API_KEY;
  if (activeKey) {
    headers['x-tmdb-api-key'] = activeKey;
  }

  try {
    const baseUrl = typeof window !== 'undefined' ? '' : (process.env.APP_URL || 'http://localhost:3000');
    const res = await fetch(`${baseUrl}/api/tmdb?${urlParams.toString()}`, { headers });
    if (!res.ok) {
      if ((res.status === 401 || res.status === 403) && trimmedCustom && allowServerFallback) {
        return tmdbFetch(endpoint, params, undefined, false);
      }
      const errData = await res.json().catch(() => ({ Error: res.statusText }));
      throw new TMDBError(errData.Error || `TMDB API request failed with status ${res.status}`, res.status, endpoint);
    }
    return await res.json();
  } catch (err: any) {
    if (err instanceof TMDBError) throw err;
    throw new TMDBError(`TMDB Proxy request failed: ${err.message || 'Network error'}`, 500, endpoint);
  }
}

/**
 * Formats a raw TMDB API response item into a clean MediaItem
 */
export function formatTMDBMediaItem(data: any, typeOverride?: MediaType): MediaItem {
  const mediaType: MediaType = typeOverride || (data.media_type === 'tv' || data.first_air_date ? 'tv' : 'movie');
  const title = data.title || data.name || data.original_title || data.original_name || 'Untitled';
  const originalTitle = data.original_title || data.original_name || title;
  const releaseDate = data.release_date || data.first_air_date || '';
  const year = releaseDate ? parseInt(releaseDate.substring(0, 4), 10) || new Date().getFullYear() : new Date().getFullYear();

  const posterPath = data.poster_path ? getTMDBImageUrl(data.poster_path, 'w500') : '';
  const backdropPath = data.backdrop_path ? getTMDBImageUrl(data.backdrop_path, 'w1280') : (posterPath || '');

  // Extract genres from detailed `genres` array or list-endpoint `genre_ids`
  const rawGenres: string[] = Array.isArray(data.genres) && data.genres.length > 0
    ? data.genres.map((g: any) => normalizeGenreLabel(typeof g === 'string' ? g : g.name)).filter(Boolean)
    : Array.isArray(data.genre_ids)
    ? data.genre_ids.map((id: number) => TMDB_GENRE_MAP[id]).filter(Boolean)
    : [];
  const genres: string[] = Array.from(new Set(rawGenres));

  // Cast extraction
  const cast: CastMember[] = Array.isArray(data.credits?.cast)
    ? data.credits.cast.slice(0, 10).map((c: any) => ({
        name: c.name || 'Unknown',
        character: c.character || 'Actor',
        profileUrl: c.profile_path ? getTMDBImageUrl(c.profile_path, 'w300') : undefined,
      }))
    : [];

  // Priority jobs for crew
  const priorityJobs = ['Director', 'Writer', 'Screenplay', 'Executive Producer', 'Producer', 'Creator', 'Original Music Composer', 'Director of Photography'];
  const crew: CrewMember[] = Array.isArray(data.credits?.crew)
    ? data.credits.crew
        .filter((c: any) => c && c.name)
        .sort((a: any, b: any) => {
          const idxA = priorityJobs.indexOf(a.job || a.department);
          const idxB = priorityJobs.indexOf(b.job || b.department);
          if (idxA !== -1 && idxB !== -1) return idxA - idxB;
          if (idxA !== -1) return -1;
          if (idxB !== -1) return 1;
          return 0;
        })
        .slice(0, 10)
        .map((c: any) => ({
          name: c.name,
          job: c.job || c.department || 'Crew',
          profileUrl: c.profile_path ? getTMDBImageUrl(c.profile_path, 'w300') : undefined,
        }))
    : [];

  if (Array.isArray(data.created_by)) {
    data.created_by.forEach((creator: any) => {
      if (creator.name && !crew.some(c => c.name === creator.name)) {
        crew.unshift({
          name: creator.name,
          job: 'Creator',
          profileUrl: creator.profile_path ? getTMDBImageUrl(creator.profile_path, 'w300') : undefined,
        });
      }
    });
  }

  // Trailer URL
  let trailerUrl: string | undefined;
  if (Array.isArray(data.videos?.results)) {
    const trailer = data.videos.results.find((v: any) => v.site === 'YouTube' && (v.type === 'Trailer' || v.type === 'Teaser'));
    if (trailer?.key) {
      trailerUrl = `https://www.youtube.com/watch?v=${trailer.key}`;
    }
  }

  // Watch Providers (US or region primary)
  let providers: WatchProvider[] | undefined;
  const wpResults = data['watch/providers']?.results;
  const regionData = wpResults?.US || wpResults?.GB || (wpResults ? Object.values(wpResults)[0] : null) as any;
  if (regionData) {
    const flatrate = (regionData.flatrate || []).map((p: any) => ({ name: p.provider_name, type: 'stream' as const, logoUrl: getTMDBImageUrl(p.logo_path, 'w300') }));
    const rent = (regionData.rent || []).map((p: any) => ({ name: p.provider_name, type: 'rent' as const, logoUrl: getTMDBImageUrl(p.logo_path, 'w300') }));
    const buy = (regionData.buy || []).map((p: any) => ({ name: p.provider_name, type: 'buy' as const, logoUrl: getTMDBImageUrl(p.logo_path, 'w300') }));
    providers = [...flatrate, ...rent, ...buy].filter((p, index, self) => self.findIndex(s => s.name === p.name) === index).slice(0, 8);
  }

  const productionCompany = Array.isArray(data.production_companies) && data.production_companies.length > 0
    ? data.production_companies.slice(0, 2).map((p: any) => p.name).filter(Boolean).join(', ')
    : undefined;
  const country = Array.isArray(data.production_countries) && data.production_countries.length > 0
    ? data.production_countries.slice(0, 2).map((c: any) => c.name).filter(Boolean).join(', ')
    : Array.isArray(data.origin_country) && data.origin_country.length > 0
    ? data.origin_country.join(', ')
    : undefined;
  const formatUsd = (amount?: number) =>
    typeof amount === 'number' && amount > 0 ? `$${amount.toLocaleString('en-US')}` : undefined;

  return {
    id: `tmdb-${mediaType}-${data.id}`,
    tmdbId: data.id,
    type: mediaType,
    title,
    originalTitle,
    releaseDate,
    year,
    runtime: data.runtime || (Array.isArray(data.episode_run_time) ? data.episode_run_time[0] : undefined),
    seasonsCount: data.number_of_seasons,
    episodesCount: data.number_of_episodes,
    overview: data.overview || 'No overview available.',
    tagline: data.tagline || undefined,
    posterUrl: posterPath,
    backdropUrl: backdropPath,
    voteCount: data.vote_count || 0,
    tmdbRating: data.vote_average ? Math.round(data.vote_average * 10) / 10 : undefined,
    imdbRating: data.vote_average ? Math.round(data.vote_average * 10) / 10 : undefined,
    genres,
    cast,
    crew,
    trailerUrl,
    providers,
    imdbId: data.imdb_id || data.external_ids?.imdb_id,
    popularity: data.popularity,
    metadataSource: 'tmdb',
    status: data.status,
    language: data.original_language?.toUpperCase(),
    productionCompany,
    country,
    budget: formatUsd(data.budget),
    boxOffice: formatUsd(data.revenue),
  };
}

/**
 * Finds TMDB media item by IMDb ID (e.g., 'tt0133093')
 */
export async function findTMDBByImdbId(
  imdbId: string,
  customApiKey?: string
): Promise<{ id: number; type: MediaType } | null> {
  const cleanId = (imdbId || '').trim().toLowerCase();
  if (!cleanId || !cleanId.startsWith('tt')) return null;

  try {
    const data = await tmdbFetch(`find/${cleanId}`, { external_source: 'imdb_id' }, customApiKey);
    if (data.movie_results && data.movie_results.length > 0) {
      return { id: data.movie_results[0].id, type: 'movie' };
    }
    if (data.tv_results && data.tv_results.length > 0) {
      return { id: data.tv_results[0].id, type: 'tv' };
    }
  } catch (err) {
    console.warn(`TMDB find by IMDb ID ${cleanId} failed:`, err);
  }
  return null;
}

/**
 * Searches TMDB for movies, TV series, or multi-media
 */
export async function searchTMDB(
  query: string,
  type: 'movie' | 'tv' | 'multi' | 'person' = 'multi',
  page: number = 1,
  customApiKey?: string
): Promise<MediaItem[]> {
  if (!query || !query.trim()) return [];

  const endpoint = type === 'multi' ? 'search/multi' : `search/${type}`;
  const data = await tmdbFetch(endpoint, { query: query.trim(), page: page.toString() }, customApiKey);

  if (!data.results || !Array.isArray(data.results)) {
    return [];
  }

  const results: MediaItem[] = [];

  for (const item of data.results) {
    if (item.media_type === 'person') {
      // Unpack person's known for movies/tv shows
      if (Array.isArray(item.known_for)) {
        for (const known of item.known_for) {
          if (known.media_type === 'movie' || known.media_type === 'tv') {
            results.push(formatTMDBMediaItem(known, known.media_type));
          }
        }
      }
    } else if (item.media_type === 'movie' || item.media_type === 'tv' || type === 'movie' || type === 'tv') {
      const targetType: MediaType | undefined = (type === 'movie' || type === 'tv') ? type : undefined;
      results.push(formatTMDBMediaItem(item, targetType));
    }
  }

  return results;
}

/**
 * Fetches comprehensive details for a specific TMDB movie or TV show, including seasons & episodes
 */
export async function fetchTMDBDetails(
  id: number | string,
  type: MediaType = 'movie',
  customApiKey?: string
): Promise<MediaItem> {
  const numericId = typeof id === 'string' ? id.replace(/^tmdb-(movie|tv)-/, '') : id;
  const endpoint = `${type}/${numericId}`;
  
  const data = await tmdbFetch(endpoint, { append_to_response: 'credits,videos,watch/providers,external_ids' }, customApiKey);
  const item = formatTMDBMediaItem(data, type);

  // If TV show, fetch season and episode details in parallel for snappy preview hydration
  if (type === 'tv' && data.number_of_seasons > 0) {
    try {
      const totalSeasonsToFetch = Math.min(data.number_of_seasons, 8);
      const seasonIndices = Array.from({ length: totalSeasonsToFetch }, (_, idx) => idx + 1);
      const fetchedSeasons = await Promise.all(
        seasonIndices.map(async (s): Promise<{ season: SeasonInfo; episodes: EpisodeDetail[] }> => {
          try {
            const seasonData = await tmdbFetch(`tv/${numericId}/season/${s}`, {}, customApiKey);
            const epList: EpisodeDetail[] = Array.isArray(seasonData.episodes)
              ? seasonData.episodes.map((ep: any) => ({
                  episodeNumber: ep.episode_number,
                  seasonNumber: s,
                  title: ep.name || `Episode ${ep.episode_number}`,
                  overview: ep.overview,
                  airDate: ep.air_date,
                  stillUrl: ep.still_path ? getTMDBImageUrl(ep.still_path, 'w500') : undefined,
                  rating: ep.vote_average ? Math.round(ep.vote_average * 10) / 10 : undefined,
                  runtime: ep.runtime,
                }))
              : [];

            return {
              season: {
                seasonNumber: s,
                name: seasonData.name || `Season ${s}`,
                episodeCount: epList.length || seasonData.episodes?.length || 0,
                episodes: epList,
                posterUrl: seasonData.poster_path ? getTMDBImageUrl(seasonData.poster_path, 'w500') : undefined,
                airDate: seasonData.air_date,
              },
              episodes: epList,
            };
          } catch {
            return {
              season: {
                seasonNumber: s,
                name: `Season ${s}`,
                episodeCount: 10,
              },
              episodes: [],
            };
          }
        })
      );

      const seasonsList = fetchedSeasons.map(r => r.season);
      const allEpisodesList = fetchedSeasons.flatMap(r => r.episodes);

      if (seasonsList.length > 0) {
        item.seasons = seasonsList;
        item.seasonsCount = data.number_of_seasons;
      }
      if (allEpisodesList.length > 0) {
        item.episodesList = allEpisodesList;
        item.episodesCount = data.number_of_episodes || allEpisodesList.length;
      }
    } catch (err) {
      console.warn('TMDB TV seasons details lookup error:', err);
    }
  }

  return item;
}

/**
 * Fetches trending movies or TV series from TMDB
 */
export async function fetchTMDBTrending(
  type: 'movie' | 'tv' | 'all' = 'all',
  timeWindow: 'day' | 'week' = 'week',
  customApiKey?: string,
  page: number = 1
): Promise<MediaItem[]> {
  const endpoint = `trending/${type}/${timeWindow}`;
  const data = await tmdbFetch(endpoint, { page: String(page) }, customApiKey);

  if (!data.results || !Array.isArray(data.results)) {
    return [];
  }

  return data.results.map((item: any) => formatTMDBMediaItem(item));
}

/**
 * Fetches a comprehensive, live catalog of at least 75+ latest trending movies and TV series
 * across daily/weekly trending, theatrical now playing, on-the-air TV, and recent popularity discovery.
 */
export async function fetchTMDBLatestTrendingCatalog(
  customApiKey?: string,
  targetCount: number = 85
): Promise<MediaItem[]> {
  const now = new Date();
  const currentYear = now.getFullYear();
  const cutoff = new Date(now);
  cutoff.setMonth(cutoff.getMonth() - 18);
  const cutoffStr = cutoff.toISOString().slice(0, 10);
  const todayStr = now.toISOString().slice(0, 10);

  const requests: Array<{
    promise: Promise<any>;
    typeOverride?: MediaType;
    strictRecent?: boolean;
  }> = [
    { promise: tmdbFetch('trending/all/day', { page: '1' }, customApiKey) },
    { promise: tmdbFetch('trending/all/week', { page: '1' }, customApiKey) },
    { promise: tmdbFetch('trending/all/day', { page: '2' }, customApiKey) },
    { promise: tmdbFetch('trending/all/week', { page: '2' }, customApiKey) },
    { promise: tmdbFetch('trending/movie/week', { page: '1' }, customApiKey), typeOverride: 'movie' },
    { promise: tmdbFetch('trending/tv/week', { page: '1' }, customApiKey), typeOverride: 'tv' },
    { promise: tmdbFetch('trending/movie/week', { page: '2' }, customApiKey), typeOverride: 'movie' },
    { promise: tmdbFetch('trending/tv/week', { page: '2' }, customApiKey), typeOverride: 'tv' },
    { promise: tmdbFetch('movie/now_playing', { page: '1' }, customApiKey), typeOverride: 'movie', strictRecent: true },
    { promise: tmdbFetch('movie/now_playing', { page: '2' }, customApiKey), typeOverride: 'movie', strictRecent: true },
    { promise: tmdbFetch('tv/on_the_air', { page: '1' }, customApiKey), typeOverride: 'tv', strictRecent: true },
    {
      promise: tmdbFetch(
        'discover/movie',
        {
          sort_by: 'popularity.desc',
          'primary_release_date.gte': cutoffStr,
          'primary_release_date.lte': todayStr,
          'vote_count.gte': '15',
          include_adult: 'false',
          page: '1',
        },
        customApiKey
      ),
      typeOverride: 'movie',
      strictRecent: true,
    },
    {
      promise: tmdbFetch(
        'discover/tv',
        {
          sort_by: 'popularity.desc',
          'first_air_date.gte': cutoffStr,
          'first_air_date.lte': todayStr,
          without_genres: '10763,10767',
          'vote_count.gte': '8',
          include_adult: 'false',
          page: '1',
        },
        customApiKey
      ),
      typeOverride: 'tv',
      strictRecent: true,
    },
    {
      promise: tmdbFetch(
        'discover/movie',
        {
          sort_by: 'popularity.desc',
          'primary_release_date.gte': cutoffStr,
          'primary_release_date.lte': todayStr,
          'vote_count.gte': '15',
          include_adult: 'false',
          page: '2',
        },
        customApiKey
      ),
      typeOverride: 'movie',
      strictRecent: true,
    },
    {
      promise: tmdbFetch(
        'discover/tv',
        {
          sort_by: 'popularity.desc',
          'first_air_date.gte': cutoffStr,
          'first_air_date.lte': todayStr,
          without_genres: '10763,10767',
          'vote_count.gte': '8',
          include_adult: 'false',
          page: '2',
        },
        customApiKey
      ),
      typeOverride: 'tv',
      strictRecent: true,
    },
  ];

  const settled = await Promise.allSettled(requests.map(r => r.promise));

  const seenIds = new Set<string>();
  const seenTitles = new Set<string>();
  const recentBucket: MediaItem[] = [];
  const classicTrendingBucket: MediaItem[] = [];

  settled.forEach((res, idx) => {
    if (res.status !== 'fulfilled' || !Array.isArray(res.value?.results)) return;
    const { typeOverride, strictRecent } = requests[idx];

    for (const raw of res.value.results) {
      if (!raw || raw.adult || !raw.poster_path) continue;
      if (raw.media_type === 'person') continue;

      // Filter out daily news/talk broadcasts from TV feeds
      const genreIds: number[] = Array.isArray(raw.genre_ids) ? raw.genre_ids : [];
      if (genreIds.includes(10763) || genreIds.includes(10767)) continue;

      const formatted = formatTMDBMediaItem(raw, typeOverride);
      if (!formatted.posterUrl) continue;

      // Require latest/recent titles for strict endpoints (avoid 1950s talk shows or 1990s re-runs on_the_air)
      if (strictRecent && formatted.year < currentYear - 2) continue;

      const titleKey = `${formatted.type}-${formatted.title.toLowerCase().replace(/[^a-z0-9]/g, '')}-${formatted.year}`;
      if (seenIds.has(formatted.id) || seenTitles.has(titleKey)) continue;

      seenIds.add(formatted.id);
      seenTitles.add(titleKey);

      if (formatted.year >= currentYear - 2) {
        recentBucket.push(formatted);
      } else {
        classicTrendingBucket.push(formatted);
      }
    }
  });

  // Prioritize latest trending titles (last 2+ years) first, only topping up from classicTrendingBucket if needed
  const combined = recentBucket.length >= targetCount
    ? recentBucket
    : [...recentBucket, ...classicTrendingBucket];

  return combined.slice(0, Math.max(targetCount, 100));
}

/**
 * Diagnostic test to verify TMDB Secret Integration connectivity
 */
export async function testTMDBConnection(customApiKey?: string): Promise<{
  ok: boolean;
  message: string;
  source?: string;
  latencyMs?: number;
  sampleCount?: number;
}> {
  const startTime = Date.now();
  try {
    const data = await tmdbFetch('configuration', {}, customApiKey);
    const latencyMs = Date.now() - startTime;

    if (data.images && data.images.secure_base_url) {
      // Perform a sample search test
      const searchTest = await searchTMDB('Inception', 'movie', 1, customApiKey);
      return {
        ok: true,
        message: `TMDB Secret Integration active & verified! CDN host: ${data.images.secure_base_url}`,
        source: customApiKey ? 'Custom Overridden Key' : 'Server Environment Proxy Secret',
        latencyMs,
        sampleCount: searchTest.length,
      };
    }

    return {
      ok: true,
      message: 'TMDB proxy connected successfully.',
      latencyMs,
    };
  } catch (err: any) {
    return {
      ok: false,
      message: err.message || 'Failed to connect to TMDB via server proxy secret.',
      latencyMs: Date.now() - startTime,
    };
  }
}

export interface TMDBPersonCredit {
  id: number | string;
  tmdbId: number;
  title: string;
  type: MediaType;
  character?: string;
  job?: string;
  department?: string;
  year?: number;
  releaseDate?: string;
  posterUrl?: string;
  backdropUrl?: string;
  rating?: number;
  voteCount?: number;
  overview?: string;
}

export interface TMDBPersonDetails {
  id: number;
  name: string;
  biography?: string;
  birthday?: string;
  deathday?: string;
  placeOfBirth?: string;
  profileUrl?: string;
  knownForDepartment?: string;
  imdbId?: string;
  credits: TMDBPersonCredit[];
}

/**
 * Searches and fetches detailed biographical and filmography info for a Cast or Crew person
 */
export async function fetchTMDBPersonDetails(
  name: string,
  personId?: number,
  customApiKey?: string
): Promise<TMDBPersonDetails | null> {
  if (!name && !personId) return null;

  try {
    let resolvedId = personId;

    // If no ID provided, search person by name
    if (!resolvedId) {
      const searchRes = await tmdbFetch('search/person', { query: name.trim() }, customApiKey);
      if (searchRes.results && Array.isArray(searchRes.results) && searchRes.results.length > 0) {
        resolvedId = searchRes.results[0].id;
      }
    }

    if (!resolvedId) return null;

    const details = await tmdbFetch(`person/${resolvedId}`, { append_to_response: 'combined_credits,external_ids' }, customApiKey);
    if (!details || !details.name) return null;

    const rawCredits: any[] = [];
    if (details.combined_credits?.cast && Array.isArray(details.combined_credits.cast)) {
      rawCredits.push(...details.combined_credits.cast.map((c: any) => ({ ...c, isCast: true })));
    }
    if (details.combined_credits?.crew && Array.isArray(details.combined_credits.crew)) {
      rawCredits.push(...details.combined_credits.crew.map((c: any) => ({ ...c, isCast: false })));
    }

    // Deduplicate credits by ID + job/character, prioritize highest popularity / vote count
    const seen = new Set<string>();
    const formattedCredits: TMDBPersonCredit[] = [];

    rawCredits
      .sort((a, b) => (b.vote_count || 0) + (b.popularity || 0) - ((a.vote_count || 0) + (a.popularity || 0)))
      .forEach((item: any) => {
        const itemType: MediaType = item.media_type === 'tv' ? 'tv' : 'movie';
        const key = `${itemType}-${item.id}`;
        if (seen.has(key)) return;
        seen.add(key);

        const title = item.title || item.name || item.original_title || item.original_name || 'Untitled';
        const releaseDate = item.release_date || item.first_air_date || '';
        const year = releaseDate ? parseInt(releaseDate.substring(0, 4), 10) || undefined : undefined;
        const posterUrl = item.poster_path ? getTMDBImageUrl(item.poster_path, 'w500') : undefined;
        const backdropUrl = item.backdrop_path ? getTMDBImageUrl(item.backdrop_path, 'w1280') : undefined;

        formattedCredits.push({
          id: `tmdb-${itemType}-${item.id}`,
          tmdbId: item.id,
          title,
          type: itemType,
          character: item.character || undefined,
          job: item.job || item.department || (item.isCast ? 'Actor' : 'Crew'),
          department: item.department || undefined,
          year,
          releaseDate,
          posterUrl,
          backdropUrl,
          rating: item.vote_average ? Math.round(item.vote_average * 10) / 10 : undefined,
          voteCount: item.vote_count || 0,
          overview: item.overview || undefined,
        });
      });

    return {
      id: details.id,
      name: details.name,
      biography: details.biography || undefined,
      birthday: details.birthday || undefined,
      deathday: details.deathday || undefined,
      placeOfBirth: details.place_of_birth || undefined,
      profileUrl: details.profile_path ? getTMDBImageUrl(details.profile_path, 'h632') : undefined,
      knownForDepartment: details.known_for_department || undefined,
      imdbId: details.external_ids?.imdb_id || undefined,
      credits: formattedCredits.slice(0, 30), // top 30 notable credits
    };
  } catch (err) {
    console.warn(`TMDB Person lookup failed for "${name}":`, err);
    return null;
  }
}

const GENRE_NAME_TO_TMDB_IDS: Record<MediaType, Record<string, number>> = {
  movie: {
    action: 28,
    adventure: 12,
    animation: 16,
    comedy: 35,
    crime: 80,
    documentary: 99,
    drama: 18,
    family: 10751,
    fantasy: 14,
    history: 36,
    horror: 27,
    music: 10402,
    mystery: 9648,
    romance: 10749,
    'sci-fi': 878,
    'science fiction': 878,
    thriller: 53,
    war: 10752,
    western: 37,
  },
  tv: {
    action: 10759,
    adventure: 10759,
    animation: 16,
    comedy: 35,
    crime: 80,
    documentary: 99,
    drama: 18,
    family: 10751,
    fantasy: 10765,
    kids: 10762,
    mystery: 9648,
    'sci-fi': 10765,
    'science fiction': 10765,
    war: 10768,
    western: 37,
    thriller: 9648,
  },
};

function isSameTitleLoose(a: MediaItem, b: MediaItem): boolean {
  if (a.id === b.id) return true;
  if (a.tmdbId && b.tmdbId && a.tmdbId === b.tmdbId && a.type === b.type) return true;
  if (a.imdbId && b.imdbId && a.imdbId.toLowerCase() === b.imdbId.toLowerCase()) return true;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
  const titleA = norm(a.title);
  const titleB = norm(b.title);
  return Boolean(titleA && titleA === titleB && a.type === b.type && (!a.year || !b.year || Math.abs(a.year - b.year) <= 1));
}

/**
 * Fetches taste-matched similar movies or TV series from TMDB.
 * Resolves TMDB ID via explicit tmdbId, IMDb lookup, or title search when needed,
 * then merges collaborative `/recommendations`, content `/similar`, and genre discovery.
 */
export async function fetchTMDBSimilarTitles(
  item: MediaItem,
  customApiKey?: string,
  limit: number = 16
): Promise<MediaItem[]> {
  let targetType: MediaType = item.type === 'tv' ? 'tv' : 'movie';
  let targetId: number | undefined = item.tmdbId;

  if (!targetId && item.id.startsWith('tmdb-')) {
    const m = item.id.match(/^tmdb-(movie|tv)-(\d+)$/);
    if (m) {
      targetType = m[1] as MediaType;
      targetId = parseInt(m[2], 10);
    }
  }

  if (!targetId && item.imdbId && item.imdbId.startsWith('tt')) {
    const found = await findTMDBByImdbId(item.imdbId, customApiKey);
    if (found) {
      targetId = found.id;
      targetType = found.type;
    }
  }

  if (!targetId && item.title) {
    try {
      const searchResults = await searchTMDB(item.title, targetType, 1, customApiKey);
      const best =
        searchResults.find(r => !item.year || !r.year || Math.abs(r.year - item.year) <= 1) ||
        searchResults[0];
      if (best?.tmdbId) {
        targetId = best.tmdbId;
        targetType = best.type || targetType;
      }
    } catch {
      // ignore search failure
    }
  }

  const genreMap = GENRE_NAME_TO_TMDB_IDS[targetType];
  const genreIds = (item.genres || [])
    .map(g => genreMap[g.trim().toLowerCase()])
    .filter((id): id is number => typeof id === 'number');
  const uniqueGenreIds = Array.from(new Set(genreIds)).slice(0, 3);

  const requests: Array<Promise<any>> = [];
  if (targetId) {
    requests.push(tmdbFetch(`${targetType}/${targetId}/recommendations`, { page: '1' }, customApiKey));
    requests.push(tmdbFetch(`${targetType}/${targetId}/similar`, { page: '1' }, customApiKey));
  }
  if (uniqueGenreIds.length > 0) {
    requests.push(
      tmdbFetch(
        `discover/${targetType}`,
        {
          with_genres: uniqueGenreIds.slice(0, 2).join(','),
          sort_by: 'popularity.desc',
          'vote_count.gte': targetType === 'tv' ? '80' : '150',
          'vote_average.gte': '6.0',
          without_genres: '10763,10767',
          page: '1',
        },
        customApiKey
      )
    );
  }

  if (requests.length === 0) return [];

  const settled = await Promise.allSettled(requests);
  const collected: MediaItem[] = [];

  for (const res of settled) {
    if (res.status !== 'fulfilled' || !Array.isArray(res.value?.results)) continue;
    for (const raw of res.value.results) {
      if (!raw || raw.adult || !raw.poster_path) continue;
      if (raw.media_type === 'person') continue;
      const gIds: number[] = Array.isArray(raw.genre_ids) ? raw.genre_ids : [];
      if (gIds.includes(10763) || gIds.includes(10767)) continue;

      const formatted = formatTMDBMediaItem(raw, targetType);
      if (!formatted.posterUrl) continue;
      if (isSameTitleLoose(formatted, item)) continue;
      if (collected.some(existing => isSameTitleLoose(existing, formatted))) continue;

      collected.push(formatted);
      if (collected.length >= limit) {
        return collected;
      }
    }
  }

  return collected.slice(0, limit);
}
