/**
 * app.js — UI orchestration for Tawin Newsreader.
 */

import { PIPER_VOICES, defaultPiperVoice, piperSupports, piperVoiceFor, piperWav, preferDeviceVoice, releasePiper, setPiperStatusHandler, warmPiper } from './piperVoice.js';
import { SpeechQueue } from './speech-queue/speech-queue.js';
import { createClipCache } from './speech-queue/clip-cache.js';
import { createWorkerSynthesizer } from './speech-queue/worker-synthesizer.js';
import { createHighlighter } from './speech-queue/highlighter.js';
import {
  blobUrlFor,
  clearDownloads,
  deleteDownload,
  downloadEpisode,
  getDownload,
  listDownloads,
  releaseBlobUrl,
} from './podcast-downloads.js';
import {
  STRATEGY_META,
  TOPIC_PRESETS,
  TOPICS,
  dataSources,
  BRIEF_ONLY_DOMAINS,
  LIVE_CACHE_TTL,
  COUNTRY_DESKS,
  COUNTRY_TIMEZONES,
  LIVE_VIDEO_CHANNELS,
  LIVE_TV_CHANNELS,
  RESEARCH_SPECIALTIES,
  RESEARCH_FORMATS,
  getCountryDesk,
  getFeedById,
  REMOTE_DATA_BASE,
  RADIO_STATIONS,
  PODCAST_SHOWS,
  PODCAST_GROUPS,
  AFTER_DARK_GROUP,
  AFTER_DARK_DEFAULT_PASSWORD,
  getPodcastGroup,
  isSmokingArticle,
  isRecentNewsArticle,
  isFreshIslamVideo,
  normalizeDomain,
} from './config.js';
import {
  addCustomFeed,
  addCustomTopic,
  allFeeds,
  deleteDomainRule,
  exportSettings,
  getAllRules,
  getAllTopics,
  getDomainRule,
  getFeed,
  getSettings,
  getTopic,
  getVisibleTopics,
  readLiveCache,
  readPodcastCache,
  removeCustomFeed,
  removeCustomTopic,
  resetDomainRules,
  safeGet,
  safeSet,
  saveLiveCache,
  savePodcastCache,
  saveSettings,
  setDomainRule,
} from './store.js';
import {
  applyRule,
  curateArticles,
  dedupeArticles,
  fetchPodcastShow,
  fetchTopicArticles,
  formatRelativeTime,
  getSnapshotForTopic,
  isWallhopDomain,
  loadPodcastSnapshot,
} from './feedService.js';
import { checkArchive } from './archive.js';
import { deleteDocument, getDocument, importFile, listDocuments, putDocument } from './library.js';

const $ = (selector, root = document) => root.querySelector(selector);
const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];

const els = {
  menuToggleBtn: $('#menuToggleBtn'),
  headerMenu: $('#headerMenuDropdown'),
  refreshBtn: $('#refreshBtn'),
  openQuickUrlBtn: $('#openQuickUrlBtn'),
  hideLockedCheckbox: $('#hideLockedCheckbox'),
  autoRefreshCheckbox: $('#autoRefreshCheckbox'),
  newStoriesBtn: $('#newStoriesBtn'),
  openRulesBtn: $('#openRulesBtn'),
  openCustomizeBtn: $('#openCustomizeBtn'),
  exportSettingsBtn: $('#exportSettingsBtn'),
  installAppBtn: $('#installAppBtn'),

  topicsBar: $('#topicsBar'),
  sportsSubnav: $('#sportsSubnav'),
  healthSubnav: $('#healthSubnav'),
  entertainmentSubnav: $('#entertainmentSubnav'),
  researchSubnav: $('#researchSubnav'),
  researchFormatNav: $('#researchFormatNav'),
  calculatorModal: $('#calculatorModal'),
  locationModal: $('#locationModal'),
  openLocationMenuBtn: $('#openLocationMenuBtn'),
  locationCountrySelect: $('#locationCountrySelect'),
  locationStatus: $('#locationStatus'),
  detectLocationBtn: $('#detectLocationBtn'),
  saveLocationBtn: $('#saveLocationBtn'),
  closeLocationBtn: $('#closeLocationBtn'),
  calculatorSelect: $('#calculatorSelect'),
  calculatorForm: $('#calculatorForm'),
  calculatorFields: $('#calculatorFields'),
  calculatorResult: $('#calculatorResult'),
  closeCalculatorBtn: $('#closeCalculatorBtn'),
  editorialHeading: $('#editorialHeading'),
  feedSortSelect: $('#feedSortSelect'),
  feedSearchInput: $('#feedSearchInput'),
  countrySelectWrapper: $('#countrySelectWrapper'),
  countryDeskSelect: $('#countryDeskSelect'),
  countryLayoutBtn: $('#countryLayoutBtn'),
  researchCalcBtn: $('#researchCalcBtn'),
  shareAppBtn: $('#shareAppBtn'),
  readerShareBtn: $('#readerShareBtn'),
  shareModal: $('#shareModal'),
  closeShareBtn: $('#closeShareBtn'),
  shareContext: $('#shareContext'),
  shareArticleGroup: $('#shareArticleGroup'),
  shareArticleTargets: $('#shareArticleTargets'),
  shareAppTargets: $('#shareAppTargets'),
  shareNativeBtn: $('#shareNativeBtn'),
  shareCopyBtn: $('#shareCopyBtn'),
  researchFreeBtn: $('#researchFreeBtn'),
  marketPanel: $('#marketPanel'),
  videoModal: $('#videoModal'),
  videoFrame: $('#videoFrame'),
  videoCloseBtn: $('#videoCloseBtn'),
  videoKicker: $('#videoKicker'),
  videoTitle: $('#videoTitle'),
  sourceViewBar: $('#sourceViewBar'),
  sourceViewName: $('#sourceViewName'),
  sourceBackBtn: $('#sourceBackBtn'),
  feedStatus: $('#feedStatus'),
  loadingState: $('#loadingState'),
  errorState: $('#errorState'),
  errorMessage: $('#errorMessage'),
  retryFeedBtn: $('#retryFeedBtn'),
  filteredEmptyState: $('#filteredEmptyState'),
  showLockedHeadlinesBtn: $('#showLockedHeadlinesBtn'),
  feedList: $('#feedList'),
  feedUpdateStatus: $('#feedUpdateStatus'),
  feedSourcesDetails: $('#feedSourcesDetails'),
  feedSourcesSummary: $('#feedSourcesSummary'),
  feedSourcesList: $('#feedSourcesList'),
  retrySourcesBtn: $('#retrySourcesBtn'),

  rulesModal: $('#rulesModal'),
  closeRulesBtn: $('#closeRulesBtn'),
  closeRulesDoneBtn: $('#closeRulesDoneBtn'),
  addRuleForm: $('#addRuleForm'),
  inputRuleDomain: $('#inputRuleDomain'),
  selectRuleStrategy: $('#selectRuleStrategy'),
  ruleFormError: $('#ruleFormError'),
  rulesSearch: $('#rulesSearch'),
  rulesCount: $('#rulesCount'),
  rulesList: $('#rulesList'),
  resetRulesBtn: $('#resetRulesBtn'),

  customizeModal: $('#customizeModal'),
  closeCustomizeBtn: $('#closeCustomizeBtn'),
  closeCustomizeDoneBtn: $('#closeCustomizeDoneBtn'),
  exportSettingsModalBtn: $('#exportSettingsModalBtn'),
  topicsSettingsList: $('#topicsSettingsList'),
  tabButtons: $$('.modal-tab-btn'),
  panelTopics: $('#panel-topics'),
  panelNewTopic: $('#panel-new-topic'),
  panelSources: $('#panel-sources'),

  addTopicForm: $('#addTopicForm'),
  selectTopicPreset: $('#selectTopicPreset'),
  inputTopicLabel: $('#inputTopicLabel'),
  inputTopicKeywords: $('#inputTopicKeywords'),
  topicSourceSearch: $('#topicSourceSearch'),
  topicSourceChecklist: $('#topicSourceChecklist'),
  selectVisibleSourcesBtn: $('#selectVisibleSourcesBtn'),
  clearVisibleSourcesBtn: $('#clearVisibleSourcesBtn'),
  newTopicError: $('#newTopicError'),
  newTopicSubmitBtn: $('#newTopicSubmitBtn'),
  newTopicSpinner: $('#newTopicSpinner'),

  addSourceForm: $('#addSourceForm'),
  inputSourceName: $('#inputSourceName'),
  inputSourceUrl: $('#inputSourceUrl'),
  newSourceError: $('#newSourceError'),
  sourceSearch: $('#sourceSearch'),
  sourcesCount: $('#sourcesCount'),
  sourceLibraryStatus: $('#sourceLibraryStatus'),
  sourcesCatalog: $('#sourcesCatalog'),

  switcherModal: $('#switcherModal'),
  closeSwitcherBtn: $('#closeSwitcherBtn'),
  closeSwitcherDoneBtn: $('#closeSwitcherDoneBtn'),
  switcherFavicon: $('#switcherFavicon'),
  switcherDomain: $('#switcherDomain'),
  strategyOptionsList: $('#strategyOptionsList'),
  switcherSavedNote: $('#switcherSavedNote'),

  quickUrlModal: $('#quickUrlModal'),
  closeQuickUrlBtn: $('#closeQuickUrlBtn'),
  closeQuickUrlDoneBtn: $('#closeQuickUrlDoneBtn'),
  quickUrlForm: $('#quickUrlForm'),
  inputQuickUrl: $('#inputQuickUrl'),
  quickUrlPasteBtn: $('#quickUrlPasteBtn'),
  quickUrlClearBtn: $('#quickUrlClearBtn'),
  quickUrlStrategySelect: $('#quickUrlStrategySelect'),
  quickUrlHint: $('#quickUrlHint'),
  quickUrlBanner: $('#quickUrlBanner'),
  quickUrlFavicon: $('#quickUrlFavicon'),
  quickUrlDomainName: $('#quickUrlDomainName'),
  quickUrlBadge: $('#quickUrlBadge'),
  quickUrlRuleSource: $('#quickUrlRuleSource'),
  quickUrlRemember: $('#quickUrlRemember'),
  quickUrlRememberDomain: $('#quickUrlRememberDomain'),
  quickUrlError: $('#quickUrlError'),
  quickUrlOpenBtn: $('#quickUrlOpenBtn'),

  toast: $('#appToast'),
  toastMessage: $('#toastMessage'),
  toastActionLink: $('#toastActionLink'),

  editorialActions: $('#editorialActions'),
  readerView: $('#readerView'),
  readerBackBtn: $('#readerBackBtn'),
  readerCloseBtn: $('#readerCloseBtn'),
  readerListenBtn: $('#readerListenBtn'),
  readerChapterNav: $('#readerChapterNav'),
  readerChapterSelect: $('#readerChapterSelect'),
  readerPrevChapter: $('#readerPrevChapter'),
  readerNextChapter: $('#readerNextChapter'),
  readerTypeBtn: $('#readerTypeBtn'),
  readerTypePanel: $('#readerTypePanel'),
  readerFontSize: $('#readerFontSize'),
  readerLineHeight: $('#readerLineHeight'),
  readerWidth: $('#readerWidth'),
  readerWordSpacing: $('#readerWordSpacing'),
  readerDyslexic: $('#readerDyslexic'),
  readerSaveBtn: $('#readerSaveBtn'),
  readerCopyBtn: $('#readerCopyBtn'),
  readerTypeResetBtn: $('#readerTypeResetBtn'),
  listenBar: $('#listenBar'),
  listenBarKicker: $('#listenBarKicker'),
  listenBarTitle: $('#listenBarTitle'),
  listenProgress: $('#listenProgress'),
  listenProgressBar: $('#listenProgressBar'),
  listenProgressText: $('#listenProgressText'),
  listenPrevBtn: $('#listenPrevBtn'),
  listenPlayBtn: $('#listenPlayBtn'),
  listenNextBtn: $('#listenNextBtn'),
  listenStopBtn: $('#listenStopBtn'),
  listenAutoNext: $('#listenAutoNext'),
  listenVoiceSelect: $('#listenVoiceSelect'),
  listenRateSelect: $('#listenRateSelect'),
  listenRateValue: $('#listenRateValue'),
  globalSearchBtn: $('#globalSearchBtn'),
  globalSearchModal: $('#globalSearchModal'),
  globalSearchInput: $('#globalSearchInput'),
  globalSearchResults: $('#globalSearchResults'),
  addShowsModal: $('#addShowsModal'),
  addShowsInput: $('#addShowsInput'),
  addShowsResults: $('#addShowsResults'),
  addShowsLinkForm: $('#addShowsLinkForm'),
  addShowsLinkInput: $('#addShowsLinkInput'),
  addShowsLinkBtn: $('#addShowsLinkBtn'),
  addShowsLinkStatus: $('#addShowsLinkStatus'),
  voicePreviewAudio: $('#voicePreviewAudio'),
  sourceHealthModal: $('#sourceHealthModal'),
  sourceHealthSummary: $('#sourceHealthSummary'),
  sourceHealthFeedList: $('#sourceHealthFeedList'),
  sourceHealthRadioSummary: $('#sourceHealthRadioSummary'),
  sourceHealthRadioList: $('#sourceHealthRadioList'),
  syncModal: $('#syncModal'),
  syncCodeDisplay: $('#syncCodeDisplay'),
  syncCodeInput: $('#syncCodeInput'),
  syncStatus: $('#syncStatus'),
  listenStoriesBtn: $('#listenStoriesBtn'),
  readerToolbarSource: $('#readerToolbarSource'),
  readerToolbarState: $('#readerToolbarState'),
  readerProgressBar: $('#readerProgressBar'),
  readerScroll: $('#readerScroll'),
  readerKicker: $('#readerKicker'),
  readerTitle: $('#readerTitle'),
  readerMeta: $('#readerMeta'),
  readerNotice: $('#readerNotice'),
  readerStatus: $('#readerStatus'),
  readerBody: $('#readerBody'),
  readerFallback: $('#readerFallback'),
  readerFallbackText: $('#readerFallbackText'),
  readerArchiveBtn: $('#readerArchiveBtn'),
  readerOaBtn: $('#readerOaBtn'),
  oaModal: $('#oaModal'),
  oaFrame: $('#oaFrame'),
  oaTitle: $('#oaTitle'),
  closeOaBtn: $('#closeOaBtn'),
  readerRetryBtn: $('#readerRetryBtn'),
  audioDock: $('#audioDock'),
  audioPlayer: $('#audioPlayer'),
  piperAudio: $('#piperAudio'),
  dockPlayBtn: $('#dockPlayBtn'),
  dockKicker: $('#dockKicker'),
  dockTitle: $('#dockTitle'),
  dockTrack: $('#dockTrack'),
  dockLive: $('#dockLive'),
  dockStatus: $('#dockStatus'),
  dockProgress: $('#dockProgress'),
  dockSeek: $('#dockSeek'),
  dockCurrentTime: $('#dockCurrentTime'),
  dockDuration: $('#dockDuration'),
  dockPrevBtn: $('#dockPrevBtn'),
  dockNextBtn: $('#dockNextBtn'),
  dockBackBtn: $('#dockBackBtn'),
  dockForwardBtn: $('#dockForwardBtn'),
  dockRate: $('#dockRate'),
  dockRateBtn: $('#dockRateBtn'),
  dockSleepBtn: $('#dockSleepBtn'),
  dockVolume: $('#dockVolume'),
  dockCloseBtn: $('#dockCloseBtn'),
  dockBookmarkBtn: $('#dockBookmarkBtn'),
  dockDriveBtn: $('#dockDriveBtn'),
  driveOverlay: $('#driveOverlay'),
  driveCloseBtn: $('#driveCloseBtn'),
  drivePlayBtn: $('#drivePlayBtn'),
  drivePrevBtn: $('#drivePrevBtn'),
  driveNextBtn: $('#driveNextBtn'),
  driveBackBtn: $('#driveBackBtn'),
  driveFwdBtn: $('#driveFwdBtn'),
  driveRateBtn: $('#driveRateBtn'),
  driveTitle: $('#driveTitle'),
  driveSub: $('#driveSub'),
  driveTrack: $('#driveTrack'),
  driveKicker: $('#driveKicker'),
  driveChips: $('#driveChips'),
  driveStationList: $('#driveStationList'),
  driveArtwork: $('#driveArtwork'),
  driveStatus: $('#driveStatus'),
};

const state = {
  topicId: '',
  feedSearch: '',
  articles: [],
  results: [],
  sort: 'curated',
  hideLocked: false,
  loading: false,
  fromSnapshot: false,
  liveFailed: false,
  lastUpdated: '',
  emptyReason: '',
  fetchToken: 0,
  archiveRunning: false,
  switcherDomain: '',
  swiperRule: null,
  quickUrlTouched: false,
  installPrompt: null,
  newTopicSelection: new Set(),
  newTopicSearch: '',
  sourceSearch: '',
  lastFocus: null,
  countryCode: '',
  countryLayout: 'list',
  marketWidgetKey: '',
  researchSpecialty: 'all',
  researchFormat: 'all',
  researchFreeOnly: true,
  liveTvChannelId: '',
  liveTvData: {},
  liveTvLoading: false,
  liveTvError: false,
  liveTvShowLatest: false,
  suppressClickUntil: 0,
  calculatorId: 'bmi',
  marketMoversLoaded: false,
  marketStatusTimer: null,
  videoOpen: false,
  toastTimer: null,
  toastHideTimer: null,
  listenMode: '',
  radioQuery: '',
  radioRegion: '',
  libraryQuery: '',
  libraryCollection: 'all',
  readerChapters: [],
  readerChapterIndex: 0,
  readerLibraryDoc: null,
  podcastEpisodes: [],
  podcastEpisodeMap: {},
  podcastUpdatedMap: {},
  podcastShowId: '',
  podcastFilter: 'all',
  podcastQuery: '',
  podcastFollowed: new Set(),
  downloads: new Map(),
  downloadProgress: new Map(),
  downloadControllers: new Map(),
  addShowsQuery: '',
  addShowsResults: [],
  addShowsLoading: false,
  addShowsError: false,
  addShowsAdded: 0,
  addShowsRemoved: 0,
  addShowsSourceErrors: {},
  addShowsLinkBusy: false,
  podcastDirectoryResults: [],
  podcastDirectoryLoading: false,
  podcastDirectoryQuery: '',
  podcastUpdatedAt: '',
  podcastSavedAt: 0,
  podcastAutoNext: true,
  externalEpisodeStatus: {},
  youtubeRecentVideos: {},
  youtubeRecentStatus: {},
  podcastSwitchUntil: 0,
  pendingPodcastSeek: 0,
  audiobooks: [],
  lessons: [],
  lessonsLoading: false,
  lessonsError: '',
  lessonsVersion: '',
  lessonCollections: [],
  lessonCollection: '',
  lessonTopics: [],
  lessonTopic: '',
  magazineArticles: [],
  playbackRate: 1,
  sisterVideos: {},
  paladinCharacters: [],
  lessonSort: 'newest',
  lessonQuery: '',
  audiobookBookId: '',
  audiobookLoading: false,
  audiobookError: '',
  audiobookPlaying: null,
  audiobookMarks: [],
  podcastLoading: false,
  podcastError: '',
  podcastRequest: 0,
  snapshotVersion: '',
  sourceView: null,
  sourceReturnTopic: '',
  player: { type: '', id: '', playing: false, title: '', kicker: '' },
  pendingArticles: null,
  pendingNewCount: 0,
  pendingFetchedAt: '',
  polling: false,
  autoRefreshTimer: null,
  lastAutoPoll: 0,
  lastChecked: 0,
  readerOpen: false,
  readerSpeaking: false,
  readerSpeechText: '',
  readerSpeechQueue: [],
  readerSpeechIndex: 0,
  readerSpeechLang: 'en-US',
  readerSpeechMode: '',
  readerSpeechVoice: '',
  readerSpeechToken: 0,
  readerSpeechCache: new Map(),
  readerReady: false,
  readerHasFullText: false,
  readerSpeechFullText: false,
  readerReadyWaiters: [],
  listeningActive: false,
  listeningPaused: false,
  listeningAutoNext: true,
  listeningArticleId: '',
  pendingListenResume: null,
  speechQueue: null,
  speechTts: null,
  speechServerVoice: '',
  speechFallbackTried: false,
  listeningToken: 0,
  listeningStartAttempts: 0,
  listeningRetryTimer: null,
  listenPreludeActive: false,
  listenReadyPending: false,
  listenPreludeToken: 0,
  listenPreludeStarted: false,
  audioFallbackTried: false,
  piperContext: null,
  piperSource: null,
  piperBuffer: null,
  piperOffset: 0,
  piperStartedAt: 0,
  piperChunkPending: '',
  piperPendingUrl: '',
  piperVoiceId: 'browser',
  piperRate: 1,
  playlistStationId: '',
  skipWarm: false,
  updatePending: false,
  updateRetryTimer: null,
  bootedAt: Date.now(),
  listenProgressTimer: null,
  listenProgressTotal: 0,
  listenProgressBase: 0,
  listenProgressChars: 0,
  listenProgressStart: 0,
  listenProgressLoading: false,
  listenProgressPauseAt: 0,
  fishingSpotId: 'melbourne',
  fishingData: null,
  fishingError: '',
  fishingLoading: false,
  fishingFetchedAt: 0,
  readerToken: 0,
  readerArticle: null,
  readerStack: [],
  publisherUrls: {},
  publisherUrlsPromise: null,
};

/* ------------------------------------------------------------------ */
/* Utilities                                                           */
/* ------------------------------------------------------------------ */

const BASIC_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  hellip: '…', mdash: '—', ndash: '–',
  lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
};

function decodeBasicEntities(value) {
  let text = String(value ?? '');
  // Two passes handle both normal and double-encoded feed content.
  for (let pass = 0; pass < 2; pass += 1) {
    const before = text;
    text = text
      .replace(/&#x([0-9a-f]+);/gi, (_, code) => {
        try { return String.fromCodePoint(parseInt(code, 16)); } catch { return _; }
      })
      .replace(/&#(\d+);/g, (_, code) => {
        try { return String.fromCodePoint(Number(code)); } catch { return _; }
      })
      .replace(/&([a-z]+);/gi, (match, name) => BASIC_ENTITIES[name.toLowerCase()] ?? match);
    if (text === before) break;
  }
  return text;
}

function esc(value) {
  return decodeBasicEntities(value).replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[character]));
}

function cleanSummary(value) {
  const text = decodeBasicEntities(String(value || '')).trim();
  return /^(null|undefined|none)$/i.test(text) ? '' : text;
}

function initialFor(text) {
  const match = String(text || '').match(/[a-z0-9]/i);
  return match ? match[0].toUpperCase() : 'N';
}

function hueFor(text) {
  let hash = 0;
  for (const char of String(text || '')) hash = (hash * 31 + char.charCodeAt(0)) % 360;
  return hash;
}

function faviconMarkup(article) {
  const domain = String(article.domain || '').trim();
  const img = domain
    ? `<img class="favicon-img" src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=64" alt="" loading="lazy">`
    : '';
  return `<span class="favicon-fallback" style="--fav-hue:${hueFor(article.domain)}" aria-hidden="true">${img}${esc(initialFor(article.source))}</span>`;
}

/* Outlet logos: drop the <img> when the favicon fails to load or Google
 * only has a 16px placeholder, revealing the letter tile underneath. */
let faviconFallbackWired = false;
function wireFaviconFallback() {
  if (faviconFallbackWired) return;
  faviconFallbackWired = true;
  document.addEventListener('error', (event) => {
    if (event.target?.classList?.contains('favicon-img')) event.target.remove();
  }, true);
  document.addEventListener('load', (event) => {
    const img = event.target;
    if (img?.classList?.contains('favicon-img') && img.naturalWidth < 32) img.remove();
  }, true);
}

function badgeClass(article) {
  if (article.briefOnly) return 'badge-brief';
  if (article.status === 'locked') return 'badge-locked';
  if (article.status === 'checking') return 'badge-checking';
  if (article.status === 'bypassed') return 'badge-bypassed';
  return 'badge-free';
}

function badgeLabel(article) {
  return article.badge || 'Free';
}

function badgeMarkup(article, onDark = false) {
  if (article.video) return '';
  const classes = ['badge', badgeClass(article)];
  if (onDark) classes.push('badge-hero');
  classes.push('badge-action');
  return `<button type="button" class="${classes.join(' ')}" data-badge-for="${esc(article.id)}" data-domain="${esc(article.domain)}" title="Change how ${esc(article.domain)} opens" aria-label="Reading rule: ${esc(badgeLabel(article))}. Change rule for ${esc(article.domain)}.">${esc(badgeLabel(article))}<svg class="badge-caret" viewBox="0 0 10 6" width="8" height="5" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg></button>`;
}

function youtubeId(value) {
  try {
    const parsed = new URL(value);
    if (parsed.hostname === 'youtu.be') return parsed.pathname.replace(/^\//, '').split('/')[0];
    if (parsed.hostname.endsWith('youtube.com')) {
      return parsed.searchParams.get('v')
        || parsed.pathname.match(/\/(?:embed|shorts|live)\/([^/?#]+)/)?.[1]
        || '';
    }
  } catch { /* ignore */ }
  return '';
}

function isVideoArticle(article) {
  return Boolean(article?.video || youtubeId(article?.url || ''));
}

function openOa(url, title = 'Free full text') {
  if (!els.oaModal || !els.oaFrame || !url) return;
  els.oaFrame.src = url;
  if (els.oaTitle) els.oaTitle.textContent = title || 'Free full text';
  openModal(els.oaModal);
}

function openVideo(article) {
  if (!els.videoModal || !els.videoFrame) {
    openArticle(article);
    return;
  }
  const id = article.videoId || youtubeId(article.url || '');
  const liveChannel = article.channelId || '';
  const playlistId = article.playlistId || '';
  if (!id && !liveChannel && !playlistId) {
    openArticle(article);
    return;
  }
  const src = playlistId
    ? `https://www.youtube-nocookie.com/embed/videoseries?list=${encodeURIComponent(playlistId)}&autoplay=1&rel=0&playsinline=1`
    : liveChannel
      ? `https://www.youtube-nocookie.com/embed/live_stream?channel=${encodeURIComponent(liveChannel)}&autoplay=1`
      : `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&playsinline=1`;
  els.videoFrame.src = src;
  els.videoKicker.textContent = article.source || 'Video';
  els.videoTitle.textContent = article.title || '';
  els.videoModal.hidden = false;
  document.body.classList.add('video-open');
  state.videoOpen = true;
  els.videoCloseBtn?.focus();
}

function openLiveVideo(channel) {
  if (!channel) return;
  openVideo({
    title: `${channel.name} · Live`,
    source: channel.region,
    channelId: channel.channelId,
    video: true,
  });
}

function closeVideo() {
  if (!els.videoModal || els.videoModal.hidden) {
    state.playlistStationId = '';
    return;
  }
  els.videoModal.hidden = true;
  if (els.videoFrame) els.videoFrame.src = 'about:blank';
  document.body.classList.remove('video-open');
  state.videoOpen = false;
  state.playlistStationId = '';
  updatePlayingCards();
}

function liveVideoMarkup() {
  if (!LIVE_VIDEO_CHANNELS.length) return '';
  const cards = LIVE_VIDEO_CHANNELS.map((channel) => `<button type="button" class="live-video-card" data-live-channel="${esc(channel.id)}">
    <span class="live-video-dot" aria-hidden="true"></span>
    <span class="live-video-name">${esc(channel.name)}</span>
    <span class="live-video-region">${esc(channel.region)}</span>
  </button>`).join('');
  return `<section class="live-video-section" aria-label="Live news channels">
    <div class="live-video-heading"><span class="live-video-dot" aria-hidden="true"></span> Live now</div>
    <div class="live-video-grid">${cards}</div>
  </section>`;
}

const SPORT_DOMAINS = [
  'espn.com', 'espn.co.uk', 'cbssports.com', 'skysports.com', 'sportingnews.com',
  'yardbarker.com', 'si.com', 'theathletic.com', 'foxsports.com', 'nbcsports.com',
  'bleacherreport.com', 'espncricinfo.com', 'autosport.com', 'boxingscene.com',
  'sherdog.com', 'mmafighting.com', 'boxingnews.com', 'talksport.com', 'sports.yahoo.com',
];
const SPORT_PATH = /(^|\/)(sport|sports|football|soccer|cricket|rugby|boxing|mma|ufc|tennis|golf|formula-1|f1|nba|nfl|mlb|nhl|olympics|world-cup|premier-league|champions-league|afl|nrl|racing)(\/|$)/i;
const SPORT_TITLE = /\b(football|soccer|cricket|rugby league|rugby union|NRL|AFL|boxing|MMA|UFC|tennis|golf|NBA|NFL|MLB|NHL|Formula One|Formula 1|F1|Grand Prix|World Cup|Premier League|Champions League|Ashes|wicket|heavyweight|bantamweight|featherweight|welterweight|lightweight|middleweight|title fight|Grand Slam|Wimbledon|Ryder Cup|Super Bowl|Stanley Cup|World Series|playoffs|Olympics|Commonwealth Games)\b/i;
const ENTERTAINMENT_DOMAINS = [
  'variety.com', 'hollywoodreporter.com', 'billboard.com', 'rollingstone.com',
  'refinery29.com', 'tmz.com', 'deadline.com', 'ew.com', 'people.com',
  'usmagazine.com', 'eonline.com', 'vogue.com', 'vanityfair.com', 'rollingstone.com',
];
const ENTERTAINMENT_PATH = /(^|\/)(entertainment|celebrity|celebrities|music|film|films|movies|movie|tv|television|culture|arts|awards)(\/|$)/i;

function isSportArticle(article) {
  const domain = normalizeDomain(article.domain || article.url);
  if (SPORT_DOMAINS.some((item) => domain === item || domain.endsWith(`.${item}`))) return true;
  try {
    if (SPORT_PATH.test(new URL(article.url).pathname)) return true;
  } catch { /* ignore */ }
  return SPORT_TITLE.test(article.title || '');
}

function isEntertainmentArticle(article) {
  const domain = normalizeDomain(article.domain || article.url);
  if (ENTERTAINMENT_DOMAINS.some((item) => domain === item || domain.endsWith(`.${item}`))) return true;
  try {
    return ENTERTAINMENT_PATH.test(new URL(article.url).pathname);
  } catch {
    return false;
  }
}

function isVideoNewsUrl(article) {
  try {
    return /\/(video|videos)\//i.test(new URL(article.url).pathname);
  } catch {
    return false;
  }
}

function filterTopicCategories(articles, topic) {
  const withoutVideoPages = topic?.video ? articles : articles.filter((article) => !isVideoNewsUrl(article));
  if (state.sourceView || topic?.sports || topic?.celebrity || topic?.food || topic?.id === 'sports' || topic?.id === 'entertainment' || topic?.id === 'research' || topic?.magazine) return withoutVideoPages;
  return withoutVideoPages.filter((article) => !isSportArticle(article) && !isEntertainmentArticle(article));
}

function cleanSourceLabel(value) {
  const name = String(value || '').trim();
  if (/^ABC News\s*&\s*Headlines/i.test(name)) return 'ABC News Australia';
  if (/^Yahoo News\b/i.test(name)) return 'Yahoo News';
  if (/^Centers for Disease Control/i.test(name)) return 'CDC';
  if (/^National Institutes of Health/i.test(name)) return 'NIH';
  if (/^World Health Organization/i.test(name)) return 'WHO';
  if (/^Food and Drug Administration/i.test(name)) return 'FDA';
  if (/^National Health Service/i.test(name)) return 'NHS';
  return name;
}

function sourceGroupMarkup(article) {
  const time = formatRelativeTime(article.pubDate);
  const label = cleanSourceLabel(article.source);
  const source = article.feedId
    ? `<button type="button" class="news-card-source source-link" data-source-feed="${esc(article.feedId)}" title="More from ${esc(label)}">${esc(label)}</button>`
    : `<span class="news-card-source">${esc(label)}</span>`;
  return `<div class="source-group">${faviconMarkup(article)}${source}${time ? `<span class="news-card-time" data-pubdate="${esc(article.pubDate)}">${esc(time)}</span>` : ''}</div>`;
}

function mediaMarkup(article, eager = false) {
  const label = cleanSourceLabel(article.source) || 'News';
  return `<div class="media">
    <span class="media-fallback"><span class="media-fallback-label">${esc(label)}</span><span class="media-fallback-letter">${esc(initialFor(article.source))}</span></span>
    <img src="${esc(article.imageUrl)}" alt="" loading="${eager ? 'eager' : 'lazy'}" decoding="async">
  </div>`;
}

function titleMarkup(article, className) {
  if (article.status === 'locked') {
    return `<span class="${className}">${esc(article.title)}</span>`;
  }
  return `<a class="${className}" href="${esc(article.targetUrl || article.url)}" rel="noopener noreferrer">${esc(article.title)}</a>`;
}

function lockedHint(article) {
  if (article.status === 'locked') return '<span class="locked-hint">No archive copy available</span>';
  if (article.status === 'checking') return '<span class="locked-hint">Checking archive…</span>';
  return '';
}

function cardMarkup(article, variant) {
  const hasPhoto = Boolean(article.imageUrl);
  const classes = ['news-card', `flip-${variant}`];
  if (!hasPhoto) classes.push('no-photo');
  if (article.video) classes.push('is-video');
  if (article.status === 'locked') classes.push('is-locked');
  const onDark = (variant === 'hero' || variant === 'banner') && hasPhoto;
  const articleAttr = `data-card-id="${esc(article.id)}" data-article-url="${esc(article.url)}"`;

  if (variant === 'hero' || variant === 'banner') {
    const articleSummary = cleanSummary(article.summary);
    const summary = variant === 'hero' && articleSummary
      ? `<p class="news-card-summary">${esc(articleSummary)}</p>` : '';
    return `<article class="${classes.join(' ')}" ${articleAttr}>
      ${hasPhoto ? mediaMarkup(article, true) : ''}
      ${hasPhoto ? '<div class="overlay"></div>' : ''}
      <div class="flip-${variant}-content">
        <span class="flip-tag">${esc(state.currentLabel || 'Top Stories')}</span>
        ${titleMarkup(article, `flip-${variant}-title`)}
        ${summary}
        <div class="flip-${variant}-meta">
          ${sourceGroupMarkup(article)}
          ${lockedHint(article)}
          ${badgeMarkup(article, onDark)}
        </div>
      </div>
    </article>`;
  }

  if (variant === 'tile') {
    return `<article class="${classes.join(' ')}" ${articleAttr}>
      ${hasPhoto ? mediaMarkup(article) : ''}
      <div class="flip-tile-body">
        ${titleMarkup(article, 'flip-tile-title')}
        <div class="flip-tile-meta">
          ${sourceGroupMarkup(article)}
          ${badgeMarkup(article)}
        </div>
      </div>
    </article>`;
  }

  return `<article class="${classes.join(' ')}" ${articleAttr}>
    <div class="flip-row-body">
      ${titleMarkup(article, 'flip-row-title')}
      <div class="flip-row-meta">
        ${sourceGroupMarkup(article)}
        ${lockedHint(article)}
        ${badgeMarkup(article)}
      </div>
    </div>
    ${hasPhoto ? mediaMarkup(article) : ''}
  </article>`;
}

function buildLayout(articles) {
  if (!articles.length) return '';
  const ordered = [...articles];
  // Strict recency order: the lead story is always the newest story.
  const [hero] = ordered.splice(0, 1);
  const grid = ordered.splice(0, 2);
  const rows = ordered.splice(0, 4);
  const banner = ordered.shift();
  const remaining = ordered;

  let html = cardMarkup(hero, 'hero');
  if (grid.length) {
    html += `<div class="flip-grid">${grid.map((article) => cardMarkup(article, 'tile')).join('')}</div>`;
  }
  if (rows.length) {
    html += `<div class="flip-rows-container">${rows.map((article) => cardMarkup(article, 'row')).join('')}</div>`;
  }
  if (banner) html += cardMarkup(banner, 'banner');
  if (remaining.length) {
    html += `<div class="flip-rows-container">${remaining.map((article) => cardMarkup(article, 'row')).join('')}</div>`;
  }
  return html;
}

/* ------------------------------------------------------------------ */
/* Toast                                                               */
/* ------------------------------------------------------------------ */

function hideToast() {
  els.toast.classList.remove('visible');
  clearTimeout(state.toastHideTimer);
  state.toastHideTimer = setTimeout(() => {
    els.toast.hidden = true;
    els.toastActionLink.hidden = true;
    els.toastActionLink.removeAttribute('href');
  }, 220);
}

function showToast(message, { href = '', duration = 4200, label = 'Open article ↗' } = {}) {
  clearTimeout(state.toastTimer);
  clearTimeout(state.toastHideTimer);
  els.toastMessage.textContent = message;
  if (href) {
    els.toastActionLink.href = href;
    els.toastActionLink.textContent = label;
    els.toastActionLink.hidden = false;
  } else {
    els.toastActionLink.hidden = true;
    els.toastActionLink.removeAttribute('href');
  }
  els.toast.hidden = false;
  requestAnimationFrame(() => els.toast.classList.add('visible'));
  state.toastTimer = setTimeout(hideToast, duration);
}

/* ------------------------------------------------------------------ */
/* In-app reader                                                       */
/* ------------------------------------------------------------------ */

const READER_MARKERS = [
  'subscribe to continue reading',
  'subscribe to read',
  'subscribe to unlock',
  'unlock this article',
  'try unlimited access',
  'complete digital access',
  'to continue reading this article',
  'already a subscriber',
  'sign in to read',
  'log in to continue',
  'create a free account to continue',
  'you have reached your limit',
  'access denied',
  'just a moment',
  'are you a robot',
  'security systems have detected',
  'unusual activity on this connection',
  'enable javascript and cookies',
  '403 forbidden',
];

function googleNewsId(url) {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== 'news.google.com') return '';
    return parsed.pathname.match(/^\/(?:rss\/)?(?:articles|read)\/([^/]+)/)?.[1] || '';
  } catch {
    return '';
  }
}

function loadPublisherUrls() {
  if (!state.publisherUrlsPromise) {
    state.publisherUrlsPromise = fetch('./data/publisher-url-cache.json', { cache: 'no-cache' })
      .then((response) => (response.ok ? response.json() : {}))
      .then((data) => {
        state.publisherUrls = data && typeof data === 'object' ? data : {};
        return state.publisherUrls;
      })
      .catch(() => ({}));
  }
  return state.publisherUrlsPromise;
}

function resolveReaderArticle(article) {
  let url = article.url || '';
  let domain = article.domain || '';
  if (googleNewsId(url)) {
    const cached = state.publisherUrls[googleNewsId(url)];
    if (cached?.url) {
      url = cached.url;
      try { domain = new URL(url).hostname.replace(/^www\./, ''); } catch { /* keep */ }
    }
  }
  return { ...article, url, domain };
}

async function fetchReaderText(url, timeoutMs = 8000) {
  // The public CORS proxies (allorigins, codetabs) are dead, so pages travel
  // through our Worker's /article route (CORS + browser-cached five minutes)
  // with a direct fetch behind it for CORS-enabled targets.
  const proxies = [
    {
      build: (target) => `${REMOTE_DATA_BASE}/article?url=${encodeURIComponent(target)}`,
      read: (response) => response.text(),
      timeoutMs: 8000,
    },
    {
      build: (target) => target,
      read: (response) => response.text(),
      timeoutMs: 5000,
    },
  ];

  for (const proxy of proxies) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.min(proxy.timeoutMs || timeoutMs, timeoutMs));
    try {
      const response = await fetch(proxy.build(url), {
        signal: controller.signal,
        headers: { Accept: '*/*' },
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const text = await proxy.read(response);
      if (text && text.length > 40) return text;
    } catch {
      // Try the next proxy.
    } finally {
      clearTimeout(timer);
    }
  }
  return '';
}

const feedFullTextCache = new Map();
const FEED_FULLTEXT_IDS = new Set(['hmetro', 'berita-harian']);
const FEED_FULLTEXT_HOSTS = new Map([
  ['bharian.com.my', 'berita-harian'],
  ['hmetro.com.my', 'hmetro'],
]);

function feedFullTextFeed(article) {
  if (!article) return null;
  const direct = getFeedById(article.feedId);
  if (direct && FEED_FULLTEXT_IDS.has(direct.id)) return direct;
  let host = '';
  try {
    host = new URL(article.url || '').hostname.replace(/^www\./i, '').toLowerCase();
  } catch { /* fall through to the configured domain */ }
  host = host || String(article.domain || '').replace(/^www\./i, '').toLowerCase();
  const id = FEED_FULLTEXT_HOSTS.get(host);
  return id ? getFeedById(id) : null;
}

function decodeHtmlEntities(value) {
  const textarea = document.createElement('textarea');
  textarea.innerHTML = String(value || '');
  return textarea.value;
}

function feedUrlKey(value) {
  try {
    const parsed = new URL(value);
    return `${parsed.hostname.replace(/^www\./i, '')}${parsed.pathname}`.replace(/\/+$/, '').toLowerCase();
  } catch {
    return String(value || '').trim().toLowerCase();
  }
}

async function fetchWorkerArticle(url, timeoutMs = 15000) {
  try {
    const response = await fetch(`${REMOTE_DATA_BASE}/article?url=${encodeURIComponent(url)}`, {
      signal: AbortSignal.timeout(timeoutMs),
      cache: 'no-store',
    });
    if (!response.ok) return '';
    const html = await response.text();
    return html && html.length > 200 ? html : '';
  } catch {
    return '';
  }
}

async function fetchFeedXml(url) {
  try {
    const response = await fetch(`${REMOTE_DATA_BASE}/feed?url=${encodeURIComponent(url)}`, {
      signal: AbortSignal.timeout(12000),
    });
    if (response.ok) {
      const text = await response.text();
      if (/<item\b/i.test(text)) return text;
    }
  } catch { /* try the service worker next */ }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const response = await fetch('./reader-feed', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
      body: new URLSearchParams({ url }).toString(),
      signal: controller.signal,
    });
    if (response.ok) {
      const text = await response.text();
      if (/<item\b/i.test(text)) return text;
    }
  } catch { /* fall back to the public proxies */ } finally {
    clearTimeout(timer);
  }
  return fetchReaderText(url, 9000);
}

async function feedArticleExtraction(article) {
  const feed = feedFullTextFeed(article);
  if (!feed?.url) return null;
  let xml = feedFullTextCache.get(feed.id);
  if (!xml) {
    xml = await fetchFeedXml(feed.url);
    if (!xml || !/<item\b/i.test(xml)) return null;
    feedFullTextCache.set(feed.id, xml);
  }
  const blocks = [...xml.matchAll(/<item\b[\s\S]*?<\/item>/gi)].map((match) => match[0]);
  const wanted = feedUrlKey(article.url);
  const block = blocks.find((item) => {
    const link = (item.match(/<link[^>]*>([\s\S]*?)<\/link>/i) || [])[1]
      || (item.match(/<guid[^>]*>([\s\S]*?)<\/guid>/i) || [])[1]
      || '';
    return feedUrlKey(decodeHtmlEntities(link)) === wanted;
  });
  if (!block) return null;
  const raw = (block.match(/<content:encoded[^>]*>([\s\S]*?)<\/content:encoded>/i) || [])[1] || '';
  if (!raw) return null;
  const html = decodeHtmlEntities(raw.replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, ''));
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const paragraphs = [...doc.querySelectorAll('p')]
    .map((node) => node.textContent.replace(/\s+/g, ' ').trim())
    .filter((text) => text.length > 40 && !/^©/.test(text));
  let textContent = paragraphs.join('\n\n');
  if (textContent.length < 400) textContent = (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
  if (textContent.length < 400) return null;
  const title = decodeHtmlEntities((block.match(/<title[^>]*>([\s\S]*?)<\/title>/i) || [])[1] || '').replace(/^\s*<!\[CDATA\[/, '').replace(/\]\]>\s*$/, '').trim();
  return {
    title: title || article.title,
    byline: '',
    siteName: article.source || readerHost(article.url),
    publishedTime: article.pubDate || '',
    image: article.imageUrl || '',
    content: textToParagraphs(textContent),
    textContent,
    textLength: textContent.length,
    kind: 'feed',
    url: article.url,
  };
}

function embeddedArticleText(html) {
  const decoded = String(html || '')
    .replace(/&quot;|&#34;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&')
    .replace(/\\u003c/gi, '<')
    .replace(/\\u003e/gi, '>')
    .replace(/\\u00a9/gi, '©')
    .replace(/\\\//g, '/')
    .replace(/\\"/g, '"');
  const start = decoded.search(/"body_with_inline"\s*:\s*"|itemprop="articleBody"/i);
  if (start < 0) return '';
  let segment = decoded.slice(start, start + 60000);
  const end = segment.search(/©\s*New Straits Times Press|<\/div>\s*"/i);
  if (end > 0) segment = segment.slice(0, end);
  const paragraphs = [...segment.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)]
    .map((match) => match[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim())
    .filter((text) => text.length > 40 && !/^©/.test(text));
  const text = paragraphs.join('\n\n');
  return text.length > 700 ? text : '';
}

function readerMetaContent(doc, names) {
  for (const name of names) {
    const node = doc.querySelector(`meta[property="${name}"], meta[name="${name}"]`);
    const value = node?.getAttribute('content');
    if (value) return value.trim();
  }
  return '';
}

function readJsonLd(doc) {
  const output = { body: '', title: '', byline: '', description: '', date: '', site: '' };
  const scripts = [...doc.querySelectorAll('script[type="application/ld+json"]')];

  function walk(node) {
    if (!node) return;
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (typeof node !== 'object') return;
    if (typeof node.articleBody === 'string' && node.articleBody.length > output.body.length) output.body = node.articleBody;
    if (typeof node.text === 'string' && node.text.length > output.body.length && String(node['@type'] || '').includes('Article')) output.body = node.text;
    if (!output.title && typeof node.headline === 'string') output.title = node.headline;
    if (!output.byline && typeof node.author === 'string') output.byline = node.author;
    if (!output.byline && node.author?.name) output.byline = node.author.name;
    if (!output.description && typeof node.description === 'string') output.description = node.description;
    if (!output.date && typeof node.datePublished === 'string') output.date = node.datePublished;
    if (!output.site && typeof node.publisher?.name === 'string') output.site = node.publisher.name;
    Object.values(node).forEach(walk);
  }

  for (const script of scripts) {
    try { walk(JSON.parse(script.textContent)); } catch { /* ignore malformed metadata */ }
  }
  return output;
}

function textToParagraphs(text) {
  return String(text || '')
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean)
    .map((paragraph) => `<p>${esc(paragraph)}</p>`)
    .join('');
}

/* Deepstash book pages: Readability only finds the short Description block,
 * while the full public preview (Description + Main Ideas up to their
 * "Continue reading with Deepstash app" gate) sits in plain SSR sections.
 * Extract exactly that public section — nothing behind their app gate. */
function extractDeepstashPublic(doc, baseUrl = '') {
  const main = doc.querySelector('main') || doc.body;
  if (!main) return null;
  const parts = [];
  const textParts = [];
  let mode = null;
  let gated = false;
  const clean = (value) => String(value || '').replace(/\s+/g, ' ').trim();
  for (const node of main.querySelectorAll('h2, h3, p')) {
    const text = clean(node.textContent);
    if (!text) continue;
    if (node.tagName === 'H2') {
      if (/continue reading/i.test(text)) { gated = true; break; }
      if (/^description$/i.test(text)) { mode = 'desc'; continue; }
      if (/^main ideas$/i.test(text)) { mode = 'ideas'; continue; }
      if (mode) mode = null;
      continue;
    }
    if (mode === 'desc' && node.tagName === 'P' && text.length > 40) {
      parts.push(`<p>${esc(text)}</p>`);
      textParts.push(text);
    } else if (mode === 'ideas' && node.tagName === 'H3') {
      parts.push(`<h3>${esc(text)}</h3>`);
      textParts.push(text);
    } else if (mode === 'ideas' && node.tagName === 'P' && text.length > 40) {
      parts.push(`<p>${esc(text)}</p>`);
      textParts.push(text);
    }
  }
  if (gated) {
    parts.push('<p><em>Continue reading the remaining ideas with the Deepstash app.</em></p>');
    textParts.push('Continue reading the remaining ideas with the Deepstash app.');
    if (baseUrl) {
      parts.push(`<p><a href="${esc(baseUrl)}" data-external="1" class="ds-full-link">Open the full lesson in Deepstash ↗</a></p>`);
    }
  }
  const textContent = textParts.join('\n\n');
  if (textContent.length < 700) return null;
  return { content: parts.join('\n'), textContent };
}

/* Deepstash book payload: the page's RSC stream carries the complete book
 * object (every idea block with full body text + narration audio URL) —
 * it's what Deepstash's own web player hydrates from. Extract it whole so
 * a lesson shows ALL its main ideas, each playable in our own player. */
function extractBalancedJson(text, openIdx) {
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = openIdx; i < text.length; i += 1) {
    const ch = text[i];
    if (escaped) { escaped = false; continue; }
    if (ch === '\\') { escaped = true; continue; }
    if (ch === '"') { inString = !inString; continue; }
    if (inString) continue;
    if (ch === '{' || ch === '[') depth += 1;
    else if (ch === '}' || ch === ']') {
      depth -= 1;
      if (!depth) return text.slice(openIdx, i + 1);
    }
  }
  return null;
}

function extractDeepstashPayload(html, baseUrl = '') {
  try {
    let full = '';
    for (const match of String(html || '').matchAll(/self\.__next_f\.push\(\[1,"((?:\\.|[^"\\])*)"\]\)/g)) {
      try { full += JSON.parse(`"${match[1]}"`); } catch { /* skip garbled chunk */ }
    }
    const bookIndex = full.indexOf('"book":{');
    if (bookIndex < 0) return null;
    const rest = full.slice(bookIndex);
    const bookJson = extractBalancedJson(rest, rest.indexOf('{'));
    if (!bookJson) return null;
    const book = JSON.parse(bookJson);
    const blocks = Array.isArray(book.blocks) ? book.blocks : [];
    if (!blocks.length) return null;
    const parts = [];
    const textParts = [];
    const pushText = (value) => { if (value) textParts.push(value); };
    const context = String(book.context || '').trim();
    if (context) { parts.push(`<p><em>${esc(context)}</em></p>`); pushText(context); }
    const subtitle = String(book.subtitle || '').trim();
    if (subtitle) { parts.push(`<p><strong>${esc(subtitle)}</strong></p>`); pushText(subtitle); }
    const publishedYear = String(book.published_at || book.created_at || '').slice(0, 4);
    const readCount = Number(book.total_reads) || 0;
    if (/^\d{4}$/.test(publishedYear) || readCount > 0) {
      const bits = [];
      if (/^\d{4}$/.test(publishedYear)) bits.push(`Published ${publishedYear}`);
      if (readCount > 0) bits.push(`${readCount.toLocaleString()} reads on Deepstash`);
      parts.push(`<p>${esc(bits.join(' · '))}</p>`);
      pushText(bits.join(' · '));
    }
    const description = String(book.description || '').trim();
    if (description) {
      parts.push(description);
      pushText(description.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    }
    for (const block of blocks) {
      const title = String(block.title || '').trim();
      const body = String(block.content || '').trim();
      if (!title && !body) continue;
      if (title) { parts.push(`<h2>${esc(title)}</h2>`); pushText(title); }
      const image = String(block.image || '').trim();
      if (image) parts.push(`<p><img src="${esc(image)}" alt="" loading="lazy"></p>`);
      const frontNarrative = String(block.front_narrative || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (frontNarrative.length > 20) { parts.push(`<p><em>${esc(frontNarrative)}</em></p>`); pushText(frontNarrative); }
      if (body) {
        parts.push(body);
        pushText(body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
      }
      const backNarrative = String(block.back_narrative || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (backNarrative.length > 20) { parts.push(`<p><em>${esc(backNarrative)}</em></p>`); pushText(backNarrative); }
      const audioUrl = String(block.idea_audio_url || '').trim();
      if (audioUrl) {
        const icon = String(block.idea_icon_url || '').trim();
        // An <a>, not a <button>: the reader sanitizer strips buttons but
        // keeps links; the click handler intercepts .ds-idea-play first.
        parts.push(`<p><a href="${esc(audioUrl)}" class="ds-idea-play" data-idea-audio="${esc(audioUrl)}" data-idea-title="${esc(title)}" data-idea-art="${esc(icon)}">▶ Listen — hear this idea narrated</a></p>`);
      }
    }
    const outro = String(book.book_outro || '').trim();
    if (outro) {
      parts.push(`<p><em>${esc(outro.replace(/<[^>]+>/g, ' '))}</em></p>`);
      pushText(outro.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
    }
    if (baseUrl) {
      parts.push(`<p><a href="${esc(baseUrl)}" data-external="1" class="ds-full-link">Open the full lesson in Deepstash ↗</a></p>`);
    }
    const bio = String(book.seo?.source?.description || book.source?.description || '').trim();
    if (bio.length > 60) {
      parts.push(`<h2>About the author</h2><p>${esc(bio.slice(0, 1200))}</p>`);
      pushText(bio.slice(0, 1200));
    }
    const tagNames = [];
    for (const tag of book.hashtags || []) {
      const name = String(tag?.title || tag?.name || '').trim();
      if (name && !tagNames.includes(name)) tagNames.push(name);
    }
    for (const name of book.suggested_hashtags || []) {
      const clean = String(name || '').trim();
      if (clean && !tagNames.includes(clean)) tagNames.push(clean);
    }
    if (tagNames.length) {
      parts.push(`<p>🏷 ${esc(tagNames.join(' · '))}</p>`);
      pushText(tagNames.join(', '));
    }
    const textContent = textParts.join('\n\n');
    if (textContent.length < 700) return null;
    return { content: parts.join('\n'), textContent, author: String(book.author || '') };
  } catch {
    return null;
  }
}

/* Offline lesson packs: a Deepstash lesson the user has opened is cached
 * on-device (full ideas + narration links), so it reopens instantly with
 * no network. Cache Storage keeps this out of quota-tight localStorage. */
const DEEPSTASH_LESSON_CACHE = 'deepstash-lessons-v1';
function isDeepstashBookUrl(url) {
  try {
    const parsed = new URL(url || '');
    return parsed.hostname === 'deepstash.com' && /^\/book\//.test(parsed.pathname);
  } catch { return false; }
}
async function readCachedLesson(url) {
  try {
    const cache = await caches.open(DEEPSTASH_LESSON_CACHE);
    const response = await cache.match(url);
    if (!response) return null;
    return await response.json();
  } catch { return null; }
}
async function cacheLessonPack(article, extraction) {
  try {
    const cache = await caches.open(DEEPSTASH_LESSON_CACHE);
    const payload = {
      title: extraction.title, byline: extraction.byline, siteName: extraction.siteName,
      publishedTime: extraction.publishedTime, image: extraction.image,
      content: extraction.content, textContent: extraction.textContent,
      textLength: extraction.textLength, kind: extraction.kind, url: extraction.url,
      savedAt: Date.now(),
    };
    await cache.put(article.url, new Response(JSON.stringify(payload), {
      headers: { 'Content-Type': 'application/json' },
    }));
    const keys = await cache.keys();
    while (keys.length > 60) {
      await cache.delete(keys.shift());
    }
  } catch { /* caching is best-effort */ }
}

function extractArticle(html, baseUrl) {
  if (!html) return null;
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const json = readJsonLd(doc);
  const meta = {
    title: readerMetaContent(doc, ['og:title', 'twitter:title']) || doc.title || '',
    byline: readerMetaContent(doc, ['author', 'article:author']),
    description: readerMetaContent(doc, ['og:description', 'twitter:description', 'description']),
    image: readerMetaContent(doc, ['og:image', 'twitter:image']),
    site: readerMetaContent(doc, ['og:site_name']),
    date: readerMetaContent(doc, ['article:published_time', 'datePublished']),
  };

  const embeddedText = embeddedArticleText(html);
  if (embeddedText.length > 700) {
    return {
      title: meta.title,
      byline: meta.byline,
      siteName: meta.site,
      publishedTime: meta.date,
      image: meta.image,
      content: textToParagraphs(embeddedText),
      textContent: embeddedText,
      textLength: embeddedText.length,
      kind: 'embedded',
      url: baseUrl,
    };
  }

  const jsonBodyFlattened = Boolean(json.body
    && json.body.length > 1000
    && (json.body.match(/\n/g) || []).length < 3);
  if (json.body && json.body.length > 700 && !jsonBodyFlattened) {
    return {
      title: json.title || meta.title,
      byline: json.byline || meta.byline,
      siteName: json.site || meta.site,
      publishedTime: json.date || meta.date,
      image: meta.image,
      content: textToParagraphs(json.body),
      textContent: json.body,
      textLength: json.body.length,
      kind: 'jsonld',
      url: baseUrl,
    };
  }

  try {
    const parsedBase = new URL(baseUrl || '');
    if (parsedBase.hostname === 'deepstash.com' && /^\/book\//.test(parsedBase.pathname)) {
      const deepstash = extractDeepstashPayload(html, baseUrl) || extractDeepstashPublic(doc, baseUrl);
      if (deepstash) {
        return {
          title: meta.title.replace(/\s*Summary\s*\d{4}.*$/, '').trim() || meta.title,
          byline: meta.byline || deepstash.author || '',
          siteName: meta.site || 'Deepstash',
          publishedTime: meta.date,
          image: meta.image,
          content: deepstash.content,
          textContent: deepstash.textContent,
          textLength: deepstash.textContent.length,
          kind: 'deepstash',
          url: baseUrl,
        };
      }
    }
  } catch { /* fall through to the generic readers */ }

  let readable = null;
  try {
    if (typeof window.Readability === 'function') {
      const clone = new DOMParser().parseFromString(html, 'text/html');
      readable = new window.Readability(clone, { charThreshold: 60 }).parse();
    }
  } catch { /* fall through */ }

  if (readable?.content && (readable.textContent || '').trim().length > 220) {
    const textContent = (readable.textContent || '').trim();
    return {
      title: readable.title || meta.title,
      byline: readable.byline || meta.byline,
      siteName: readable.siteName || meta.site,
      publishedTime: readable.publishedTime || meta.date,
      image: meta.image,
      content: readable.content,
      textContent,
      textLength: textContent.length,
      kind: 'reader',
      url: baseUrl,
    };
  }

  const container = doc.querySelector('article, main, [role="main"]') || doc.body;
  const paragraphs = [...container.querySelectorAll('p')]
    .map((node) => node.textContent.replace(/\s+/g, ' ').trim())
    .filter((text) => text.length > 60);
  const textContent = paragraphs.join('\n\n');
  if (textContent.length > 120) {
    return {
      title: meta.title,
      byline: meta.byline,
      siteName: meta.site,
      publishedTime: meta.date,
      image: meta.image,
      content: textToParagraphs(textContent),
      textContent,
      textLength: textContent.length,
      kind: 'fallback',
      url: baseUrl,
    };
  }

  if (meta.description) {
    return {
      title: meta.title,
      byline: meta.byline,
      siteName: meta.site,
      publishedTime: meta.date,
      image: meta.image,
      content: `<p>${esc(meta.description)}</p>`,
      textContent: meta.description,
      textLength: meta.description.length,
      kind: 'meta',
      url: baseUrl,
    };
  }

  return null;
}

function assessExtraction(extraction) {
  if (!extraction) return { usable: false, good: false, blocked: false, length: 0 };
  const lower = String(extraction.textContent || '').toLowerCase();
  const length = Number(extraction.textLength) || String(extraction.textContent || '').length;
  const blocked = READER_MARKERS.some((marker) => lower.includes(marker));
  return {
    usable: length >= 220 && !blocked,
    good: length >= 500 && !blocked,
    blocked,
    length,
  };
}

async function directJinaText(target, format = 'html', timeoutMs = 45000, selector = '') {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers = { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' };
    if (selector) headers['x-target-selector'] = selector;
    const response = await fetch('https://r.jina.ai/', {
      method: 'POST',
      headers,
      body: new URLSearchParams({ url: target, respondWith: format, base: 'final' }).toString(),
      signal: controller.signal,
    });
    if (!response.ok) throw new Error(`Reader service HTTP ${response.status}`);
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

/* Jina's text mode is the most reliable way through bot protection such as
   Cloudflare. Convert its markdown into clean paragraphs the reader can use. */
function extractionFromMarkdown(markdown, article) {
  if (!markdown || /"code":\s*4\d\d|No content available/i.test(markdown.slice(0, 300))) return null;
  let body = markdown;
  const marker = body.indexOf('Markdown Content:');
  if (marker >= 0) body = body.slice(marker + 'Markdown Content:'.length);
  body = body
    .replace(/!\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s*/gm, '')
    .replace(/^\s*[-*+]\s+/gm, '')
    .replace(/[*_`>]/g, '');
  const junk = /^(advertisement|share|subscribe|sign in|log in|menu|home|news|sport|sports|more from|related|read more|recommended|follow us|download|contact|privacy|terms|copyright)\b/i;
  const paragraphs = body
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter((line) => line.length >= 45 && !junk.test(line));
  const textContent = paragraphs.join('\n\n').slice(0, 60000);
  if (textContent.length < 220) return null;
  const title = (markdown.match(/^Title:\s*(.+)$/m)?.[1] || article.title || '').trim();
  const publishedTime = markdown.match(/^Published Time:\s*(.+)$/m)?.[1]?.trim() || '';
  return {
    title,
    byline: '',
    siteName: article.source || readerHost(article.url),
    publishedTime,
    image: article.imageUrl || '',
    content: textToParagraphs(textContent),
    textContent,
    textLength: textContent.length,
    kind: 'reader-text',
    url: article.url,
  };
}

async function jinaMarkdownExtraction(article, timeoutMs = 40000) {
  let best = null;
  for (const selector of ['main', 'article', '']) {
    try {
      const markdown = await directJinaText(article.url, 'text', timeoutMs, selector);
      const extraction = extractionFromMarkdown(markdown, article);
      if (!extraction) continue;
      const assessment = assessExtraction(extraction);
      if (assessment.usable && (!best || assessment.length > best.length)) best = extraction;
      if (assessment.good) return extraction;
    } catch { /* try the next selector */ }
  }
  return best;
}

async function findSyndicatedCopy(article) {
  const rawTitle = String(article?.title || '').trim();
  const title = rawTitle.replace(/^(exclusive|breaking|update|analysis|opinion|watch|video|live)\s*:\s*/i, '').trim();
  if (!title) return null;
  try {
    const searchUrl = `https://www.bing.com/news/search?q=${encodeURIComponent(title)}&format=rss`;
    let xml = '';
    for (const provider of ['jina', 'jina-wallhop', 'wallhop']) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 7000);
      try {
        const response = await fetch('./reader-frame', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
          body: new URLSearchParams({ url: searchUrl, provider, format: 'text' }).toString(),
          signal: controller.signal,
        });
        if (!response.ok) continue;
        const text = await response.text();
        if (text.includes('<rss')) { xml = text; break; }
      } catch { /* try the next provider */ } finally {
        clearTimeout(timer);
      }
    }
    if (!xml.includes('<rss')) {
      try { xml = await directJinaText(searchUrl, 'text', 10000); } catch { /* try public proxies */ }
    }
    if (!xml.includes('<rss')) xml = await fetchReaderText(searchUrl, 12000);
    if (!xml.includes('<rss')) return null;
    const doc = new DOMParser().parseFromString(xml, 'text/xml');
    const titleWords = (value) => new Set(String(value || '').toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter((word) => word.length > 3));
    const wantedWords = titleWords(title);
    const relatedTitle = (candidate) => {
      if (wantedWords.size < 2) return true;
      const candidateWords = titleWords(candidate);
      let hits = 0;
      for (const word of wantedWords) if (candidateWords.has(word)) hits += 1;
      return hits / wantedWords.size >= 0.3;
    };
    const original = normalizeDomain(article.domain || article.url);
    const paywalled = (host) => BRIEF_ONLY_DOMAINS.some((item) => host === item || host.endsWith(`.${item}`));
    const candidates = [];
    for (const item of doc.querySelectorAll('item')) {
      const raw = item.querySelector('link')?.textContent?.trim() || '';
      let target = raw;
      try {
        const parsed = new URL(raw);
        target = parsed.searchParams.get('url') || raw;
      } catch { /* keep raw */ }
      if (!/^https?:\/\//i.test(target)) continue;
      let host = '';
      let targetPath = '';
      try {
        const parsedTarget = new URL(target);
        host = parsedTarget.hostname.replace(/^www\./, '');
        targetPath = parsedTarget.pathname;
      } catch { continue; }
      if (/\/(videos?|watch|podcasts?|live|photos?|galleries?)\//i.test(targetPath)) continue;
      if (!host || host === original || host.endsWith('bing.com') || host === 'msn.com' || host.endsWith('.msn.com') || host === 'usnews.com' || host.endsWith('.usnews.com') || paywalled(host)) continue;
      const candidateTitle = item.querySelector('title')?.textContent?.trim() || title;
      if (!relatedTitle(candidateTitle)) continue;
      if (candidates.some((candidate) => candidate.url === target)) continue;
      candidates.push({
        url: target,
        title: candidateTitle,
        domain: host,
        source: host,
      });
    }
    if (!candidates.length) return null;
    const preferred = ['yahoo.com', 'theguardian.com', 'apnews.com', 'bbc.com', 'cnn.com', 'npr.org', 'pbs.org', 'aljazeera.com', 'semafor.com', 'thehill.com'];
    for (const domain of preferred) {
      const match = candidates.find((candidate) => candidate.domain === domain || candidate.domain.endsWith(`.${domain}`));
      if (match) return match;
    }
    return candidates[0];
  } catch {
    return null;
  }
}

async function tryWayback(url) {
  if (!url || /news\.google\.com/.test(url)) return null;
  try {
    const api = `https://archive.org/wayback/available?url=${encodeURIComponent(url)}`;
    const text = await fetchReaderText(api, 6000);
    if (!text) return null;
    const data = JSON.parse(text);
    const closest = data?.archived_snapshots?.closest;
    if (!closest?.available || !closest.url) return null;
    const snapshot = String(closest.url).replace(/^http:/, 'https:');
    const html = await fetchReaderText(snapshot, 9000);
    const extraction = extractArticle(html, snapshot);
    if (!extraction) return null;
    return { ...extraction, kind: 'archive' };
  } catch {
    return null;
  }
}

async function tryArchiveIs(url) {
  if (!url || /news\.google\.com/.test(url)) return null;
  try {
    const snapshot = `https://archive.is/newest/${url}`;
    const html = await fetchReaderText(snapshot, 6000);
    const extraction = extractArticle(html, snapshot);
    return extraction ? { ...extraction, kind: 'archive' } : null;
  } catch {
    return null;
  }
}

async function trySmry(url) {
  if (!url || /news\.google\.com/.test(url)) return null;
  try {
    const target = `https://smry.ai/${url}`;
    const html = await fetchReaderText(target, 7000);
    if (!html || /not supported by smry/i.test(html)) return null;
    const extraction = extractArticle(html, target);
    if (!extraction) return null;
    return { ...extraction, kind: 'summary' };
  } catch {
    return null;
  }
}

function sanitizeReaderHtml(html, baseUrl) {
  const container = document.createElement('div');
  container.innerHTML = html || '';
  container.querySelectorAll('script, style, iframe, frame, object, embed, form, input, button, select, textarea, link, meta, noscript, svg, video, audio, source, track, canvas, nav, footer, aside').forEach((node) => node.remove());
  container.querySelectorAll('[class*="advert"], [id*="advert"], [class*="newsletter"], [class*="paywall"], [class*="subscribe"], [class*="related"], [id*="related"], [class*="recommend"], [class*="more-from"], [class*="you-may"], [class*="trending"], [class*="comments"], [id*="comments"], [class*="author-bio"], [class*="breadcrumb"], [class*="social-share"], [class*="share-tools"]').forEach((node) => node.remove());

  container.querySelectorAll('*').forEach((element) => {
    for (const attribute of [...element.attributes]) {
      if (/^on/i.test(attribute.name) || ['style', 'srcset', 'sizes', 'id'].includes(attribute.name)) {
        element.removeAttribute(attribute.name);
      }
    }
    if (element.tagName === 'A') {
      let href = element.getAttribute('href') || '';
      try { href = new URL(href, baseUrl).href; } catch { href = ''; }
      if (/^https?:/i.test(href)) element.dataset.readerHref = href;
      element.setAttribute('href', '#');
      element.removeAttribute('target');
    }
    if (element.tagName === 'IMG') {
      let src = element.getAttribute('src') || element.getAttribute('data-src') || '';
      try { src = new URL(src, baseUrl).href; } catch { src = ''; }
      if (!/^https?:/i.test(src) || /(sprite|spacer|pixel|tracking|1x1|avatar|favicon)/i.test(src)) {
        element.remove();
        return;
      }
      element.setAttribute('src', src);
      element.setAttribute('loading', 'lazy');
      element.setAttribute('decoding', 'async');
      element.removeAttribute('data-src');
    }
  });

  container.querySelectorAll('p').forEach((paragraph) => {
    if (!paragraph.textContent.trim() && !paragraph.querySelector('img')) paragraph.remove();
  });
  return container.innerHTML;
}

function setReaderHeader(article) {
  const source = article.source || article.domain || 'Reader';
  els.readerToolbarSource.textContent = source;
  els.readerToolbarState.textContent = 'Opening…';
  els.readerKicker.textContent = source.toUpperCase();
  els.readerTitle.textContent = article.title || 'Article';
  els.readerMeta.textContent = [article.source, article.pubDate ? formatRelativeTime(article.pubDate) : ''].filter(Boolean).join(' · ');
  document.title = `${article.title || 'Article'} | Tawin Newsreader`;
}

function readerLoading(message, keepBody = false) {
  els.readerToolbarState.textContent = 'Loading';
  els.readerStatus.hidden = false;
  els.readerStatus.textContent = message;
  els.readerNotice.hidden = true;
  els.readerFallback.hidden = true;
  if (!keepBody) els.readerBody.innerHTML = '';
  els.readerProgressBar.style.width = '0%';
}

function readerDateLabel(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function renderReaderExtraction(extraction, article, assessment) {
  els.readerStatus.hidden = true;
  els.readerFallback.hidden = true;
  els.readerToolbarState.textContent = extraction.kind === 'archive' ? 'Archived copy' : 'Reader view';
  els.readerTitle.textContent = extraction.title || article.title || 'Article';
  const byline = extraction.byline && !/^(https?:\/\/|www\.)/i.test(extraction.byline.trim())
    ? extraction.byline.trim()
    : '';
  const meta = [
    byline,
    extraction.siteName,
    readerDateLabel(extraction.publishedTime || article.pubDate),
  ].filter(Boolean);
  els.readerMeta.textContent = meta.join(' · ');

  let notice = '';
  if (extraction.kind === 'archive') notice = 'Archived copy — the publisher page is blocked or paywalled.';
  else if (extraction.kind === 'summary') notice = 'Reader summary — the full article could not be retrieved from the publisher.';
  else if (article.syndicatedFrom) notice = `Alternate free copy — ${article.syndicatedFrom}.`;
  else if (!assessment.good) notice = 'Partial reader view — the publisher is serving truncated content.';
  if (notice) {
    els.readerNotice.hidden = false;
    els.readerNotice.textContent = notice;
  } else {
    els.readerNotice.hidden = true;
  }

  els.readerBody.innerHTML = sanitizeReaderHtml(extraction.content, extraction.url);
  if (extraction.kind === 'deepstash') cacheLessonPack(article, extraction);
  state.readerSpeechText = extraction.textContent || els.readerBody.innerText || '';
  els.readerScroll.scrollTop = 0;
  els.readerProgressBar.style.width = '0%';
  document.title = `${extraction.title || article.title} | Tawin Newsreader`;
  state.readerHasFullText = true;
  markReaderReady();
}

const READER_EMBED_BLOCKED = [
  'nytimes.com',
  'bloomberg.com',
  'wsj.com',
  'ft.com',
  'heraldsun.com.au',
  'theaustralian.com.au',
  'news.google.com',
];

function canEmbedReaderService(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    return !READER_EMBED_BLOCKED.some((domain) => host === domain || host.endsWith(`.${domain}`));
  } catch {
    return false;
  }
}

function readerHost(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

function readerProviderPrefs() {
  try { return JSON.parse(safeGet('newsreader_reader_prefs') || '{}') || {}; } catch { return {}; }
}

function getReaderProviderPref(host) {
  if (!host) return '';
  const entry = readerProviderPrefs()[host];
  if (!entry?.provider) return '';
  if (Date.now() - Number(entry.at || 0) > 3 * 864e5) return '';
  return entry.provider === 'jina-via-wallhop' ? 'jina-wallhop' : entry.provider;
}

function setReaderProviderPref(host, provider) {
  if (!host || !provider) return;
  try {
    const prefs = readerProviderPrefs();
    prefs[host] = { provider, at: Date.now() };
    const keys = Object.keys(prefs);
    if (keys.length > 80) {
      keys.sort((a, b) => Number(prefs[a]?.at || 0) - Number(prefs[b]?.at || 0))
        .slice(0, keys.length - 80)
        .forEach((key) => delete prefs[key]);
    }
    safeSet('newsreader_reader_prefs', JSON.stringify(prefs));
  } catch { /* preference is optional */ }
}

function readerProviderCandidates(article) {
  const host = readerHost(article.url);
  const base = isWallhopDomain(article.domain || article.url) ? 'jina-wallhop' : 'jina';
  return [...new Set([getReaderProviderPref(host) || base, 'jina-wallhop', 'wallhop', 'jina'].filter(Boolean))];
}

async function recoverReaderCopy(article, token, statusText = () => {}) {
  if (feedFullTextFeed(article)) {
    statusText('Reading the publisher feed…');
    try {
      const feedExtraction = await feedArticleExtraction(article);
      if (token !== state.readerToken) return false;
      const feedAssessment = assessExtraction(feedExtraction);
      if (feedExtraction && feedAssessment.usable) {
        renderReaderExtraction(feedExtraction, article, feedAssessment);
        return true;
      }
    } catch { /* continue with the usual recovery */ }
  }
  if (!article.skipSyndicated) {
    statusText('Finding another free copy…');
    const alternate = await findSyndicatedCopy(article);
    if (token !== state.readerToken) return false;
    if (alternate) {
      // Replace the blocked entry rather than stacking it, so Back never
      // loops through the same automatic recovery.
      const nextArticle = { ...article, ...alternate, skipSyndicated: true, syndicatedFrom: alternate.domain };
      const wasListening = state.listeningActive;
      openReader(nextArticle);
      // openReader stops speech; resume on the alternate copy if the person
      // was listening to the blocked original.
      if (wasListening) startListening(nextArticle);
      return true;
    }
  }

  statusText('Looking for a readable copy…');
  const [directHtml, workerHtml, archive, archived, summary, markdownCopy] = await Promise.all([
    fetchReaderText(article.url, 12000),
    fetchWorkerArticle(article.url, 15000),
    tryWayback(article.url),
    tryArchiveIs(article.url),
    trySmry(article.url),
    jinaMarkdownExtraction(article, 30000).catch(() => null),
  ]);
  if (token !== state.readerToken) return false;

  const direct = directHtml ? extractArticle(directHtml, article.url) : null;
  const workerDirect = workerHtml ? extractArticle(workerHtml, article.url) : null;
  for (const candidate of [direct, workerDirect, markdownCopy, archive, archived, summary]) {
    if (!candidate) continue;
    const assessment = assessExtraction(candidate);
    if (assessment.usable) {
      renderReaderExtraction(candidate, article, assessment);
      return true;
    }
  }
  return false;
}

function autoRecoverReader(article) {
  const token = state.readerToken;
  renderReaderFallback(article, null, { checking: true });
  recoverReaderCopy(article, token, (message) => {
    if (els.readerFallback && !els.readerFallback.hidden) els.readerFallbackText.textContent = message;
  }).then((recovered) => {
    if (!recovered && token === state.readerToken) {
      renderReaderFallback(article, null, { checking: false });
    }
  });
}

async function renderReaderService(article) {
  els.readerStatus.hidden = true;
  els.readerToolbarState.textContent = 'Reader service';
  els.readerNotice.hidden = true;
  els.readerFallback.hidden = true;
  const preview = cleanSummary(article.summary) ? `<div class="reader-preview">${textToParagraphs(cleanSummary(article.summary))}</div>` : '';
  state.readerSpeechText = cleanSummary(article.summary) || '';
  els.readerBody.innerHTML = `${preview}<div class="reader-service-shell">
    <div class="reader-service-bar" id="readerServiceStatus">Loading full text</div>
  </div>`;
  const token = state.readerToken;
  let settled = false;
  const statusText = (message) => {
    const status = document.getElementById('readerServiceStatus');
    if (status) status.textContent = message;
  };

  const fail = async (message) => {
    if (settled || token !== state.readerToken) return;
    settled = true;
    const recovered = await recoverReaderCopy(article, token, statusText);
    if (token !== state.readerToken || recovered) return;
    renderReaderFallback(article, null, { checking: false });
    els.readerFallbackText.textContent = message;
  };

  const request = async (provider) => {
    const directTarget = provider.includes('wallhop') ? `https://wallhop.io/raw/${article.url}` : article.url;
    const direct = async () => {
      const html = await directJinaText(directTarget, 'html', provider.includes('wallhop') ? 45000 : 40000);
      return {
        response: new Response(html, { status: 200 }),
        html,
        used: provider.includes('wallhop') ? 'jina-via-wallhop' : 'jina',
      };
    };
    if (!navigator.serviceWorker?.controller) return direct();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), provider.includes('wallhop') ? 45000 : 40000);
    try {
      const response = await fetch('./reader-frame', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: new URLSearchParams({ url: article.url, provider }).toString(),
        signal: controller.signal,
      });
      if (response.status === 405) return direct();
      const html = await response.text();
      if (response.status >= 500 || /<title>405 Not Allowed/i.test(html.slice(0, 200))) return direct();
      const used = response.headers.get('X-Reader-Provider') || provider;
      return { response, html, used };
    } catch {
      return direct();
    } finally {
      clearTimeout(timer);
    }
  };

  if (feedFullTextFeed(article)) {
    statusText('Reading the publisher feed…');
    try {
      const feedExtraction = await feedArticleExtraction(article);
      if (token !== state.readerToken) return;
      const feedAssessment = assessExtraction(feedExtraction);
      if (feedExtraction && feedAssessment.usable) {
        settled = true;
        setReaderProviderPref(readerHost(article.url), 'feed');
        renderReaderExtraction(feedExtraction, article, feedAssessment);
        return;
      }
    } catch { /* continue to the reader services */ }
  }

  statusText('Reading the publisher directly…');
  const workerHtml = await fetchWorkerArticle(article.url, 15000);
  if (token !== state.readerToken) return;
  if (workerHtml) {
    const workerExtraction = extractArticle(workerHtml, article.url);
    const workerAssessment = assessExtraction(workerExtraction);
    if (workerExtraction && workerAssessment.good) {
      settled = true;
      setReaderProviderPref(readerHost(article.url), 'direct-worker');
      renderReaderExtraction(workerExtraction, article, workerAssessment);
      return;
    }
  }

  const providers = readerProviderCandidates(article).slice(0, 3);
  let lastMessage = '';
  let bestExtraction = null;
  let bestAssessment = null;
  let bestProvider = '';

  for (let index = 0; index < providers.length; index += 1) {
    const provider = providers[index];
    if (index > 0) {
      statusText('Trying another reader service…');
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
    try {
      const { response, html, used } = await request(provider);
      if (token !== state.readerToken) return;
      if (!response.ok) {
        lastMessage = `Reader service unavailable: HTTP ${response.status}.`;
        continue;
      }
      const errorHeading = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || '';
      if (/Reader unavailable/i.test(errorHeading)) {
        const detail = html.match(/<p[^>]*>([\s\S]*?)<\/p>/i)?.[1] || '';
        lastMessage = `Reader service unavailable${detail ? `: ${detail}` : '.'}`;
        continue;
      }

      const extraction = extractArticle(html, article.url);
      const assessment = assessExtraction(extraction);
      if (extraction && assessment.usable) {
        if (!bestExtraction || assessment.length > bestAssessment.length) {
          bestExtraction = extraction;
          bestAssessment = assessment;
          bestProvider = used;
        }
        if (assessment.good) {
          settled = true;
          setReaderProviderPref(readerHost(article.url), used);
          renderReaderExtraction(extraction, article, assessment);
          return;
        }
        continue;
      }

      const doc = new DOMParser().parseFromString(html, 'text/html');
      const node = doc.querySelector('article, main, [role="main"]') || doc.body;
      const text = (node?.textContent || '').trim();
      const lower = text.toLowerCase();
      const blocked = READER_MARKERS.some((marker) => lower.includes(marker));
      if (node && text.length >= 900 && !blocked) {
        settled = true;
        setReaderProviderPref(readerHost(article.url), used);
        els.readerStatus.hidden = true;
        els.readerFallback.hidden = true;
        els.readerToolbarState.textContent = 'Publisher view';
        els.readerNotice.hidden = false;
        els.readerNotice.textContent = 'Publisher view inside Tawin Newsreader.';
        els.readerBody.innerHTML = sanitizeReaderHtml(node.innerHTML, article.url);
        state.readerHasFullText = true;
        markReaderReady();
        return;
      }
      lastMessage = 'The publisher blocks full-text reading. Only the publisher summary is available.';
    } catch (error) {
      if (token !== state.readerToken) return;
      lastMessage = error?.name === 'AbortError'
        ? 'The reader service timed out. Try again or read the publisher summary.'
        : `Reader service unavailable: ${error?.message || 'network error'}.`;
    }
  }

  if (!bestExtraction || !bestAssessment?.good) {
    statusText('Reading a text copy through the reader…');
    try {
      const markdownExtraction = await jinaMarkdownExtraction(article, 40000);
      if (token !== state.readerToken) return;
      const markdownAssessment = markdownExtraction ? assessExtraction(markdownExtraction) : null;
      if (markdownExtraction && markdownAssessment.usable) {
        settled = true;
        setReaderProviderPref(readerHost(article.url), 'jina-text');
        renderReaderExtraction(markdownExtraction, article, markdownAssessment);
        return;
      }
    } catch { /* fall through to the summary */ }
  }

  if (bestExtraction) {
    settled = true;
    setReaderProviderPref(readerHost(article.url), bestProvider || 'jina-wallhop');
    renderReaderExtraction(bestExtraction, article, bestAssessment);
    return;
  }

  await fail(lastMessage || 'The publisher blocks full-text reading. Only the publisher summary is available.');
}

function renderReaderPlainService(article) {
  els.readerStatus.hidden = true;
  els.readerToolbarState.textContent = 'Reader service';
  els.readerNotice.hidden = false;
  els.readerNotice.textContent = 'Reader text via Jina Reader, displayed inside Tawin Newsreader. Reload once for the fully formatted reader.';
  els.readerFallback.hidden = false;
  els.readerFallbackText.textContent = 'If the reader service does not display the article, try an archived copy or reload.';
  els.readerArchiveBtn.hidden = false;
  els.readerRetryBtn.hidden = false;
  els.readerBody.innerHTML = `<div class="reader-service-shell">
    <div class="reader-service-bar" id="readerServiceStatus">Loading full text</div>
    <iframe id="readerTextFrame" name="readerTextFrame" class="reader-service-frame" title="Article text" sandbox="" referrerpolicy="no-referrer"></iframe>
    <form id="readerTextForm" method="POST" action="https://r.jina.ai/" target="readerTextFrame" hidden>
      <input type="hidden" name="url" value="${esc(article.url)}">
      <input type="hidden" name="respondWith" value="text">
    </form>
  </div>`;
  document.getElementById('readerTextForm')?.submit();
  const frame = document.getElementById('readerTextFrame');
  const status = document.getElementById('readerServiceStatus');
  frame?.addEventListener('load', () => {
    if (status) {
      status.textContent = 'Full text via reader service';
      status.classList.add('is-ready');
    }
  }, { once: true });
  els.readerScroll.scrollTop = 0;
  els.readerProgressBar.style.width = '0%';
  document.title = `${article.title || 'Article'} | Tawin Newsreader`;
}

function renderReaderFallback(article, extraction, { checking = false } = {}) {
  els.readerStatus.hidden = true;
  if (els.readerOaBtn) {
    els.readerOaBtn.hidden = !article?.oaUrl;
    if (article?.oaUrl) els.readerOaBtn.dataset.oaUrl = article.oaUrl;
  }
  els.readerToolbarState.textContent = checking ? 'Checking archive' : 'Publisher summary';
  els.readerNotice.hidden = true;
  els.readerFallback.hidden = false;
  const summary = cleanSummary(article.summary) || (extraction?.textLength < 400 ? extraction?.textContent : '');
  els.readerBody.innerHTML = summary ? textToParagraphs(summary) : '';
  state.readerSpeechText = summary || els.readerBody.innerText || '';
  els.readerFallbackText.textContent = checking
    ? 'Only the publisher summary is available so far. Checking for an archived copy of the full article…'
    : summary
      ? 'Only the publisher summary is available. The full article is blocked or paywalled, and no archived copy was found.'
      : 'This publisher blocks full-text reading and no archived copy was found. The headline and source are preserved above.';
  els.readerArchiveBtn.hidden = checking;
  els.readerRetryBtn.hidden = checking;
  if (!checking) {
    state.readerHasFullText = false;
    markReaderReady();
  }
}

async function waitForReaderController(timeoutMs = 8000) {
  if (navigator.serviceWorker?.controller) return true;
  if (!('serviceWorker' in navigator)) return false;
  try {
    await Promise.race([
      navigator.serviceWorker.ready,
      new Promise((resolve) => setTimeout(resolve, timeoutMs)),
    ]);
  } catch { /* service worker unavailable */ }
  if (navigator.serviceWorker.controller) return true;
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(false), timeoutMs);
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      clearTimeout(timer);
      resolve(true);
    }, { once: true });
  });
}

const READER_HL_SENTENCE = 'newsreader-tts';
const READER_HL_WORD = 'newsreader-tts-word';
const READER_WORD_RE = /[\p{L}\p{M}\p{N}]+(?:[’'\-][\p{L}\p{M}\p{N}]+)*/gu;
let readerTextMap = null;
let readerHighlightSegment = null;
let readerFollow = true;
let readerHighlighterInstance = null;
let readerHighlighterRoot = null;

function readerHighlightPaintClear() {
  try {
    CSS.highlights?.delete(READER_HL_SENTENCE);
    CSS.highlights?.delete(READER_HL_WORD);
  } catch { /* older browser */ }
  const body = els.readerBody;
  if (!body) return;
  body.querySelectorAll('mark.reader-listen-mark').forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    parent.replaceChild(document.createTextNode(mark.textContent || ''), mark);
    parent.normalize();
  });
  body.querySelectorAll('.reader-listening').forEach((element) => element.classList.remove('reader-listening'));
}

function readerHighlightClear() {
  readerHighlightPaintClear();
  try { readerHighlighterInstance?.clear(); } catch { /* optional */ }
  readerHighlighterInstance = null;
  readerHighlighterRoot = null;
  readerTextMap = null;
  readerHighlightSegment = null;
  readerFollow = true;
}

function ensureReaderHighlighter() {
  if (!els.readerBody) return null;
  if (!readerHighlighterInstance || readerHighlighterRoot !== els.readerBody) {
    readerHighlighterInstance = createHighlighter(els.readerBody, {
      scrollRoot: els.readerScroll || els.readerBody,
      sentenceName: READER_HL_SENTENCE,
      wordName: READER_HL_WORD,
      blockClass: 'reader-listening',
      filter: (text) => text.length > 2
        && !/^(topic|posted|updated|image|photo|credit|source|read time|min read)\b/i.test(text)
        && !/^\d{1,2}:\d{2}\b/.test(text),
    });
    readerHighlighterRoot = els.readerBody;
  }
  return readerHighlighterInstance;
}

function readerBlockOf(node) {
  let element = node.parentElement;
  while (element && element !== els.readerBody) {
    if (/^(P|LI|H[1-6]|BLOCKQUOTE|DIV|SECTION|ARTICLE|TD|FIGCAPTION|PRE)$/.test(element.tagName)) return element;
    element = element.parentElement;
  }
  return els.readerBody;
}

function readerBuildTextMap() {
  const body = els.readerBody;
  if (!body) return null;
  const walker = document.createTreeWalker(body, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (!node.nodeValue || !node.nodeValue.trim()) return NodeFilter.FILTER_REJECT;
      const parent = node.parentElement;
      if (!parent || parent.closest('script,style,noscript,.reader-fallback,.reader-service-shell,.reader-preview,mark')) {
        return NodeFilter.FILTER_REJECT;
      }
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  const nodes = [];
  let text = '';
  let previousBlock = null;
  let node = walker.nextNode();
  while (node) {
    const value = node.nodeValue;
    const block = readerBlockOf(node);
    if (previousBlock && block !== previousBlock) text += '\n';
    else if (text && /\S$/.test(text) && /^\S/.test(value)) text += ' ';
    previousBlock = block;
    const start = text.length;
    text += value;
    nodes.push({ node, start, end: text.length });
    node = walker.nextNode();
  }
  return { root: body, text, nodes };
}

function readerPointForOffset(map, offset) {
  if (!map?.nodes.length) return null;
  let low = 0;
  let high = map.nodes.length - 1;
  let found = map.nodes[0];
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (map.nodes[middle].start <= offset) {
      found = map.nodes[middle];
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return {
    node: found.node,
    offset: Math.max(0, Math.min(offset - found.start, found.node.nodeValue.length)),
  };
}

function readerRangeFromOffsets(map, start, end) {
  const first = readerPointForOffset(map, start);
  const last = readerPointForOffset(map, end);
  if (!first || !last) return null;
  try {
    const range = document.createRange();
    range.setStart(first.node, first.offset);
    range.setEnd(last.node, last.offset);
    return range;
  } catch {
    return null;
  }
}

function readerHighlightPaint(range) {
  if (typeof CSS !== 'undefined' && CSS.highlights && window.Highlight && range) {
    try {
      CSS.highlights.set(READER_HL_SENTENCE, new Highlight(range));
      return true;
    } catch { /* fall through */ }
  }
  try {
    const block = range?.startContainer?.parentElement?.closest('p, li, blockquote, h1, h2, h3, h4, div');
    block?.classList.add('reader-listening');
  } catch { /* optional */ }
  return false;
}

function readerHighlightScrollRange(range) {
  if (!readerFollow || !range || !els.readerScroll) return;
  const rects = typeof range.getClientRects === 'function' ? range.getClientRects() : null;
  const rect = rects?.[0];
  if (!rect) return;
  const stage = els.readerScroll.getBoundingClientRect();
  if (rect.top < stage.top + 90 || rect.bottom > stage.bottom - 130) {
    els.readerScroll.scrollTo({
      top: els.readerScroll.scrollTop + (rect.top - stage.top) - stage.height * 0.32,
      behavior: 'smooth',
    });
  }
}

function readerHighlightText(text) {
  const body = els.readerBody;
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!body || clean.length < 8) return;
  if (readerHighlightSegment?.text === clean) return;
  if (!readerTextMap || readerTextMap.root !== body) readerTextMap = readerBuildTextMap();
  const map = readerTextMap;
  if (!map?.nodes.length) return;

  const escape = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const normalizedClean = clean
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-');
  const sourceWords = [...normalizedClean.matchAll(READER_WORD_RE)].map((word) => word[0]);
  if (!sourceWords.length) return;
  // Sentence chunks can join two sentences with punctuation but no space.
  // Allow a few non-word characters between tokens so the same text still
  // matches the rendered paragraph boundaries.
  const pattern = new RegExp(sourceWords.map(escape).join('\\W{0,3}'), 'i');
  // Curly quotes and typographic dashes are common in publisher HTML but not
  // in the speech queue's normalized text. Normalize in place so character
  // offsets stay valid for the DOM ranges.
  const searchable = map.text
    .replace(/[’‘]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-');
  const match = pattern.exec(searchable);
  if (!match) {
    const blocks = [...body.querySelectorAll('p, li, blockquote, h2, h3, h4')];
    const block = blocks.find((element) => (element.textContent || '').replace(/\s+/g, ' ').includes(clean.slice(0, 60)));
    if (block) {
      block.classList.add('reader-listening');
      if (readerFollow) {
        const stage = els.readerScroll?.getBoundingClientRect();
        const rect = block.getBoundingClientRect();
        if (stage && (rect.top < stage.top + 90 || rect.bottom > stage.bottom - 130)) {
          block.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
      }
    }
    return;
  }

  const start = match.index;
  const end = start + match[0].length;
  const range = readerRangeFromOffsets(map, start, end);
  if (!range) return;

  const words = [...match[0].matchAll(READER_WORD_RE)].map((word) => ({
    text: word[0],
    range: readerRangeFromOffsets(map, start + word.index, start + word.index + word[0].length),
    weight: Math.max(1, word[0].length),
  })).filter((word) => word.range);

  readerHighlightPaintClear();
  readerHighlightSegment = { text: clean, range, words, currentWord: -1 };
  readerHighlightPaint(range);
  readerHighlightWordProgress(0);
  readerHighlightScrollRange(range);
}

function readerHighlightWordProgress(progress) {
  if (!readerHighlightSegment?.words?.length) return;
  if (typeof CSS === 'undefined' || !CSS.highlights || !window.Highlight) return;
  const words = readerHighlightSegment.words;
  const total = words.reduce((sum, word) => sum + word.weight, 0) || 1;
  const target = Math.max(0, Math.min(0.999, Number(progress) || 0)) * total;
  let index = 0;
  let sum = 0;
  for (let cursor = 0; cursor < words.length; cursor += 1) {
    sum += words[cursor].weight;
    if (target < sum) { index = cursor; break; }
    index = cursor;
  }
  if (index === readerHighlightSegment.currentWord) return;
  readerHighlightSegment.currentWord = index;
  try {
    CSS.highlights.set(READER_HL_WORD, new Highlight(words[index].range));
  } catch { /* optional */ }
}

function readerSpeechText() {
  if (els.readerFallback && !els.readerFallback.hidden) {
    return cleanSummary(state.readerArticle?.summary) || els.readerBody.innerText || '';
  }
  return state.readerSpeechText || els.readerBody.innerText || '';
}

const SILENT_WAV = 'data:audio/wav;base64,UklGRkQDAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YSADAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==';

function isMobileDevice() {
  try {
    return /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.matchMedia('(pointer: coarse)').matches;
  } catch {
    return false;
  }
}

function listenProgressShow() {
  if (els.listenProgress) els.listenProgress.hidden = false;
}

function listenProgressPaint(percent) {
  if (!els.listenProgressBar) return;
  const pct = Math.max(0, Math.min(100, Number(percent) || 0));
  els.listenProgressBar.style.width = `${pct}%`;
  if (els.listenProgressText) {
    els.listenProgressText.textContent = state.listenProgressLoading ? '' : `${Math.round(pct)}%`;
  }
}

function listenProgressLoading(label = 'Preparing voice…') {
  if (!els.listenProgress) return;
  state.listenProgressLoading = true;
  listenProgressShow();
  els.listenProgress.classList.add('loading');
  if (els.listenProgressText) els.listenProgressText.textContent = label;
  if (els.listenProgressBar) els.listenProgressBar.style.width = '';
}

function listenProgressBlocked() {
  if (!els.listenProgress) return;
  state.listenProgressLoading = false;
  if (state.listenProgressTimer) clearInterval(state.listenProgressTimer);
  state.listenProgressTimer = null;
  if (els.listenProgressBar) els.listenProgressBar.style.width = '0%';
  if (els.listenProgressText) els.listenProgressText.textContent = 'Tap Play to resume';
  els.listenProgress.hidden = false;
  els.listenProgress.classList.remove('loading');
}

function listenProgressActivate(base = 0, chars = 0) {
  state.listenProgressLoading = false;
  state.listenProgressBase = Math.max(0, Number(base) || 0);
  state.listenProgressChars = Math.max(0, Number(chars) || 0);
  state.listenProgressStart = Date.now();
  if (els.listenProgress) {
    els.listenProgress.hidden = false;
    els.listenProgress.classList.remove('loading');
  }
  listenProgressPaint(state.listenProgressTotal ? (state.listenProgressBase / state.listenProgressTotal) * 100 : 0);
  if (state.listenProgressTimer) clearInterval(state.listenProgressTimer);
  state.listenProgressTimer = setInterval(() => {
    if (!state.readerSpeaking || state.listeningPaused) return;
    const total = state.listenProgressTotal;
    if (!total) return;
    let done = state.listenProgressBase;
    const chars = state.listenProgressChars;
    let progressed = false;
    if (state.readerSpeechMode === 'piper' && els.piperAudio?.duration) {
      done += chars * Math.min(1, els.piperAudio.currentTime / els.piperAudio.duration);
      progressed = true;
    } else if (state.readerSpeechMode !== 'piper') {
      const elapsed = (Date.now() - state.listenProgressStart) / 1000;
      done += Math.min(chars, elapsed * 14 * Math.max(0.5, state.piperRate));
      progressed = true;
    }
    // If generated audio has not actually started, leave the bar where it is.
    // A timer must never walk an unplayed story to 99%.
    if (!progressed) return;
    listenProgressPaint(Math.min(99, (done / total) * 100));
  }, 450);
}

function listenProgressStart(total = 0, base = 0, chars = 0) {
  state.listenProgressTotal = Math.max(0, Number(total) || 0);
  listenProgressActivate(base, chars);
}

function listenProgressFinish() {
  if (state.listenProgressTimer) clearInterval(state.listenProgressTimer);
  state.listenProgressTimer = null;
  if (els.listenProgress) els.listenProgress.classList.remove('loading');
  listenProgressPaint(100);
  setTimeout(() => {
    if (!state.listeningActive) listenProgressHide();
  }, 900);
}

function listenProgressHide() {
  if (state.listenProgressTimer) clearInterval(state.listenProgressTimer);
  state.listenProgressTimer = null;
  state.listenProgressTotal = 0;
  state.listenProgressLoading = false;
  if (els.listenProgressBar) els.listenProgressBar.style.width = '0%';
  if (els.listenProgressText) els.listenProgressText.textContent = '';
  if (els.listenProgress) {
    els.listenProgress.classList.remove('loading');
    els.listenProgress.hidden = true;
  }
}

function listenCharsBefore(index) {
  return (state.readerSpeechQueue || []).slice(0, Math.max(0, index)).reduce((sum, chunk) => sum + chunk.length, 0);
}

function setListenKicker(message) {
  if (els.listenBarKicker && message) els.listenBarKicker.textContent = message;
}

/* ------------------------------------------------------------------ */
/* Share                                                              */
/* ------------------------------------------------------------------ */

const APP_SHARE_URL = 'https://hidzirtawin.github.io/newsreader/';

function shareTargets(url, text) {
  const encodedUrl = encodeURIComponent(url);
  const encodedText = encodeURIComponent(text);
  return [
    { id: 'whatsapp', label: 'WhatsApp', href: `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}` },
    { id: 'telegram', label: 'Telegram', href: `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}` },
    { id: 'sms', label: 'Messages', href: `sms:?&body=${encodeURIComponent(`${text} ${url}`)}` },
    { id: 'email', label: 'Email', href: `mailto:?subject=${encodedText}&body=${encodeURIComponent(`${text}\n\n${url}`)}` },
  ];
}

function shareTargetMarkup(targets) {
  return targets.map((target) => (
    `<a class="share-target" href="${esc(target.href)}" data-share-target="${esc(target.id)}" target="_blank" rel="noopener noreferrer">${esc(target.label)}</a>`
  )).join('');
}

function openShare() {
  if (!els.shareModal) return;
  const article = state.readerOpen ? state.readerArticle : null;
  const appUrl = APP_SHARE_URL;
  if (article?.url) {
    const title = article.title || 'Article';
    els.shareArticleGroup.hidden = false;
    els.shareArticleTargets.innerHTML = shareTargetMarkup(shareTargets(article.url, `${title} · ${article.source || 'Tawin Newsreader'}`));
    els.shareContext.textContent = `Share “${title.slice(0, 90)}” or send the app to a friend.`;
  } else {
    els.shareArticleGroup.hidden = true;
    els.shareArticleTargets.innerHTML = '';
    els.shareContext.textContent = 'Send Tawin Newsreader to a friend.';
  }
  els.shareAppTargets.innerHTML = shareTargetMarkup(shareTargets(appUrl, 'Tawin Newsreader — free news, live radio and podcasts'));
  if (els.shareNativeBtn) els.shareNativeBtn.hidden = !navigator.share;
  state.shareFallbackUrl = article?.url || appUrl;
  openModal(els.shareModal);
}

async function copyShareLink() {
  const url = state.shareFallbackUrl || APP_SHARE_URL;
  try {
    await navigator.clipboard.writeText(url);
    showToast('Link copied.');
  } catch {
    showToast(url);
  }
}

async function nativeShare() {
  if (!navigator.share) return;
  const article = state.readerOpen ? state.readerArticle : null;
  try {
    await navigator.share({
      title: article?.title || 'Tawin Newsreader',
      text: article ? `${article.title} · ${article.source || 'Tawin Newsreader'}` : 'Tawin Newsreader — free news, live radio and podcasts',
      url: article?.url || APP_SHARE_URL,
    });
    closeModal(els.shareModal);
  } catch {
    // The person dismissed the system share sheet.
  }
}

function updateListenUi() {
  const visible = state.listeningActive || state.readerSpeaking;
  if (els.listenBar) els.listenBar.hidden = !visible;
  if (visible) {
    if (els.listenBarTitle) els.listenBarTitle.textContent = state.readerArticle?.title || 'Tawin Newsreader';
    if (els.listenPlayBtn) els.listenPlayBtn.textContent = state.listeningPaused ? 'Resume' : 'Pause';
    if (els.listenAutoNext) els.listenAutoNext.checked = state.listeningAutoNext;
    if (els.listenVoiceSelect) {
      const chinese = /^zh/i.test(state.readerSpeechLang);
      const browserEngine = state.piperVoiceId === 'browser';
      els.listenVoiceSelect.disabled = chinese && !browserEngine;
      els.listenVoiceSelect.title = chinese && !browserEngine
        ? 'Chinese articles use the in-app Mandarin voice'
        : '';
      if (!chinese || browserEngine) els.listenVoiceSelect.value = state.piperVoiceId;
    }
    if (els.listenRateSelect) els.listenRateSelect.value = String(state.piperRate);
    if (els.listenRateValue) els.listenRateValue.textContent = `${formatRate(state.piperRate)}×`;
    if (els.listenBarKicker && !els.listenBarKicker.textContent) {
      els.listenBarKicker.textContent = state.readerSpeechMode !== 'piper'
        ? 'Device voice'
        : (state.readerSpeechVoice.startsWith('server:') ? 'Server voice' : 'In-app voice');
    }
  }
  if (els.readerListenBtn) {
    els.readerListenBtn.textContent = state.readerSpeaking ? 'Stop' : 'Listen';
    els.readerListenBtn.setAttribute('aria-pressed', String(state.readerSpeaking));
    els.readerListenBtn.classList.toggle('is-speaking', state.readerSpeaking);
  }
}

function configureAudioSession() {
  // Tell iOS this is media playback, not a short effect. Without this the
  // system can stop narration when the screen blacks out or the phone locks.
  try {
    if ('audioSession' in navigator) navigator.audioSession.type = 'playback';
  } catch { /* older Safari */ }
  // Both media elements get the inline-playback treatment so iOS keeps
  // them going through lock/blackout instead of treating them as page media.
  for (const audio of [els.audioPlayer, els.piperAudio]) {
    if (!audio) continue;
    audio.setAttribute('playsinline', '');
    audio.setAttribute('webkit-playsinline', '');
    audio.setAttribute('x-webkit-airplay', 'allow');
  }
}

function unlockPiperAudio() {
  // One native audio element for every platform. Unlocking it inside the tap
  // lets later server chunks play without a second gesture and keeps the iOS
  // audio session alive across pauses, calls and screen locks.
  configureAudioSession();
  const audio = els.piperAudio;
  if (!audio) return;
  // Re-unlock on every Listen tap. iOS can drop the media session after a
  // call or lock screen even when the element worked earlier.
  try {
    audio.src = SILENT_WAV;
    const silentSrc = audio.src;
    const played = audio.play();
    if (played?.then) {
      played.then(() => {
        // A real speech chunk may already have replaced the silent source.
        // Never pause or clear that chunk while cleaning up the unlock.
        if (audio.src !== silentSrc) {
          audio.dataset.unlocked = '1';
          return;
        }
        audio.pause();
        audio.removeAttribute('src');
        audio.load();
        audio.dataset.unlocked = '1';
      }).catch(() => {});
    }
  } catch { /* playback will be attempted when the voice is ready */ }
}


function stopPiperAudio() {
  const audio = els.piperAudio;
  if (audio) {
    audio.onended = null;
    audio.onerror = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  }
  if (state.piperSource) {
    try { state.piperSource.onended = null; state.piperSource.stop(); } catch { /* already stopped */ }
    try { state.piperSource.disconnect(); } catch { /* already disconnected */ }
  }
  state.piperSource = null;
  state.piperBuffer = null;
  state.piperOffset = 0;
  state.piperStartedAt = 0;
  state.piperChunkPending = '';
  state.piperPendingUrl = '';
}

function resetSpeechPlayback() {
  state.readerSpeechToken += 1;
  state.readerSpeaking = false;
  state.listeningPaused = false;
  stopPiperAudio();
  state.readerSpeechQueue = [];
  state.readerSpeechIndex = 0;
  for (const value of state.readerSpeechCache.values()) {
    if (typeof value === 'string') URL.revokeObjectURL(value);
  }
  state.readerSpeechCache.clear();
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

function stopReaderSpeech() {
  safeSet('newsreader_voice_loading_at', '0');
  state.listeningToken += 1;
  state.listeningStartAttempts = 0;
  state.readerSpeechFullText = state.readerHasFullText;
  if (state.listeningRetryTimer) {
    clearTimeout(state.listeningRetryTimer);
    state.listeningRetryTimer = null;
  }
  try { state.speechQueue?.stop({ reset: true, silent: true }); } catch { /* already stopped */ }
  state.speechStarted = false;
  state.speechFallbackTried = false;
  resetSpeechPlayback();
  readerHighlightClear();
  listenProgressHide();
  clearListenSession();
  state.listeningActive = false;
  state.pendingListenResume = null;
  state.listeningArticleId = '';
  state.listeningPaused = false;
  if (els.listenBar) els.listenBar.hidden = true;
  updateListenUi();
  updateMediaSessionPlayback('none');
  setTimeout(applyPendingUpdate, 400);
}

function updatePiperMediaPosition() {
  if (!('mediaSession' in navigator) || !('setPositionState' in navigator.mediaSession)) return;
  if (isMobileDevice() && state.piperBuffer?.duration) {
    try {
      navigator.mediaSession.setPositionState({
        duration: state.piperBuffer.duration,
        playbackRate: state.piperRate || 1,
        position: Math.min(piperWebAudioProgress(), state.piperBuffer.duration),
      });
    } catch { /* optional */ }
    return;
  }
  const audio = els.piperAudio;
  const duration = audio?.duration;
  if (!Number.isFinite(duration) || duration <= 0) return;
  if (!state.readerSpeechVoice.startsWith('server:')) {
    readerHighlightWordProgress(audio.currentTime / duration);
  }
  try {
    navigator.mediaSession.setPositionState({
      duration,
      playbackRate: audio.playbackRate || 1,
      position: Math.min(Math.max(0, audio.currentTime), duration),
    });
  } catch { /* optional */ }
}

function switchToBrowserVoice(message) {
  if (state.audioFallbackTried) {
    stopReaderSpeech();
    showToast('No speech voice is available on this device. Try the browser voice or reload the app.');
    return;
  }
  releasePiper();
  state.piperVoiceId = 'browser';
  safeSet('newsreader_piper_voice', 'browser');
  safeSet('newsreader_piper_optin', '0');
  state.readerSpeechVoice = '';
  safeSet('newsreader_voice_loading_at', '0');
  state.readerSpeechMode = 'browser';
  state.readerSpeaking = true;
  showToast(message || 'In-app voice could not play here. Using the device voice.');
  updateListenUi();
  if (isMobileDevice()) {
    const text = `${state.readerArticle?.title || ''}. ${readerSpeechText()}`.replace(/\s+/g, ' ').trim();
    state.readerSpeechToken += 1;
    state.readerSpeaking = true;
    speakMobileBrowserText(text.slice(0, 12000), state.readerSpeechToken);
    return;
  }
  const chunk = state.readerSpeechQueue[state.readerSpeechIndex];
  if (chunk) speakBrowserChunk(chunk, state.readerSpeechToken);
}

function playPiperUrl(url, token) {
  const audio = els.piperAudio;
  if (!audio || !url) return false;
  audio.playsInline = true;
  audio.onplaying = () => {
    if (token !== state.readerSpeechToken) return;
    safeSet('newsreader_voice_loading_at', '0');
    setListenKicker(state.readerSpeechVoice.startsWith('server:') ? 'Server voice' : 'In-app voice');
    listenProgressActivate(listenCharsBefore(state.readerSpeechIndex), state.readerSpeechQueue[state.readerSpeechIndex]?.length || 0);
  };
  audio.onended = () => {
    if (token !== state.readerSpeechToken || state.listeningPaused) return;
    state.readerSpeechIndex += 1;
    speakNextChunk();
  };
  let failed = false;
  const fallback = (message) => {
    if (failed || token !== state.readerSpeechToken) return;
    failed = true;
    switchToBrowserVoice(message);
  };
  audio.onerror = () => fallback('The audio could not play on this device. Using the browser voice.');
  audio.src = url;
  audio.playbackRate = Math.max(0.5, Math.min(4, Number(state.piperRate) || 1));
  audio.preservesPitch = true;
  audio.play().catch((error) => {
    if (error?.name === 'NotAllowedError' || /gesture|interact/i.test(error?.message || '')) {
      // Keep the clip and the queue. A call, lock screen or app switch
      // interrupted autoplay; the next Play tap resumes this same chunk.
      state.listeningPaused = true;
      setListenKicker('Autoplay blocked · tap Play');
      listenProgressBlocked();
      updateMediaSessionPlayback('paused');
      updateListenUi();
      showToast('Audio is ready. Tap Play to resume where it stopped.', { duration: 9000 });
      return;
    }
    fallback('Mobile playback blocked the audio. Using the device voice.');
  });
  updatePiperMediaPosition();
  return true;
}

async function playPiperWebAudio(url, token) {
  const context = state.piperContext;
  if (!context || !url) throw new Error('Mobile audio is not unlocked');
  if (context.state !== 'running') await context.resume();
  const response = await fetch(url);
  if (!response.ok) throw new Error('Piper audio could not be loaded');
  const bytes = await response.arrayBuffer();
  const buffer = await context.decodeAudioData(bytes);
  if (token !== state.readerSpeechToken || !state.readerSpeaking || state.listeningPaused) return;

  const source = context.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = Math.max(0.5, Math.min(4, Number(state.piperRate) || 1));
  source.connect(context.destination);
  source.onended = () => {
    if (token !== state.readerSpeechToken || state.listeningPaused || state.piperSource !== source) return;
    state.piperSource = null;
    try { source.disconnect(); } catch { /* already disconnected */ }
    state.piperBuffer = null;
    state.piperOffset = 0;
    state.readerSpeechIndex += 1;
    speakNextChunk();
  };
  state.piperSource = source;
  state.piperBuffer = buffer;
  state.piperOffset = 0;
  state.piperStartedAt = context.currentTime;
  source.start(0);
  setListenKicker(state.readerSpeechVoice.startsWith('server:') ? 'Server voice' : 'In-app voice');
  safeSet('newsreader_voice_loading_at', '0');
  listenProgressActivate(listenCharsBefore(state.readerSpeechIndex), state.readerSpeechQueue[state.readerSpeechIndex]?.length || 0);
  updateMediaSessionPlayback('playing');
}

function pausePiperWebAudio(paused) {
  const context = state.piperContext;
  if (!context) return Promise.resolve();
  if (paused) return context.suspend();
  return context.resume();
}

function piperWebAudioProgress() {
  const context = state.piperContext;
  const buffer = state.piperBuffer;
  const source = state.piperSource;
  if (!context || !buffer || !source) return 0;
  const elapsed = Math.max(0, context.currentTime - state.piperStartedAt);
  return Math.min(buffer.duration, state.piperOffset + elapsed * (source.playbackRate.value || 1));
}

async function getPiperUrl(text, token) {
  if (state.readerSpeechVoice.startsWith('server:')) {
    const voice = state.readerSpeechVoice.slice(7);
    // Generate at natural speed and let the audio element change pace, so
    // changing the reader's speed never re-synthesises or doubles the rate.
    return `${REMOTE_DATA_BASE}/tts?text=${encodeURIComponent(text)}&voice=${encodeURIComponent(voice)}&rate=1`;
  }
  const key = `${state.readerSpeechVoice}|${text}`;
  if (state.readerSpeechCache.has(key)) return state.readerSpeechCache.get(key);
  const timeoutMs = isMobileDevice() ? 90000 : 60000;
  const promise = (async () => {
    const blob = await Promise.race([
      piperWav(text, state.readerSpeechVoice),
      new Promise((_, reject) => {
        setTimeout(() => reject(new Error('Piper voice timed out')), timeoutMs);
      }),
    ]);
    if (token !== state.readerSpeechToken) return null;
    const url = URL.createObjectURL(blob);
    state.readerSpeechCache.set(key, url);
    return url;
  })();
  state.readerSpeechCache.set(key, promise);
  if (state.readerSpeechCache.size > 8) {
    const oldestKey = state.readerSpeechCache.keys().next().value;
    const oldest = state.readerSpeechCache.get(oldestKey);
    if (typeof oldest === 'string') URL.revokeObjectURL(oldest);
    state.readerSpeechCache.delete(oldestKey);
  }
  try {
    return await promise;
  } catch (error) {
    state.readerSpeechCache.delete(key);
    throw error;
  }
}

function prefetchPiper(index, token) {
  const text = state.readerSpeechQueue[index];
  if (!text) return;
  getPiperUrl(text, token).then((url) => {
    if (typeof url === 'string' && /^https?:/i.test(url)) fetch(url, { cache: 'force-cache' }).catch(() => {});
  }).catch(() => {});
}

function speakBrowserChunk(chunk, token, immediate = false) {
  if (!('speechSynthesis' in window)) {
    stopReaderSpeech();
    return;
  }
  const utterance = new SpeechSynthesisUtterance(chunk);
  utterance.lang = state.readerSpeechLang;
  utterance.rate = Math.max(0.5, Math.min(4, (state.readerSpeechLang.startsWith('zh') ? 0.95 : 1) * state.piperRate));
  utterance.pitch = 1;
  const voices = window.speechSynthesis.getVoices?.() || [];
  const voice = voices.find((item) => item.lang === state.readerSpeechLang)
    || voices.find((item) => item.lang?.startsWith(state.readerSpeechLang.slice(0, 2)));
  if (voice) utterance.voice = voice;
  let advanced = false;
  let watchdog = null;
  let stalls = 0;
  utterance.onboundary = (event) => {
    if (typeof event.charIndex !== 'number' || token !== state.readerSpeechToken) return;
    const total = state.listenProgressTotal;
    if (!total) return;
    readerHighlightWordProgress(event.charIndex / Math.max(1, chunk.length));
    listenProgressPaint(((state.listenProgressBase + event.charIndex) / total) * 100);
  };
  const advance = () => {
    if (advanced) return;
    advanced = true;
    if (watchdog) clearTimeout(watchdog);
    if (token !== state.readerSpeechToken) return;
    state.readerSpeechIndex += 1;
    // Continue inside the utterance's onend call stack. A timer here breaks
    // the speech-session chain on iOS and stops after the first chunk.
    speakNextChunk(true);
  };
  const armWatchdog = () => {
    if (watchdog) clearTimeout(watchdog);
    watchdog = setTimeout(() => {
      if (token !== state.readerSpeechToken || advanced) return;
      if (state.listeningPaused) {
        armWatchdog();
        return;
      }
      // iOS sometimes never fires onend. Give it a few grace periods before
      // moving on so a stuck utterance cannot stop the whole article.
      if (window.speechSynthesis.speaking && stalls < 3) {
        stalls += 1;
        armWatchdog();
        return;
      }
      advance();
    }, Math.max(10000, Math.min(45000, chunk.length * 120)));
  };
  utterance.onend = advance;
  utterance.onerror = () => {
    if (watchdog) clearTimeout(watchdog);
    if (token === state.readerSpeechToken) stopReaderSpeech();
  };
  armWatchdog();
  const start = () => {
    if (token === state.readerSpeechToken && !advanced) {
      try { window.speechSynthesis.speak(utterance); } catch { /* handled by watchdog */ }
    }
  };
  if (immediate) {
    // Chained from the previous utterance's onend. Speaking straight away
    // keeps iOS's speech session alive; a timer breaks the gesture chain.
    start();
  } else {
    // A cancel() immediately before speak() can silently drop the utterance
    // on some mobile browsers. Give the engine a moment to settle.
    setTimeout(start, 80);
  }
}

const LISTEN_RESUME_KEY = 'newsreader_listen_resume';

function saveListenSession() {
  if (!state.listeningActive || !state.readerArticle) return;
  const article = state.readerArticle;
  try {
    safeSet(LISTEN_RESUME_KEY, JSON.stringify({
      article: {
        id: article.id,
        title: article.title,
        url: article.url || '',
        domain: article.domain || '',
        summary: String(article.summary || '').slice(0, 4000),
        source: article.source || '',
        pubDate: article.pubDate || '',
        image: article.image || '',
        libraryId: article.libraryId || '',
      },
      index: Number(state.readerSpeechIndex) || 0,
      total: state.speechQueue?.total || state.readerSpeechQueue.length || 0,
      chapter: state.readerLibraryDoc ? state.readerChapterIndex : 0,
      at: Date.now(),
    }));
  } catch { /* resume is best effort */ }
}

function clearListenSession() {
  try { localStorage.removeItem(LISTEN_RESUME_KEY); } catch { /* optional */ }
}

function savedListenSession(articleId = '') {
  try {
    const raw = safeGet(LISTEN_RESUME_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw);
    if (!saved?.article || (!saved.article.url && !saved.article.libraryId)) return null;
    if (Date.now() - Number(saved.at || 0) > 6 * 60 * 60 * 1000) {
      clearListenSession();
      return null;
    }
    if (articleId && saved.article.id !== articleId) return null;
    return saved;
  } catch {
    return null;
  }
}

function restoreListenSession() {
  if (state.readerOpen || state.listeningActive) return;
  const saved = savedListenSession();
  if (!saved) return;
  state.pendingListenResume = saved;
  openReader(saved.article);
  state.pendingListenResume = saved;
  setTimeout(() => {
    if (!state.pendingListenResume || state.listeningActive) return;
    showToast('Reopened your last story. Tap Listen to continue where you stopped.', { duration: 7000 });
    els.readerListenBtn?.classList.add('listen-resume-ready');
  }, 1400);
}

async function speakNextChunk(firstImmediate = false) {
  if (!state.readerSpeaking || state.listeningPaused) return;
  saveListenSession();
  const chunk = state.readerSpeechQueue[state.readerSpeechIndex];
  if (!chunk) {
    finishReaderSpeech();
    return;
  }
  const token = state.readerSpeechToken;
  readerHighlightText(chunk);
  if (state.readerSpeechMode !== 'piper') {
    listenProgressActivate(listenCharsBefore(state.readerSpeechIndex), chunk.length);
    speakBrowserChunk(chunk, token, firstImmediate);
    return;
  }
  const mobileChunkKey = isMobileDevice() ? `${token}:${state.readerSpeechIndex}` : '';
  if (mobileChunkKey && state.piperChunkPending === mobileChunkKey) return;
  if (mobileChunkKey) state.piperChunkPending = mobileChunkKey;
  try {
    setListenKicker(state.readerSpeechVoice.startsWith('server:') ? 'Server voice · preparing' : 'In-app voice · preparing');
    const url = await getPiperUrl(chunk, token);
    if (!url || token !== state.readerSpeechToken || !state.readerSpeaking) return;
    if (state.listeningPaused) {
      if (mobileChunkKey) state.piperPendingUrl = url;
      return;
    }
    setListenKicker(state.readerSpeechVoice.startsWith('server:') ? 'Server voice' : 'In-app voice');
    playPiperUrl(url, token);
    const server = state.readerSpeechVoice.startsWith('server:');
    if (!isMobileDevice() || server) {
      const ahead = server ? 3 : 1;
      for (let offset = 1; offset <= ahead; offset += 1) prefetchPiper(state.readerSpeechIndex + offset, token);
    }
  } catch {
    if (token !== state.readerSpeechToken) return;
    switchToBrowserVoice('In-app voice could not start. Using the device voice.');
  } finally {
    if (state.piperChunkPending && state.piperChunkPending.startsWith(`${token}:`)) {
      state.piperChunkPending = '';
    }
  }
}

function finishReaderSpeech() {
  listenProgressFinish();
  state.readerSpeaking = false;
  state.listeningPaused = false;
  state.readerSpeechQueue = [];
  state.readerSpeechIndex = 0;
  updateMediaSessionPlayback('none');
  updateListenUi();
  if (state.listeningActive && state.listeningAutoNext && state.readerSpeechFullText) {
    const token = state.listeningToken;
    setListenKicker('Next story…');
    setTimeout(() => {
      if (token === state.listeningToken && state.listeningActive && state.listeningAutoNext) {
        listeningStep(1, { auto: true });
      }
    }, 800);
    return;
  }
  stopReaderSpeech();
}

const ONLY_IN_APP_VOICE = { id: 'en_US-hfc_female-medium', label: 'American female' };

const SERVER_ENGINES = new Set([
  'server',
  'server-libritts',
  'server-libritts-f1',
  'server-libritts-f2',
  'server-libritts-f3',
  'server-libritts-m1',
  'server-libritts-m2',
  'server-libritts-m3',
  'server-libritts-high',
  'server-kokoro',
  'server-kokoro-male',
  'server-kokoro-uk',
  'server-kokoro-uk-male',
  'server-supertonic',
  'server-supertonic-male',
  'server-supertonic-id',
]);

const SERVER_VOICE_IDS = {
  'server-libritts': 'en_US-libritts_r-medium#0',
  'server-libritts-f1': 'en_US-libritts_r-medium#20',
  'server-libritts-f2': 'en_US-libritts_r-medium#150',
  'server-libritts-f3': 'en_US-libritts_r-medium#10',
  'server-libritts-m1': 'en_US-libritts_r-medium#50',
  'server-libritts-m2': 'en_US-libritts_r-medium#400',
  'server-libritts-m3': 'en_US-libritts_r-medium#300',
  'server-libritts-high': 'en_US-libritts-high',
  'server-kokoro': 'en_US-kokoro-heart',
  'server-kokoro-male': 'en_US-kokoro-michael',
  'server-kokoro-uk': 'en_GB-kokoro-emma',
  'server-kokoro-uk-male': 'en_GB-kokoro-george',
  'server-supertonic': 'en_US-supertonic-f1',
  'server-supertonic-male': 'en_US-supertonic-m1',
  'server-supertonic-id': 'id_ID-supertonic-f1',
};

function isKokoroEngine(value = state.piperVoiceId) {
  return /^server-kokoro/.test(value || '');
}

function isSupertonicEngine(value = state.piperVoiceId) {
  return /^server-supertonic/.test(value || '');
}

function isServerEngine(value = state.piperVoiceId) {
  return SERVER_ENGINES.has(value);
}

function serverVoiceFor(lang, engine = state.piperVoiceId) {
  const mobile = isMobileDevice();
  if (/^zh/i.test(lang || '')) return mobile ? 'zh_CN-huayan-x_low' : 'zh_CN-huayan-medium';
  if (/^(id|ms)/i.test(lang || '')) {
    return engine === 'server-supertonic-id' ? 'id_ID-supertonic-f1' : 'id_ID-news_tts-medium';
  }
  if (/^en/i.test(lang || '')) {
    // The desktop default uses the richer studio model; phones stay on medium.
    if (engine === 'server-libritts' && !mobile) return 'en_US-libritts-high';
    const selected = SERVER_VOICE_IDS[engine];
    if (selected) return selected;
    return mobile ? 'en_US-amy-low' : 'en_US-hfc_female-medium';
  }
  return '';
}

function serverTtsEndpoint(text) {
  const [voice, speaker] = String(state.speechServerVoice || 'en_US-amy-low').split('#');
  const speakerParam = speaker === undefined ? '' : `&speaker=${encodeURIComponent(speaker)}`;
  return `${REMOTE_DATA_BASE}/tts?text=${encodeURIComponent(text)}&voice=${encodeURIComponent(voice)}&rate=1${speakerParam}`;
}

async function previewSelectedVoice() {
  const article = state.readerArticle;
  const lang = detectSpeechLang(`${article?.title || ''} ${article?.summary || ''}`, article?.domain);
  const sample = /^(id|ms)/i.test(lang)
    ? 'Selamat pagi. Ini contoh suara untuk berita hari ini.'
    : (/^zh/i.test(lang) ? '早上好，这是今天的新闻朗读示例。' : 'This is how the news will sound today.');
  if (isServerEngine()) {
    const voice = serverVoiceFor(lang, state.piperVoiceId);
    if (!voice) { showToast('No preview is available for this voice.'); return; }
    state.speechServerVoice = voice;
    const [voiceId, speaker] = voice.split('#');
    const speakerParam = speaker === undefined ? '' : `&speaker=${encodeURIComponent(speaker)}`;
    const url = `${REMOTE_DATA_BASE}/tts?text=${encodeURIComponent(sample)}&voice=${encodeURIComponent(voiceId)}&rate=1${speakerParam}`;
    const audio = els.voicePreviewAudio;
    if (audio) {
      audio.pause();
      audio.src = url;
      audio.playbackRate = 1;
      audio.play().catch(() => showToast('Preview could not play. Tap Preview again.'));
      showToast('Playing voice preview…');
    }
    return;
  }
  if (state.piperVoiceId === 'browser') {
    if (!('speechSynthesis' in window)) return showToast('No device voice is available.');
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(sample);
    utterance.lang = lang;
    window.speechSynthesis.speak(utterance);
    return;
  }
  try {
    showToast('Preparing voice preview…');
    const blob = await piperWav(sample, piperVoiceFor(lang, state.piperVoiceId));
    const audio = els.voicePreviewAudio;
    if (!audio) return;
    audio.pause();
    audio.src = URL.createObjectURL(blob);
    audio.play().catch(() => showToast('Preview could not play. Tap Preview again.'));
  } catch {
    showToast('That voice is not available for a preview right now.');
  }
}

function ensureSpeechQueue() {
  if (state.speechQueue) return state.speechQueue;
  const tts = createWorkerSynthesizer({
    workerUrl: new URL('./speech-queue/speech-worker.js', import.meta.url),
    endpoint: (text) => serverTtsEndpoint(text),
    method: 'GET',
    buildBody: () => undefined,
    timeoutMs: 30000,
  });
  state.speechTts = tts;
  state.speechQueue = new SpeechQueue({
    synthesize: tts.synthesize,
    audio: els.piperAudio,
    chunkChars: isSupertonicEngine() ? 300 : (isKokoroEngine() ? 240 : (isMobileDevice() ? 280 : 400)),
    lookahead: isMobileDevice() ? 4 : 6,
    rate: state.piperRate,
    voice: 'server',
    cache: createClipCache({ maxBytes: 64 * 1024 * 1024, maxAgeMs: 30 * 24 * 60 * 60 * 1000 }),
    memoryClips: 14,
    loadTimeoutMs: 20000,
    maxRetries: 1,
    onState: handleSpeechQueueState,
    onSegment: handleSpeechQueueSegment,
    onSentence: handleSpeechQueueSentence,
    onProgress: handleSpeechQueueProgress,
    onBlocked: handleSpeechQueueBlocked,
    onError: handleSpeechQueueError,
  });
  return state.speechQueue;
}

function handleSpeechQueueState(queueState) {
  if (!state.listeningActive) return;
  if (queueState === 'loading') {
    if (!state.speechStarted) setListenKicker('Server voice · preparing');
    return;
  }
  if (queueState === 'playing') {
    state.speechStarted = true;
    state.listeningPaused = false;
    state.readerSpeaking = true;
    configureAudioSession();
    state.listenProgressLoading = false;
    if (els.listenProgress) {
      els.listenProgress.hidden = false;
      els.listenProgress.classList.remove('loading');
    }
    setListenKicker('Server voice');
    updateListenUi();
    updateMediaSessionPlayback('playing');
    return;
  }
  if (queueState === 'paused') {
    state.listeningPaused = true;
    setListenKicker('Paused · tap Play');
    updateListenUi();
    updateMediaSessionPlayback('paused');
    return;
  }
  if (queueState === 'blocked') {
    state.listeningPaused = true;
    setListenKicker('Autoplay blocked · tap Play');
    listenProgressBlocked();
    updateListenUi();
    updateMediaSessionPlayback('paused');
    return;
  }
  if (queueState === 'ended') {
    state.readerSpeaking = false;
    finishReaderSpeech();
  }
}

function handleSpeechQueueSegment({ index = 0, total = 0 } = {}) {
  if (!state.listeningActive) return;
  state.readerSpeechIndex = index;
  state.speechTotal = total;
  saveListenSession();
}

function handleSpeechQueueSentence({ index = 0 } = {}) {
  if (!state.listeningActive) return;
  try { ensureReaderHighlighter()?.sentence(index); } catch { /* optional */ }
}

function handleSpeechQueueProgress({
  index = 0, total = 0, position = 0, duration = 0,
  sentenceIndex = -1, sentenceFraction = 0,
} = {}) {
  if (!state.listeningActive || !state.speechStarted || !total) return;
  const fraction = duration > 0 ? Math.max(0, Math.min(1, position / duration)) : 0;
  state.listenProgressLoading = false;
  if (sentenceIndex >= 0) {
    try { ensureReaderHighlighter()?.word(sentenceIndex, sentenceFraction); } catch { /* optional */ }
  }
  listenProgressPaint(Math.min(99, ((index + fraction) / total) * 100));
}

function handleSpeechQueueBlocked() {
  state.listeningPaused = true;
  setListenKicker('Autoplay blocked · tap Play');
  listenProgressBlocked();
  updateListenUi();
  updateMediaSessionPlayback('paused');
  showToast('Audio is ready. Tap Play to resume where it stopped.', { duration: 9000 });
}

function handleSpeechQueueError(error) {
  if (!state.listeningActive) return;
  console.warn('Server speech failed', error);
  fallbackToDeviceVoice('The server voice failed. Using the device voice.');
}

function fallbackToDeviceVoice(message) {
  if (state.speechFallbackTried) return;
  state.speechFallbackTried = true;
  try { state.speechQueue?.stop({ reset: true, silent: true }); } catch { /* already stopped */ }
  state.piperVoiceId = 'browser';
  safeSet('newsreader_piper_voice', 'browser');
  safeSet('newsreader_piper_optin', '0');
  showToast(message);
  startListening(state.readerArticle, { autoNext: state.listeningAutoNext });
}

function startServerSpeech() {
  const article = state.readerArticle;
  if (!article) return false;
  const text = readerSpeechText().replace(/\s+/g, ' ').trim();
  if (text.length < 30) return false;
  const lang = detectSpeechLang(text, article.domain);
  const voice = serverVoiceFor(lang, state.piperVoiceId);
  if (!voice) return false;
  if (state.listeningRetryTimer) {
    clearTimeout(state.listeningRetryTimer);
    state.listeningRetryTimer = null;
  }
  state.speechFallbackTried = false;
  state.speechStarted = false;
  state.speechServerVoice = voice;
  state.readerSpeechLang = lang;
  state.readerSpeechMode = 'piper';
  state.readerSpeechVoice = `server:${voice}`;
  state.readerSpeechFullText = true;
  state.readerSpeechTotalChars = text.length;
  state.readerSpeechQueue = [];
  state.speechTotal = 0;
  state.readerSpeaking = true;
  state.listeningActive = true;
  state.listeningPaused = false;
  state.listeningArticleId = article.id;
  state.listenProgressLoading = true;
  const queue = ensureSpeechQueue();
  queue.chunkChars = isSupertonicEngine() ? 300 : (isKokoroEngine() ? 240 : (isMobileDevice() ? 280 : 400));
  queue.setRate(state.piperRate);
  queue.setVoice(`server:${voice}`);
  const resume = state.pendingListenResume;
  const same = resume && resume.article?.id === article.id;
  const startIndex = same ? Math.max(0, Number(resume.index) || 0) : 0;
  if (same) state.pendingListenResume = null;
  state.readerSpeechIndex = startIndex;
  setListenKicker('Server voice · preparing');
  listenProgressLoading('Preparing server voice…');
  updateListenUi();
  updateListeningMediaSession();
  // Build the DOM sentence map once and feed the exact same sentences to the
  // queue, so onSentence/onProgress indices line up with the highlighted ranges.
  const highlighter = ensureReaderHighlighter();
  const sentenceTexts = highlighter ? highlighter.rebuild().map((sentence) => sentence.text) : [];
  highlighter?.setFollow(true);
  queue.load(sentenceTexts.length ? sentenceTexts : text, { start: startIndex, autoplay: true });
  saveListenSession();
  return true;
}

function detectSpeechLang(text, domain = '') {
  if (/[\u3400-\u9fff]/.test(text)) return 'zh-CN';
  const host = String(domain || '').toLowerCase();
  const sample = String(text || '').slice(0, 1800).toLowerCase();

  const english = (sample.match(/\b(the|and|of|to|in|a|is|that|for|it|as|with|was|on|are|be|this|by|from|at|or|an|not|have|has|but|they|you|we|he|she|will|would|can|about|after|before|more|than|said|new|over|its|their|his|her|which|who|when|where|why|how|all|also|just|up|out|into|if|so)\b/g) || []).length;
  const msHits = (sample.match(/\b(polis|wang|syarikat|kerajaan|siasatan|kerana|boleh|bahawa|sahaja|semalam|esok|kereta|basikal|pejabat|ialah|tak|awak|encik|cik|turut|berikutan|premis|dijangka)\b/g) || []).length;
  const idHits = (sample.match(/\b(polisi|uang|perusahaan|pemerintah|penyelidikan|karena|bisa|bahwa|saja|kemarin|besok|mobil)\b/g) || []).length;
  const shared = (sample.match(/\b(dan|yang|tidak|dengan|untuk|dari|dalam|pada|akan|ini|itu|saya|kami|mereka|kita|juga|lebih|tahun|hari|baru|kata|berita|negara|rakyat|menteri)\b/g) || []).length;

  if (english >= 4 && english >= (msHits + idHits + 1) * 2) return 'en-US';
  if (msHits >= 2 && msHits > idHits) return 'ms-MY';
  if (idHits >= 2 && idHits > msHits) return 'id-ID';
  if (msHits === 1 && idHits === 0 && english < 4) return 'ms-MY';
  if (idHits === 1 && msHits === 0 && english < 4) return 'id-ID';
  if (shared >= 4 && english < 3) {
    if (host.endsWith('.id')) return 'id-ID';
    if (host.endsWith('.my') || host.endsWith('.sg')) return 'ms-MY';
  }
  return 'en-US';
}

function warmInAppVoice(article) {
  if (state.skipWarm || isMobileDevice()) return;
  if (state.piperVoiceId === 'browser' || isServerEngine()) return;
  try { if (navigator.connection?.saveData) return; } catch { /* optional */ }
  const lang = detectSpeechLang(`${article?.title || ''} ${article?.summary || ''}`, article?.domain);
  if (!piperSupports(lang)) return;
  const startedAt = Date.now();
  safeSet('newsreader_voice_warm_at', String(startedAt));
  warmPiper(lang, state.piperVoiceId)
    .then((ok) => {
      if (ok) safeSet('newsreader_voice_warm_at', '0');
    })
    .catch(() => { /* Listen will retry and fall back if needed */ });
}

function scheduleListenRetry() {
  if (state.listeningRetryTimer) clearTimeout(state.listeningRetryTimer);
  const retryToken = state.listeningToken;
  state.listeningRetryTimer = setTimeout(() => {
    state.listeningRetryTimer = null;
    if (retryToken === state.listeningToken && state.listeningActive && !state.readerSpeaking) {
      startReaderSpeech();
    }
  }, 1000);
}

function startReaderSpeech({ allowSummary = false, keepEngine = false } = {}) {
  if (!state.readerArticle) return;
  // Give the full extraction a chance, but do not wait forever. If the
  // publisher only supplies a short summary, read that instead of jumping
  // straight to the next story.
  if (state.listeningActive && !state.readerReady && !allowSummary && state.listeningStartAttempts < 45) {
    state.listeningStartAttempts += 1;
    setListenKicker('Preparing audio…');
    scheduleListenRetry();
    return;
  }
  const text = readerSpeechText().replace(/\s+/g, ' ').trim();
  if (text.length < 30) {
    if (state.listeningActive && state.listeningStartAttempts < 45) {
      state.listeningStartAttempts += 1;
      setListenKicker('Preparing audio…');
      scheduleListenRetry();
      return;
    }
    showToast('There is not enough text to read aloud.');
    stopReaderSpeech();
    return;
  }
  state.listeningStartAttempts = 0;
  if (state.listeningRetryTimer) {
    clearTimeout(state.listeningRetryTimer);
    state.listeningRetryTimer = null;
  }
  if (keepEngine) {
    // Continuing straight from the headline prelude: never cancel, or iOS
    // ends the speech session and refuses the next utterance.
    state.readerSpeechToken += 1;
    state.readerSpeechQueue = [];
    state.readerSpeechIndex = 0;
  } else {
    resetSpeechPlayback();
  }
  state.readerSpeechLang = detectSpeechLang(text, state.readerArticle?.domain);
  const serverVoice = isServerEngine() ? serverVoiceFor(state.readerSpeechLang, state.piperVoiceId) : '';
  const canServer = Boolean(serverVoice && els.piperAudio);
  const canPiper = state.piperVoiceId !== 'browser' && !isServerEngine()
    && piperSupports(state.readerSpeechLang) && Boolean(els.piperAudio);
  state.readerSpeechVoice = canServer
    ? `server:${serverVoice}`
    : (canPiper ? piperVoiceFor(state.readerSpeechLang, state.piperVoiceId) : '');
  state.readerSpeechMode = state.readerSpeechVoice ? 'piper' : 'browser';
  state.readerSpeaking = true;
  state.listeningActive = true;
  state.listeningPaused = false;
  state.listeningArticleId = state.readerArticle?.id || state.listeningArticleId;
  const sentences = text.match(/[^.!?。！？]+[.!?。！？]?/g) || [text];
  const chunks = [];
  let current = '';
  const chunkLimit = isServerEngine()
    ? (isMobileDevice() ? 280 : 400)
    : (state.piperVoiceId !== 'browser' && isMobileDevice() ? 120 : 200);
  for (const sentence of sentences) {
    if ((current + sentence).length > chunkLimit && current) {
      chunks.push(current.trim());
      current = sentence;
    } else {
      current += sentence;
    }
  }
  if (current.trim()) chunks.push(current.trim());
  state.readerSpeechQueue = chunks.filter(Boolean);
  state.readerSpeechIndex = 0;
  const resume = state.pendingListenResume;
  if (resume && !keepEngine && resume.article?.id === state.readerArticle?.id && state.readerSpeechQueue.length) {
    const index = Math.max(0, Math.min(state.readerSpeechQueue.length - 1, Number(resume.index) || 0));
    state.readerSpeechIndex = index;
    state.pendingListenResume = null;
    els.readerListenBtn?.classList.remove('listen-resume-ready');
    if (index > 0) showToast('Resuming where you stopped.');
  }
  state.readerSpeechTotalChars = state.readerSpeechQueue.reduce((sum, chunk) => sum + chunk.length, 0);
  state.listenProgressTotal = state.readerSpeechTotalChars;
  if (!els.audioDock.hidden) closeAudioDock();
  setListenKicker(state.readerSpeechMode !== 'piper' ? 'Device voice' : (state.readerSpeechVoice.startsWith('server:') ? 'Server voice · starting' : 'In-app voice · starting'));
  updateListenUi();
  updateListeningMediaSession();
  if (state.readerSpeechMode === 'browser' && isMobileDevice()) {
    // One utterance avoids the iOS gap between chunks, which can silently
    // end playback. Keep it under a safe length.
    speakMobileBrowserText(text.slice(0, 12000), state.readerSpeechToken);
    return;
  }
  if (state.readerSpeechMode === 'browser') {
    listenProgressStart(state.readerSpeechTotalChars, 0, state.readerSpeechQueue[0]?.length || 0);
  } else {
    listenProgressLoading(state.readerSpeechVoice.startsWith('server:') ? 'Preparing server voice…' : 'Preparing in-app voice…');
  }
  if (state.readerSpeechMode === 'piper') {
    const piperToken = state.readerSpeechToken;
    const server = state.readerSpeechVoice.startsWith('server:');
    const startedAt = Date.now();
    safeSet('newsreader_voice_loading_at', String(startedAt));
    const countdown = setInterval(() => {
      if (piperToken !== state.readerSpeechToken || !state.readerSpeaking) {
        clearInterval(countdown);
        return;
      }
      if (state.listeningPaused) {
        clearInterval(countdown);
        return;
      }
      if (state.piperSource || (els.piperAudio && !els.piperAudio.paused)) {
        clearInterval(countdown);
        return;
      }
      const seconds = Math.round((Date.now() - startedAt) / 1000);
      setListenKicker(server
        ? 'Server voice · preparing'
        : (seconds > 4 ? `In-app voice · first-use download ${seconds}s` : 'In-app voice · preparing'));
    }, 1000);
    const piperTimeout = server ? 15000 : (isMobileDevice() ? 90000 : 60000);
    setTimeout(() => {
      clearInterval(countdown);
      if (piperToken !== state.readerSpeechToken || !state.readerSpeaking || state.listeningPaused) return;
      if (state.readerSpeechMode !== 'piper') return;
      if (state.piperSource || (els.piperAudio && !els.piperAudio.paused)) return;
      if (server && state.piperBuffer && piperWebAudioProgress() > 0.1) return;
      switchToBrowserVoice(server
        ? 'The server voice did not start. Using the device voice.'
        : 'The in-app voice is taking too long. Using the device voice.');
    }, piperTimeout);
  }
  speakNextChunk(keepEngine);
}

/* Mobile Safari and Chrome only allow the first speak() inside the tap.
   Everything after that is chained from onend without cancel() or timers. */
function speakMobileBrowserText(text, token) {
  if (!text || token !== state.readerSpeechToken || !state.readerSpeaking) return;
  listenProgressStart(text.length, 0, text.length);
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = state.readerSpeechLang;
  utterance.rate = Math.max(0.5, Math.min(4, (state.readerSpeechLang.startsWith('zh') ? 0.95 : 1) * state.piperRate));
  utterance.pitch = 1;
  utterance.volume = 1;
  const voices = window.speechSynthesis.getVoices?.() || [];
  const voice = voices.find((item) => item.lang === state.readerSpeechLang)
    || voices.find((item) => item.lang?.startsWith(state.readerSpeechLang.slice(0, 2)));
  if (voice) utterance.voice = voice;
  let started = false;
  utterance.onstart = () => { started = true; };
  utterance.onboundary = (event) => {
    if (typeof event.charIndex === 'number' && token === state.readerSpeechToken) {
      listenProgressPaint((event.charIndex / Math.max(1, text.length)) * 100);
    }
  };
  utterance.onend = () => {
    if (token !== state.readerSpeechToken) return;
    finishReaderSpeech();
  };
  utterance.onerror = () => {
    if (token !== state.readerSpeechToken) return;
    usePiperFallback('Device voice stopped. Trying the in-app voice.');
  };
  try {
    window.speechSynthesis.speak(utterance);
  } catch {
    usePiperFallback('Device voice is unavailable. Trying the in-app voice.');
    return;
  }
  setTimeout(() => {
    if (token !== state.readerSpeechToken || started) return;
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) return;
    usePiperFallback('Device voice did not start. Trying the in-app voice.');
  }, 3500);
}

function startMobileListening(article) {
  if (!('speechSynthesis' in window) || typeof SpeechSynthesisUtterance !== 'function') return false;
  state.listenPreludeToken += 1;
  state.listenPreludeActive = false;
  state.listenReadyPending = false;
  state.readerSpeechMode = 'browser';
  state.readerSpeechLang = detectSpeechLang(`${article?.title || ''} ${article?.summary || ''}`, article?.domain);
  state.readerSpeechToken += 1;
  state.readerSpeaking = true;
  setListenKicker('Browser voice');
  updateListenUi();
  updateListeningMediaSession();
  const spoken = readerSpeechText().replace(/\s+/g, ' ').trim();
  const lead = String(article?.title || 'Reading article').trim();
  if (state.pendingListenResume?.article?.id === article?.id) state.pendingListenResume = null;
  if (state.readerReady && spoken.length >= 200) {
    speakMobileBrowserText(`${lead}. ${spoken}`, state.readerSpeechToken);
    return true;
  }
  // Headline first so the tap is never silent. The headline's onend chains
  // straight into the article, by which time the full text is ready.
  const utterance = new SpeechSynthesisUtterance(`${lead}.`);
  utterance.lang = state.readerSpeechLang;
  utterance.rate = Math.max(0.5, Math.min(4, state.piperRate));
  utterance.volume = 1;
  const voices = window.speechSynthesis.getVoices?.() || [];
  const voice = voices.find((item) => item.lang === state.readerSpeechLang)
    || voices.find((item) => item.lang?.startsWith(state.readerSpeechLang.slice(0, 2)));
  if (voice) utterance.voice = voice;
  let started = false;
  utterance.onstart = () => { started = true; };
  utterance.onend = () => {
    if (!state.listeningActive) return;
    state.listenReadyPending = false;
    startReaderSpeech({ allowSummary: state.readerReady, keepEngine: true });
  };
  utterance.onerror = () => {
    if (state.listeningActive) usePiperFallback('Device voice stopped. Trying the in-app voice.');
  };
  try {
    window.speechSynthesis.speak(utterance);
  } catch {
    return false;
  }
  setTimeout(() => {
    if (state.readerSpeechToken && !started && !window.speechSynthesis.speaking && !window.speechSynthesis.pending && state.listeningActive && !state.audioFallbackTried) {
      usePiperFallback('Device voice did not start. Trying the in-app voice.');
    }
  }, 3500);
  return true;
}

function waitForReaderReady(timeoutMs = 12000) {
  if (state.readerReady) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    state.readerReadyWaiters.push(finish);
    setTimeout(finish, timeoutMs);
  });
}

function markReaderReady() {
  state.readerReady = true;
  const waiters = state.readerReadyWaiters;
  state.readerReadyWaiters = [];
  waiters.forEach((resolve) => resolve());
}

function visibleArticleList() {
  return filterRecentNewsForTopic(state.articles, getTopic(state.topicId))
    .filter((article) => article?.url && article?.title && !article.video);
}

function listeningStep(direction, { auto = false } = {}) {
  const list = visibleArticleList();
  if (!list.length) {
    stopReaderSpeech();
    return;
  }
  let index = list.findIndex((article) => article.id === (state.readerArticle?.id || state.listeningArticleId));
  if (index < 0) index = 0;
  let nextIndex = index + direction;
  if (auto && (nextIndex < 0 || nextIndex >= list.length)) {
    stopReaderSpeech();
    showToast('End of stories.');
    return;
  }
  if (nextIndex < 0) nextIndex = list.length - 1;
  if (nextIndex >= list.length) nextIndex = 0;
  const next = list[nextIndex];
  if (!next) return;
  startListening(next);
}

function usePiperFallback(message) {
  if (state.audioFallbackTried) return false;
  state.audioFallbackTried = true;
  state.listenPreludeActive = false;
  state.listenReadyPending = false;
  state.piperVoiceId = ONLY_IN_APP_VOICE.id;
  safeSet('newsreader_piper_voice', state.piperVoiceId);
  state.readerSpeechMode = 'piper';
  state.readerSpeechVoice = piperVoiceFor(state.readerSpeechLang, state.piperVoiceId);
  state.readerSpeaking = true;
  unlockPiperAudio();
  setListenKicker('In-app voice');
  showToast(message || 'Device voice is unavailable. Trying the in-app voice.');
  startReaderSpeech({ allowSummary: state.readerReady });
  return true;
}

function finishBrowserPrelude(token) {
  if (token !== state.listenPreludeToken) return;
  const started = state.listenPreludeStarted;
  state.listenPreludeStarted = false;
  state.listenPreludeActive = false;
  if (!state.listeningActive) return;
  if (!started && !state.audioFallbackTried) {
    usePiperFallback('Device voice is not starting. Trying the in-app voice.');
    return;
  }
  state.listenReadyPending = false;
  // Do not cancel. The headline utterance has ended; continuing from its
  // onend keeps the speech session alive on iOS.
  startReaderSpeech({ allowSummary: state.readerReady, keepEngine: true });
}

function startBrowserPrelude(article) {
  if (!('speechSynthesis' in window)) return false;
  state.listenPreludeToken += 1;
  const token = state.listenPreludeToken;
  state.listenPreludeActive = true;
  state.listenPreludeStarted = false;
  state.listenReadyPending = false;
  state.readerSpeechMode = 'browser';
  state.readerSpeechLang = detectSpeechLang(article?.title || '');
  state.readerSpeaking = true;
  updateListenUi();
  setListenKicker('Browser voice');
  const text = String(article?.title || 'Reading article').trim().replace(/\s+/g, ' ');
  const utterance = new SpeechSynthesisUtterance(`${text}.`);
  utterance.lang = state.readerSpeechLang;
  utterance.rate = Math.max(0.5, Math.min(4, state.piperRate));
  utterance.volume = 1;
  const voices = window.speechSynthesis.getVoices?.() || [];
  const voice = voices.find((item) => item.lang === state.readerSpeechLang)
    || voices.find((item) => item.lang?.startsWith(state.readerSpeechLang.slice(0, 2)));
  if (voice) utterance.voice = voice;
  utterance.onstart = () => { state.listenPreludeStarted = true; };
  let done = false;
  const finish = () => {
    if (done) return;
    done = true;
    finishBrowserPrelude(token);
  };
  utterance.onend = finish;
  utterance.onerror = finish;
  // Only give up when the engine truly never started. Never cancel a prelude
  // that is already speaking — that is what silenced mobile playback before.
  setTimeout(() => {
    if (done) return;
    if (window.speechSynthesis.speaking || window.speechSynthesis.pending) {
      state.listenPreludeStarted = true;
      return;
    }
    finish();
  }, 4000);
  // Some engines never fire onend for the headline. Queue the article after a
  // generous wait instead of leaving the reader stuck on the loading bar.
  setTimeout(() => {
    if (!done) finish();
  }, 9000);
  try {
    window.speechSynthesis.speak(utterance);
  } catch {
    return false;
  }
  return true;
}

function startListening(article, { autoNext = state.listeningAutoNext } = {}) {
  const target = article || state.readerArticle;
  if (!target) {
    showToast('No story is open to listen to.');
    return;
  }
  const useBrowser = state.piperVoiceId === 'browser';
  state.audioFallbackTried = false;
  if (state.pendingListenResume && state.pendingListenResume.article?.id !== target.id) {
    state.pendingListenResume = null;
    clearListenSession();
  }
  const same = state.readerOpen && state.readerArticle?.id === target.id;
  if (!same) openReader(target);
  if (!useBrowser) unlockPiperAudio();
  state.listeningToken += 1;
  state.listeningStartAttempts = 0;
  if (state.listeningRetryTimer) {
    clearTimeout(state.listeningRetryTimer);
    state.listeningRetryTimer = null;
  }
  const token = state.listeningToken;
  state.listeningAutoNext = autoNext;
  state.listeningActive = true;
  state.listeningPaused = false;
  state.listeningArticleId = target.id;
  readerFollow = true;
  podcastWantPlaying = false;
  clearPodcastStallTimer();
  els.audioPlayer.pause();
  state.player.playing = false;
  updateDockControls();
  setListenKicker(useBrowser ? 'Browser voice' : 'Preparing audio…');
  updateListenUi();
  listenProgressLoading(useBrowser ? 'Preparing device voice…' : (isServerEngine() ? 'Preparing server voice…' : 'Preparing in-app voice…'));

  if (useBrowser) {
    // Phones need the very first utterance inside the tap. On a phone the
    // headline and article are spoken as one continuous mobile utterance.
    if (isMobileDevice() && 'speechSynthesis' in window) {
      if (!startMobileListening(target)) {
        usePiperFallback('Device voice is unavailable. Trying the in-app voice.');
      }
      return;
    }
    const browserPrelude = startBrowserPrelude(target);
    if (!browserPrelude) {
      setTimeout(() => {
        if (state.listeningActive) usePiperFallback('Device voice is unavailable. Trying the in-app voice.');
      }, 100);
    }
    const ready = same && state.readerReady ? Promise.resolve() : waitForReaderReady(12000);
    ready.then(() => {
      if (token !== state.listeningToken || !state.listeningActive) return;
      if (state.audioFallbackTried) return;
      if (state.listenPreludeActive) {
        state.listenReadyPending = true;
        return;
      }
      startReaderSpeech({ allowSummary: true });
    });
    return;
  }

  if (isServerEngine()) {
    state.speechFallbackTried = false;
    const ready = same && state.readerReady ? Promise.resolve() : waitForReaderReady(12000);
    ready.then(() => {
      if (token !== state.listeningToken || !state.listeningActive) return;
      if (!startServerSpeech()) {
        fallbackToDeviceVoice('The server voice is not available for this story. Using the device voice.');
      }
    });
    return;
  }

  const ready = same && state.readerReady ? Promise.resolve() : waitForReaderReady(12000);
  ready.then(() => {
    if (token !== state.listeningToken || !state.listeningActive) return;
    if (state.audioFallbackTried) return;
    startReaderSpeech({ allowSummary: state.readerReady });
  });
}

function toggleListeningPause() {
  if (!state.readerSpeaking) return;
  if (isServerEngine() && state.speechQueue) {
    state.speechQueue.toggle();
    return;
  }
  if (state.listeningPaused) {
    state.listeningPaused = false;
    if (state.listenProgressPauseAt) {
      state.listenProgressStart += Date.now() - state.listenProgressPauseAt;
      state.listenProgressPauseAt = 0;
    }
    if (state.readerSpeechMode === 'piper') {
      if (state.piperPendingUrl) {
        const url = state.piperPendingUrl;
        state.piperPendingUrl = '';
        playPiperUrl(url, state.readerSpeechToken);
      } else if (els.piperAudio?.src) {
        els.piperAudio.play().catch((error) => {
          if (error?.name === 'NotAllowedError' || /gesture|interact/i.test(error?.message || '')) {
            state.listeningPaused = true;
            setListenKicker('Autoplay blocked · tap Play');
            listenProgressBlocked();
            updateMediaSessionPlayback('paused');
            updateListenUi();
            return;
          }
          switchToBrowserVoice('Mobile playback blocked the audio. Using the device voice.');
        });
      } else if (!state.piperChunkPending) {
        speakNextChunk();
      }
    } else if (state.readerSpeechMode === 'browser' && 'speechSynthesis' in window) {
      window.speechSynthesis.resume();
    } else {
      speakNextChunk();
    }
    updateMediaSessionPlayback('playing');
  } else {
    if (state.readerSpeechMode === 'piper') {
      els.piperAudio?.pause();
    } else if (state.readerSpeechMode === 'browser' && 'speechSynthesis' in window) {
      window.speechSynthesis.pause();
    }
    state.listenProgressPauseAt = Date.now();
    state.listeningPaused = true;
    updateMediaSessionPlayback('paused');
  }
  updateListenUi();
}

function initPiperControls() {
  let savedVoice = safeGet('newsreader_piper_voice');
  const migrated = safeGet('newsreader_listen_engine_v2');
  const serverMigrated = safeGet('newsreader_listen_engine_v3');
  const libriMigrated = safeGet('newsreader_listen_engine_v4');
  if (/^server-malay/i.test(savedVoice || '')) {
    savedVoice = 'server-libritts';
    safeSet('newsreader_piper_voice', savedVoice);
  }
  const engineChoice = safeGet('newsreader_piper_optin');
  const explicitChoice = engineChoice === '1' || engineChoice === '0';
  if (!libriMigrated) {
    // LibriVox/LibriTTS is the default narration voice. The first run of
    // this build moves every reader onto it once; the voice menu still
    // allows switching to the American, in-app or device voices.
    state.piperVoiceId = 'server-libritts';
    safeSet('newsreader_piper_voice', 'server-libritts');
    safeSet('newsreader_piper_optin', '0');
    safeSet('newsreader_listen_engine_v2', '1');
    safeSet('newsreader_listen_engine_v3', '1');
    safeSet('newsreader_listen_engine_v4', '1');
  } else if (!serverMigrated) {
    // The server voice streams ready-made audio, so a phone never loads the
    // neural model that made iOS reload before speaking. This runs once;
    // afterwards the reader's own voice choice is respected.
    state.piperVoiceId = 'server';
    safeSet('newsreader_piper_voice', 'server');
    safeSet('newsreader_piper_optin', '0');
    safeSet('newsreader_listen_engine_v2', '1');
    safeSet('newsreader_listen_engine_v3', '1');
  } else if (!migrated) {
    // The in-app synthesiser is the default on capable devices. iOS and
    // low-memory phones get the device voice, because loading the neural
    // model there can reload the page before playback starts.
    state.piperVoiceId = preferDeviceVoice() ? 'browser' : defaultPiperVoice();
    safeSet('newsreader_piper_voice', state.piperVoiceId);
    safeSet('newsreader_listen_engine_v2', '1');
    safeSet('newsreader_piper_optin', state.piperVoiceId === 'browser' ? '0' : '1');
  } else if (savedVoice === 'browser' || isServerEngine(savedVoice) || PIPER_VOICES.some((voice) => voice.id === savedVoice)) {
    state.piperVoiceId = savedVoice;
    // Older editions defaulted to the system voice. Move those readers to
    // the in-app engine only where it is safe to load the model.
    if (!explicitChoice && savedVoice === 'browser' && !preferDeviceVoice()) {
      state.piperVoiceId = defaultPiperVoice();
      safeSet('newsreader_piper_voice', state.piperVoiceId);
    }
  } else {
    state.piperVoiceId = preferDeviceVoice() ? 'browser' : defaultPiperVoice();
    safeSet('newsreader_piper_voice', state.piperVoiceId);
  }
  const allowedVoice = new Set(['server-libritts', 'browser', ONLY_IN_APP_VOICE.id]);
  if (!allowedVoice.has(state.piperVoiceId)) {
    state.piperVoiceId = 'server-libritts';
    safeSet('newsreader_piper_voice', state.piperVoiceId);
    safeSet('newsreader_piper_optin', '0');
  }
  const warmAt = Number(safeGet('newsreader_voice_warm_at') || 0);
  if (warmAt && Date.now() - warmAt < 4 * 60 * 1000) {
    // Opening the reader previously ended in a reload while the model was
    // warming up. Do not repeat that; load only when Listen is pressed.
    state.skipWarm = true;
    safeSet('newsreader_voice_warm_at', '0');
  }
  const loadingAt = Number(safeGet('newsreader_voice_loading_at') || 0);
  if (loadingAt && Date.now() - loadingAt < 4 * 60 * 1000 && state.piperVoiceId !== 'browser' && !isServerEngine()) {
    // The last session ended while the neural model was loading, most likely
    // because the browser reloaded the tab for memory. Do not trap the reader
    // in that loop: use the device voice until they choose the in-app voice.
    state.piperVoiceId = 'browser';
    safeSet('newsreader_piper_voice', 'browser');
    safeSet('newsreader_piper_optin', '0');
    safeSet('newsreader_voice_loading_at', '0');
    setTimeout(() => {
      try { showToast('The in-app voice could not start on this device. Using the device voice.'); } catch { /* optional */ }
    }, 2500);
  }
  const savedRate = Number(safeGet('newsreader_piper_rate'));
  if (Number.isFinite(savedRate) && savedRate >= 0.5 && savedRate <= 4) state.piperRate = savedRate;
  if (els.listenVoiceSelect) {
    els.listenVoiceSelect.innerHTML = `<option value="server-libritts">LibriVox default</option>`
      + `<option value="${esc(ONLY_IN_APP_VOICE.id)}">In-app · ${esc(ONLY_IN_APP_VOICE.label)}</option>`
      + `<option value="browser">Device voice</option>`;
    els.listenVoiceSelect.value = state.piperVoiceId;
  }
  if (els.listenRateSelect) els.listenRateSelect.value = String(state.piperRate);
  if (els.listenRateValue) els.listenRateValue.textContent = `${formatRate(state.piperRate)}×`;
}

function setPiperVoice(voiceId) {
  if (!['server-libritts', 'browser', ONLY_IN_APP_VOICE.id].includes(voiceId)) return;
  const server = voiceId === 'server-libritts';
  if (voiceId === 'browser' || server) releasePiper();
  if (voiceId !== 'browser' && !server && preferDeviceVoice()) {
    showToast('In-app voice needs more memory. If this phone reloads while preparing audio, choose Server or Device voice.', { duration: 6500 });
  }
  state.piperVoiceId = voiceId;
  safeSet('newsreader_piper_voice', voiceId);
  safeSet('newsreader_piper_optin', voiceId === 'browser' || server ? '0' : '1');
  if (state.readerSpeaking) {
    if (server) {
      resetSpeechPlayback();
      state.speechFallbackTried = false;
      startServerSpeech();
    } else {
      try { state.speechQueue?.stop({ reset: true, silent: true }); } catch { /* already stopped */ }
      startReaderSpeech();
    }
    return;
  }
  updateListenUi();
}

function formatRate(rate) {
  return (Math.round((Number(rate) || 1) * 100) / 100).toFixed(2).replace(/\.?0+$/, '');
}

function setPiperRate(rate) {
  const value = Math.round(Math.max(0.5, Math.min(4, Number(rate) || 1)) * 100) / 100;
  state.piperRate = value;
  safeSet('newsreader_piper_rate', String(value));
  if (els.piperAudio) {
    els.piperAudio.playbackRate = value;
    els.piperAudio.preservesPitch = true;
  }
  if (state.piperSource) state.piperSource.playbackRate.value = value;
  try { state.speechQueue?.setRate(value); } catch { /* queue not created yet */ }
  if (els.listenRateValue) els.listenRateValue.textContent = `${formatRate(value)}×`;
  if (els.listenRateSelect) els.listenRateSelect.value = String(value);
  updateListenUi();
}

setPiperStatusHandler((message) => {
  if (!state.listeningActive) return;
  if (/^Loading Piper voice|^Loading model|^Successfully initialized/i.test(message)) {
    setListenKicker(message.startsWith('Successfully') ? 'In-app voice' : 'In-app voice · preparing');
  }
});

function renderLibraryChapter(doc, index = 0) {
  const chapters = Array.isArray(doc?.chapters) && doc.chapters.length
    ? doc.chapters
    : [{ title: 'Full book', text: doc?.text || '' }];
  const current = Math.max(0, Math.min(chapters.length - 1, Number(index) || 0));
  const chapter = chapters[current];
  state.readerLibraryDoc = doc;
  state.readerChapters = chapters;
  state.readerChapterIndex = current;
  els.readerTitle.textContent = doc.title || 'My library';
  els.readerKicker.textContent = 'MY LIBRARY';
  els.readerMeta.textContent = [doc.author, chapter.title].filter(Boolean).join(' · ');
  els.readerToolbarState.textContent = chapters.length > 1
    ? `Chapter ${current + 1} of ${chapters.length}`
    : 'My library';
  els.readerBody.innerHTML = textToParagraphs(chapter.text);
  state.readerSpeechText = chapter.text;
  state.readerHasFullText = true;
  readerHighlightClear();
  els.readerFallback.hidden = true;
  els.readerNotice.hidden = true;
  els.readerStatus.hidden = true;
  if (els.readerChapterNav) {
    els.readerChapterNav.hidden = chapters.length <= 1;
    if (els.readerChapterSelect) {
      els.readerChapterSelect.innerHTML = chapters.map((item, chapterIndex) => `<option value="${chapterIndex}"${chapterIndex === current ? ' selected' : ''}>${esc(item.title)}</option>`).join('');
    }
  }
  if (els.readerPrevChapter) els.readerPrevChapter.disabled = current <= 0;
  if (els.readerNextChapter) els.readerNextChapter.disabled = current >= chapters.length - 1;
  state.readerReady = true;
  markReaderReady();
}

async function persistLibraryChapter(index) {
  if (!state.readerLibraryDoc) return;
  const next = { ...state.readerLibraryDoc, chapterIndex: Number(index) || 0 };
  state.readerLibraryDoc = next;
  try { await putDocument(next); } catch { /* progress is best effort */ }
}

async function loadReaderContent(article, { archiveOnly = false } = {}) {
  const token = ++state.readerToken;
  const resolved = resolveReaderArticle(article);
  state.readerArticle = resolved;
  state.readerChapters = [];
  state.readerLibraryDoc = null;
  if (els.readerChapterNav) els.readerChapterNav.hidden = true;
  recordReadingHistory(resolved);
  setReaderHeader(resolved);

  if (!resolved.libraryId) {
    setTimeout(() => {
      if (state.readerOpen && state.readerArticle?.id === resolved.id) warmInAppVoice(resolved);
    }, 900);
  }

  if (resolved.libraryId) {
    try {
      const doc = await getDocument(resolved.libraryId);
      if (!doc) throw new Error('This document is no longer in your library.');
      renderLibraryChapter(doc, Number(doc.chapterIndex) || 0);
      return;
    } catch (error) {
      renderReaderFallback({ ...resolved, summary: error?.message || '' }, null, { checking: false });
      return;
    }
  }

  // Free sites and WallHop-supported mastheads: show the reader service
  // immediately, then upgrade to a styled extraction when the HTML parses.
  // Hard-paywalled publishers that WallHop cannot serve stay on the summary.
  const wallhop = isWallhopDomain(resolved.domain || resolved.url);
  if (!archiveOnly && (wallhop || canEmbedReaderService(resolved.url))) {
    try {
      els.readerBody.innerHTML = '<div class="reader-service-shell"><div class="reader-service-bar">Preparing reader…</div></div>';
      if (feedFullTextFeed(resolved)) {
        try {
          const feedExtraction = await feedArticleExtraction(resolved);
          const feedAssessment = assessExtraction(feedExtraction);
          if (feedExtraction && feedAssessment.usable) {
            renderReaderExtraction(feedExtraction, resolved, feedAssessment);
            return;
          }
        } catch { /* continue with the reader service */ }
      }
      const hasController = await waitForReaderController();
      if (hasController) {
        renderReaderService(resolved);
      } else {
        // No service worker yet: recover with the same automatic
        // syndicated/archive/summary chain instead of asking for a tap.
        autoRecoverReader(resolved);
      }
    } catch {
      autoRecoverReader(resolved);
    }
    return;
  }

  // Paywalled or blocked sites: show the publisher summary immediately,
  // then look for a free syndicated copy or archive automatically.
  if (!archiveOnly) {
    autoRecoverReader(resolved);
    return;
  }

  renderReaderFallback(resolved, null, { checking: true });
  const archive = await Promise.race([
    tryWayback(resolved.url),
    new Promise((resolve) => setTimeout(() => resolve(null), 10000)),
  ]);
  if (token !== state.readerToken) return;
  if (archive) {
    const archiveAssessment = assessExtraction(archive);
    if (archiveAssessment.usable) {
      renderReaderExtraction(archive, resolved, archiveAssessment);
      return;
    }
  }

  const archived = await tryArchiveIs(resolved.url);
  if (token !== state.readerToken) return;
  if (archived) {
    const archivedAssessment = assessExtraction(archived);
    if (archivedAssessment.usable) {
      renderReaderExtraction(archived, resolved, archivedAssessment);
      return;
    }
  }

  renderReaderFallback(resolved, null, { checking: false });

}

function openReader(article, { fromLink = false } = {}) {
  if (!article) return;
  stopReaderSpeech();
  if (!state.readerOpen) {
    state.readerOpen = true;
    state.readerStack = [];
    state.readerPreviousTitle = document.title;
    state.readerLastFocus = document.activeElement;
    document.body.classList.add('reader-open');
    els.readerView.hidden = false;
    if (location.hash !== '#read') history.pushState({ reader: true }, '', '#read');
  }
  if (fromLink && state.readerArticle) {
    state.readerStack.push(state.readerArticle);
  }
  els.readerScroll.scrollTop = 0;
  els.readerProgressBar.style.width = '0%';
  readerHighlightClear();
  els.readerBody.innerHTML = '';
  state.readerSpeechText = '';
  els.readerFallback.hidden = true;
  els.readerNotice.hidden = true;
  state.readerReady = false;
  state.readerHasFullText = false;
  state.readerReadyWaiters = [];
  if (String(article.url || '').startsWith('deepstash-stash://')) {
    const resolved = resolveReaderArticle(article);
    state.readerArticle = resolved;
    setReaderHeader(resolved);
    const body = article.stashBody || article.summary || '';
    renderReaderExtraction({
      title: article.title,
      byline: 'My Deepstash export',
      siteName: 'My Stash',
      publishedTime: '',
      image: '',
      content: textToParagraphs(body),
      textContent: body,
      textLength: body.length,
      kind: 'stash',
      url: article.url,
    }, resolved, { usable: true, good: true, length: body.length });
    return;
  }
  if (isDeepstashBookUrl(article.url)) {
    const openingArticle = resolveReaderArticle(article);
    state.readerArticle = openingArticle;
    setReaderHeader(openingArticle);
    readCachedLesson(article.url).then((cached) => {
      if (!cached || !state.readerOpen || state.readerArticle !== openingArticle) {
        loadReaderContent(article);
        return;
      }
      renderReaderExtraction(cached, openingArticle, {
        usable: true, good: true, length: String(cached.textContent || '').length,
      });
    }).catch(() => loadReaderContent(article));
    return;
  }
  loadReaderContent(article);
}

function applyPendingUpdate() {
  applyReadyUpdate();
}

function finalizeReaderClose() {
  if (!state.readerOpen) return;
  stopReaderSpeech();
  state.readerOpen = false;
  state.readerToken += 1;
  state.readerStack = [];
  state.readerArticle = null;
  els.readerView.hidden = true;
  document.body.classList.remove('reader-open');
  if (location.hash === '#read') {
    history.replaceState(null, '', location.pathname + location.search);
  }
  document.title = state.readerPreviousTitle || document.title;
  state.readerLastFocus?.focus?.({ preventScroll: true });
  setTimeout(applyPendingUpdate, 200);
}

function closeReader() {
  if (history.state?.reader) history.back();
  else finalizeReaderClose();
}

function readerBack() {
  if (state.readerStack.length) {
    const previous = state.readerStack.pop();
    els.readerScroll.scrollTop = 0;
    loadReaderContent(previous);
    return;
  }
  closeReader();
}

/* ------------------------------------------------------------------ */
/* Menu                                                                */
/* ------------------------------------------------------------------ */

function closeMenu() {
  els.headerMenu.classList.remove('open');
  els.menuToggleBtn.classList.remove('active');
  els.menuToggleBtn.setAttribute('aria-expanded', 'false');
  els.headerMenu.setAttribute('aria-hidden', 'true');
}

function toggleMenu() {
  const open = !els.headerMenu.classList.contains('open');
  els.headerMenu.classList.toggle('open', open);
  els.menuToggleBtn.classList.toggle('active', open);
  els.menuToggleBtn.setAttribute('aria-expanded', String(open));
  els.headerMenu.setAttribute('aria-hidden', String(!open));
}

/* ------------------------------------------------------------------ */
/* Modal management                                                    */
/* ------------------------------------------------------------------ */

function anyModalOpen() {
  return $$('.modal-overlay.open').length > 0;
}

function closeAllModals() {
  $$('.modal-overlay.open').forEach((modal) => closeModal(modal));
}


function openModal(modal) {
  if (!modal) return;
  closeAllModals();
  state.lastFocus = document.activeElement;
  modal.classList.add('open');
  modal.removeAttribute('inert');
  modal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => {
    const focusTarget = modal.querySelector('.modal-close, input:not([type="hidden"]), select, button');
    focusTarget?.focus({ preventScroll: true });
  });
}

function closeModal(modal) {
  if (!modal) return;
  if (modal.id === 'podcastAiModal') cancelPodcastAi();
  modal.classList.remove('open');
  modal.setAttribute('inert', '');
  modal.setAttribute('aria-hidden', 'true');
  if (!anyModalOpen()) {
    document.body.style.overflow = '';
    state.lastFocus?.focus?.({ preventScroll: true });
    setTimeout(applyPendingUpdate, 200);
  }
}

/* ------------------------------------------------------------------ */
/* Global search                                                       */
/* ------------------------------------------------------------------ */

let globalSearchTimer = null;

function foldSearchText(value) {
  return String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

function globalSearchMatch(value, query) {
  // Token-AND (diacritic-folded): "bbc london" finds "BBC Radio London".
  return searchFieldsScore([value], query) >= 0;
}

function searchTokens(query) {
  return foldSearchText(query).split(/[^a-z0-9]+/).filter(Boolean);
}

function editDistance(a, b) {
  const rows = a.length + 1;
  const cols = b.length + 1;
  let prev = Array.from({ length: cols }, (_v, i) => i);
  for (let i = 1; i < rows; i += 1) {
    const cur = [i];
    for (let j = 1; j < cols; j += 1) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[cols - 1];
}

/**
 * Tokenized multi-field search: every query token must match somewhere
 * (title weighted highest, then author/publisher/hosts, then the rest),
 * so "keluar shahril" finds Keluar Sekejap. Returns -1 for no match,
 * otherwise a relevance score (exact phrase and title-prefix win).
 */
function searchFieldsScore(fields, query) {
  const tokens = searchTokens(query);
  if (!tokens.length) return 0;
  const lowered = (fields || []).map((field) => foldSearchText(field));
  const haystack = lowered.join(' ');
  const words = haystack.split(/[^a-z0-9]+/).filter(Boolean);
  const initials = lowered.slice(0, 2).join(' ').split(/[^a-z0-9]+/).filter(Boolean).map((word) => word[0]).join('');
  let score = 0;
  for (const token of tokens) {
    let best = 0;
    lowered.forEach((field, index) => {
      if (!field.includes(token)) return;
      const weight = index === 0 ? 60 : index === 1 ? 40 : 15;
      const bonus = index === 0 && field.startsWith(token) ? 10 : 0;
      best = Math.max(best, weight + bonus);
    });
    if (!best && initials.includes(token)) best = 20;
    if (!best && token.length >= 5) {
      // Typo tolerance: one edit (two for long words) against any field word.
      const maxDistance = token.length >= 8 ? 2 : 1;
      const fuzzy = words.some((word) => Math.abs(word.length - token.length) <= maxDistance
        && editDistance(token, word) <= maxDistance);
      if (fuzzy) best = 25;
    }
    if (!best) return -1;
    score += best;
  }
  const phrase = foldSearchText(query).trim();
  if (phrase && haystack.includes(phrase)) score += 25;
  return score;
}

function podcastSearchScore(show, query) {
  if (!show) return -1;
  const base = searchFieldsScore([
    show.name,
    [show.publisher, show.hosts].filter(Boolean).join(' '),
    show.category || '',
    show.region || '',
    show.description || '',
    podcastGroupFor(show),
  ], query);
  if (base < 0) return base;
  // Chart-toppers win ties: a #1 show should outrank an obscure exact-name hit.
  let bonus = 0;
  if (show.trending) bonus += 15;
  if (Number.isFinite(Number(show.chartRank))) bonus += Math.max(0, 20 - Number(show.chartRank));
  return base + bonus;
}

async function renderGlobalSearch(rawQuery = '') {
  const results = els.globalSearchResults;
  if (!results) return;
  const query = String(rawQuery || '').trim().toLowerCase();
  if (!query) {
    results.innerHTML = '<p class="global-search-empty">Search across today’s news, podcasts, live radio, audiobooks and your library.</p>';
    return;
  }
  const sections = [];
  const news = state.articles
    .filter((article) => globalSearchMatch(`${article.title} ${article.summary || ''} ${article.source || ''}`, query))
    .slice(0, 6);
  if (news.length) {
    sections.push(['News', news.map((article) => ({
      kind: 'news', id: article.id, title: article.title, meta: article.source || article.domain || 'News',
    }))]);
  }
  const podcasts = visiblePodcastShows()
    .map((show) => ({ show, score: podcastSearchScore(show, query) }))
    .filter((entry) => entry.score >= 0)
    .sort((left, right) => right.score - left.score || left.show.name.localeCompare(right.show.name))
    .slice(0, 6)
    .map((entry) => entry.show);
  if (podcasts.length) {
    sections.push(['Podcasts', podcasts.map((show) => ({
      kind: 'podcast', id: show.id, title: show.name, meta: [show.publisher, podcastGroupFor(show)].filter(Boolean).join(' · '),
    }))]);
  }
  const radio = RADIO_STATIONS
    .filter((station) => globalSearchMatch(`${station.name} ${station.region} ${station.language} ${station.description || ''}`, query))
    .slice(0, 5);
  if (radio.length) {
    sections.push(['Radio', radio.map((station) => ({
      kind: 'radio', id: station.id, title: station.name, meta: [station.region, station.frequency].filter(Boolean).join(' · '),
    }))]);
  }
  const audiobooks = (state.audiobooks || [])
    .filter((book) => globalSearchMatch(`${book.title} ${book.author || ''}`, query))
    .slice(0, 4);
  if (audiobooks.length) {
    sections.push(['Audiobooks', audiobooks.map((book) => ({
      kind: 'audiobook', id: book.id, title: book.title, meta: book.author || 'LibriVox',
    }))]);
  }
  const lessons = (state.lessons || [])
    .filter((lesson) => globalSearchMatch(`${lesson.title} ${lesson.author || ''}`, query))
    .slice(0, 5);
  if (!(state.lessons || []).length) {
    // Catalogue still loading: re-render once it lands (same query).
    loadLessonsData().catch(() => {});
    (async () => {
      for (let i = 0; i < 100 && state.lessonsLoading; i += 1) {
        await new Promise((resolve) => { setTimeout(resolve, 300); });
      }
      const input = els.globalSearchInput;
      if ((state.lessons || []).length && input && els.globalSearchModal?.classList.contains('open')
        && input.value.trim().toLowerCase() === String(rawQuery || '').trim().toLowerCase()) {
        renderGlobalSearch(rawQuery);
      }
    })().catch(() => {});
  }
  if (lessons.length) {
    sections.push(['Lessons', lessons.map((lesson) => ({
      kind: 'lesson', id: lesson.id, title: lesson.title, meta: [lesson.author, 'Deepstash lesson'].filter(Boolean).join(' · '),
    }))]);
  }
  if (query.length >= 2) {
    try {
      const docs = await listDocuments();
      const library = docs
        .filter((doc) => globalSearchMatch(`${doc.title} ${doc.author || ''}`, query))
        .slice(0, 4);
      if (library.length) {
        sections.push(['My library', library.map((doc) => ({
          kind: 'library', id: doc.id, title: doc.title || 'Untitled', meta: doc.author || doc.kind || 'Library',
        }))]);
      }
    } catch { /* library is optional */ }
  }
  if (!sections.length) {
    results.innerHTML = `<p class="global-search-empty">No matches for “${esc(rawQuery)}”.</p>`;
    return;
  }
  results.innerHTML = sections.map(([label, items]) => `
    <div class="global-search-section">${esc(label)}</div>
    ${items.map((item) => `<button type="button" class="global-search-result" role="option" data-search-kind="${esc(item.kind)}" data-search-id="${esc(item.id)}">
      <strong>${esc(item.title || 'Untitled')}</strong>
      <small>${esc(item.meta || '')}</small>
    </button>`).join('')}
  `).join('');
}

function openGlobalSearch() {
  openModal(els.globalSearchModal);
  if (els.globalSearchInput) {
    els.globalSearchInput.value = '';
    setTimeout(() => els.globalSearchInput.focus(), 40);
  }
  renderGlobalSearch('');
  loadAudiobooksData().catch(() => {});
  loadLessonsData().catch(() => {});
}

function closeGlobalSearch() {
  closeModal(els.globalSearchModal);
}

function openGlobalSearchResult(kind, id) {
  closeGlobalSearch();
  if (kind === 'news') {
    const article = state.articles.find((item) => item.id === id);
    if (article) openReader(article);
    return;
  }
  if (kind === 'podcast') {
    loadTopic('podcasts');
    setTimeout(() => applyPodcastSelection(id), 160);
    return;
  }
  if (kind === 'radio') {
    const station = RADIO_STATIONS.find((item) => item.id === id);
    if (station) {
      loadTopic('radio');
      setTimeout(() => playStation(station), 160);
    }
    return;
  }
  if (kind === 'audiobook') {
    state.audiobookBookId = id;
    safeSet('newsreader_audiobook_book', id);
    loadTopic('audiobooks');
    return;
  }
  if (kind === 'lesson') {
    const openLesson = (lessonId) => {
      const lesson = (state.lessons || []).find((item) => String(item.id) === String(lessonId));
      if (lesson?.url) {
        openArticle({
          id: `lesson-${lesson.id}`,
          url: lesson.url,
          title: lesson.title,
          source: 'Deepstash',
          domain: 'deepstash.com',
          summary: lesson.author ? `Book lesson by ${lesson.author}` : 'Book lesson from Deepstash',
        });
      }
    };
    if ((state.lessons || []).length) openLesson(id);
    else loadLessonsData().then(() => openLesson(id)).catch(() => {});
    return;
  }
  if (kind === 'library') openLibraryDocument(id);
}

/* ------------------------------------------------------------------ */
/* Cross-device sync                                                   */
/* ------------------------------------------------------------------ */

const SYNC_CODE_KEY = 'newsreader_sync_code';

function syncCode() {
  return safeGet(SYNC_CODE_KEY) || '';
}

function syncSetStatus(message) {
  if (els.syncStatus) els.syncStatus.textContent = message;
  if (els.syncCodeDisplay) els.syncCodeDisplay.value = syncCode();
}

function syncGenerateCode() {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  let code = '';
  const bytes = new Uint8Array(8);
  try { crypto.getRandomValues(bytes); } catch { /* fall back below */ }
  for (let index = 0; index < 8; index += 1) {
    code += alphabet[(bytes[index] || Math.floor(Math.random() * 256)) % alphabet.length];
  }
  safeSet(SYNC_CODE_KEY, code);
  syncSetStatus('New code created. Tap Sync now on this device, then use the same code on your other device.');
}

function syncOpen() {
  openModal(els.syncModal);
  if (els.syncCodeInput) els.syncCodeInput.value = '';
  syncSetStatus(syncCode() ? 'Ready to sync.' : 'Generate a code, or enter one from another device.');
}

function syncPayload() {
  const history = readReadingHistory().map(({ id, title, source, url, domain, openedAt }) => ({
    id, title, source, url, domain, openedAt,
  }));
  let listen = null;
  try { listen = JSON.parse(safeGet(LISTEN_RESUME_KEY) || 'null'); } catch { /* optional */ }
  return {
    version: 1,
    updatedAt: Date.now(),
    history,
    stats: readReadingStats(),
    listen,
    audiobook: readAudiobookProgress(),
    podcast: readPodcastProgress(),
  };
}

function syncMergeProgress(local, remote) {
  const merged = { ...(local || {}) };
  for (const [key, entry] of Object.entries(remote || {})) {
    const current = merged[key];
    if (!current || Number(entry?.updatedAt || 0) > Number(current?.updatedAt || 0)) merged[key] = entry;
  }
  return merged;
}

function syncApply(remote, local) {
  const localHistory = Array.isArray(local.history) ? local.history : [];
  const remoteHistory = Array.isArray(remote.history) ? remote.history : [];
  const byId = new Map();
  for (const entry of [...localHistory, ...remoteHistory]) {
    if (!entry?.id) continue;
    const existing = byId.get(entry.id);
    if (!existing || Number(entry.openedAt || 0) > Number(existing.openedAt || 0)) byId.set(entry.id, entry);
  }
  const history = [...byId.values()].sort((a, b) => Number(b.openedAt || 0) - Number(a.openedAt || 0)).slice(0, 40);
  safeSet(READING_HISTORY_KEY, JSON.stringify(history));

  const localStats = local.stats || {};
  const remoteStats = remote.stats || {};
  const days = [...new Set([...(localStats.days || []), ...(remoteStats.days || [])])].slice(-400);
  writeReadingStats({
    days,
    articlesOpened: Math.max(Number(localStats.articlesOpened) || 0, Number(remoteStats.articlesOpened) || 0),
    saved: Math.max(Number(localStats.saved) || 0, Number(remoteStats.saved) || 0),
    shared: Math.max(Number(localStats.shared) || 0, Number(remoteStats.shared) || 0),
    lastReadAt: Math.max(Number(localStats.lastReadAt) || 0, Number(remoteStats.lastReadAt) || 0),
  });

  const localListen = local.listen;
  const remoteListen = remote.listen;
  const listen = Number(remoteListen?.at || 0) > Number(localListen?.at || 0) ? remoteListen : localListen;
  if (listen) safeSet(LISTEN_RESUME_KEY, JSON.stringify(listen));
  else clearListenSession();

  safeSet(AUDIOBOOK_PROGRESS_KEY, JSON.stringify(syncMergeProgress(local.audiobook, remote.audiobook)));
  safeSet(PODCAST_PROGRESS_KEY, JSON.stringify(syncMergeProgress(local.podcast, remote.podcast)));
  return { history: history.length, listen: Boolean(listen) };
}

async function syncNow() {
  const code = syncCode();
  if (!code) {
    syncSetStatus('Generate a code first, or enter one from another device.');
    return;
  }
  if (els.syncStatus) els.syncStatus.textContent = 'Syncing…';
  const local = syncPayload();
  try {
    const response = await fetch(`${REMOTE_DATA_BASE}/sync?code=${encodeURIComponent(code)}`, { cache: 'no-store' });
    let remote = null;
    if (response.ok) {
      const data = await response.json();
      remote = data?.payload || null;
    } else if (response.status !== 404) {
      throw new Error(`HTTP ${response.status}`);
    }
    if (remote) syncApply(remote, local);

    let listen = null;
    try { listen = JSON.parse(safeGet(LISTEN_RESUME_KEY) || 'null'); } catch { /* optional */ }
    const upload = {
      version: 1,
      updatedAt: Date.now(),
      history: readReadingHistory().map(({ id, title, source, url, domain, openedAt }) => ({ id, title, source, url, domain, openedAt })),
      stats: readReadingStats(),
      listen,
      audiobook: readAudiobookProgress(),
      podcast: readPodcastProgress(),
    };
    const save = await fetch(`${REMOTE_DATA_BASE}/sync?code=${encodeURIComponent(code)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ payload: upload }),
    });
    if (!save.ok) throw new Error(`HTTP ${save.status}`);
    syncSetStatus(`Synced ${upload.history.length} history items${listen ? ' and your Listen position' : ''}.`);
    showToast('Reading and listening progress synced.');
  } catch (error) {
    syncSetStatus(`Sync failed: ${error?.message || 'network error'}`);
  }
}

/* ------------------------------------------------------------------ */
/* Source health                                                       */
/* ------------------------------------------------------------------ */

function sourceHealthItem({ title, detail, bad = false }) {
  return `<div class="source-health-item ${bad ? 'is-bad' : ''}"><strong>${esc(title)}</strong><small>${esc(detail || '')}</small></div>`;
}

async function openSourceHealth() {
  openModal(els.sourceHealthModal);
  if (els.sourceHealthSummary) els.sourceHealthSummary.textContent = 'Checking the last news crawl…';
  if (els.sourceHealthFeedList) els.sourceHealthFeedList.innerHTML = '';
  if (els.sourceHealthRadioSummary) els.sourceHealthRadioSummary.textContent = 'Radio checks run on this device and take a few seconds.';
  if (els.sourceHealthRadioList) els.sourceHealthRadioList.innerHTML = '';
  try {
    const response = await fetch(`${REMOTE_DATA_BASE}/source-health`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    const when = data.updatedAt ? new Date(data.updatedAt).toLocaleString() : 'not yet';
    if (els.sourceHealthSummary) {
      els.sourceHealthSummary.textContent = `${data.ok || 0} of ${data.total || 0} feeds responded in the latest crawl · ${when}`;
    }
    if (els.sourceHealthFeedList) {
      const failed = Array.isArray(data.failed) ? data.failed : [];
      els.sourceHealthFeedList.innerHTML = failed.length
        ? failed.map((feed) => sourceHealthItem({ title: feed.name || feed.id, detail: `${feed.id} · ${feed.count || 0} stories`, bad: true })).join('')
        : '<p class="global-search-empty">No failed feeds in the latest crawl.</p>';
    }
  } catch (error) {
    if (els.sourceHealthSummary) els.sourceHealthSummary.textContent = `Could not load feed health: ${error?.message || 'network error'}`;
  }
}

function testRadioStream(url) {
  return new Promise((resolve) => {
    const audio = new Audio();
    let settled = false;
    const finish = (ok) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { audio.pause(); audio.removeAttribute('src'); audio.load(); } catch { /* optional */ }
      resolve(ok);
    };
    const timer = setTimeout(() => finish(false), 5000);
    audio.preload = 'metadata';
    audio.addEventListener('loadedmetadata', () => finish(true), { once: true });
    audio.addEventListener('canplay', () => finish(true), { once: true });
    audio.addEventListener('error', () => finish(false), { once: true });
    try { audio.src = url; audio.load(); } catch { finish(false); }
  });
}

async function checkRadioHealth() {
  const button = document.getElementById('checkRadioHealthBtn');
  if (button) button.disabled = true;
  const stations = [...RADIO_STATIONS];
  const results = [];
  let cursor = 0;
  const run = async () => {
    while (cursor < stations.length) {
      const station = stations[cursor++];
      const ok = await testRadioStream(station.stream);
      results.push({ station, ok });
      if (els.sourceHealthRadioSummary) {
        els.sourceHealthRadioSummary.textContent = `Checked ${results.length} of ${stations.length} streams…`;
      }
    }
  };
  await Promise.all(Array.from({ length: 10 }, run));
  const failed = results.filter((result) => !result.ok);
  if (els.sourceHealthRadioSummary) {
    els.sourceHealthRadioSummary.textContent = failed.length
      ? `${failed.length} of ${stations.length} streams did not respond.`
      : `All ${stations.length} streams responded.`;
  }
  if (els.sourceHealthRadioList) {
    els.sourceHealthRadioList.innerHTML = failed.length
      ? failed.map(({ station }) => sourceHealthItem({ title: station.name, detail: `${station.region} · ${station.frequency}`, bad: true })).join('')
      : '<p class="global-search-empty">No dead radio streams found.</p>';
  }
  if (button) button.disabled = false;
}

/* ------------------------------------------------------------------ */
/* Reader typography                                                   */
/* ------------------------------------------------------------------ */

const READER_TYPE_KEY = 'newsreader_reader_type_v1';
const READER_TYPE_DEFAULT = { size: 17, line: 1.75, word: 0, width: 760, dyslexic: false };

function readReaderType() {
  try {
    const value = JSON.parse(safeGet(READER_TYPE_KEY) || '{}');
    return {
      size: Math.min(28, Math.max(15, Number(value.size) || READER_TYPE_DEFAULT.size)),
      line: Math.min(2.2, Math.max(1.3, Number(value.line) || READER_TYPE_DEFAULT.line)),
      word: Math.min(0.3, Math.max(0, Number(value.word) || 0)),
      width: Math.min(920, Math.max(560, Number(value.width) || READER_TYPE_DEFAULT.width)),
      dyslexic: value.dyslexic === true,
    };
  } catch { return { ...READER_TYPE_DEFAULT }; }
}

function applyReaderType() {
  const type = readReaderType();
  if (els.readerView) {
    els.readerView.style.setProperty('--reader-font-size', `${type.size}px`);
    els.readerView.style.setProperty('--reader-line-height', String(type.line));
    els.readerView.style.setProperty('--reader-word-spacing', `${type.word}em`);
    els.readerView.style.setProperty('--reader-font-family', type.dyslexic ? "'OpenDyslexic', var(--font-serif)" : 'var(--font-serif)');
    els.readerView.style.setProperty('--reader-width', `${type.width}px`);
    els.readerView.classList.toggle('reader-dyslexic', type.dyslexic);
  }
  if (els.readerFontSize) els.readerFontSize.value = String(type.size);
  if (els.readerLineHeight) els.readerLineHeight.value = String(type.line);
  if (els.readerWidth) els.readerWidth.value = String(type.width);
  if (els.readerWordSpacing) els.readerWordSpacing.value = String(type.word);
  if (els.readerDyslexic) els.readerDyslexic.checked = type.dyslexic;
}

function saveReaderType(patch) {
  const next = { ...readReaderType(), ...patch };
  safeSet(READER_TYPE_KEY, JSON.stringify(next));
  applyReaderType();
}

async function saveReaderArticle() {
  const article = state.readerArticle;
  if (!article) return;
  const text = (state.readerSpeechText || els.readerBody?.innerText || '').trim();
  if (text.length < 60) {
    showToast('There is not enough text to save yet.');
    return;
  }
  const doc = {
    id: `doc-saved-${article.id || Date.now()}`,
    title: article.title || 'Saved article',
    author: article.source || '',
    text,
    kind: 'Article',
    size: 0,
    chars: text.length,
    source: article.url || '',
    collections: [],
    createdAt: Date.now(),
  };
  try {
    await putDocument(doc);
    const stats = readReadingStats();
    stats.saved += 1;
    writeReadingStats(stats);
    showToast('Saved to My library');
  } catch {
    showToast('Could not save this article.');
  }
}

async function copyReaderArticle() {
  const text = (state.readerSpeechText || els.readerBody?.innerText || '').trim();
  if (!text) {
    showToast('No article text to copy yet.');
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    showToast('Article copied');
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    area.style.position = 'fixed';
    area.style.left = '-9999px';
    document.body.appendChild(area);
    area.select();
    try { document.execCommand('copy'); showToast('Article copied'); }
    catch { showToast('Could not copy the article.'); }
    area.remove();
  }
}

/* Reading room: history, streaks, reminders and collections             */
/* ------------------------------------------------------------------ */

const READING_HISTORY_KEY = 'newsreader_reading_history_v1';
const READING_STATS_KEY = 'newsreader_reading_stats_v1';
const READING_REMINDER_KEY = 'newsreader_reading_reminder_v1';

function localDateKey(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function readReadingHistory() {
  try {
    const value = JSON.parse(safeGet(READING_HISTORY_KEY) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

function readReadingStats() {
  try {
    const value = JSON.parse(safeGet(READING_STATS_KEY) || '{}');
    return {
      days: Array.isArray(value.days) ? value.days.slice(-400) : [],
      articlesOpened: Number(value.articlesOpened) || 0,
      saved: Number(value.saved) || 0,
      shared: Number(value.shared) || 0,
      lastReadAt: Number(value.lastReadAt) || 0,
    };
  } catch { return { days: [], articlesOpened: 0, saved: 0, shared: 0, lastReadAt: 0 }; }
}

function writeReadingStats(stats) {
  safeSet(READING_STATS_KEY, JSON.stringify(stats));
}

function readingStreak(days = readReadingStats().days) {
  const seen = new Set(days);
  let streak = 0;
  const cursor = new Date();
  while (seen.has(localDateKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function recordReadingHistory(article) {
  if (!article?.title) return;
  const entry = {
    id: article.id || article.url || article.title,
    title: article.title,
    source: article.source || article.siteName || '',
    url: article.url || '',
    domain: article.domain || '',
    summary: article.summary || '',
    imageUrl: article.imageUrl || '',
    openedAt: Date.now(),
  };
  const history = readReadingHistory().filter((item) => item.id !== entry.id && (!entry.url || item.url !== entry.url));
  history.unshift(entry);
  safeSet(READING_HISTORY_KEY, JSON.stringify(history.slice(0, 40)));
  const stats = readReadingStats();
  const today = localDateKey();
  if (!stats.days.includes(today)) stats.days.push(today);
  stats.days = stats.days.slice(-400);
  stats.articlesOpened += 1;
  stats.lastReadAt = Date.now();
  writeReadingStats(stats);
}

function readingAchievements(stats) {
  const list = [];
  if (stats.articlesOpened >= 1) list.push('First read');
  if (stats.articlesOpened >= 10) list.push('Curious reader');
  if (stats.articlesOpened >= 50) list.push('Deep diver');
  if (stats.articlesOpened >= 100) list.push('Archive explorer');
  if (readingStreak(stats.days) >= 3) list.push('Three-day streak');
  if (stats.saved >= 1) list.push('Collector');
  return list;
}

function renderReadingRoom() {
  const statsEl = document.getElementById('readingStats');
  const historyEl = document.getElementById('readingHistoryList');
  if (!statsEl || !historyEl) return;
  const stats = readReadingStats();
  const streak = readingStreak(stats.days);
  const achievements = readingAchievements(stats);
  statsEl.textContent = `${streak ? `${streak}-day streak · ` : ''}${stats.articlesOpened} articles opened · ${stats.saved} saved${achievements.length ? ` · ${achievements.join(' · ')}` : ''}`;
  const history = readReadingHistory();
  historyEl.innerHTML = history.length
    ? history.slice(0, 12).map((item, index) => `<div class="reading-history-item">
        <div class="library-item-body">
          <span class="reading-history-title">${esc(item.title)}</span>
          <span class="reading-history-meta">${esc(item.source || item.domain || 'Article')} · ${esc(formatRelativeTime(item.openedAt))}</span>
        </div>
        <button type="button" class="library-open-btn" data-history-open="${index}">Open</button>
      </div>`).join('')
    : '<p class="library-empty">Stories you open will appear here.</p>';
  const reminder = readReadingReminder();
  const enabled = document.getElementById('readingReminderEnabled');
  const time = document.getElementById('readingReminderTime');
  if (enabled) enabled.checked = Boolean(reminder.enabled);
  if (time) time.value = reminder.time || '20:00';
}

function readReadingReminder() {
  try {
    const value = JSON.parse(safeGet(READING_REMINDER_KEY) || '{}');
    return {
      enabled: Boolean(value.enabled),
      time: /^\d{2}:\d{2}$/.test(value.time || '') ? value.time : '20:00',
      lastShown: value.lastShown || '',
    };
  } catch { return { enabled: false, time: '20:00', lastShown: '' }; }
}

function writeReadingReminder(patch) {
  const next = { ...readReadingReminder(), ...patch };
  safeSet(READING_REMINDER_KEY, JSON.stringify(next));
  return next;
}

function checkReadingReminder() {
  const reminder = readReadingReminder();
  if (!reminder.enabled || state.readerOpen || state.listeningActive || state.videoOpen) return;
  const now = new Date();
  const today = localDateKey(now);
  if (reminder.lastShown === today) return;
  const [hours, minutes] = reminder.time.split(':').map(Number);
  const due = new Date(now);
  due.setHours(hours, minutes, 0, 0);
  if (now < due) return;
  writeReadingReminder({ lastShown: today });
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification('Tawin Newsreader', { body: 'A quiet moment for your saved stories.', icon: './icons/icon-192.png' });
      return;
    } catch { /* fall back to a toast */ }
  }
  showToast('Reading reminder: your saved stories are waiting.');
}

async function setLibraryCollection(id, name) {
  const doc = await getDocument(id);
  if (!doc) return;
  doc.collections = name
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 8);
  await putDocument(doc);
  await renderLibraryList();
}

async function backupLibrary() {
  const docs = [];
  for (const meta of await listDocuments()) {
    const doc = await getDocument(meta.id);
    if (doc) docs.push(doc);
  }
  const payload = {
    ...exportSettings(),
    version: 2,
    library: docs,
    readingHistory: readReadingHistory(),
    readingStats: readReadingStats(),
    readingReminder: readReadingReminder(),
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'newsreader-backup.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Backup exported.');
}

async function restoreLibraryBackup(file) {
  let data = null;
  try { data = JSON.parse(await file.text()); } catch { throw new Error('That backup is not valid JSON.'); }
  if (!data || data.app !== 'Newsreader') throw new Error('That is not a Tawin Newsreader backup.');
  if (data.settings && typeof data.settings === 'object') saveSettings(data.settings);
  for (const [domain, rule] of Object.entries(data.domainRules || {})) {
    if (rule?.strategy) setDomainRule(domain, rule);
  }
  for (const feed of data.customFeeds || []) {
    if (feed?.name && feed?.url) addCustomFeed({ name: feed.name, url: feed.url });
  }
  for (const topic of data.customTopics || []) {
    if (topic?.label) addCustomTopic({ label: topic.label, title: topic.title, keywords: topic.keywords, feeds: topic.feeds });
  }
  for (const doc of data.library || []) {
    if (doc?.id && doc?.text) await putDocument(doc);
  }
  if (Array.isArray(data.readingHistory)) safeSet(READING_HISTORY_KEY, JSON.stringify(data.readingHistory));
  if (data.readingStats) safeSet(READING_STATS_KEY, JSON.stringify(data.readingStats));
  if (data.readingReminder) safeSet(READING_REMINDER_KEY, JSON.stringify(data.readingReminder));
  showToast('Backup restored. Reloading…');
  setTimeout(() => location.reload(), 700);
}

/* My library                                                          */
/* ------------------------------------------------------------------ */

function libraryModal() {
  return document.getElementById('libraryModal');
}

function libraryStatus(message, isError = false) {
  const status = document.getElementById('libraryStatus');
  if (!status) return;
  status.textContent = message || '';
  status.classList.toggle('is-error', Boolean(isError));
}

function libraryItemMeta(doc) {
  const words = Math.max(1, Math.round((doc.chars || 0) / 5.5));
  const date = doc.createdAt ? new Date(doc.createdAt).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '';
  const collections = Array.isArray(doc.collections) && doc.collections.length ? `Collection: ${doc.collections.join(', ')}` : '';
  return [doc.kind, `${words.toLocaleString()} words`, date, collections].filter(Boolean).join(' · ');
}

async function renderLibraryList() {
  const list = document.getElementById('libraryList');
  if (!list) return;
  renderReadingRoom();
  try {
    const allItems = await listDocuments();
    const query = String(state.libraryQuery || '').trim().toLowerCase();
    const allCollections = [...new Set(allItems.flatMap((doc) => Array.isArray(doc.collections) ? doc.collections : []))].sort();
    if (state.libraryCollection !== 'all' && !allCollections.includes(state.libraryCollection)) state.libraryCollection = 'all';
    const collectionSelect = document.getElementById('libraryCollectionSelect');
    if (collectionSelect) {
      collectionSelect.innerHTML = `<option value="all">All saved stories</option>${allCollections.map((name) => `<option value="${esc(name)}"${name === state.libraryCollection ? ' selected' : ''}>${esc(name)}</option>`).join('')}`;
    }
    const items = allItems.filter((doc) => {
      if (state.libraryCollection !== 'all' && !(Array.isArray(doc.collections) && doc.collections.includes(state.libraryCollection))) return false;
      if (!query) return true;
      return `${doc.title} ${doc.author} ${doc.source} ${doc.kind} ${(doc.collections || []).join(' ')}`.toLowerCase().includes(query);
    });
    if (!items.length) {
      list.innerHTML = (query || state.libraryCollection !== 'all')
        ? '<p class="library-empty">No saved stories match that filter.</p>'
        : '<p class="library-empty">Nothing saved yet. Upload a book or paste an article link above.</p>';
      return;
    }
    list.innerHTML = items.map((doc) => `<div class="library-item" data-library-id="${esc(doc.id)}">
      <div class="library-item-body">
        <span class="library-item-title">${esc(doc.title)}</span>
        <span class="library-item-meta">${esc(libraryItemMeta(doc))}</span>
      </div>
      <div class="library-item-actions">
        <button class="library-collect-btn" type="button" data-library-collect="${esc(doc.id)}">Collect</button>
        <button class="library-open-btn" type="button" data-library-open="${esc(doc.id)}">Read</button>
        <button class="library-delete-btn" type="button" data-library-delete="${esc(doc.id)}" aria-label="Delete ${esc(doc.title)}">Delete</button>
      </div>
    </div>`).join('');
  } catch (error) {
    list.innerHTML = `<p class="library-empty">${esc(error?.message || 'Library storage is unavailable.')}</p>`;
  }
  renderReadingRoom();
}

async function openLibraryModal() {
  const modal = libraryModal();
  if (!modal) return;
  libraryStatus('');
  state.libraryQuery = '';
  const search = document.getElementById('librarySearchInput');
  if (search) search.value = '';
  openModal(modal);
  await renderLibraryList();
}

async function saveArticleToLibrary(rawUrl) {
  let url = String(rawUrl || '').trim();
  if (!url) throw new Error('Paste an article link first.');
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  let host = '';
  try { host = new URL(url).hostname.replace(/^www\./, ''); } catch { throw new Error('That link is not valid.'); }
  libraryStatus('Fetching the article…');
  let extraction = await jinaMarkdownExtraction({ url, title: host, source: host, domain: host }, 40000).catch(() => null);
  if (!extraction || extraction.textLength < 200) {
    const html = await fetchReaderText(url, 12000).catch(() => '');
    extraction = html ? extractArticle(html, url) : null;
  }
  if (!extraction || extraction.textLength < 200) {
    throw new Error('The article could not be read. Try another link or upload a file.');
  }
  const document = {
    id: `doc-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`,
    title: extraction.title || host,
    author: extraction.byline || '',
    text: extraction.textContent,
    kind: 'Article',
    size: 0,
    chars: extraction.textLength,
    source: url,
    createdAt: Date.now(),
  };
  await putDocument(document);
  return document;
}

function openLibraryDocument(id) {
  if (!id) return;
  closeModal(libraryModal());
  openReader({ id: `library-${id}`, libraryId: id, title: 'My library', source: 'My library', url: '', domain: '' });
}

/* ------------------------------------------------------------------ */
/* Topics bar                                                          */
/* ------------------------------------------------------------------ */

const NAV_CATEGORIES = [
  { id: 'top', label: 'TOP', topics: ['top', 'briefing'] },
  { id: 'news', label: 'NEWS', topics: ['world', 'asia', 'europe', 'middle-east', 'africa', 'latin-america', 'us', 'uk', 'canada', 'australia', 'singapore', 'malaysia', 'indonesia', 'china', 'india', 'russia', 'politics', 'aus-politics'] },
  { id: 'business', label: 'BUSINESS', topics: ['business', 'finance', 'technology', 'ai', 'ai-insight'] },
  { id: 'sports', label: 'SPORTS', topics: ['sports', 'sport-football', 'sport-football-highlights', 'sport-cricket', 'sport-rugby-league', 'sport-afl', 'sport-rugby-union', 'sport-boxing', 'sport-mma', 'sport-tennis', 'sport-f1', 'sport-golf', 'sport-nba', 'sport-nfl', 'sport-running', 'sport-bodybuilding', 'sport-skateboarding', 'sport-fishing'] },
  { id: 'life', label: 'LIFE', topics: ['health', 'science', 'lifestyle'] },
  { id: 'food', label: 'FOOD & DRINKS', topics: ['food', 'food-reviews', 'food-drinks', 'food-recipes'] },
  { id: 'culture', label: 'CULTURE', topics: ['entertainment', 'movies', 'music', 'gaming', 'comedy', 'magazine', 'horology', 'horology-revolution', 'the-rake-magazine', 'perfume'] },
  { id: 'celebrity', label: 'CELEBRITY', topics: ['celebrity', 'celebrity-hollywood', 'celebrity-us', 'celebrity-uk', 'celebrity-australia'] },
  { id: 'media', label: 'WATCH & LISTEN', topics: ['video', 'nusantara-video', 'islam', 'live-tv', 'podcasts', 'audiobooks', 'lessons', 'radio'] },
];

function navVisibleTopics() {
  const settings = getSettings();
  const hidden = new Set(settings.hiddenTopics || []);
  return getAllTopics().filter((topic) => topic && !topic.hiddenFromBar && !hidden.has(topic.id));
}

function navCategoryOf(topicId) {
  const match = NAV_CATEGORIES.find((category) => category.topics.includes(topicId));
  if (match) return match.id;
  if (getTopic(topicId)?.health) return 'life';
  return '';
}

function navTopicsForCategory(categoryId) {
  const category = NAV_CATEGORIES.find((item) => item.id === categoryId);
  if (!category) return [];
  const visible = new Map(navVisibleTopics().map((topic) => [topic.id, topic]));
  return category.topics.map((id) => visible.get(id)).filter(Boolean);
}

function navTopicLabel(topic) {
  if (!topic) return '';
  if (topic.id === 'top') return 'TOP STORIES';
  if (topic.id === 'sports') return 'ALL SPORT';
  if (topic.id === 'health') return 'ALL HEALTH';
  if (topic.id === 'entertainment') return 'ALL ENTERTAINMENT';
  return topic.label;
}

function renderTopicsBar() {
  const current = getTopic(state.topicId);
  const country = getCountryDesk(state.countryCode);
  const countryActive = Boolean(current?.country);
  const activeCategory = countryActive
    ? 'country'
    : navCategoryOf(current?.id) || safeGet('newsreader_nav_category') || 'top';
  const categoryTopics = navTopicsForCategory(activeCategory);
  const countryPill = `<button type="button" class="nav-category country-category${countryActive ? ' active' : ''}" data-country-tab="1" title="Your country: ${esc(country?.name || 'choose a country')}">YOUR COUNTRY</button>`;
  const categoryPills = NAV_CATEGORIES.map((category) => (
    `<button type="button" class="nav-category${category.id === activeCategory ? ' active' : ''}" data-nav-category="${esc(category.id)}" aria-pressed="${category.id === activeCategory}">${esc(category.label)}</button>`
  )).join('');
  const morePill = '<button type="button" class="nav-category nav-more" data-nav-more="1">ALL DESKS</button>';
  let topicPills = '';
  if (countryActive) {
    const deskName = country?.name || 'Your country';
    topicPills = `<button type="button" class="nav-topic active" data-country-tab="1">${esc(deskName.toUpperCase())}</button><button type="button" class="nav-topic nav-topic-quiet" data-change-country="1">CHANGE COUNTRY</button>`;
  } else {
    topicPills = categoryTopics.map((topic) => (
      `<button type="button" class="nav-topic${topic.id === state.topicId || (topic.id === 'health' && current?.health) ? ' active' : ''}" data-topic="${esc(topic.id)}">${esc(navTopicLabel(topic))}</button>`
    )).join('');
    if (activeCategory === 'news') {
      topicPills += '<button type="button" class="nav-topic nav-topic-quiet" data-change-country="1">ALL COUNTRIES</button>';
    }
  }
  const listedIds = new Set(NAV_CATEGORIES.flatMap((category) => category.topics));
  const deskOptions = NAV_CATEGORIES.map((category) => {
    const items = navTopicsForCategory(category.id);
    if (!items.length) return '';
    return `<optgroup label="${esc(category.label)}">${items.map((topic) => (
      `<option value="${esc(topic.id)}"${!countryActive && topic.id === state.topicId ? ' selected' : ''}>${esc(navTopicLabel(topic))}</option>`
    )).join('')}</optgroup>`;
  }).join('');
  const currentExtra = current && !countryActive && !listedIds.has(current.id)
    ? `<option value="${esc(current.id)}" selected>${esc(navTopicLabel(current))}</option>`
    : '';
  const mobilePicker = `<div class="nav-mobile-picker">
    <label class="visually-hidden" for="navDeskSelect">Choose a desk</label>
    <select id="navDeskSelect" class="nav-desk-select" data-nav-desk-select aria-label="Choose a desk">
      <option value="__country"${countryActive ? ' selected' : ''}>YOUR COUNTRY${safeGet('newsreader_country_v1') && country ? ` — ${esc(country.name)}` : ' — choose…'}</option>
      ${deskOptions}
      ${currentExtra}
      <option value="__change_country">Change country…</option>
      <option value="__all_desks">All desks…</option>
    </select>
  </div>`;
  els.topicsBar.innerHTML = `${mobilePicker}<div class="nav-category-row" role="tablist" aria-label="Desk groups">${countryPill}${categoryPills}${morePill}</div><div class="nav-topic-row" aria-label="Desks">${topicPills}</div>`;
  document.querySelectorAll('[data-quick-topic]').forEach((button) => {
    const active = button.dataset.quickTopic === state.topicId;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  if (!current) loadTopic(categoryTopics[0]?.id || 'top');
}

function renderDesksModal(filter = '') {
  const list = document.getElementById('desksList');
  if (!list) return;
  const query = String(filter || '').trim().toLowerCase();
  const matches = (topic) => !query || `${topic.label} ${topic.title || ''} ${topic.id}`.toLowerCase().includes(query);
  const visible = navVisibleTopics().filter((topic) => !topic.country && matches(topic));
  const sections = NAV_CATEGORIES.map((category) => {
    const ids = new Set(category.topics);
    const items = visible.filter((topic) => ids.has(topic.id));
    if (!items.length) return '';
    return `<section class="desks-group"><h3>${esc(category.label)}</h3><div class="desks-grid">${items.map((topic) => `<button type="button" class="desk-item${topic.id === state.topicId ? ' active' : ''}" data-desk-topic="${esc(topic.id)}"><span>${esc(navTopicLabel(topic))}</span></button>`).join('')}</div></section>`;
  }).join('');
  const listed = new Set(NAV_CATEGORIES.flatMap((category) => category.topics));
  const extras = visible.filter((topic) => !listed.has(topic.id));
  const extraSection = extras.length
    ? `<section class="desks-group"><h3>MORE DESKS</h3><div class="desks-grid">${extras.map((topic) => `<button type="button" class="desk-item${topic.id === state.topicId ? ' active' : ''}" data-desk-topic="${esc(topic.id)}"><span>${esc(navTopicLabel(topic))}</span></button>`).join('')}</div></section>`
    : '';
  list.innerHTML = sections + extraSection || '<p class="desks-empty">No desks match that search.</p>';
  const countrySelect = document.getElementById('desksCountrySelect');
  if (countrySelect) {
    const selected = countrySelect.value || state.countryCode || 'US';
    countrySelect.innerHTML = COUNTRY_DESKS.map((desk) => `<option value="${esc(desk.code)}">${esc(desk.name)}</option>`).join('');
    countrySelect.value = selected;
  }
}

function openDesksModal() {
  const modal = document.getElementById('desksModal');
  if (!modal) return;
  renderDesksModal('');
  const search = document.getElementById('desksSearch');
  if (search) search.value = '';
  openModal(modal);
}

function detectCountryCode() {
  const saved = String(safeGet('newsreader_country_v1') || '').toUpperCase();
  if (saved && getCountryDesk(saved)) return saved;
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    const mapped = COUNTRY_TIMEZONES[zone];
    if (mapped && getCountryDesk(mapped)) return mapped;
  } catch { /* fall through */ }
  const language = (navigator.languages?.[0] || navigator.language || '').toUpperCase();
  const region = language.split('-')[1];
  if (region && getCountryDesk(region)) return region;
  return 'US';
}

function openLocationPrompt() {
  if (!els.locationModal) return;
  els.locationCountrySelect.innerHTML = COUNTRY_DESKS
    .map((desk) => `<option value="${esc(desk.code)}">${esc(desk.name)}</option>`)
    .join('');
  els.locationCountrySelect.value = state.countryCode || 'US';
  if (els.locationStatus) els.locationStatus.textContent = '';
  openModal(els.locationModal);
}

function saveLocation() {
  const code = els.locationCountrySelect?.value;
  if (!getCountryDesk(code)) return;
  closeModal(els.locationModal);
  openCountryDesk(code);
}

async function detectLocation() {
  const button = els.detectLocationBtn;
  const status = els.locationStatus;
  if (!navigator.geolocation) {
    if (status) status.textContent = 'Location is not available in this browser. Choose your country below.';
    return;
  }
  if (button) button.disabled = true;
  if (status) status.textContent = 'Checking your location…';
  navigator.geolocation.getCurrentPosition(async (position) => {
    try {
      const { latitude, longitude } = position.coords;
      const response = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${latitude}&longitude=${longitude}&localityLanguage=en`);
      const data = await response.json();
      const code = String(data.countryCode || '').toUpperCase();
      const desk = getCountryDesk(code);
      if (desk) {
        els.locationCountrySelect.value = desk.code;
        if (status) status.textContent = `Detected ${desk.name}. Save to use it.`;
      } else if (status) {
        status.textContent = 'Could not match your country. Choose it below.';
      }
    } catch {
      if (status) status.textContent = 'Could not look up your country. Choose it below.';
    } finally {
      if (button) button.disabled = false;
    }
  }, () => {
    if (button) button.disabled = false;
    if (status) status.textContent = 'Location permission denied. Choose your country below.';
  }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
}

function openCountryDesk(code) {
  const desk = getCountryDesk(code);
  if (!desk) return;
  state.countryCode = desk.code;
  safeSet('newsreader_country_v1', desk.code);
  if (els.countryDeskSelect) els.countryDeskSelect.value = desk.code;
  if (state.topicId === desk.topic && !state.sourceView) return;
  loadTopic(desk.topic);
}

function renderSportsNav(topic = null) {
  const current = topic || getTopic(state.topicId);
  const show = current?.id === 'sports' || Boolean(current?.sports);
  if (!show) {
    els.sportsSubnav.hidden = true;
    els.sportsSubnav.innerHTML = '';
    return;
  }
  const items = getAllTopics().filter((item) => item.id === 'sports' || item.sports);
  els.sportsSubnav.innerHTML = items.map((item) => (
    `<button type="button" class="sports-pill${item.id === current.id ? ' active' : ''}" data-sport-topic="${esc(item.id)}">${esc(item.id === 'sports' ? 'All sport' : item.label)}</button>`
  )).join('');
  els.sportsSubnav.hidden = false;
  const active = els.sportsSubnav.querySelector('.sports-pill.active');
  if (active) {
    const left = active.offsetLeft - (els.sportsSubnav.clientWidth / 2) + (active.clientWidth / 2);
    els.sportsSubnav.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }
}

const MARKET_SYMBOLS = [
  ['AMEX:SPY', 'S&P 500 (SPY)'],
  ['NASDAQ:QQQ', 'Nasdaq 100 (QQQ)'],
  ['AMEX:DIA', 'Dow (DIA)'],
  ['AMEX:IWM', 'Russell 2000 (IWM)'],
  ['CAPITALCOM:VIX', 'VIX'],
  ['FRED:DGS10', 'US 10Y yield (daily)'],
  ['CAPITALCOM:DXY', 'US dollar'],
  ['FX_IDC:EURUSD', 'EUR/USD'],
  ['FX_IDC:USDJPY', 'USD/JPY'],
  ['TVC:USOIL', 'Oil (WTI)'],
  ['TVC:UKOIL', 'Oil (Brent)'],
  ['CAPITALCOM:NATURALGAS', 'Natural gas'],
  ['TVC:GOLD', 'Gold'],
  ['TVC:SILVER', 'Silver'],
  ['CAPITALCOM:COPPER', 'Copper'],
  ['BITSTAMP:BTCUSD', 'Bitcoin'],
  ['BITSTAMP:ETHUSD', 'Ether'],
  ['NASDAQ:NVDA', 'Nvidia'],
  ['NASDAQ:AAPL', 'Apple'],
  ['NASDAQ:MSFT', 'Microsoft'],
  ['NASDAQ:AMZN', 'Amazon'],
  ['NASDAQ:GOOGL', 'Alphabet'],
  ['NASDAQ:META', 'Meta'],
  ['NASDAQ:AVGO', 'Broadcom'],
  ['NASDAQ:TSLA', 'Tesla'],
  ['NYSE:BRK.B', 'Berkshire'],
  ['NYSE:JPM', 'JPMorgan'],
];
const MARKET_CLOSED = [
  '2026-11-26', '2026-12-25', '2027-01-01', '2027-01-18', '2027-02-15',
  '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06',
  '2027-11-25', '2027-12-24',
];
const MARKET_HALF_DAYS = { '2026-11-27': 13, '2026-12-24': 13, '2027-11-26': 13 };

function renderEntertainmentNav(topic = null) {
  const current = topic || getTopic(state.topicId);
  const show = current?.id === 'entertainment' || Boolean(current?.entertainment);
  if (!show || !els.entertainmentSubnav) {
    if (els.entertainmentSubnav) {
      els.entertainmentSubnav.hidden = true;
      els.entertainmentSubnav.innerHTML = '';
    }
    return;
  }
  const items = getAllTopics().filter((item) => item.id === 'entertainment' || item.entertainment);
  els.entertainmentSubnav.innerHTML = items.map((item) => (
    `<button type="button" class="sports-pill${item.id === current.id ? ' active' : ''}" data-entertainment-topic="${esc(item.id)}">${esc(item.id === 'entertainment' ? 'All entertainment' : item.label)}</button>`
  )).join('');
  els.entertainmentSubnav.hidden = false;
  const active = els.entertainmentSubnav.querySelector('.sports-pill.active');
  if (active) {
    const left = active.offsetLeft - (els.entertainmentSubnav.clientWidth / 2) + (active.clientWidth / 2);
    els.entertainmentSubnav.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }
}

function renderHealthNav(topic = null) {
  const current = topic || getTopic(state.topicId);
  const show = current?.id === 'health' || Boolean(current?.health);
  if (!show || !els.healthSubnav) {
    if (els.healthSubnav) {
      els.healthSubnav.hidden = true;
      els.healthSubnav.innerHTML = '';
    }
    return;
  }
  const items = getAllTopics().filter((item) => item.id === 'health' || item.health);
  els.healthSubnav.innerHTML = items.map((item) => (
    `<button type="button" class="sports-pill${item.id === current.id ? ' active' : ''}" data-health-topic="${esc(item.id)}">${esc(item.id === 'health' ? 'All health' : item.label)}</button>`
  )).join('');
  els.healthSubnav.hidden = false;
  const active = els.healthSubnav.querySelector('.sports-pill.active');
  if (active) {
    const left = active.offsetLeft - (els.healthSubnav.clientWidth / 2) + (active.clientWidth / 2);
    els.healthSubnav.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }
}

function createTradingViewWidget(container, kind, config) {
  if (!container) return;
  container.innerHTML = '<div class="tradingview-widget-container"><div class="tradingview-widget-container__widget"></div></div>';
  const script = document.createElement('script');
  script.src = `https://s3.tradingview.com/external-embedding/embed-widget-${kind}.js`;
  script.async = true;
  script.textContent = JSON.stringify(config);
  container.firstChild.appendChild(script);
}

function updateMarketStatus() {
  const el = document.getElementById('marketStatus');
  if (!el) return;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date());
  const value = (type) => Number((parts.find((part) => part.type === type) || {}).value);
  const year = value('year');
  const month = value('month');
  const day = value('day');
  const minutes = value('hour') * 60 + value('minute');
  const dayKey = (offset) => new Date(Date.UTC(year, month - 1, day + offset)).toISOString().slice(0, 10);
  const isOpenDay = (offset) => {
    const weekday = new Date(Date.UTC(year, month - 1, day + offset)).getUTCDay();
    return weekday > 0 && weekday < 6 && !MARKET_CLOSED.includes(dayKey(offset));
  };
  const today = isOpenDay(0);
  const close = (MARKET_HALF_DAYS[dayKey(0)] || 16) * 60;
  const closeLabel = close === 960 ? '4:00' : '1:00';
  let text;
  let stateClass;
  if (today && minutes >= 570 && minutes < close) {
    text = `US markets open · close ${closeLabel} PM ET`;
    stateClass = 'on';
  } else if (today && minutes >= 240 && minutes < 570) {
    text = 'Pre-market · opens 9:30 AM ET';
    stateClass = 'pre';
  } else {
    let offset = today && minutes < 570 ? 0 : 1;
    while (!isOpenDay(offset) && offset < 10) offset += 1;
    const when = offset === 0 ? 'today' : offset === 1 ? 'tomorrow'
      : new Date(Date.UTC(year, month - 1, day + offset)).toLocaleDateString('en-US', { weekday: 'long', timeZone: 'UTC' });
    text = `${today && minutes >= close && minutes < 1200 ? 'After hours' : 'US markets closed'} · open ${when} 9:30 AM ET`;
    stateClass = today && minutes >= close && minutes < 1200 ? 'pre' : 'off';
  }
  el.textContent = text;
  el.className = `mks ${stateClass}`;
}

function renderMarketPanel(topic) {
  if (!els.marketPanel) return;
  if (state.marketStatusTimer) {
    clearInterval(state.marketStatusTimer);
    state.marketStatusTimer = null;
  }
  const show = topic?.id === 'business';
  els.marketPanel.hidden = !show;
  if (!show) {
    if (state.marketWidgetKey) {
      els.marketPanel.innerHTML = '';
      state.marketWidgetKey = '';
      state.marketMoversLoaded = false;
    }
    return;
  }
  const theme = window.matchMedia?.('(prefers-color-scheme: dark)')?.matches ? 'dark' : 'light';
  const key = `business-${theme}`;
  if (state.marketWidgetKey === key) return;
  state.marketWidgetKey = key;
  state.marketMoversLoaded = false;
  els.marketPanel.innerHTML = `<div class="mkt">
    <div class="mkh"><b>Markets</b><span class="mks" id="marketStatus"></span><span class="mkt-credit">Data by TradingView</span></div>
    <div class="mkw" id="marketTicker"></div>
    <button type="button" class="mkmore" id="marketMoreBtn" aria-expanded="false" aria-controls="marketMore">Top movers &amp; crypto ▾</button>
    <div class="mkx" id="marketMore" hidden>
      <div><h3>Biggest movers, US stocks</h3><div id="marketMovers"></div></div>
      <div class="mkc"><h3>Crypto</h3><div id="marketCrypto"></div></div>
    </div>
  </div>`;
  const ticker = document.getElementById('marketTicker');
  createTradingViewWidget(ticker, 'ticker-tape', {
    symbols: MARKET_SYMBOLS.map(([proName, title]) => ({ proName, title })),
    showSymbolLogo: true,
    isTransparent: true,
    displayMode: 'adaptive',
    colorTheme: theme,
    locale: 'en',
  });
  updateMarketStatus();
  state.marketStatusTimer = setInterval(updateMarketStatus, 60000);

  const button = document.getElementById('marketMoreBtn');
  const more = document.getElementById('marketMore');
  button?.addEventListener('click', () => {
    const open = more.hidden;
    more.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? 'Hide movers & crypto ▴' : 'Top movers & crypto ▾';
    if (open && !state.marketMoversLoaded) {
      state.marketMoversLoaded = true;
      createTradingViewWidget(document.getElementById('marketMovers'), 'hotlists', {
        colorTheme: theme,
        dateRange: '1D',
        exchange: 'US',
        showChart: false,
        locale: 'en',
        isTransparent: true,
        showSymbolLogo: true,
        showFloatingTooltip: false,
        width: '100%',
        height: 420,
      });
      createTradingViewWidget(document.getElementById('marketCrypto'), 'market-quotes', {
        width: '100%',
        height: 360,
        colorTheme: theme,
        isTransparent: true,
        locale: 'en',
        showSymbolLogo: true,
        symbolsGroups: [{
          name: 'Crypto',
          originalName: 'Crypto',
          symbols: [
            { name: 'BITSTAMP:BTCUSD', displayName: 'Bitcoin' },
            { name: 'BITSTAMP:ETHUSD', displayName: 'Ethereum' },
            { name: 'BINANCE:SOLUSDT', displayName: 'Solana' },
            { name: 'BINANCE:XRPUSDT', displayName: 'XRP' },
            { name: 'BINANCE:BNBUSDT', displayName: 'BNB' },
            { name: 'BINANCE:DOGEUSDT', displayName: 'Dogecoin' },
            { name: 'BINANCE:ADAUSDT', displayName: 'Cardano' },
            { name: 'BINANCE:AVAXUSDT', displayName: 'Avalanche' },
            { name: 'BINANCE:LINKUSDT', displayName: 'Chainlink' },
          ],
        }],
      });
    }
  });
}

function activeResearchSpecialty() {
  return RESEARCH_SPECIALTIES.find((item) => item.id === state.researchSpecialty) || RESEARCH_SPECIALTIES[0];
}

function matchesResearchSpecialty(article, specialty = activeResearchSpecialty()) {
  if (!specialty || specialty.id === 'all') return true;
  const text = `${article.title || ''} ${article.summary || ''}`.toLowerCase();
  return specialty.keywords.some((keyword) => text.includes(keyword));
}

function activeResearchFormat() {
  return RESEARCH_FORMATS.find((item) => item.id === state.researchFormat) || RESEARCH_FORMATS[0];
}

function matchesResearchFormat(article, format = activeResearchFormat()) {
  if (!format || format.id === 'all') return true;
  const text = `${article.title || ''} ${article.summary || ''}`.toLowerCase();
  return format.keywords.some((keyword) => text.includes(keyword));
}

const RESEARCH_NEWS_DOMAINS = ['sciencedaily.com', 'medicalxpress.com', 'medicalnewstoday.com', 'kffhealthnews.org'];
const RESEARCH_PAYWALLED_DOMAINS = [
  'nejm.org', 'thelancet.com', 'bmj.com', 'nature.com', 'acpjournals.org',
  'jamanetwork.com', 'jacc.org', 'ahajournals.org',
];

function isResearchPaywalled(article) {
  const domain = normalizeDomain(article.domain || article.url);
  const url = article.url || '';
  if (domain === 'bmjopen.bmj.com' || domain === 'gh.bmj.com') return false;
  if (domain === 'thelancet.com' || domain.endsWith('.thelancet.com')) {
    return !/\/journals\/(ebiom|langlo|landig)\//i.test(url);
  }
  if (domain === 'bmj.com' || domain.endsWith('.bmj.com')) return true;
  if (domain === 'nature.com' || domain.endsWith('.nature.com')) {
    return !/^10\.1038\/(s41598|s41467)/i.test(article.doi || '');
  }
  return RESEARCH_PAYWALLED_DOMAINS.some((item) => domain === item || domain.endsWith(`.${item}`));
}

function isResearchFree(article) {
  return Boolean(article.oaUrl) || !isResearchPaywalled(article);
}

function matchesResearchArticle(article) {
  return matchesResearchSpecialty(article) && matchesResearchFormat(article);
}

function renderResearchFormatNav(topic = null) {
  const current = topic || getTopic(state.topicId);
  const show = Boolean(current?.research);
  if (!show) {
    els.researchFormatNav.hidden = true;
    els.researchFormatNav.innerHTML = '';
    return;
  }
  els.researchFormatNav.innerHTML = RESEARCH_FORMATS.map((item) => (
    `<button type="button" class="sports-pill${item.id === state.researchFormat ? ' active' : ''}" data-research-format="${esc(item.id)}">${esc(item.label)}</button>`
  )).join('');
  els.researchFormatNav.hidden = false;
  const active = els.researchFormatNav.querySelector('.sports-pill.active');
  if (active) {
    const left = active.offsetLeft - (els.researchFormatNav.clientWidth / 2) + (active.clientWidth / 2);
    els.researchFormatNav.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }
}

function renderResearchNav(topic = null) {
  const current = topic || getTopic(state.topicId);
  const show = Boolean(current?.research);
  if (!show) {
    els.researchSubnav.hidden = true;
    els.researchSubnav.innerHTML = '';
    return;
  }
  els.researchSubnav.innerHTML = RESEARCH_SPECIALTIES.map((item) => (
    `<button type="button" class="sports-pill${item.id === state.researchSpecialty ? ' active' : ''}" data-research-specialty="${esc(item.id)}">${esc(item.label)}</button>`
  )).join('');
  els.researchSubnav.hidden = false;
  const active = els.researchSubnav.querySelector('.sports-pill.active');
  if (active) {
    const left = active.offsetLeft - (els.researchSubnav.clientWidth / 2) + (active.clientWidth / 2);
    els.researchSubnav.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }
}

function cleanResearchTitle(title) {
  return String(title || '').replace(/^\[(articles?|review|research|original research|clinical trial|meta-analysis|guideline|case report|health policy)\]\s*/i, '');
}

function researchListMarkup(articles) {
  const note = `<div class="headline-note"><strong>Health research</strong><span>${state.researchFreeOnly ? 'Free full-text copies only' : 'All studies · free copies marked'} · Not medical advice</span></div>`;
  const rows = articles.map((article, index) => {
    const time = article.pubDate ? formatRelativeTime(article.pubDate) : '';
    const label = cleanSourceLabel(article.source);
    const source = article.feedId && getFeed(article.feedId)
      ? `<button type="button" class="headline-source" data-source-feed="${esc(article.feedId)}">${esc(label)}</button>`
      : `<span class="headline-source is-static">${esc(label)}</span>`;
    const summary = cleanSummary(article.summary);
    return `<article class="news-card headline-row research-row" data-card-id="${esc(article.id)}" data-article-url="${esc(article.url)}">
      <span class="headline-rank">${index + 1}</span>
      <div class="headline-content">
        <h2 class="headline-title">${esc(cleanResearchTitle(article.title))}</h2>
        ${summary ? `<p class="research-summary">${esc(summary.slice(0, 320))}</p>` : ''}
        <div class="headline-meta">${source}<span class="headline-sep">·</span><span>${esc(time)}</span><span class="research-tag">${esc(activeResearchSpecialty().id === 'all' ? 'RESEARCH' : activeResearchSpecialty().label.toUpperCase())}</span>${activeResearchFormat().id === 'all' ? '' : `<span class="research-tag research-format-tag">${esc(activeResearchFormat().label.toUpperCase())}</span>`}${article.oaUrl ? `<button type="button" class="research-oa" data-oa-url="${esc(article.oaUrl)}">Free full text</button>` : (isResearchPaywalled(article) ? '<span class="research-tag research-no-oa">Abstract only</span>' : '')}</div>
      </div>
    </article>`;
  }).join('');
  return `${note}<div class="headline-list">${rows}</div><p class="research-disclaimer">Abstracts come from the publisher. Read the full paper before relying on any finding. This is not medical advice.</p>`;
}


const CALCULATORS = [
  {
    id: 'bmi',
    name: 'BMI',
    fields: [
      { id: 'weight', label: 'Weight (kg)', type: 'number', value: 70, min: 1, step: 0.1 },
      { id: 'height', label: 'Height (cm)', type: 'number', value: 170, min: 50, step: 0.1 },
    ],
    compute(v) {
      const weight = Number(v.weight);
      const height = Number(v.height) / 100;
      if (!weight || !height) return null;
      const bmi = weight / (height * height);
      const detail = bmi < 18.5 ? 'Underweight' : bmi < 25 ? 'Normal weight' : bmi < 30 ? 'Overweight' : 'Obesity';
      return { value: `${bmi.toFixed(1)} kg/m²`, detail };
    },
  },
  {
    id: 'bsa',
    name: 'Body surface area (Du Bois)',
    fields: [
      { id: 'weight', label: 'Weight (kg)', type: 'number', value: 70, min: 1, step: 0.1 },
      { id: 'height', label: 'Height (cm)', type: 'number', value: 170, min: 50, step: 0.1 },
    ],
    compute(v) {
      const weight = Number(v.weight);
      const height = Number(v.height);
      if (!weight || !height) return null;
      const bsa = 0.007184 * Math.pow(height, 0.725) * Math.pow(weight, 0.425);
      return { value: `${bsa.toFixed(2)} m²`, detail: 'Du Bois formula' };
    },
  },
  {
    id: 'egfr',
    name: 'eGFR (CKD-EPI 2021)',
    fields: [
      { id: 'age', label: 'Age (years)', type: 'number', value: 50, min: 18, max: 120, step: 1 },
      { id: 'sex', label: 'Sex', type: 'select', options: [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }] },
      { id: 'creatinine', label: 'Creatinine (mg/dL)', type: 'number', value: 1, min: 0.1, step: 0.01 },
    ],
    compute(v) {
      const age = Number(v.age);
      const creatinine = Number(v.creatinine);
      if (!age || !creatinine) return null;
      const female = v.sex === 'female';
      const k = female ? 0.7 : 0.9;
      const alpha = female ? -0.241 : -0.302;
      const egfr = 142
        * Math.pow(Math.min(creatinine / k, 1), alpha)
        * Math.pow(Math.max(creatinine / k, 1), -1.2)
        * Math.pow(0.9938, age);
      const stage = egfr >= 90 ? 'G1' : egfr >= 60 ? 'G2' : egfr >= 45 ? 'G3a' : egfr >= 30 ? 'G3b' : egfr >= 15 ? 'G4' : 'G5';
      return { value: `${egfr.toFixed(0)} mL/min/1.73m²`, detail: `CKD stage ${stage} · CKD-EPI 2021` };
    },
  },
  {
    id: 'cha2ds2-vasc',
    name: 'CHA₂DS₂-VASc',
    fields: [
      { id: 'age', label: 'Age (years)', type: 'number', value: 70, min: 18, max: 120, step: 1 },
      { id: 'sex', label: 'Sex', type: 'select', options: [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }] },
      { id: 'chf', label: 'Congestive heart failure', type: 'checkbox' },
      { id: 'hypertension', label: 'Hypertension', type: 'checkbox' },
      { id: 'diabetes', label: 'Diabetes', type: 'checkbox' },
      { id: 'stroke', label: 'Prior stroke / TIA / thromboembolism', type: 'checkbox' },
      { id: 'vascular', label: 'Vascular disease', type: 'checkbox' },
    ],
    compute(v) {
      const age = Number(v.age);
      let score = 0;
      if (age >= 75) score += 2;
      else if (age >= 65) score += 1;
      if (v.sex === 'female') score += 1;
      if (v.chf) score += 1;
      if (v.hypertension) score += 1;
      if (v.diabetes) score += 1;
      if (v.stroke) score += 2;
      if (v.vascular) score += 1;
      return { value: `${score} / 9`, detail: 'Higher scores mean higher stroke risk; anticoagulation decisions follow current guidelines.' };
    },
  },
  {
    id: 'has-bled',
    name: 'HAS-BLED',
    fields: [
      { id: 'hypertension', label: 'Uncontrolled hypertension', type: 'checkbox' },
      { id: 'renal', label: 'Abnormal renal function', type: 'checkbox' },
      { id: 'liver', label: 'Abnormal liver function', type: 'checkbox' },
      { id: 'stroke', label: 'Prior stroke', type: 'checkbox' },
      { id: 'bleeding', label: 'Bleeding history or predisposition', type: 'checkbox' },
      { id: 'labile', label: 'Labile INR', type: 'checkbox' },
      { id: 'elderly', label: 'Age > 65', type: 'checkbox' },
      { id: 'drugs', label: 'Drugs that increase bleeding', type: 'checkbox' },
      { id: 'alcohol', label: 'Alcohol excess', type: 'checkbox' },
    ],
    compute(v) {
      const score = ['hypertension', 'renal', 'liver', 'stroke', 'bleeding', 'labile', 'elderly', 'drugs', 'alcohol']
        .reduce((total, key) => total + (v[key] ? 1 : 0), 0);
      return { value: `${score} / 9`, detail: score >= 3 ? 'High bleeding risk — address modifiable factors.' : 'Lower bleeding risk.' };
    },
  },
  {
    id: 'curb-65',
    name: 'CURB-65',
    fields: [
      { id: 'confusion', label: 'Confusion', type: 'checkbox' },
      { id: 'urea', label: 'Urea > 7 mmol/L', type: 'checkbox' },
      { id: 'rr', label: 'Respiratory rate ≥ 30/min', type: 'checkbox' },
      { id: 'bp', label: 'SBP < 90 or DBP ≤ 60 mmHg', type: 'checkbox' },
      { id: 'age', label: 'Age ≥ 65', type: 'checkbox' },
    ],
    compute(v) {
      const score = ['confusion', 'urea', 'rr', 'bp', 'age'].reduce((total, key) => total + (v[key] ? 1 : 0), 0);
      const detail = score <= 1 ? 'Low severity' : score === 2 ? 'Moderate severity' : 'High severity';
      return { value: `${score} / 5`, detail: `${detail} · use local pneumonia pathways.` };
    },
  },
  {
    id: 'wells-dvt',
    name: 'Wells score — DVT',
    fields: [
      { id: 'cancer', label: 'Active cancer', type: 'checkbox' },
      { id: 'paralysis', label: 'Paralysis, paresis or recent plaster', type: 'checkbox' },
      { id: 'bedridden', label: 'Bedridden > 3 days or major surgery < 12 weeks', type: 'checkbox' },
      { id: 'tenderness', label: 'Localised tenderness along deep veins', type: 'checkbox' },
      { id: 'swollen', label: 'Entire leg swollen', type: 'checkbox' },
      { id: 'calf', label: 'Calf swelling > 3 cm', type: 'checkbox' },
      { id: 'edema', label: 'Pitting oedema', type: 'checkbox' },
      { id: 'collateral', label: 'Collateral superficial veins', type: 'checkbox' },
      { id: 'previous', label: 'Previous DVT', type: 'checkbox' },
      { id: 'alternative', label: 'Alternative diagnosis as likely or more likely', type: 'checkbox' },
    ],
    compute(v) {
      let score = ['cancer', 'paralysis', 'bedridden', 'tenderness', 'swollen', 'calf', 'edema', 'collateral', 'previous']
        .reduce((total, key) => total + (v[key] ? 1 : 0), 0);
      if (v.alternative) score -= 2;
      const detail = score <= 0 ? 'Low probability' : score <= 2 ? 'Moderate probability' : 'High probability';
      return { value: `${score}`, detail };
    },
  },
  {
    id: 'wells-pe',
    name: 'Wells score — PE',
    fields: [
      { id: 'dvt', label: 'Clinical signs of DVT', type: 'checkbox' },
      { id: 'likely', label: 'PE most likely diagnosis', type: 'checkbox' },
      { id: 'hr', label: 'Heart rate > 100/min', type: 'checkbox' },
      { id: 'immobilisation', label: 'Immobilisation or surgery in past 4 weeks', type: 'checkbox' },
      { id: 'previous', label: 'Previous DVT / PE', type: 'checkbox' },
      { id: 'hemoptysis', label: 'Haemoptysis', type: 'checkbox' },
      { id: 'malignancy', label: 'Active malignancy', type: 'checkbox' },
    ],
    compute(v) {
      let score = 0;
      if (v.dvt) score += 3;
      if (v.likely) score += 3;
      if (v.hr) score += 1.5;
      if (v.immobilisation) score += 1.5;
      if (v.previous) score += 1.5;
      if (v.hemoptysis) score += 1;
      if (v.malignancy) score += 1;
      const detail = score < 2 ? 'Low probability' : score <= 6 ? 'Moderate probability' : 'High probability';
      return { value: `${score}`, detail };
    },
  },
  {
    id: 'qsofa',
    name: 'qSOFA',
    fields: [
      { id: 'rr', label: 'Respiratory rate ≥ 22/min', type: 'checkbox' },
      { id: 'sbp', label: 'Systolic BP ≤ 100 mmHg', type: 'checkbox' },
      { id: 'gcs', label: 'GCS < 15', type: 'checkbox' },
    ],
    compute(v) {
      const score = ['rr', 'sbp', 'gcs'].reduce((total, key) => total + (v[key] ? 1 : 0), 0);
      return { value: `${score} / 3`, detail: score >= 2 ? 'High risk — assess for sepsis urgently.' : 'Lower risk.' };
    },
  },
  {
    id: 'map',
    name: 'Mean arterial pressure',
    fields: [
      { id: 'sbp', label: 'Systolic BP (mmHg)', type: 'number', value: 120, min: 40, step: 1 },
      { id: 'dbp', label: 'Diastolic BP (mmHg)', type: 'number', value: 80, min: 20, step: 1 },
    ],
    compute(v) {
      const sbp = Number(v.sbp);
      const dbp = Number(v.dbp);
      if (!sbp || !dbp) return null;
      const map = (sbp + 2 * dbp) / 3;
      return { value: `${map.toFixed(0)} mmHg`, detail: map < 65 ? 'MAP < 65 — urgent review.' : 'MAP ≥ 65.' };
    },
  },
  {
    id: 'anion-gap',
    name: 'Anion gap',
    fields: [
      { id: 'sodium', label: 'Sodium (mmol/L)', type: 'number', value: 140, min: 80, step: 1 },
      { id: 'chloride', label: 'Chloride (mmol/L)', type: 'number', value: 100, min: 50, step: 1 },
      { id: 'bicarbonate', label: 'Bicarbonate (mmol/L)', type: 'number', value: 24, min: 2, step: 1 },
    ],
    compute(v) {
      const na = Number(v.sodium);
      const cl = Number(v.chloride);
      const hco3 = Number(v.bicarbonate);
      if (!na || !cl || !hco3) return null;
      const gap = na - (cl + hco3);
      return { value: `${gap.toFixed(0)} mmol/L`, detail: 'Typical reference 8–12 mmol/L (without potassium).' };
    },
  },
  {
    id: 'corrected-calcium',
    name: 'Corrected calcium',
    fields: [
      { id: 'calcium', label: 'Measured calcium (mg/dL)', type: 'number', value: 9, min: 1, step: 0.1 },
      { id: 'albumin', label: 'Albumin (g/dL)', type: 'number', value: 4, min: 0.5, step: 0.1 },
    ],
    compute(v) {
      const calcium = Number(v.calcium);
      const albumin = Number(v.albumin);
      if (!calcium || !albumin) return null;
      const corrected = calcium + 0.8 * (4 - albumin);
      return { value: `${corrected.toFixed(1)} mg/dL`, detail: 'Corrected for albumin.' };
    },
  },
  {
    id: 'maintenance-fluids',
    name: 'Maintenance fluids (4-2-1)',
    fields: [
      { id: 'weight', label: 'Weight (kg)', type: 'number', value: 70, min: 1, step: 0.1 },
    ],
    compute(v) {
      const weight = Number(v.weight);
      if (!weight) return null;
      const rate = 4 * Math.min(weight, 10) + 2 * Math.min(Math.max(weight - 10, 0), 10) + Math.max(weight - 20, 0);
      return { value: `${rate.toFixed(0)} mL/hour`, detail: 'Holliday-Segar 4-2-1 estimate. Adjust in practice.' };
    },
  },
];

function renderCalculator(id) {
  const calc = CALCULATORS.find((item) => item.id === id) || CALCULATORS[0];
  state.calculatorId = calc.id;
  if (els.calculatorSelect) els.calculatorSelect.value = calc.id;
  if (!els.calculatorFields) return;
  els.calculatorFields.innerHTML = calc.fields.map((field) => {
    if (field.type === 'checkbox') {
      return `<label class="calc-check"><input type="checkbox" name="${esc(field.id)}"><span>${esc(field.label)}</span></label>`;
    }
    if (field.type === 'select') {
      return `<label class="calc-field"><span>${esc(field.label)}</span><select class="form-select" name="${esc(field.id)}">${field.options.map((option) => `<option value="${esc(option.value)}">${esc(option.label)}</option>`).join('')}</select></label>`;
    }
    return `<label class="calc-field"><span>${esc(field.label)}</span><input class="form-input" type="number" name="${esc(field.id)}" value="${esc(field.value)}" min="${esc(field.min ?? '')}" max="${esc(field.max ?? '')}" step="${esc(field.step ?? 'any')}"></label>`;
  }).join('');
  calculate();
}

function readCalculatorValues(calc) {
  const values = {};
  for (const field of calc.fields) {
    const input = els.calculatorForm?.elements?.[field.id];
    values[field.id] = field.type === 'checkbox' ? Boolean(input?.checked) : input?.value;
  }
  return values;
}

function calculate() {
  const calc = CALCULATORS.find((item) => item.id === state.calculatorId) || CALCULATORS[0];
  const result = calc.compute(readCalculatorValues(calc));
  if (!els.calculatorResult) return;
  els.calculatorResult.innerHTML = result
    ? `<strong>${esc(result.value)}</strong><span>${esc(result.detail)}</span>`
    : '<span>Enter the required values.</span>';
}

function openCalculators() {
  if (!els.calculatorModal) return;
  if (els.calculatorSelect) {
    els.calculatorSelect.innerHTML = CALCULATORS.map((calc) => `<option value="${esc(calc.id)}">${esc(calc.name)}</option>`).join('');
  }
  renderCalculator(state.calculatorId);
  openModal(els.calculatorModal);
}

function updateTopicHeader(topic) {
  state.currentLabel = topic.label;
  state.feedSearch = '';
  if (els.feedSearchInput) els.feedSearchInput.value = '';
  els.editorialHeading.textContent = (topic.title || topic.label).toUpperCase();
  document.title = `${topic.title || topic.label} | Tawin Newsreader`;
  renderMarketPanel(topic);
  renderResearchNav(topic);
  renderResearchFormatNav(topic);
  renderSportsNav(topic);
  els.feedSortSelect.value = state.sort;
  const countryDesk = COUNTRY_DESKS.find((desk) => desk.topic === topic.id) || null;
  if (els.countrySelectWrapper) els.countrySelectWrapper.hidden = !topic.country;
  if (countryDesk && els.countryDeskSelect) els.countryDeskSelect.value = countryDesk.code;
  if (els.researchCalcBtn) els.researchCalcBtn.hidden = !topic.research;
  if (els.researchFreeBtn) {
    els.researchFreeBtn.hidden = !topic.research;
    els.researchFreeBtn.textContent = state.researchFreeOnly ? 'Free full text' : 'All studies';
    els.researchFreeBtn.title = state.researchFreeOnly ? 'Show all studies, including ones without a free copy' : 'Show only studies with a free full-text copy';
  }
  if (els.countryLayoutBtn) {
    els.countryLayoutBtn.hidden = !topic.country;
    els.countryLayoutBtn.textContent = state.countryLayout === 'list' ? 'Magazine view' : 'Headlines';
    els.countryLayoutBtn.title = state.countryLayout === 'list' ? 'Switch to the magazine grid' : 'Switch to the NoWall-style headline list';
  }
  const listen = topic.type === 'radio' || topic.type === 'podcasts' || topic.type === 'livetv' || topic.type === 'audiobooks';
  els.editorialActions.hidden = listen;
  renderHealthNav(topic);
  const active = els.topicsBar.querySelector('.nav-topic.active, .nav-category.active');
  if (active) {
    const row = active.parentElement;
    const left = active.offsetLeft - (row.clientWidth / 2) + (active.clientWidth / 2);
    row.scrollTo({ left: Math.max(0, left), behavior: 'smooth' });
  }
}

function chooseInitialTopic() {
  const topics = getVisibleTopics();
  if (!topics.length) return '';
  const saved = safeGet('newsreader_last_topic');
  if (saved) {
    if (topics.some((topic) => topic.id === saved)) return saved;
    const savedTopic = getTopic(saved);
    if (savedTopic?.sports || savedTopic?.country) return saved;
  }
  return topics[0].id;
}

/* ------------------------------------------------------------------ */
/* Feed states                                                         */
/* ------------------------------------------------------------------ */

function hideFeedStates() {
  els.loadingState.hidden = true;
  els.errorState.hidden = true;
  els.filteredEmptyState.hidden = true;
}

function showLoading() {
  hideFeedStates();
  els.feedList.hidden = true;
  els.loadingState.hidden = false;
  setRefreshSpinning(true);
}

function showError(message) {
  hideFeedStates();
  els.feedList.hidden = true;
  els.errorMessage.textContent = message || 'The feed could not be loaded.';
  els.errorState.hidden = false;
  setRefreshSpinning(false);
}

function showFilteredEmpty() {
  hideFeedStates();
  els.feedList.hidden = true;
  els.filteredEmptyState.hidden = false;
  setRefreshSpinning(false);
}

function setRefreshSpinning(spinning) {
  state.loading = spinning;
  els.refreshBtn.classList.toggle('is-loading', spinning);
  els.refreshBtn.setAttribute('aria-busy', String(spinning));
}

function setStatus(text, warning = false) {
  if (!text) {
    els.feedStatus.hidden = true;
    els.feedStatus.textContent = '';
    return;
  }
  els.feedStatus.hidden = false;
  els.feedStatus.textContent = text;
  els.feedStatus.classList.toggle('is-warning', warning);
}

function sourceResultsMarkup() {
  if (!state.results?.length) {
    els.feedSourcesDetails.hidden = true;
    return;
  }
  const okCount = state.results.filter((result) => result.ok).length;
  els.feedSourcesSummary.textContent = `Sources · ${okCount}/${state.results.length} loaded`;
  els.feedSourcesList.innerHTML = state.results.map((result) => {
    const count = result.ok ? `${result.count} ${result.count === 1 ? 'story' : 'stories'}` : 'Unavailable';
    return `<li><span>${esc(result.name)}</span><span class="source-state ${result.ok ? 'ok' : 'failed'}">${esc(count)}</span></li>`;
  }).join('');
  els.feedSourcesDetails.hidden = false;
}

const BRIEFING_GROUP_LABELS = {
  World: 'WORLD', Business: 'BUSINESS', Technology: 'TECHNOLOGY', 'AI': 'AI',
  Science: 'SCIENCE', Health: 'HEALTH', Politics: 'POLITICS', Sports: 'SPORT',
  Entertainment: 'CULTURE', Comedy: 'COMEDY', Lifestyle: 'LIFE', Magazine: 'MAGAZINE',
  General: 'WORLD', Wires: 'WORLD', 'United Kingdom': 'WORLD', 'United States': 'WORLD',
  Australia: 'WORLD', Europe: 'WORLD', Asia: 'WORLD', 'Middle East': 'WORLD',
  Africa: 'WORLD', 'Latin America': 'WORLD', Canada: 'WORLD', Singapore: 'WORLD',
  Cars: 'LIFE', Luxury: 'LIFE', Fragrance: 'LIFE',
  Malaysia: 'WORLD', Indonesia: 'WORLD', China: 'WORLD', India: 'WORLD', Russia: 'WORLD',
};
const BRIEFING_GROUP_ORDER = ['WORLD', 'POLITICS', 'BUSINESS', 'TECHNOLOGY', 'AI', 'SCIENCE', 'HEALTH', 'SPORT', 'CULTURE', 'COMEDY', 'LIFE'];

function justInMarkup(articles) {
  const fresh = articles.slice(0, 5);
  if (!fresh.length) return '';
  const items = fresh.map((article) => {
    const time = article.pubDate ? formatRelativeTime(article.pubDate) : 'Just in';
    return `<article class="news-card just-in-card" data-card-id="${esc(article.id)}" data-article-url="${esc(article.url)}">
      <span class="just-in-time" data-pubdate="${esc(article.pubDate || '')}">${esc(time)}</span>
      <span class="just-in-title">${esc(article.title)}</span>
      <span class="just-in-source">${esc(cleanSourceLabel(article.source))}</span>
    </article>`;
  }).join('');
  return `<div class="just-in"><span class="just-in-label"><span class="just-in-dot" aria-hidden="true"></span> JUST IN</span><div class="just-in-track">${items}</div></div>`;
}

function briefingCard(article) {
  const summary = cleanSummary(article.summary);
  const time = article.pubDate ? formatRelativeTime(article.pubDate) : '';
  return `<article class="news-card brief-card" data-card-id="${esc(article.id)}" data-article-url="${esc(article.url)}">
    <div class="brief-card-meta"><span>${esc(cleanSourceLabel(article.source))}</span>${time ? `<span>${esc(time)}</span>` : ''}</div>
    <h2 class="brief-card-title">${esc(article.title)}</h2>
    ${summary ? `<p class="brief-card-summary">${esc(summary)}</p>` : ''}
  </article>`;
}

function briefingMarkup(articles) {
  const groups = new Map();
  for (const article of articles.filter((item) => !item.video)) {
    const feed = article.feedId ? getFeed(article.feedId) : null;
    const raw = feed?.group || 'World';
    const label = BRIEFING_GROUP_LABELS[raw] || String(raw).toUpperCase();
    if (!groups.has(label)) groups.set(label, []);
    const list = groups.get(label);
    if (list.length < 5) list.push(article);
  }
  const ordered = [...groups.entries()].sort((left, right) => {
    const leftIndex = BRIEFING_GROUP_ORDER.indexOf(left[0]);
    const rightIndex = BRIEFING_GROUP_ORDER.indexOf(right[0]);
    return (leftIndex < 0 ? 99 : leftIndex) - (rightIndex < 0 ? 99 : rightIndex);
  });
  const sections = ordered.map(([label, list]) => `<section class="briefing-section">
    <div class="briefing-head"><h3>${esc(label)}</h3><span>${list.length}</span></div>
    <div class="briefing-grid">${list.map(briefingCard).join('')}</div>
  </section>`).join('');
  return `<div class="briefing-intro">
    <strong>The Briefing</strong>
    <span>Every story in short. Skim the summaries, then tap any brief to read or listen.</span>
  </div>${sections}`;
}

function headlineListMarkup(articles) {
  const note = `<div class="headline-note"><strong>Free sources only</strong><span>Latest first · No paywalls</span></div>`;
  const rows = articles.map((article, index) => {
    const time = article.pubDate ? formatRelativeTime(article.pubDate) : '';
    const label = cleanSourceLabel(article.source);
    const source = article.feedId && getFeed(article.feedId)
      ? `<button type="button" class="headline-source" data-source-feed="${esc(article.feedId)}">${esc(label)}</button>`
      : `<span class="headline-source is-static">${esc(label)}</span>`;
    return `<article class="news-card headline-row" data-card-id="${esc(article.id)}" data-article-url="${esc(article.url)}">
      <span class="headline-rank">${index + 1}</span>
      <div class="headline-content">
        <h2 class="headline-title">${esc(article.title)}</h2>
        <div class="headline-meta">${source}<span class="headline-sep">·</span><span>${esc(time)}</span>${article.briefOnly ? '<span class="headline-tag">BRIEF</span>' : ''}</div>
      </div>
    </article>`;
  }).join('');
  return `${note}<div class="headline-list">${rows}</div>`;
}

const FISHING_SPOTS = [
  { id: 'melbourne', name: 'Melbourne / Port Phillip', region: 'Victoria', lat: -37.85, lon: 144.95 },
  { id: 'st-kilda', name: 'St Kilda Pier', region: 'Victoria', lat: -37.87, lon: 144.97 },
  { id: 'williamstown', name: 'Williamstown', region: 'Victoria', lat: -37.87, lon: 144.90 },
  { id: 'werribee', name: 'Werribee South', region: 'Victoria', lat: -37.98, lon: 144.70 },
  { id: 'mornington', name: 'Mornington Pier', region: 'Victoria', lat: -38.22, lon: 145.04 },
  { id: 'queenscliff', name: 'Queenscliff', region: 'Victoria', lat: -38.27, lon: 144.66 },
  { id: 'geelong', name: 'Geelong', region: 'Victoria', lat: -38.15, lon: 144.36 },
  { id: 'phillip-island', name: 'Phillip Island', region: 'Victoria', lat: -38.48, lon: 145.23 },
  { id: 'lakes-entrance', name: 'Lakes Entrance', region: 'Victoria', lat: -37.88, lon: 148.00 },
  { id: 'apollo-bay', name: 'Apollo Bay', region: 'Victoria', lat: -38.75, lon: 143.67 },
];

const FISHING_CACHE_MS = 20 * 60 * 1000;

function fishingSpot() {
  return FISHING_SPOTS.find((spot) => spot.id === state.fishingSpotId) || FISHING_SPOTS[0];
}

function melbourneHourKey() {
  try {
    return new Intl.DateTimeFormat('sv-SE', {
      timeZone: 'Australia/Melbourne', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hour12: false,
    }).format(new Date()).replace(' ', 'T');
  } catch {
    return new Date().toISOString().slice(0, 13);
  }
}

function fishingHourIndex(times) {
  const now = melbourneHourKey();
  const index = times.findIndex((time) => time >= now);
  return index < 0 ? Math.max(0, times.length - 1) : index;
}

function windCompass(degrees) {
  const dirs = ['N', 'NNE', 'NE', 'ENE', 'E', 'ESE', 'SE', 'SSE', 'S', 'SSW', 'SW', 'WSW', 'W', 'WNW', 'NW', 'NNW'];
  return dirs[Math.round(((Number(degrees) || 0) % 360) / 22.5) % 16];
}

function moonInfo() {
  const synodic = 29.53058867;
  const knownNew = Date.UTC(2000, 0, 6, 18, 14);
  let age = ((Date.now() - knownNew) / 86400000) % synodic;
  if (age < 0) age += synodic;
  const phase = age / synodic;
  const illumination = Math.round(((1 - Math.cos(2 * Math.PI * phase)) / 2) * 100);
  const names = [
    ['New moon', '🌑'], ['Waxing crescent', '🌒'], ['First quarter', '🌓'], ['Waxing gibbous', '🌔'],
    ['Full moon', '🌕'], ['Waning gibbous', '🌖'], ['Last quarter', '🌗'], ['Waning crescent', '🌘'],
  ];
  const index = Math.round(phase * 8) % 8;
  return { age: age.toFixed(1), illumination, name: names[index][0], emoji: names[index][1], phase };
}

function tideExtremes(times, heights, startIndex) {
  const points = [];
  const end = Math.min(times.length - 1, startIndex + 25);
  for (let i = Math.max(1, startIndex); i < end; i += 1) {
    const previous = heights[i - 1];
    const current = heights[i];
    const next = heights[i + 1];
    if (!Number.isFinite(previous) || !Number.isFinite(current) || !Number.isFinite(next)) continue;
    if (current > previous && current >= next) points.push({ time: times[i], height: current, type: 'High' });
    if (current < previous && current <= next) points.push({ time: times[i], height: current, type: 'Low' });
    if (points.length >= 4) break;
  }
  return points;
}

function tideChartSvg(times, heights, startIndex) {
  const values = heights.slice(startIndex, startIndex + 24);
  if (!values.length || values.every((value) => !Number.isFinite(value))) return '';
  const min = Math.min(...values.filter(Number.isFinite));
  const max = Math.max(...values.filter(Number.isFinite));
  const range = max - min || 1;
  const width = 600;
  const height = 110;
  const step = values.length > 1 ? width / (values.length - 1) : width;
  const points = values.map((value, index) => {
    const x = index * step;
    const y = 94 - ((Number(value) - min) / range) * 76;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });
  const area = `M0 105 L${points.join(' L')} L${width} 105 Z`;
  return `<svg class="fishing-tide-chart" viewBox="0 0 600 110" role="img" aria-label="Tide height for the next 24 hours">
    <path d="${area}" fill="var(--highlight-green-light)" opacity="0.55"></path>
    <polyline points="${points.join(' ')}" fill="none" stroke="var(--highlight-green)" stroke-width="2.5" stroke-linejoin="round"></polyline>
    <line x1="0" y1="105" x2="600" y2="105" stroke="var(--border-color)" stroke-width="1"></line>
  </svg>`;
}

function fishingNowTime(fetchedAt) {
  try {
    return new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Melbourne', hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short' }).format(new Date(fetchedAt));
  } catch { return ''; }
}

function fishingPanelInner() {
  const spot = fishingSpot();
  const selector = `<label class="fishing-spot-picker"><span>Spot</span><select id="fishingSpotSelect" aria-label="Fishing location">${FISHING_SPOTS.map((item) => `<option value="${esc(item.id)}"${item.id === spot.id ? ' selected' : ''}>${esc(item.name)}</option>`).join('')}</select></label>`;
  const head = `<div class="fishing-head"><div><span class="fishing-kicker">Fishing conditions · Victoria</span><h2>${esc(spot.name)}</h2><p>${esc(spot.region)} · ${state.fishingData ? `updated ${esc(fishingNowTime(state.fishingFetchedAt))}` : 'live marine and weather data'}</p></div>${selector}</div>`;
  if (state.fishingLoading && !state.fishingData) {
    return `${head}<div class="fishing-loading"><span class="fishing-spinner" aria-hidden="true"></span> Loading tide, wind and moon data…</div>`;
  }
  if (state.fishingError && !state.fishingData) {
    return `${head}<div class="fishing-loading"><p>${esc(state.fishingError)}</p><button type="button" class="form-btn" data-fishing-retry>Try again</button></div>`;
  }
  const data = state.fishingData;
  if (!data) return head;
  const marine = data.marine?.hourly || {};
  const weather = data.weather?.hourly || {};
  const daily = data.weather?.daily || {};
  const marineIndex = fishingHourIndex(marine.time || []);
  const weatherIndex = fishingHourIndex(weather.time || []);
  const tides = tideExtremes(marine.time || [], marine.sea_level_height_msl || [], marineIndex);
  const windSpeed = weather.wind_speed_10m?.[weatherIndex];
  const windGust = weather.wind_gusts_10m?.[weatherIndex];
  const windDirection = weather.wind_direction_10m?.[weatherIndex];
  const pressure = weather.pressure_msl?.[weatherIndex];
  const pressureEarlier = weather.pressure_msl?.[Math.max(0, weatherIndex - 3)];
  const pressureDelta = Number.isFinite(pressure) && Number.isFinite(pressureEarlier) ? pressure - pressureEarlier : null;
  const cloud = weather.cloud_cover?.[weatherIndex];
  const precip = weather.precipitation_probability?.[weatherIndex];
  const airTemp = weather.temperature_2m?.[weatherIndex];
  const waterTemp = marine.sea_surface_temperature?.[marineIndex];
  const waveHeight = marine.wave_height?.[marineIndex];
  const wavePeriod = marine.wave_period?.[marineIndex];
  const sunrise = daily.sunrise?.[0];
  const sunset = daily.sunset?.[0];
  const moon = moonInfo();
  const tideRange = tides.length ? Math.abs(Number(tides[0].height) - Number(tides[1]?.height || tides[0].height)) : 0;
  let score = 0;
  const reasons = [];
  if (Number.isFinite(windSpeed)) {
    if (windSpeed <= 15) { score += 2; reasons.push('Light wind'); }
    else if (windSpeed <= 25) { score += 1; reasons.push('Workable wind'); }
    else if (windSpeed > 35) { score -= 2; reasons.push('Strong wind'); }
  }
  if (pressureDelta !== null) {
    if (Math.abs(pressureDelta) <= 1.5) { score += 1; reasons.push('Steady pressure'); }
    else if (pressureDelta < -1.5) { score -= 1; reasons.push('Falling pressure'); }
  }
  if (tideRange > 0.35) { score += 1; reasons.push('Good tide movement'); }
  if (Number.isFinite(cloud) && cloud >= 30 && cloud <= 85) { score += 1; reasons.push('Useful cloud cover'); }
  const outlook = score >= 4 ? 'Excellent' : score >= 2 ? 'Good' : score >= 0 ? 'Fair' : 'Tough';
  const tideRows = tides.length
    ? tides.map((tide) => `<div class="fishing-tide-row"><span>${tide.type}</span><strong>${esc(tide.time.slice(11, 16))}</strong><span>${Number(tide.height).toFixed(2)} m</span></div>`).join('')
    : '<p class="fishing-muted">Tide extremes unavailable.</p>';
  return `${head}
    <div class="fishing-grid">
      <article class="fishing-card fishing-card-wide">
        <div class="fishing-card-title"><h3>Tide · next 24 hours</h3><span>${tides.length ? `${tides[0].type} ${tides[0].height.toFixed(2)} m` : 'Open-Meteo marine'}</span></div>
        ${tideChartSvg(marine.time || [], marine.sea_level_height_msl || [], marineIndex)}
        <div class="fishing-tide-list">${tideRows}</div>
      </article>
      <article class="fishing-card fishing-moon-card">
        <div class="fishing-card-title"><h3>Moon</h3><span>${moon.illumination}%</span></div>
        <div class="fishing-moon-icon" aria-hidden="true">${moon.emoji}</div>
        <strong>${esc(moon.name)}</strong>
        <p>${moon.illumination}% illuminated · day ${moon.age}</p>
      </article>
      <article class="fishing-card">
        <div class="fishing-card-title"><h3>Wind</h3><span>${Number.isFinite(windSpeed) ? `${Math.round(windSpeed)} km/h` : '—'}</span></div>
        <strong>${Number.isFinite(windDirection) ? `${windCompass(windDirection)} ${Math.round(windDirection)}°` : '—'}</strong>
        <p>Gusts ${Number.isFinite(windGust) ? `${Math.round(windGust)} km/h` : '—'} · ${Number.isFinite(cloud) ? `${Math.round(cloud)}% cloud` : '—'}</p>
      </article>
      <article class="fishing-card">
        <div class="fishing-card-title"><h3>Pressure</h3><span>${Number.isFinite(pressure) ? `${Math.round(pressure)} hPa` : '—'}</span></div>
        <strong>${pressureDelta === null ? '—' : pressureDelta > 1.5 ? 'Rising' : pressureDelta < -1.5 ? 'Falling' : 'Steady'}</strong>
        <p>${pressureDelta === null ? 'Trend unavailable' : `${pressureDelta > 0 ? '+' : ''}${pressureDelta.toFixed(1)} hPa over 3 h`}</p>
      </article>
      <article class="fishing-card">
        <div class="fishing-card-title"><h3>Water</h3><span>${Number.isFinite(waterTemp) ? `${waterTemp.toFixed(1)} °C` : '—'}</span></div>
        <strong>${Number.isFinite(waveHeight) ? `${waveHeight.toFixed(1)} m swell` : '—'}</strong>
        <p>${Number.isFinite(wavePeriod) ? `${wavePeriod.toFixed(1)} s period` : ''}${Number.isFinite(precip) ? ` · ${Math.round(precip)}% rain` : ''}</p>
      </article>
      <article class="fishing-card">
        <div class="fishing-card-title"><h3>Sun</h3><span>${Number.isFinite(airTemp) ? `${airTemp.toFixed(1)} °C` : '—'}</span></div>
        <strong>${sunrise ? esc(sunrise.slice(11, 16)) : '—'} → ${sunset ? esc(sunset.slice(11, 16)) : '—'}</strong>
        <p>Sunrise · sunset</p>
      </article>
      <article class="fishing-card fishing-score-card">
        <div class="fishing-card-title"><h3>Fishing outlook</h3><span>${esc(outlook)}</span></div>
        <div class="fishing-score">${Math.max(0, Math.min(6, score))}/6</div>
        <p>${esc(reasons.slice(0, 3).join(' · ') || 'Check local advice')}</p>
      </article>
    </div>
    <p class="fishing-note">Tide, wave and water data from Open-Meteo Marine; wind, pressure and sun from Open-Meteo. Outlook is a rough guide only — check official Victorian safety and fishing advice before heading out.</p>`;
}

function renderFishingPanel() {
  return `<section id="fishingPanel" class="fishing-panel">${fishingPanelInner()}</section>`;
}

function updateFishingPanel() {
  const panel = document.getElementById('fishingPanel');
  if (panel) panel.innerHTML = fishingPanelInner();
}

function prioritizeTopicArticles(articles, topic) {
  const priority = new Set(topic?.priorityFeeds || []);
  if (!priority.size) return articles;
  const first = [];
  const rest = [];
  for (const article of articles) {
    (priority.has(article.feedId) ? first : rest).push(article);
  }
  return [...first, ...rest];
}

function filterRecentNewsForTopic(articles, topic) {
  const maxAgeHours = Number(topic?.maxAgeHours) > 0 ? Number(topic.maxAgeHours) : 24;
  const cutoff = Date.now() - maxAgeHours * 60 * 60 * 1000;
  const futureLimit = Date.now() + 6 * 60 * 60 * 1000;
  return (articles || []).filter((article) => {
    const publishedAt = Date.parse(article?.pubDate || '');
    if (!Number.isFinite(publishedAt)) return false;
    if (topic?.id === 'islam' && !article?.video) return false;
    return publishedAt >= cutoff && publishedAt <= futureLimit;
  });
}

async function loadFishingConditions(force = false) {
  const spot = fishingSpot();
  if (state.fishingLoading) return;
  if (!force && state.fishingData && state.fishingSpotId === state.fishingData.spot.id && Date.now() - state.fishingFetchedAt < FISHING_CACHE_MS) {
    updateFishingPanel();
    return;
  }
  state.fishingLoading = true;
  state.fishingError = '';
  if (!state.fishingData || state.fishingData.spot.id !== spot.id) state.fishingData = null;
  updateFishingPanel();
  try {
    const marineUrl = `https://marine-api.open-meteo.com/v1/marine?latitude=${spot.lat}&longitude=${spot.lon}&hourly=wave_height,wave_direction,wave_period,sea_surface_temperature,sea_level_height_msl&timezone=Australia%2FMelbourne&forecast_days=2`;
    const weatherUrl = `https://api.open-meteo.com/v1/forecast?latitude=${spot.lat}&longitude=${spot.lon}&hourly=temperature_2m,apparent_temperature,precipitation_probability,precipitation,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m&daily=sunrise,sunset&timezone=Australia%2FMelbourne&forecast_days=2`;
    const [marineResponse, weatherResponse] = await Promise.all([fetch(marineUrl), fetch(weatherUrl)]);
    if (!marineResponse.ok || !weatherResponse.ok) throw new Error('Fishing conditions are unavailable right now.');
    const [marine, weather] = await Promise.all([marineResponse.json(), weatherResponse.json()]);
    if (state.fishingSpotId !== spot.id) return;
    state.fishingData = { spot, marine, weather };
    state.fishingFetchedAt = Date.now();
  } catch (error) {
    state.fishingError = error?.message || 'Fishing conditions are unavailable right now.';
  } finally {
    state.fishingLoading = false;
    updateFishingPanel();
  }
}

function renderFeed() {
  hideFeedStates();
  setRefreshSpinning(false);

  const activeTopic = getTopic(state.topicId);
  const briefAllowed = Boolean(activeTopic?.magazine);
  const curatedRaw = curateArticles(state.articles, state.sort, { oneEach: Boolean(activeTopic?.magazine || activeTopic?.briefing), skipFresh: activeTopic?.id === 'nusantara-video', excludeDomains: (activeTopic?.video || activeTopic?.allowVideo) ? [] : ['youtube.com'], freshDays: Math.max(14, Math.ceil((Number(activeTopic?.maxAgeHours) || 24) / 24)) });
  const allCurated = filterRecentNewsForTopic(curatedRaw, activeTopic);
  const curated = filterTopicCategories(allCurated.filter((article) => briefAllowed || !article.briefOnly), activeTopic);
  const lifestyleCurated = activeTopic?.id === 'lifestyle'
    ? curated.filter((article) => !isSmokingArticle(article))
    : curated;
  const unlocked = state.hideLocked ? lifestyleCurated.filter((article) => article.status !== 'locked') : lifestyleCurated;
  const searchQuery = String(state.feedSearch || '').trim().toLocaleLowerCase();
  const searched = searchQuery
    ? unlocked.filter((article) => `${article.title || ''} ${article.source || ''} ${article.summary || ''}`.toLocaleLowerCase().includes(searchQuery))
    : unlocked;
  const visible = prioritizeTopicArticles(searched, activeTopic);
  const researchMode = Boolean(activeTopic?.research);
  const researchBase = researchMode
    ? visible.filter((article) => matchesResearchArticle(article) && !RESEARCH_NEWS_DOMAINS.includes(normalizeDomain(article.domain || article.url)))
    : visible;
  const researchVisible = researchMode && state.researchFreeOnly
    ? researchBase.filter((article) => isResearchFree(article))
    : researchBase;

  if (!curated.length) {
    els.feedList.hidden = false;
    els.feedList.innerHTML = `<div class="state-container">
      <h2 class="state-title">Nothing to show yet</h2>
      <p class="state-desc">${esc(state.emptyReason || 'No stories were published in the last 24 hours for this topic.')}</p>
    </div>`;
    els.feedUpdateStatus.hidden = true;
    els.feedSourcesDetails.hidden = true;
    return;
  }

  if (searchQuery && !visible.length) {
    els.feedList.hidden = false;
    els.feedList.innerHTML = `<div class="state-container">
      <h2 class="state-title">No matching headlines</h2>
      <p class="state-desc">No stories in ${esc(activeTopic?.title || activeTopic?.label || 'this desk')} match “${esc(state.feedSearch.trim())}”. Clear the search to see all headlines.</p>
    </div>`;
    els.feedUpdateStatus.hidden = false;
    els.feedUpdateStatus.textContent = `No matches · ${curated.length} stories in this desk`;
    return;
  }

  if (!visible.length) {
    showFilteredEmpty();
    els.feedUpdateStatus.hidden = true;
    return;
  }

  if (researchMode && !researchVisible.length) {
    els.feedList.hidden = false;
    els.feedList.innerHTML = `<div class="state-container">
      <h2 class="state-title">No free full-text ${esc(activeResearchSpecialty().label.toLowerCase())} studies yet</h2>
      <p class="state-desc">${state.researchFreeOnly ? 'Switch to <strong>All studies</strong> to see abstracts without a free copy, or try another specialty.' : 'Try <strong>All research</strong> or another specialty.'}</p>
    </div>`;
    els.feedUpdateStatus.hidden = true;
    return;
  }

  els.feedList.hidden = false;
  const listMode = Boolean(activeTopic?.country) && state.countryLayout === 'list';
  const liveMarkup = activeTopic?.id === 'video' ? liveVideoMarkup() : '';
  const fishingMarkup = activeTopic?.id === 'sport-fishing' ? renderFishingPanel() : '';
  const bodyMarkup = researchMode
    ? researchListMarkup(researchVisible)
    : activeTopic?.id === 'briefing' ? briefingMarkup(visible)
      : listMode ? headlineListMarkup(visible) : buildLayout(visible);
  const justIn = !researchMode && activeTopic?.id !== 'briefing' ? justInMarkup(visible) : '';
  els.feedList.innerHTML = liveMarkup + fishingMarkup + justIn + bodyMarkup;
  if (activeTopic?.id === 'sport-fishing') loadFishingConditions();

  const count = researchMode ? researchVisible.length : visible.length;
  els.feedUpdateStatus.hidden = false;
  els.feedUpdateStatus.textContent = searchQuery
    ? `${count} ${count === 1 ? 'match' : 'matches'} for “${state.feedSearch.trim()}”`
    : `${count} ${count === 1 ? 'story' : 'stories'}${state.results.length ? ` · ${state.results.filter((result) => result.ok).length} sources` : ''}`;
  sourceResultsMarkup();
  scheduleArchiveChecks();
}

function visibleStoryCount() {
  const topic = getTopic(state.topicId);
  const curatedRaw = curateArticles(state.articles, state.sort, { oneEach: Boolean(topic?.magazine || topic?.briefing), skipFresh: topic?.id === 'nusantara-video', excludeDomains: (topic?.video || topic?.allowVideo) ? [] : ['youtube.com'], freshDays: Math.max(14, Math.ceil((Number(topic?.maxAgeHours) || 24) / 24)) });
  const curated = filterRecentNewsForTopic(curatedRaw, topic);
  const briefFiltered = topic?.magazine ? curated : curated.filter((article) => !article.briefOnly);
  const filtered = filterTopicCategories(briefFiltered, topic)
    .filter((article) => topic?.id !== 'lifestyle' || !isSmokingArticle(article));
  if (!topic?.research) return filtered.length;
  const research = filtered.filter((article) => matchesResearchArticle(article)
    && !RESEARCH_NEWS_DOMAINS.includes(normalizeDomain(article.domain || article.url)));
  return (state.researchFreeOnly ? research.filter((article) => isResearchFree(article)) : research).length;
}

function updateStatusLine() {
  if (state.loading) {
    setStatus('Refreshing live headlines…');
    return;
  }
  if (!state.articles.length) {
    setStatus('');
    return;
  }
  const stories = visibleStoryCount();
  if (!stories) {
    setStatus('');
    return;
  }
  const when = state.lastUpdated ? formatRelativeTime(state.lastUpdated) : '';
  const checked = state.lastChecked ? ` · checked ${formatRelativeTime(state.lastChecked)}` : '';
  if (state.liveFailed) {
    setStatus(`Live refresh incomplete · showing saved headlines${when ? ` (${when})` : ''}${checked}`, true);
    return;
  }
  if (state.livePartial) {
    setStatus(`Updated ${when || 'just now'}${checked} · some sources were slow · ${stories} stories`);
    return;
  }
  if (state.fromSnapshot) {
    setStatus(`Edition${when ? ` · ${when}` : ''}${checked} · ${stories} stories`);
    return;
  }
  const okSources = state.results.filter((result) => result.ok).length;
  setStatus(`Updated ${when || 'just now'}${checked} · ${stories} stories${okSources ? ` · ${okSources} sources` : ''}`);
}

/* ------------------------------------------------------------------ */
/* Loading topics                                                      */
/* ------------------------------------------------------------------ */

async function openSourceView(feedId) {
  const feed = getFeed(feedId);
  if (!feed) return;
  if (!state.sourceView) state.sourceReturnTopic = state.topicId;
  state.sourceView = { feedId: feed.id, name: feed.name };
  state.fetchToken += 1;
  const token = state.fetchToken;
  clearPendingStories();
  closeMenu();
  if (anyModalOpen()) closeAllModals();

  els.sourceViewBar.hidden = false;
  els.sourceViewName.textContent = feed.name;
  els.editorialHeading.textContent = feed.name.toUpperCase();
  els.sportsSubnav.hidden = true;
  els.feedSourcesDetails.hidden = true;
  state.currentLabel = feed.name;
  const previous = state.articles;
  const fallback = previous.filter((article) => article.feedId === feed.id || article.domain === feed.domain);
  if (fallback.length) {
    state.articles = fallback;
    state.results = [];
    renderFeed();
    setStatus(`Showing saved stories from ${feed.name} · updating latest…`);
  } else {
    showLoading();
  }

  try {
    const payload = await fetchTopicArticles({
      id: `source-${feed.id}`,
      label: feed.name,
      title: feed.name,
      feeds: [feed.id],
    });
    if (token !== state.fetchToken) return;
    state.articles = payload.articles;
    state.results = payload.results;
    state.lastUpdated = payload.fetchedAt || new Date().toISOString();
    state.fromSnapshot = false;
    state.livePartial = false;
    state.liveFailed = false;
    state.emptyReason = payload.emptyReason || '';
    renderFeed();
    setStatus(`Latest from ${feed.name} · ${payload.articles.length} ${payload.articles.length === 1 ? 'story' : 'stories'}`);
  } catch (error) {
    if (token !== state.fetchToken) return;
    const fallback = previous.filter((article) => article.feedId === feed.id || article.domain === feed.domain);
    if (fallback.length) {
      state.articles = fallback;
      state.results = [];
      renderFeed();
      setStatus(`Showing saved stories from ${feed.name}`, true);
    } else {
      showError(error?.message || `Could not load ${feed.name}.`);
    }
  }
}

function hideSourceView() {
  state.sourceView = null;
  els.sourceViewBar.hidden = true;
}

async function loadSnapshotVersion() {
  try {
    for (const url of dataSources('version.json', Date.now())) {
      try {
        const response = await fetch(url, { cache: 'no-store' });
        if (!response.ok) continue;
        const data = await response.json();
        if (data?.news) {
          state.snapshotVersion = data.news;
          return;
        }
      } catch {
        // Fall through to the bundled version marker.
      }
    }
  } catch { /* offline or first build */ }
}

async function pollSnapshotTopic(topic, { token = state.fetchToken, force = false, initial = false } = {}) {
  if (!topic || topic.custom) return false;
  // The cloud edition is ~3 MB. The Worker rebuilds every desk every ten
  // minutes; version.json gates the check, and the per-topic slice route
  // means a changed edition only downloads this desk's entry.
  if (!initial && !force && Date.now() - (state.lastCloudPoll || 0) < 10 * 60 * 1000) return true;
  state.lastCloudPoll = Date.now();
  try {
    let version = state.snapshotVersion;
    for (const url of dataSources('version.json', Date.now())) {
      try {
        const versionResponse = await fetch(url, { cache: 'no-store' });
        if (!versionResponse.ok) continue;
        const versionData = await versionResponse.json();
        if (versionData?.news) {
          version = versionData.news;
          break;
        }
      } catch {
        // Try the next version source.
      }
    }
    if (!force && version && version === state.snapshotVersion) {
      state.lastAutoPoll = Date.now();
      state.lastChecked = Date.now();
      if (state.articles.length) updateStatusLine();
      return true;
    }

    let entry = null;
    if (REMOTE_DATA_BASE) {
      try {
        const sliceResponse = await fetch(`${REMOTE_DATA_BASE}/data/news.json?topic=${encodeURIComponent(topic.id)}`, { cache: 'no-store' });
        if (sliceResponse.ok) {
          const slice = await sliceResponse.json();
          entry = Array.isArray(slice?.articles) ? slice : slice?.[topic.id] || null;
        }
      } catch { /* fall back to the full edition below */ }
    }
    if (!entry) {
      let snapshot = null;
      for (const url of dataSources('news.json', Date.now())) {
        try {
          const response = await fetch(url, { cache: 'no-store' });
          if (!response.ok) continue;
          const candidate = await response.json();
          if (candidate && typeof candidate === 'object' && Object.keys(candidate).length) {
            snapshot = candidate;
            break;
          }
        } catch {
          // Try the next snapshot source.
        }
      }
      entry = snapshot?.[topic.id] || null;
    }
    if (!entry || !Array.isArray(entry.articles)) return false;
    if (token !== state.fetchToken) return false;

    const incomingRaw = entry.articles
      .filter((article) => article && article.url && article.title)
      .map((article) => applyRule({
        ...article,
        domain: article.domain || normalizeDomain(article.url),
        source: article.source || 'News',
      }));
    const incoming = filterRecentNewsForTopic(incomingRaw, topic);
    const base = filterRecentNewsForTopic(state.pendingArticles || state.articles, topic);
    const merged = dedupeArticles([...incoming, ...base]);
    const newCount = Math.max(0, merged.length - state.articles.length);
    state.snapshotVersion = version || entry.updatedAt || state.snapshotVersion || new Date().toISOString();
    state.lastAutoPoll = Date.now();
    state.lastChecked = Date.now();
    state.results = Array.isArray(entry.results) ? entry.results : state.results;
    state.liveFailed = false;

    if (!state.articles.length && incoming.length) {
      state.articles = incoming;
      state.lastUpdated = entry.updatedAt || state.lastUpdated;
      state.fromSnapshot = true;
      renderFeed();
      updateStatusLine();
      return true;
    }

    if (newCount > 0) {
      state.pendingArticles = merged;
      state.pendingFetchedAt = entry.updatedAt || new Date().toISOString();
      showPendingStories(newCount);
      setStatus(`${newCount === 1 ? '1 new story' : `${newCount} new stories`} since your last update · tap the banner to read`, false);
      return true;
    }

    if (!state.pendingArticles) {
      state.articles = merged;
      state.lastUpdated = entry.updatedAt || state.lastUpdated;
      state.fromSnapshot = true;
    }
    sourceResultsMarkup();
    updateStatusLine();
    if (force) showToast('The latest edition is already on screen.');
    return true;
  } catch {
    return false;
  }
}

async function loadTopic(topicId, { forceLive = false } = {}) {
  const topic = getTopic(topicId);
  if (!topic) return;

  hideSourceView();
  state.topicId = topic.id;
  safeSet('newsreader_last_topic', topic.id);
  state.articles = [];
  state.results = [];
  state.lastUpdated = '';
  state.emptyReason = '';
  state.fromSnapshot = false;
  state.liveFailed = false;
  state.livePartial = false;
  state.fetchToken += 1;
  const token = state.fetchToken;
  clearPendingStories();

  updateTopicHeader(topic);
  renderTopicsBar();
  updateTopicHeader(topic);
  closeMenu();

  if (topic.type === 'livetv') {
    state.listenMode = '';
    renderLiveTvView();
    return;
  }
  if (topic.id === 'magazine') {
    state.listenMode = '';
    renderMagazineRack(topic, { token, forceLive });
    return;
  }
  if (topic.type === 'radio') {
    state.listenMode = 'radio';
    renderRadioView();
    if (forceLive) showToast('Radio streams are always live.');
    return;
  }
  if (topic.type === 'podcasts') {
    state.listenMode = 'podcasts';
    loadPodcasts({ force: forceLive });
    return;
  }
  if (topic.type === 'audiobooks') {
    state.listenMode = 'audiobooks';
    renderAudiobooksView();
    return;
  }
  if (topic.type === 'lessons') {
    state.listenMode = 'lessons';
    renderLessonsView();
    return;
  }
  state.listenMode = '';

  const cached = readLiveCache(topic.id);
  const cacheFresh = cached && (Date.now() - Number(cached.cachedAt || 0) < LIVE_CACHE_TTL);
  const cachedArticles = filterRecentNewsForTopic(
    (cached?.articles || []).filter((article) => article?.url && article?.title).map((article) => applyRule(article)),
    topic,
  );
  if (cacheFresh && !forceLive && cachedArticles.length) {
    state.articles = cachedArticles;
    state.results = Array.isArray(cached.results) ? cached.results : [];
    state.lastUpdated = cached.fetchedAt || '';
    renderFeed();
    updateStatusLine();
    return;
  }

  if (!topic.custom) {
    showLoading();
    const snapshot = await getSnapshotForTopic(topic).catch(() => null);
    if (token !== state.fetchToken) return;
    if (snapshot?.articles?.length) {
      state.articles = snapshot.articles;
      state.results = snapshot.results || [];
      state.lastUpdated = snapshot.updatedAt || '';
      state.fromSnapshot = true;
      renderFeed();
      updateStatusLine();
      const snapshotAge = Date.now() - Date.parse(snapshot.updatedAt || '');
      if (!Number.isFinite(snapshotAge) || snapshotAge > LIVE_CACHE_TTL) {
        // The cloud edition is stale, so crawl the publisher feeds right away
        // instead of waiting for the five-minute ticker.
        refreshTopic(topic, { token, background: true });
      } else {
        pollSnapshotTopic(topic, { token, initial: true }).then((polled) => {
          if (!polled && token === state.fetchToken) refreshTopic(topic, { token, background: true });
        });
      }
      scheduleIdleCrawl();
      return;
    }
    if (!snapshot?.articles?.length) {
      // A new desk may not have reached the Worker edition yet. Crawl its
      // configured feeds now instead of treating an unchanged global version
      // marker as proof that this particular topic has a snapshot.
      refreshTopic(topic, { token, background: false });
      scheduleIdleCrawl();
      return;
    }
  }

  showLoading();
  updateStatusLine();
  const polled = await pollSnapshotTopic(topic, { token, initial: true });
  if (!polled && token === state.fetchToken) refreshTopic(topic, { token, background: false });
  scheduleIdleCrawl();
}

async function refreshTopic(topic, { token = state.fetchToken, background = false } = {}) {
  if (!topic) return;
  const hadArticles = state.articles.length > 0;
  const previousResults = Array.isArray(state.results) ? state.results : [];
  if (!background || !hadArticles) {
    if (!hadArticles) {
      state.articles = [];
      showLoading();
    }
    setRefreshSpinning(true);
    state.loading = true;
    updateStatusLine();
  } else {
    setRefreshSpinning(true);
    state.loading = true;
    updateStatusLine();
    if (state.fromSnapshot) {
      setStatus(`Saved edition${state.lastUpdated ? ` · ${formatRelativeTime(state.lastUpdated)}` : ''} · refreshing live…`);
    }
  }

  try {
    const payload = await fetchTopicArticles(topic);
    if (token !== state.fetchToken) return;
    const wasSnapshot = state.fromSnapshot;
    const previousUpdated = state.lastUpdated;
    // A saved edition is only a placeholder: when live stories arrive, replace
    // it straight away so the desk never looks hours out of date.
    const isBackground = background && hadArticles && !state.fromSnapshot;
    const mergedResults = mergeSourceResults(previousResults, payload.results);
    const mergedArticles = dedupeArticles([
      ...(payload.articles || []),
      ...filterRecentNewsForTopic(state.pendingArticles || state.articles, topic),
    ]);
    const newCount = Math.max(0, mergedArticles.length - state.articles.length);

    state.results = mergedResults;
    state.lastAutoPoll = Date.now();
    state.emptyReason = payload.emptyReason || '';
    state.liveFailed = false;

    if (isBackground) {
      // Never re-render a page the reader is already using. New stories wait in
      // a banner, and the current scroll position and audio are left untouched.
      if (!wasSnapshot) state.lastUpdated = payload.fetchedAt || state.lastUpdated;
      if (newCount > 0) {
        state.pendingArticles = mergedArticles;
        state.pendingFetchedAt = payload.fetchedAt || new Date().toISOString();
        showPendingStories(newCount);
        setStatus(`${newCount === 1 ? '1 new story' : `${newCount} new stories`} since your last update · tap the banner to read`, false);
        saveLiveCache(topic.id, {
          articles: mergedArticles,
          results: mergedResults,
          fetchedAt: state.pendingFetchedAt,
        });
      } else {
        if (!state.pendingArticles) state.articles = mergedArticles;
        if (wasSnapshot) {
          state.fromSnapshot = true;
          state.lastUpdated = previousUpdated;
        }
        saveLiveCache(topic.id, {
          articles: mergedArticles,
          results: mergedResults,
          fetchedAt: payload.fetchedAt || new Date().toISOString(),
        });
        sourceResultsMarkup();
        updateStatusLine();
      }
      return;
    }

    state.lastUpdated = payload.fetchedAt || new Date().toISOString();
    state.fromSnapshot = false;
    state.livePartial = false;

    const okSources = mergedResults.filter((result) => result.ok).length;
    const sparseLive = mergedResults.length > 0 && (
      okSources < Math.ceil(mergedResults.length / 2)
      || payload.articles.length < Math.min(18, Math.ceil(state.articles.length * 0.5))
    );
    if (sparseLive && wasSnapshot && hadArticles) {
      // Some feeds timed out, but the ones that answered are still newer than
      // the saved edition. Merge them in instead of leaving the desk on an
      // hours-old snapshot.
      state.articles = dedupeArticles([
        ...payload.articles,
        ...filterRecentNewsForTopic(state.articles, topic),
      ]);
      state.results = mergedResults;
      state.fromSnapshot = false;
      state.livePartial = true;
      state.liveFailed = false;
      state.lastUpdated = payload.fetchedAt || new Date().toISOString();
      saveLiveCache(topic.id, {
        articles: state.articles,
        results: mergedResults,
        fetchedAt: state.lastUpdated,
      });
      renderFeed();
      updateStatusLine();
      return;
    }

    if (payload.articles.length) {
      state.articles = payload.articles;
      saveLiveCache(topic.id, {
        articles: payload.articles,
        results: mergedResults,
        fetchedAt: state.lastUpdated,
      });
      renderFeed();
      updateStatusLine();
    } else if (!hadArticles) {
      state.articles = [];
      renderFeed();
      setStatus(payload.emptyReason || 'No recent stories were found.', true);
    } else {
      showToast(payload.emptyReason || 'No new stories were found. Keeping the current edition.');
      updateStatusLine();
    }
  } catch (error) {
    if (token !== state.fetchToken) return;
    state.results = previousResults.length ? previousResults : (Array.isArray(error.results) ? error.results : []);
    if (hadArticles || state.fromSnapshot) {
      state.liveFailed = true;
      updateStatusLine();
      setRefreshSpinning(false);
      if (!(background && hadArticles)) {
        renderFeed();
        updateStatusLine();
      }
    } else {
      showError(error?.message || 'Live feeds could not be reached.');
      setStatus('');
    }
  } finally {
    if (token === state.fetchToken) {
      state.loading = false;
      setRefreshSpinning(false);
      if (state.articles.length && !state.pendingNewCount) updateStatusLine();
    }
  }

}

function refreshCurrentTopic(force = true) {
  if (state.sourceView) {
    openSourceView(state.sourceView.feedId);
    return;
  }
  if (state.listenMode === 'radio') {
    renderRadioView();
    showToast('Radio streams are always live. Pick a station to listen.');
    return;
  }
  if (state.listenMode === 'podcasts') {
    fetchPodcastShowLive(selectedPodcastShow(), { force: true });
    return;
  }
  if (state.listenMode === 'audiobooks') {
    loadAudiobooksData(true).then(() => renderAudiobooksView());
    return;
  }
  const topic = getTopic(state.topicId);
  if (!topic) return;
  closeMenu();
  clearPendingStories();
  state.lastAutoPoll = Date.now();
  scheduleAutoRefresh();
  const token = ++state.fetchToken;
  if (!topic.custom) {
    setRefreshSpinning(true);
    pollSnapshotTopic(topic, { token, force: true })
      .then((polled) => {
        if (!polled && token === state.fetchToken) refreshTopic(topic, { token, background: false });
      })
      .finally(() => {
        if (token === state.fetchToken) {
          setRefreshSpinning(false);
          updateStatusLine();
        }
      });
    return;
  }
  refreshTopic(topic, { token, background: state.articles.length > 0 });
}

/* ------------------------------------------------------------------ */
/* Background auto-refresh                                             */
/* ------------------------------------------------------------------ */

const AUTO_REFRESH_MINUTES = 5;

function clearPendingStories() {
  state.pendingArticles = null;
  state.pendingNewCount = 0;
  state.pendingFetchedAt = '';
  els.newStoriesBtn.hidden = true;
}

function showPendingStories(count) {
  state.pendingNewCount = count;
  const label = count === 1 ? '1 new story' : `${count} new stories`;
  els.newStoriesBtn.textContent = `${label} · tap to update`;
  els.newStoriesBtn.hidden = false;
}

function applyPendingStories() {
  if (!state.pendingArticles) return;
  state.articles = state.pendingArticles;
  state.pendingArticles = null;
  state.pendingNewCount = 0;
  if (state.pendingFetchedAt) state.lastUpdated = state.pendingFetchedAt;
  state.pendingFetchedAt = '';
  state.fromSnapshot = false;
  state.liveFailed = false;
  els.newStoriesBtn.hidden = true;
  renderFeed();
  sourceResultsMarkup();
  updateStatusLine();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function mergeSourceResults(previous, incoming) {
  const merged = new Map();
  for (const result of previous || []) merged.set(result.feedId, result);
  for (const result of incoming || []) {
    const existing = merged.get(result.feedId);
    if (result.ok || !existing?.ok) merged.set(result.feedId, result);
  }
  return [...merged.values()];
}

async function pollCurrentTopic({ forceLive = false } = {}) {
  if (state.polling || state.loading || state.listenMode || state.sourceView) return;
  if (state.readerOpen || state.listeningActive) return;
  if (navigator.onLine === false) return;
  const topic = getTopic(state.topicId);
  if (!topic || topic.type) return;
  state.articles = filterRecentNewsForTopic(state.articles, topic);
  if (state.pendingArticles) state.pendingArticles = filterRecentNewsForTopic(state.pendingArticles, topic);

  state.polling = true;
  try {
    if (!forceLive && !topic.custom) {
      const ok = await pollSnapshotTopic(topic, { token: state.fetchToken });
      if (ok) return;
    }
    if (!state.articles.length) {
      refreshTopic(topic, { token: ++state.fetchToken, background: false });
      return;
    }

    const token = state.fetchToken;
    const payload = await fetchTopicArticles(topic, { watchOnly: true });
    if (state.topicId !== topic.id || state.listenMode || token !== state.fetchToken) return;
    if (!payload.articles.length) return;

    const base = filterRecentNewsForTopic(state.pendingArticles || state.articles, topic);
    const merged = dedupeArticles([...payload.articles, ...base]);
    const newCount = Math.max(0, merged.length - state.articles.length);
    const checkedAt = payload.fetchedAt || new Date().toISOString();
    state.results = mergeSourceResults(state.results, payload.results);
    if (!state.fromSnapshot) state.lastUpdated = checkedAt;
    state.liveFailed = false;
    state.lastAutoPoll = Date.now();
    state.lastChecked = Date.now();

    if (newCount > 0) {
      state.pendingArticles = merged;
      state.pendingFetchedAt = checkedAt;
      showPendingStories(newCount);
      setStatus(`${newCount === 1 ? '1 new story' : `${newCount} new stories`} since your last update · tap the banner to read`, false);
      saveLiveCache(topic.id, {
        articles: merged,
        results: state.results,
        fetchedAt: checkedAt,
      });
    } else {
      if (!state.pendingArticles) state.articles = merged;
      saveLiveCache(topic.id, {
        articles: merged,
        results: state.results,
        fetchedAt: checkedAt,
      });
      sourceResultsMarkup();
      updateStatusLine();
    }
  } catch {
    // Live sources can fail on a weak connection. Fall back to the cloud
    // edition so the desk still updates.
    if (forceLive && !topic.custom) {
      await pollSnapshotTopic(topic, { token: state.fetchToken }).catch(() => false);
    }
  } finally {
    state.polling = false;
  }

}

function scheduleAutoRefresh() {
  clearInterval(state.autoRefreshTimer);
  state.autoRefreshTimer = null;
  // Headlines refresh from the live sources every 5 minutes, always.
  const minutes = 5;
  state.autoRefreshTimer = setInterval(() => {
    pruneCurrentDeskNews();
    if (Date.now() - state.lastAutoPoll >= minutes * 60 * 1000) pollCurrentTopic({ forceLive: true });
    if (state.listenMode === 'podcasts') {
      const show = selectedPodcastShow();
      if (show && podcastFeedAgeMs(show.id) > PODCAST_CACHE_TTL_MS) fetchPodcastShowLive(show);
    }
    scheduleIdleCrawl();
  }, 30000);
}

function pruneCurrentDeskNews() {
  const topic = getTopic(state.topicId);
  if (!topic || topic.type) return;
  const current = filterRecentNewsForTopic(state.articles, topic);
  const pending = state.pendingArticles
    ? filterRecentNewsForTopic(state.pendingArticles, topic)
    : null;
  const changed = current.length !== state.articles.length
    || (pending && pending.length !== state.pendingArticles.length);
  if (!changed) return;
  state.articles = current;
  state.pendingArticles = pending?.length ? pending : null;
  if (state.pendingArticles) {
    const count = Math.max(0, state.pendingArticles.length - current.length);
    if (count) showPendingStories(count);
    else clearPendingStories();
  } else {
    clearPendingStories();
  }
  if (!state.loading) {
    renderFeed();
    updateStatusLine();
  }
}

/* ------------------------------------------------------------------ */
/* Background crawler                                                  */
/* ------------------------------------------------------------------ */

// While the app is open it quietly keeps the other desks warm: every few
// minutes it crawls two desks whose saved stories are older than the live
// cache window, so switching desks shows fresh headlines instantly instead
// of a multi-hour-old cloud edition.
const CRAWL_COOLDOWN = 4 * 60 * 1000;
let crawlTimer = null;
let crawlLastRun = 0;
let crawlCursor = 0;

function crawlPool() {
  const nav = NAV_CATEGORIES.find((category) => category.topics.includes(state.topicId));
  const inCategory = (nav ? nav.topics : [])
    .map((id) => getTopic(id))
    .filter(Boolean);
  const everything = [...inCategory, ...TOPICS];
  const seen = new Set();
  return everything.filter((topic) => {
    if (!topic || seen.has(topic.id)) return false;
    seen.add(topic.id);
    if (topic.id === state.topicId) return false;
    if (topic.type || topic.custom || topic.briefing) return false;
    return true;
  }).sort((a, b) => Number(Boolean(b.country)) - Number(Boolean(a.country)));
}

function scheduleIdleCrawl(delay = 15000) {
  clearTimeout(crawlTimer);
  crawlTimer = setTimeout(runIdleCrawl, delay);
}

async function runIdleCrawl() {
  if (navigator.onLine === false) return;
  if (state.readerOpen || state.listeningActive || state.listenMode || state.videoOpen || state.loading) return;
  const hidden = document.hidden;
  const cooldown = hidden ? 3 * 60 * 1000 : CRAWL_COOLDOWN;
  if (Date.now() - crawlLastRun < cooldown) return;
  // Only one tab crawls at a time.
  const lockedAt = Number(safeGet('newsreader_crawl_lock') || 0);
  if (Date.now() - lockedAt < 45 * 1000) return;
  safeSet('newsreader_crawl_lock', String(Date.now()));
  const pool = crawlPool().filter((topic) => {
    const cached = readLiveCache(topic.id);
    return !cached || Date.now() - Number(cached.cachedAt || 0) > LIVE_CACHE_TTL;
  });
  if (!pool.length) {
    crawlCursor = 0;
    return;
  }
  crawlLastRun = Date.now();
  const batch = Math.min(hidden ? 3 : 2, pool.length);
  for (let i = 0; i < batch; i += 1) {
    const topic = pool[crawlCursor % pool.length];
    crawlCursor += 1;
    try {
      const payload = await fetchTopicArticles(topic);
      if (payload.articles?.length) {
        saveLiveCache(topic.id, {
          articles: payload.articles.slice(0, 40),
          results: payload.results,
          fetchedAt: payload.fetchedAt,
        });
      }
    } catch {
      // A busy proxy or offline moment is fine; the next pass retries.
    }
  }
  scheduleIdleCrawl();
}

function updateVisibleTimes() {
  $$('.news-card-time', els.feedList).forEach((element) => {
    if (!element.dataset.pubdate) return;
    const time = formatRelativeTime(element.dataset.pubdate);
    if (time) element.textContent = time;
  });
}


/* ------------------------------------------------------------------ */
/* Listen: radio & podcasts                                            */
/* ------------------------------------------------------------------ */

const ICON_PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5v14l11-7z"/></svg>';
const ICON_PAUSE = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M6 5h4v14H6zM14 5h4v14h-4z"/></svg>';

function podcastDate(value) {
  if (!value) return '';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
}

function shortDuration(seconds) {
  const total = Number(seconds) || 0;
  if (!total) return '';
  const hours = Math.floor(total / 3600);
  const minutes = Math.round((total % 3600) / 60);
  if (hours) return `${hours}h ${minutes}m`;
  return `${Math.max(1, minutes)} min`;
}

function playerIcon(playing) {
  return playing ? ICON_PAUSE : ICON_PLAY;
}

function isRadioPlaying(id) {
  if (!id) return false;
  if (state.playlistStationId === id && state.videoOpen) return true;
  return state.player.type === 'radio' && state.player.id === id && state.player.playing;
}

function isEpisodePlaying(id) {
  return state.player.type === 'podcast' && state.player.id === id && state.player.playing;
}

function liveTvChannel() {
  return LIVE_TV_CHANNELS.find((channel) => channel.id === state.liveTvChannelId) || LIVE_TV_CHANNELS[0];
}

function openLiveTvChannel(id) {
  const channel = LIVE_TV_CHANNELS.find((item) => item.id === id);
  if (!channel) return;
  state.liveTvChannelId = channel.id;
  state.liveTvShowLatest = false;
  safeSet('newsreader_live_tv_channel', channel.id);
  renderLiveTvView();
}

async function loadLiveTvData() {
  if (state.liveTvLoading) return;
  state.liveTvLoading = true;
  state.liveTvError = false;
  try {
    const response = await fetch(`./data/live.json?ts=${Date.now()}`, { cache: 'no-store' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    state.liveTvData = await response.json();
  } catch {
    state.liveTvError = true;
  } finally {
    state.liveTvLoading = false;
    if (getTopic(state.topicId)?.type === 'livetv') renderLiveTvView();
  }
}

function renderLiveTvView() {
  if (els.marketPanel) els.marketPanel.hidden = true;
  hideSourceView();
  hideFeedStates();
  state.articles = [];
  state.results = [];
  state.listenMode = '';
  const channel = liveTvChannel();
  state.liveTvChannelId = channel.id;
  els.feedList.hidden = false;
  els.feedStatus.hidden = false;
  els.feedStatus.textContent = 'LIVE TV · OFFICIAL STREAMS';
  els.feedUpdateStatus.hidden = true;
  els.feedSourcesDetails.hidden = true;

  const info = state.liveTvData?.[channel.id];
  const cards = LIVE_TV_CHANNELS.map((item) => {
    const itemInfo = state.liveTvData?.[item.id];
    const offAir = itemInfo ? !itemInfo.isLive : false;
    return `<button type="button" class="live-tv-card${item.id === channel.id ? ' active' : ''}" data-live-tv="${esc(item.id)}">
      <span class="live-tv-initial">${esc(item.name.slice(0, 1))}</span>
      <span class="live-tv-name">${esc(item.name)}</span>
      <span class="live-tv-region">${esc(item.region)}</span>
      <span class="live-tv-live${offAir ? ' is-off' : ''}"><span class="live-video-dot" aria-hidden="true"></span> ${offAir ? 'Latest' : 'Live'}</span>
    </button>`;
  }).join('');

  const isLive = Boolean(info?.isLive && info.videoId);
  const showLatest = Boolean(info?.videoId);
  const videoId = isLive || showLatest ? info.videoId : '';
  const playerSrc = videoId
    ? `https://www.youtube.com/embed/${encodeURIComponent(videoId)}?autoplay=1&rel=0&playsinline=1`
    : '';
  let playerMarkup = '';
  let metaLabel = '';
  if (playerSrc) {
    metaLabel = isLive ? 'Live now' : 'Latest bulletin';
    playerMarkup = `<div class="live-tv-player-wrap">
      <iframe id="liveTvFrame" title="${esc(channel.name)} ${isLive ? 'live stream' : 'latest video'}" src="${playerSrc}" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen></iframe>
    </div>`;
  } else if (!info && !state.liveTvError) {
    playerMarkup = `<div class="live-tv-player-wrap live-tv-unavailable">
      <span class="live-tv-spinner" aria-hidden="true"></span>
      <h3>Checking ${esc(channel.name)}…</h3>
      <p>Looking up the current official stream.</p>
    </div>`;
  } else {
    metaLabel = info ? 'Off air' : 'Status unavailable';
    const reason = state.liveTvError
      ? 'Live status could not be checked. Check your connection and try again.'
      : `${channel.name} is not streaming live right now. This channel does not broadcast 24/7.`;
    playerMarkup = `<div class="live-tv-player-wrap live-tv-unavailable">
      <span class="live-tv-unavailable-icon" aria-hidden="true">◉</span>
      <h3>${state.liveTvError ? 'Live TV is offline' : `${esc(channel.name)} is off air`}</h3>
      <p>${esc(reason)}</p>
      <div class="live-tv-actions">
        <button type="button" class="form-btn" data-live-retry>Check again</button>
        ${info?.videoId ? '<button type="button" class="form-btn form-btn-secondary" data-live-latest>Play latest video</button>' : ''}
      </div>
    </div>`;
  }

  els.feedList.innerHTML = `<div class="live-tv-view">
    ${playerMarkup}
    <div class="live-tv-meta">
      <span class="live-tv-live${metaLabel === 'Live now' ? '' : ' is-off'}"><span class="live-video-dot" aria-hidden="true"></span> ${esc(metaLabel || 'Live')}</span>
      <h2>${esc(channel.name)}</h2>
      <p>${esc(channel.region)} · Official broadcaster stream</p>
    </div>
    <div class="live-tv-grid">${cards}</div>
    <p class="live-tv-note">Official YouTube streams. When a channel is not live, its latest bulletin plays automatically. Availability depends on the broadcaster.</p>
  </div>`;
}

const FAVORITE_STATIONS_KEY = 'newsreader_favorite_stations_v1';
function readFavoriteStationIds() {
  try {
    const parsed = JSON.parse(safeGet(FAVORITE_STATIONS_KEY) || '[]');
    return new Set(Array.isArray(parsed) ? parsed.filter((id) => typeof id === 'string') : []);
  } catch { return new Set(); }
}
function writeFavoriteStationIds(ids) {
  try { safeSet(FAVORITE_STATIONS_KEY, JSON.stringify([...ids])); } catch { /* optional */ }
}
function toggleFavoriteStation(id) {
  const favorites = readFavoriteStationIds();
  if (favorites.has(id)) favorites.delete(id);
  else favorites.add(id);
  writeFavoriteStationIds(favorites);
  return favorites.has(id);
}

// Region order: countries and news desks first, themes next, and the big
// artist-radio block last so it reads as one section. Shared by the radio
// desk and the drive-mode picker.
const RADIO_REGION_ORDER = [
  'Malaysia', 'Singapore', 'Indonesia', 'Indonesia · Bali', 'Thailand', 'China', 'Vietnam', 'Philippines',
  'Taiwan', 'Hong Kong', 'Myanmar', 'Cambodia', 'Laos', 'Brunei', 'Japan · Korea',
  'United Kingdom', 'United States', 'Canada', 'Australia', 'France', 'Brazil', 'Spain', 'Greece', 'Bulgaria',
  'Romania', 'Lithuania', 'Middle East', 'Lebanon', 'Syria', 'Jordan', 'Palestine', 'Iraq', 'Israel',
  'Saudi Arabia', 'Qatar', 'United Arab Emirates', 'Egypt', 'Morocco', 'Algeria', 'Tunisia', 'Jamaica',
  'Community & genres', 'Top Hits', '2000s & 2010s', '2010s to Now', 'Britpop', 'Nouvelle Vague & Synth',
  'J-Pop & K-Pop', 'Dance & Trance', 'EDM & DJ Radio', 'Rockstar Radio', 'Singalong Radio', 'Classical',
  'Film & Soundtracks', 'Spoken Word', 'Love Songs', 'Latin & Reggaeton',
  'BFBS Radio', 'AFN 360', 'Veteran & Community',
];
const ARTIST_REGION_NAME = 'Artist Radio';

function radioRegionRank(name) {
  if (name === ARTIST_REGION_NAME) return RADIO_REGION_ORDER.length;
  const index = RADIO_REGION_ORDER.indexOf(name);
  return index === -1 ? RADIO_REGION_ORDER.length - 0.5 : index;
}

function renderRadioView() {
  if (els.marketPanel) els.marketPanel.hidden = true;
  state.listenMode = 'radio';
  hideFeedStates();
  setRefreshSpinning(false);
  els.feedList.hidden = false;
  els.feedSourcesDetails.hidden = true;
  els.feedUpdateStatus.hidden = true;

  // Region order: countries and news desks first, themes next, and the big
  // artist-radio block last so it reads as one section.
  const REGION_ORDER = RADIO_REGION_ORDER;
  const ARTIST_REGION = 'Artist Radio';
  const artistRank = REGION_ORDER.length;
  const regionRank = (name) => {
    if (name === ARTIST_REGION) return artistRank;
    const index = REGION_ORDER.indexOf(name);
    // Unlisted regions slot in just before the artist block.
    return index === -1 ? artistRank - 0.5 : index;
  };
  const ALL_REGIONS = [...new Set(RADIO_STATIONS.map((station) => station.region))]
    .sort((left, right) => regionRank(left) - regionRank(right) || left.localeCompare(right));
  const favoriteIds = readFavoriteStationIds();
  const favoriteStations = RADIO_STATIONS.filter((station) => favoriteIds.has(station.id));

  const storedRegion = state.radioRegion || safeGet('newsreader_radio_region_v1') || '';
  const validStored = ALL_REGIONS.includes(storedRegion) || (storedRegion === '__favourites' && favoriteStations.length);
  const selectedRegion = validStored ? storedRegion : ALL_REGIONS[0];
  state.radioRegion = selectedRegion;

  const query = String(state.radioQuery || '').trim();
  const tokens = searchTokens(query);

  const stationCard = (station) => {
    const playing = isRadioPlaying(station.id);
    const favorite = favoriteIds.has(station.id);
    return `<div class="station-card${playing ? ' playing' : ''}" data-station-id="${esc(station.id)}">
      <button type="button" class="station-play" data-play-station="${esc(station.id)}" aria-label="${playing ? 'Pause' : 'Play'} ${esc(station.name)}">
        ${playerIcon(playing)}
      </button>
      <div class="station-body">
        <span class="station-name">${esc(station.name)}</span>
        <span class="station-meta">${esc(station.frequency ? `${station.frequency} · ` : '')}${esc(station.region)}${station.language ? ` · ${esc(station.language)}` : ''}</span>
      </div>
      <button type="button" class="station-fav${favorite ? ' active' : ''}" data-fav-station="${esc(station.id)}" aria-pressed="${favorite}" aria-label="${favorite ? 'Remove' : 'Add'} favourite ${esc(station.name)}">${favorite ? '★' : '☆'}</button>
      ${playing
        ? '<span class="equalizer" aria-hidden="true"><span></span><span></span><span></span><span></span></span>'
        : station.playlistId ? '<span class="station-live">Playlist</span>' : '<span class="station-live">Live</span>'}
    </div>`;
  };
  const regionSection = (title, stations) => `<section class="listen-region">
      <div class="listen-section-head">
        <h3 class="listen-section-title">${esc(title)}</h3>
        <span class="listen-section-line" aria-hidden="true"></span>
        <span class="count-badge">${stations.length}</span>
      </div>
      <div class="station-grid">${stations.map(stationCard).join('')}</div>
    </section>`;

  const stationsForRegion = (region) => {
    const stations = RADIO_STATIONS.filter(
      (station) => station.region === region && !favoriteIds.has(station.id),
    );
    if (region === ARTIST_REGION) {
      stations.sort((left, right) => String(left.name).localeCompare(String(right.name)));
    }
    return stations;
  };

  let bodyMarkup = '';
  if (tokens.length) {
    const grouped = new Map();
    for (const station of RADIO_STATIONS) {
      const match = searchFieldsScore([
        station.name, station.region, station.frequency || '', station.language || '', station.description || '',
      ], query) >= 0;
      if (!match) continue;
      if (!grouped.has(station.region)) grouped.set(station.region, []);
      grouped.get(station.region).push(station);
    }
    bodyMarkup = ALL_REGIONS.filter((region) => grouped.has(region)).map((region) => {
      const stations = grouped.get(region);
      if (region === ARTIST_REGION) {
        stations.sort((left, right) => String(left.name).localeCompare(String(right.name)));
      }
      return regionSection(region, stations);
    }).join('');
  } else if (selectedRegion === '__favourites') {
    bodyMarkup = favoriteStations.length ? regionSection('★ Favourites', favoriteStations) : '';
  } else {
    const parts = [];
    if (favoriteStations.length) parts.push(regionSection('★ Favourites', favoriteStations));
    const stations = stationsForRegion(selectedRegion);
    if (stations.length) parts.push(regionSection(selectedRegion, stations));
    bodyMarkup = parts.join('');
  }

  const regionOptions = [
    ...(favoriteStations.length ? [`<option value="__favourites"${selectedRegion === '__favourites' ? ' selected' : ''}>★ Favourites (${favoriteStations.length})</option>`] : []),
    ...ALL_REGIONS.map((region) => {
      const count = RADIO_STATIONS.filter((station) => station.region === region).length;
      return `<option value="${esc(region)}"${selectedRegion === region ? ' selected' : ''}>${esc(region)} (${count})</option>`;
    }),
  ].join('');

  els.feedList.innerHTML = `<div class="listen-view">
    <div class="listen-hero">
      <span class="listen-hero-kicker"><span class="equalizer" aria-hidden="true"><span></span><span></span><span></span><span></span></span> Live audio</span>
      <h2>News radio, live</h2>
      <p>${RADIO_STATIONS.length} live stations — news and talk, plus artist radios for the classics, alt-rock, punk and ska, reggae and dancehall, EDM, classical, movie soundtracks (Bond, Godfather) and spoken-word poetry. Search it, star favourites, and keep listening hands-free with Drive mode, voice commands, lock-screen controls and a sleep timer.</p>
      <div class="podcast-search-box radio-search-box">
        <label class="visually-hidden" for="radioSearchInput">Search stations</label>
        <input id="radioSearchInput" type="search" class="podcast-search-input" data-radio-search placeholder="Search ${RADIO_STATIONS.length} stations — artist, genre, city, country…" value="${esc(state.radioQuery || '')}" autocomplete="off">
        <button type="button" class="podcast-search-clear" data-clear-radio-search aria-label="Clear station search"${state.radioQuery ? '' : ' hidden'}>×</button>
      </div>
      <div class="podcast-picker radio-region-picker">
        <label class="podcast-picker-label" for="radioRegionSelect">Genre / region</label>
        <select id="radioRegionSelect" class="podcast-select" data-radio-region aria-label="Choose a radio genre or region">
          ${regionOptions}
        </select>
      </div>
      <p class="radio-search-status" data-radio-search-status hidden></p>
    </div>
    <p class="listen-empty" data-radio-no-results hidden>No stations match your search.</p>
    ${bodyMarkup}
  </div>`;

  setStatus(`Live radio · ${RADIO_STATIONS.length} stations · news, music, classical, soundtracks, poetry`);
  applyRadioFilter();
}

function applyRadioFilter() {
  const query = String(state.radioQuery || '').trim();
  const cards = [...document.querySelectorAll('.station-card[data-station-id]')];
  const status = document.querySelector('[data-radio-search-status]');
  const noResults = document.querySelector('[data-radio-no-results]');
  const clearBtn = document.querySelector('[data-clear-radio-search]');
  if (clearBtn) clearBtn.hidden = !query;
  if (!query) {
    if (status) status.hidden = true;
    if (noResults) noResults.hidden = true;
    return;
  }
  const visible = cards.filter((card) => !card.hidden).length;
  if (status) {
    status.textContent = `${visible} station${visible === 1 ? '' : 's'} match “${query}”`;
    status.hidden = false;
  }
  if (noResults) noResults.hidden = visible > 0;
}

function isExternalPodcast(show) {
  return ['spotify', 'youtube', 'ytmusic', 'deezer', 'external', 'custom'].includes(show?.sourceType);
}

function podcastPlatformLabel(show) {
  if (show?.sourceType === 'spotify') return 'Spotify';
  if (show?.sourceType === 'ytmusic') return 'YouTube Music';
  if (show?.sourceType === 'youtube') return 'YouTube';
  if (show?.sourceType === 'deezer') return 'Deezer';
  if (show?.sourceType === 'external') return show.publisher || 'its original source';
  return show?.publisher || 'its original source';
}

const CUSTOM_PODCASTS_KEY = 'newsreader_custom_podcasts_v1';

function readCustomPodcasts() {
  try {
    const value = JSON.parse(safeGet(CUSTOM_PODCASTS_KEY) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

function registerCustomPodcast(show) {
  if (!show?.id || !show?.name) return false;
  if (PODCAST_SHOWS.some((item) => item.id === show.id)) return false;
  PODCAST_SHOWS.push({ ...show, group: 'My podcasts' });
  if (!PODCAST_GROUPS.includes('My podcasts')) PODCAST_GROUPS.push('My podcasts');
  return true;
}

function loadCustomPodcasts() {
  for (const show of readCustomPodcasts()) registerCustomPodcast(show);
}

function persistCustomPodcast(show) {
  const list = readCustomPodcasts().filter((item) => item.id !== show.id);
  list.unshift(show);
  safeSet(CUSTOM_PODCASTS_KEY, JSON.stringify(list.slice(0, 100)));
  registerCustomPodcast(show);
}

function useCustomPodcast(show) {
  persistCustomPodcast(show);
  state.podcastFilter = 'My podcasts';
  safeSet('newsreader_podcast_group', 'My podcasts');
  state.podcastEpisodeMap[show.id] = [];
  applyPodcastSelection(show.id);
  showToast(`Added ${show.name}`);
}


/* ---- Followed shows ---------------------------------------------- */

const FOLLOWED_SHOWS_KEY = 'newsreader_followed_shows_v1';

function readFollowedShowIds() {
  try {
    const value = JSON.parse(safeGet(FOLLOWED_SHOWS_KEY) || '[]');
    return new Set(Array.isArray(value) ? value.filter((id) => typeof id === 'string') : []);
  } catch { return new Set(); }
}

function writeFollowedShowIds() {
  safeSet(FOLLOWED_SHOWS_KEY, JSON.stringify([...state.podcastFollowed]));
}

function isShowFollowed(show) {
  if (!show) return false;
  if (getPodcastGroup(show) === 'My podcasts') return true;
  return state.podcastFollowed.has(show.id);
}

function podcastGroupFor(show) {
  return isShowFollowed(show) ? 'My podcasts' : getPodcastGroup(show);
}

function followPodcastShow(id) {
  if (!id) return;
  state.podcastFollowed.add(id);
  writeFollowedShowIds();
  if (!PODCAST_GROUPS.includes('My podcasts')) PODCAST_GROUPS.push('My podcasts');
}

function unfollowPodcastShow(id) {
  if (!id) return;
  state.podcastFollowed.delete(id);
  writeFollowedShowIds();
}

function isStoredCustomShow(show) {
  return Boolean(show?.id) && readCustomPodcasts().some((item) => item.id === show.id);
}

function isCustomShow(show) {
  return isStoredCustomShow(show) || String(show?.id || '').startsWith('custom-');
}

async function removeShowFromLibrary(showId, { confirmRemove = true, render = true, toast = true } = {}) {
  const show = PODCAST_SHOWS.find((item) => item.id === showId);
  if (!show) return false;
  const custom = isCustomShow(show);
  if (confirmRemove && !window.confirm(`Remove “${show.name}” from My podcasts?${custom ? ' This removes your added copy from this device.' : ''}`)) {
    return false;
  }
  // Drop any offline episodes saved for this show.
  try {
    const rows = await listDownloads();
    const episodeIds = new Set((state.podcastEpisodeMap[showId] || []).map((episode) => String(episode.id)));
    for (const row of rows) {
      if (String(row.showId) === String(showId) || episodeIds.has(String(row.id))) {
        await deleteDownload(row.id);
        releaseBlobUrl(row.id);
        state.downloads.delete(String(row.id));
      }
    }
  } catch { /* downloads are best-effort cleanup */ }
  const wasSelected = state.podcastShowId === showId;
  if (custom) {
    safeSet(CUSTOM_PODCASTS_KEY, JSON.stringify(readCustomPodcasts().filter((item) => item.id !== showId)));
    const index = PODCAST_SHOWS.findIndex((item) => item.id === showId);
    if (index >= 0) PODCAST_SHOWS.splice(index, 1);
    try { localStorage.removeItem(`newsreader_podcast_${showId}`); } catch { /* optional */ }
  } else {
    unfollowPodcastShow(showId);
  }
  delete state.podcastEpisodeMap[showId];
  delete state.podcastUpdatedMap[showId];
  if (state.player.showId === showId) closeAudioDock();
  if (!render) return true;
  if (wasSelected) {
    const fallback = PODCAST_SHOWS.find((item) => isShowFollowed(item)) || PODCAST_SHOWS[0];
    const hasMine = PODCAST_SHOWS.some((item) => isShowFollowed(item));
    state.podcastFilter = hasMine ? 'My podcasts' : 'all';
    safeSet('newsreader_podcast_group', state.podcastFilter);
    if (fallback) applyPodcastSelection(fallback.id);
    else renderPodcastsView();
  } else {
    if (state.podcastFilter === 'My podcasts' && !PODCAST_SHOWS.some((item) => isShowFollowed(item))) {
      state.podcastFilter = 'all';
      safeSet('newsreader_podcast_group', 'all');
    }
    renderPodcastsView();
  }
  if (toast) showToast(`Removed “${show.name}” from My podcasts.`);
  return true;
}

function normalizeFeedUrl(url) {
  return String(url || '').trim().toLowerCase().replace(/^http:/, 'https:').replace(/\/+$/, '');
}

const PODCAST_SOURCE_LABELS = {
  itunes: 'Apple Podcasts',
  spotify: 'Spotify',
  youtube: 'YouTube',
  ytmusic: 'YouTube Music',
  deezer: 'Deezer',
  rss: 'RSS',
};

function findShowInLibrary(item) {
  if (!item) return null;
  if (item.id && PODCAST_SHOWS.some((show) => show.id === item.id)) {
    return PODCAST_SHOWS.find((show) => show.id === item.id);
  }
  const source = item.source || (item.collectionId || item.feedUrl ? 'itunes' : '');
  const sourceId = String(item.sourceId || item.collectionId || '');
  const candidateIds = [];
  if (source === 'spotify' && sourceId) candidateIds.push(`custom-spotify-${sourceId}`);
  if ((source === 'youtube' || source === 'ytmusic') && sourceId) {
    const kind = item.kind || '';
    if (kind === 'playlist') candidateIds.push(`custom-youtube-playlist-${sourceId}`, `custom-ytmusic-${sourceId}`);
    else candidateIds.push(`custom-youtube-${sourceId}`);
  }
  if (source === 'deezer' && sourceId) candidateIds.push(`custom-deezer-${sourceId}`);
  if (source === 'itunes' && sourceId) candidateIds.push(`custom-apple-${sourceId}`);
  const feed = normalizeFeedUrl(item.feedUrl);
  const external = String(item.externalUrl || '').trim().toLowerCase().replace(/\/+$/, '');
  return PODCAST_SHOWS.find((show) => (
    candidateIds.includes(show.id)
    || (feed && normalizeFeedUrl(show.feedUrl) === feed)
    || (external && String(show.externalUrl || show.site || '').trim().toLowerCase().replace(/\/+$/, '') === external)
  )) || null;
}

function myPodcastsShowFor(item) {
  const show = findShowInLibrary(item);
  return show && isShowFollowed(show) ? show : null;
}

function normalizeDirectoryResult(item) {
  if (!item) return null;
  if (item.source && item.name) return item;
  // Raw iTunes Search API result.
  return {
    source: 'itunes',
    kind: 'show',
    sourceId: String(item.collectionId || ''),
    name: item.collectionName || 'Podcast',
    publisher: item.artistName || 'Apple Podcasts',
    meta: item.artistName || '',
    genre: item.primaryGenreName || '',
    description: String(item.description || '').slice(0, 300),
    imageUrl: item.artworkUrl600 || item.artworkUrl160 || item.artworkUrl100 || '',
    externalUrl: item.collectionViewUrl || '',
    feedUrl: item.feedUrl || '',
    collectionId: item.collectionId || '',
  };
}

function directoryShowToConfig(result) {
  const item = normalizeDirectoryResult(result);
  if (!item) return null;
  const stamp = Date.now();
  if (item.source === 'spotify' && item.sourceId) {
    return {
      id: `custom-spotify-${item.sourceId}`,
      name: item.name,
      publisher: item.publisher || 'Spotify',
      hosts: '',
      region: 'Global',
      category: 'Spotify',
      sourceType: 'spotify',
      embedUrl: `https://open.spotify.com/embed/show/${item.sourceId}`,
      externalUrl: item.externalUrl || `https://open.spotify.com/show/${item.sourceId}`,
      site: item.externalUrl || `https://open.spotify.com/show/${item.sourceId}`,
      description: String(item.description || 'Spotify podcast.').slice(0, 500),
      imageUrl: item.imageUrl || '',
    };
  }
  if ((item.source === 'youtube' || item.source === 'ytmusic') && item.sourceId) {
    const isMusic = item.source === 'ytmusic';
    if (item.kind === 'playlist') {
      return {
        id: isMusic ? `custom-ytmusic-${item.sourceId}` : `custom-youtube-playlist-${item.sourceId}`,
        name: item.name,
        publisher: isMusic ? 'YouTube Music' : 'YouTube',
        hosts: '',
        region: 'Global',
        category: isMusic ? 'YouTube Music' : 'YouTube',
        sourceType: isMusic ? 'ytmusic' : 'youtube',
        embedUrl: `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(item.sourceId)}`,
        externalUrl: item.externalUrl || (isMusic
          ? `https://music.youtube.com/playlist?list=${item.sourceId}`
          : `https://www.youtube.com/playlist?list=${item.sourceId}`),
        site: item.externalUrl || '',
        description: String(item.description || (isMusic ? 'YouTube Music podcast playlist.' : 'YouTube podcast playlist.')).slice(0, 500),
        imageUrl: item.imageUrl || '',
      };
    }
    const channelId = item.sourceId;
    const uploads = channelId.startsWith('UC') ? `UU${channelId.slice(2)}` : '';
    return {
      id: `custom-youtube-${channelId}`,
      name: item.name,
      publisher: isMusic ? 'YouTube Music' : 'YouTube',
      hosts: '',
      region: 'Global',
      category: isMusic ? 'YouTube Music' : 'YouTube',
      sourceType: isMusic ? 'ytmusic' : 'youtube',
      embedUrl: uploads ? `https://www.youtube.com/embed/videoseries?list=${uploads}` : '',
      externalUrl: item.externalUrl || (isMusic
        ? `https://music.youtube.com/channel/${channelId}`
        : `https://www.youtube.com/channel/${channelId}`),
      site: item.externalUrl || '',
      description: String(item.description || (isMusic ? 'YouTube Music podcast channel.' : 'YouTube podcast channel.')).slice(0, 500),
      imageUrl: item.imageUrl || '',
    };
  }
  if (item.source === 'deezer' && item.sourceId) {
    if (item.feedUrl) {
      return {
        id: `custom-deezer-${item.sourceId}`,
        name: item.name,
        publisher: 'Deezer',
        hosts: '',
        region: 'Global',
        category: 'Deezer',
        feedUrl: item.feedUrl,
        site: item.externalUrl || '',
        description: String(item.description || 'Podcast added from Deezer.').slice(0, 500),
        imageUrl: item.imageUrl || '',
      };
    }
    return {
      id: `custom-deezer-${item.sourceId}`,
      name: item.name,
      publisher: 'Deezer',
      hosts: '',
      region: 'Global',
      category: 'Deezer',
      sourceType: 'deezer',
      embedUrl: `https://widget.deezer.com/plugins/player?format=classic&autoplay=false&playlist=${item.sourceId}&width=100%&height=150&layout=dark&size=medium&type=playlist&theme=1&visual=true`,
      externalUrl: item.externalUrl || `https://www.deezer.com/show/${item.sourceId}`,
      site: item.externalUrl || '',
      description: String(item.description || 'Deezer podcast.').slice(0, 500),
      imageUrl: item.imageUrl || '',
    };
  }
  // Apple Podcasts / generic RSS results play through their public feed.
  return {
    id: `custom-apple-${item.sourceId || item.collectionId || stamp}`,
    name: item.name,
    publisher: item.publisher || 'Apple Podcasts',
    hosts: item.publisher || '',
    region: 'Global',
    category: item.genre || item.primaryGenreName || 'Podcast',
    feedUrl: item.feedUrl,
    site: item.externalUrl || item.collectionViewUrl || '',
    description: String(item.description || 'Podcast added from the Apple Podcasts directory.').slice(0, 500),
    imageUrl: item.imageUrl || item.artworkUrl600 || item.artworkUrl100 || '',
  };
}

function podcastArtworkMarkup(show, className = '') {
  return show?.imageUrl
    ? `<img class="${className}" src="${esc(show.imageUrl)}" alt="" loading="lazy" decoding="async">`
    : `<span class="${className} podcast-art-fallback" aria-hidden="true">${esc(initialFor(show?.name || 'P'))}</span>`;
}

/* ---- Offline episode downloads ----------------------------------- */

function formatBytes(bytes) {
  const value = Number(bytes) || 0;
  if (value >= 1024 * 1024 * 1024) return `${(value / (1024 * 1024 * 1024)).toFixed(1)} GB`;
  if (value >= 1024 * 1024) {
    const mb = value / (1024 * 1024);
    return `${mb >= 100 ? Math.round(mb) : mb.toFixed(1)} MB`;
  }
  if (value >= 1024) return `${Math.round(value / 1024)} KB`;
  return `${value} B`;
}

async function refreshDownloadCache({ render = true } = {}) {
  try {
    const rows = await listDownloads();
    state.downloads = new Map(rows.map((row) => [String(row.id), {
      size: Number(row.size) || 0,
      downloadedAt: Number(row.downloadedAt) || 0,
    }]));
  } catch {
    state.downloads = new Map();
  }
  if (render && state.listenMode === 'podcasts') renderPodcastsView();
}

const DOWNLOAD_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M12 4v11"></path><path d="m7 10 5 5 5-5"></path><path d="M5 20h14"></path></svg>';
const DOWNLOAD_DONE_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" aria-hidden="true"><path d="m5 13 4 4L19 7"></path></svg>';

function downloadButtonInner(id) {
  const key = String(id);
  if (state.downloads.has(key)) return DOWNLOAD_DONE_ICON;
  const progress = state.downloadProgress.get(key);
  if (progress != null) return `<span class="episode-download-pct">${Math.max(1, Math.min(99, Math.round(progress * 100)))}</span>`;
  return DOWNLOAD_ICON;
}

function updateDownloadButton(id) {
  const key = String(id);
  const button = document.querySelector(`[data-download-episode="${CSS.escape(key)}"]`);
  if (!button) return;
  const done = state.downloads.has(key);
  const progress = state.downloadProgress.get(key);
  button.dataset.state = done ? 'done' : (progress != null ? 'active' : 'idle');
  button.style.setProperty('--dl-progress', `${progress != null ? Math.max(1, Math.round(progress * 100)) : 0}%`);
  button.setAttribute('aria-label', done
    ? 'Remove the offline download'
    : (progress != null ? `Downloading ${Math.round(progress * 100)} percent` : 'Download for offline listening'));
  button.innerHTML = downloadButtonInner(key);
}

function renderPodcastDownloadsMeta() {
  const meta = document.getElementById('podcastDownloadsMeta');
  if (!meta) return;
  const bytes = [...state.downloads.values()].reduce((sum, item) => sum + (Number(item.size) || 0), 0);
  meta.hidden = !state.downloads.size;
  meta.innerHTML = state.downloads.size
    ? `${state.downloads.size} episode${state.downloads.size === 1 ? '' : 's'} saved · ${formatBytes(bytes)} <button type="button" class="podcast-link-btn" data-clear-downloads>Clear</button>`
    : '';
}

async function startEpisodeDownload(episode) {
  const id = String(episode?.id || '');
  if (!id || !episode?.audioUrl) {
    showToast('This episode has no audio link to download.');
    return;
  }
  if (state.downloads.has(id) || state.downloadProgress.has(id)) return;
  const controller = new AbortController();
  state.downloadControllers.set(id, controller);
  state.downloadProgress.set(id, 0);
  updateDownloadButton(id);
  try {
    const record = await downloadEpisode(episode, {
      signal: controller.signal,
      onProgress: ({ received, total }) => {
        const fraction = total > 0 ? Math.min(received / total, 1) : 0;
        state.downloadProgress.set(id, fraction);
        updateDownloadButton(id);
      },
    });
    state.downloads.set(id, {
      size: Number(record.size) || 0,
      downloadedAt: Number(record.downloadedAt) || Date.now(),
    });
    showToast(`Saved “${episode.title}” for offline listening.`);
    if (!document.getElementById('podcastDownloadsMeta')) renderPodcastsView();
    else renderPodcastDownloadsMeta();
  } catch (error) {
    if (error?.name !== 'AbortError') {
      showToast(error?.message === 'too-large'
        ? 'That episode is too large to save on this device.'
        : 'The episode could not be downloaded. Please try again.');
    }
  } finally {
    state.downloadProgress.delete(id);
    state.downloadControllers.delete(id);
    updateDownloadButton(id);
  }
}

async function removeEpisodeDownload(id) {
  const key = String(id);
  await deleteDownload(key);
  if (!(state.player.type === 'podcast' && state.player.id === key)) releaseBlobUrl(key);
  state.downloads.delete(key);
  updateDownloadButton(key);
  renderPodcastDownloadsMeta();
  showToast('Download removed.');
}

/* ---- Your shows and suggestions ---------------------------------- */

function suggestedPodcasts(limit = 12) {
  const followed = PODCAST_SHOWS.filter((show) => isShowFollowed(show));
  const groups = new Set(followed
    .map((show) => getPodcastGroup(show))
    .filter((group) => group && group !== 'My podcasts'));
  const candidates = PODCAST_SHOWS.filter((show) => show?.id && show?.name && !isExternalPodcast(show) && !isShowFollowed(show));
  let pool = groups.size ? candidates.filter((show) => groups.has(getPodcastGroup(show))) : [];
  if (pool.length < 4) pool = candidates;
  if (!pool.length) return [];
  const day = Math.floor(Date.now() / 86400000);
  const offset = (day * 5) % pool.length;
  return [...pool.slice(offset), ...pool.slice(0, offset)].slice(0, limit);
}

function yourShowsMarkup() {
  const followed = filterLockedShows(PODCAST_SHOWS.filter((show) => isShowFollowed(show)));
  if (!followed.length) return '';
  const tiles = followed.map((show) => `<div class="my-shows-tile-wrap">
    <button type="button" class="my-shows-tile" data-my-show="${esc(show.id)}">
      ${podcastArtworkMarkup(show, 'my-shows-art')}
      <span class="my-shows-name">${esc(show.name)}</span>
      <span class="my-shows-meta">${esc(show.publisher || show.hosts || '')}</span>
    </button>
    <button type="button" class="my-shows-remove" data-remove-show="${esc(show.id)}" aria-label="Remove ${esc(show.name)} from My podcasts" title="Remove from My podcasts">×</button>
  </div>`).join('');
  return `<section class="my-shows">
    <div class="my-shows-head"><h3 class="my-shows-title">Your shows</h3><span class="my-shows-count">${followed.length}</span></div>
    <div class="my-shows-grid">${tiles}</div>
  </section>`;
}

/* Live chart pull: Deezer's Top Podcasts via the Worker (/podcast-charts).
 * Rendered as a trending row in the Listen view; tapping a card follows the
 * show and opens it, exactly like an Add-shows directory result. */
function trendingShowsMarkup() {
  const items = state.podcastTrendingResults || [];
  if (!items.length) return '';
  const cards = items.slice(0, 12).map((item, index) => `
    <button type="button" class="trending-card" data-trending-open="${index}" aria-label="Open ${esc(item.name)}">
      <span class="trending-rank">${index + 1}</span>
      ${podcastArtworkMarkup({ name: item.name, imageUrl: item.imageUrl || '' }, 'trending-art')}
      <span class="trending-name">${esc(item.name)}</span>
      <span class="trending-meta">${esc(item.publisher || 'Deezer')}</span>
    </button>`).join('');
  return `<div class="listen-section-head">
      <h3 class="listen-section-title">Trending now</h3>
      <span class="listen-section-line" aria-hidden="true"></span>
      <span class="count-badge">Top charts</span>
    </div>
    <div class="trending-row">${cards}</div>`;
}

async function ensurePodcastTrending() {
  if (state.podcastTrendingResults?.length || state.podcastTrendingLoading || !REMOTE_DATA_BASE) return;
  state.podcastTrendingLoading = true;
  try {
    const response = await fetch(`${REMOTE_DATA_BASE}/podcast-charts`, { cache: 'no-cache' });
    if (!response.ok) return;
    const data = await response.json();
    const items = (data?.results || []).map((item) => normalizeDirectoryResult(item)).filter(Boolean);
    if (!items.length) return;
    state.podcastTrendingResults = items;
    const host = document.querySelector('[data-podcast-trending]');
    if (host && state.listenMode === 'podcasts') host.innerHTML = trendingShowsMarkup();
  } catch { /* trending is optional garnish — never disturb the view */ } finally {
    state.podcastTrendingLoading = false;
  }
}

function suggestedShowsMarkup() {
  const picks = filterLockedShows(suggestedPodcasts());
  if (!picks.length) return '';
  const cards = picks.map((show) => {
    const following = isShowFollowed(show);
    return `<article class="suggested-card">
      ${podcastArtworkMarkup(show, 'suggested-art')}
      <span class="suggested-name">${esc(show.name)}</span>
      <button type="button" class="suggested-follow${following ? ' following' : ''}" data-follow-show="${esc(show.id)}">${following ? 'Following' : 'Follow'}</button>
    </article>`;
  }).join('');
  return `<section class="my-shows suggested-shows">
    <div class="my-shows-head"><h3 class="my-shows-title">Suggested for you</h3></div>
    <div class="suggested-row">${cards}</div>
    <p class="my-shows-note">From the categories of shows you follow. Computed on your device; nobody sees your list.</p>
  </section>`;
}

/* ---- Add Shows (podcast directory) ------------------------------- */

const ADD_SHOWS_MIN_CHARS = 2;
let addShowsTimer = null;
let addShowsAbort = null;
let podcastDirectoryTimer = null;
let podcastDirectoryAbort = null;
let podcastSearchTimer = null;

function scheduleAddShowsSearch(term) {
  state.addShowsQuery = term;
  clearTimeout(addShowsTimer);
  const query = term.trim();
  if (query.length < ADD_SHOWS_MIN_CHARS) {
    addShowsAbort?.abort();
    state.addShowsResults = [];
    state.addShowsLoading = false;
    state.addShowsError = false;
    renderAddShowsResults();
    return;
  }
  state.addShowsLoading = true;
  state.addShowsError = false;
  renderAddShowsResults();
  addShowsTimer = setTimeout(() => searchAddShows(query), 380);
}

async function searchDirectorySources(term, signal) {
  const country = /^[A-Za-z]{2}$/.test(state.countryCode || '') ? state.countryCode : 'US';
  let sourceErrors = {};
  const appleFor = async (value) => {
    const response = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(value)}&entity=podcast&limit=15&country=${country}`, { signal });
    if (!response.ok) throw new Error('search-failed');
    const data = await response.json();
    return { items: (data?.results || []).map(normalizeDirectoryResult).filter(Boolean), errors: {} };
  };
  const workerFor = async (value, isMainQuery) => {
    const url = `${REMOTE_DATA_BASE}/podcast-search?q=${encodeURIComponent(value)}&country=${country}&sources=youtube,ytmusic,spotify,deezer`;
    const response = await fetch(url, { signal });
    if (!response.ok) throw new Error('search-failed');
    const data = await response.json();
    const errors = data?.errors && typeof data.errors === 'object' ? data.errors : {};
    if (isMainQuery) sourceErrors = errors;
    return { items: (data?.results || []).map(normalizeDirectoryResult).filter(Boolean), errors };
  };
  // Multi-word searches ("keluar shahril") also query the leading title
  // token, then keep only results matching every token across title and
  // author — directory APIs alone miss title+author combinations.
  const tokens = searchTokens(term);
  const jobs = [appleFor(term), workerFor(term, true)];
  if (tokens.length > 1 && tokens[0] !== term.toLowerCase()) {
    jobs.push(appleFor(tokens[0]), workerFor(tokens[0], false));
  }
  const outcomes = await Promise.allSettled(jobs);
  if (signal?.aborted) {
    const abortError = new Error('Aborted');
    abortError.name = 'AbortError';
    throw abortError;
  }
  const seen = new Set();
  let merged = [];
  for (const outcome of outcomes) {
    if (outcome.status !== 'fulfilled') continue;
    for (const item of outcome.value.items || []) {
      const key = item.feedUrl
        ? `feed:${normalizeFeedUrl(item.feedUrl)}`
        : `${item.source}:${item.sourceId || item.externalUrl || item.name}`;
      if (!key || seen.has(key)) continue;
      seen.add(key);
      merged.push(item);
    }
  }
  if (tokens.length > 1) {
    merged = merged
      .map((item) => ({
        item,
        score: searchFieldsScore([
          item.name,
          [item.publisher, item.meta].filter(Boolean).join(' '),
          item.genre || '',
          item.description || '',
        ], term),
      }))
      .filter((entry) => entry.score >= 0)
      .sort((left, right) => right.score - left.score)
      .map((entry) => entry.item);
  }
  return {
    results: merged,
    sourceErrors,
    failedAll: outcomes.every((outcome) => outcome.status !== 'fulfilled'),
  };
}

async function searchAddShows(query) {
  const term = String(query || '').trim();
  if (term.length < ADD_SHOWS_MIN_CHARS) return;
  addShowsAbort?.abort();
  const controller = new AbortController();
  addShowsAbort = controller;
  try {
    const { results, sourceErrors, failedAll } = await searchDirectorySources(term, controller.signal);
    if (controller.signal.aborted) return;
    state.addShowsSourceErrors = sourceErrors;
    state.addShowsResults = results;
    state.addShowsError = failedAll;
  } catch (error) {
    if (error?.name === 'AbortError') return;
    state.addShowsResults = [];
    state.addShowsError = true;
  } finally {
    if (!controller.signal.aborted) {
      state.addShowsLoading = false;
      renderAddShowsResults();
    }
  }
}

function refreshPodcastSearchResults() {
  const results = document.querySelector('[data-podcast-search-results]');
  if (!results) return;
  results.innerHTML = podcastSearchResultsMarkup(state.podcastQuery);
  results.hidden = !state.podcastQuery;
}

function clearPodcastDirectorySearch() {
  clearTimeout(podcastDirectoryTimer);
  podcastDirectoryAbort?.abort();
  podcastDirectoryAbort = null;
  state.podcastDirectoryResults = [];
  state.podcastDirectoryLoading = false;
  state.podcastDirectoryQuery = '';
}

function schedulePodcastDirectorySearch(query) {
  const term = String(query || '').trim();
  state.podcastDirectoryQuery = term;
  clearTimeout(podcastDirectoryTimer);
  podcastDirectoryAbort?.abort();
  podcastDirectoryAbort = null;
  if (term.length < ADD_SHOWS_MIN_CHARS) {
    state.podcastDirectoryResults = [];
    state.podcastDirectoryLoading = false;
    refreshPodcastSearchResults();
    return;
  }
  state.podcastDirectoryLoading = true;
  refreshPodcastSearchResults();
  podcastDirectoryTimer = setTimeout(async () => {
    if (state.podcastQuery.trim() !== term) return;
    const controller = new AbortController();
    podcastDirectoryAbort = controller;
    try {
      const { results } = await searchDirectorySources(term, controller.signal);
      if (controller.signal.aborted || state.podcastQuery.trim() !== term) return;
      state.podcastDirectoryResults = results;
      state.podcastDirectoryLoading = false;
      refreshPodcastSearchResults();
    } catch (error) {
      if (error?.name === 'AbortError') return;
      state.podcastDirectoryResults = [];
      state.podcastDirectoryLoading = false;
      refreshPodcastSearchResults();
    }
  }, 450);
}

function renderAddShowsResults() {
  const box = els.addShowsResults;
  if (!box) return;
  const query = state.addShowsQuery.trim();
  if (!query) {
    box.innerHTML = '<p class="add-shows-status">Search Apple Podcasts, YouTube, YouTube Music, Spotify and more, then tap + to add a show.</p>';
    return;
  }
  if (state.addShowsLoading) {
    box.innerHTML = `<p class="add-shows-status">Searching Apple Podcasts, YouTube, YouTube Music, Spotify and more for “${esc(query)}”…</p>`;
    return;
  }
  if (!state.addShowsResults.length) {
    box.innerHTML = `<p class="add-shows-status">${state.addShowsError ? 'The podcast directories could not be reached.' : `No shows found for “${esc(query)}”.`} Try another name, or paste a link below.</p>`;
    return;
  }
  const spotifyNote = state.addShowsSourceErrors?.spotify
    ? `<p class="add-shows-source-note">${esc(state.addShowsSourceErrors.spotify)}</p>`
    : '';
  box.innerHTML = state.addShowsResults
    .map((rawItem, index) => ({ rawItem, index }))
    .filter(({ rawItem }) => {
      const item = normalizeDirectoryResult(rawItem) || rawItem;
      return !isLockedTitle(item?.name || '');
    })
    .map(({ rawItem, index }) => {
    const item = normalizeDirectoryResult(rawItem) || rawItem;
    const inLibrary = Boolean(myPodcastsShowFor(item));
    const name = item.name || 'Podcast';
    const sourceLabel = PODCAST_SOURCE_LABELS[item.source] || item.source || '';
    const metaParts = [...new Set([item.meta, item.publisher, item.genre].filter(Boolean).filter((part) => part !== name))];
    const meta = metaParts.join(' · ');
    return `<div class="add-shows-row">
      <button type="button" class="add-shows-row-main" data-add-show-row="${index}">
        ${podcastArtworkMarkup({ name, imageUrl: item.imageUrl || '' }, 'add-shows-art')}
        <span class="add-shows-text">
          <span class="add-shows-name">${esc(name)}</span>
          <span class="add-shows-meta">${sourceLabel ? `<span class="add-shows-badge">${esc(sourceLabel)}</span>` : ''}${esc(meta)}</span>
        </span>
      </button>
      <button type="button" class="add-shows-add${inLibrary ? ' added' : ''}" data-add-show="${index}" aria-label="${inLibrary ? `Remove ${esc(name)} from My podcasts` : `Add ${esc(name)}`}" title="${inLibrary ? 'In your library — tap to remove' : 'Add to My podcasts'}">${inLibrary ? '✓' : '+'}</button>
    </div>`;
  }).join('') + spotifyNote;
}

function openAddShows(prefill = '') {
  state.addShowsAdded = 0;
  state.addShowsRemoved = 0;
  state.addShowsSourceErrors = {};
  state.addShowsResults = [];
  state.addShowsLoading = false;
  state.addShowsError = false;
  state.addShowsQuery = String(prefill || '');
  if (els.addShowsInput) els.addShowsInput.value = state.addShowsQuery;
  renderAddShowsResults();
  openModal(els.addShowsModal);
  if (state.addShowsQuery.trim().length >= ADD_SHOWS_MIN_CHARS) scheduleAddShowsSearch(state.addShowsQuery);
  setTimeout(() => els.addShowsInput?.focus({ preventScroll: true }), 60);
}

function openAddShowsLink() {
  openAddShows('');
  if (els.addShowsLinkStatus) {
    els.addShowsLinkStatus.hidden = false;
    els.addShowsLinkStatus.textContent = 'Paste a link to the show — Spotify, YouTube, YouTube Music, Apple, Pocket Casts, Deezer or RSS — and tap Add link.';
  }
  setTimeout(() => {
    els.addShowsLinkInput?.focus({ preventScroll: true });
    els.addShowsLinkInput?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }, 120);
}

function closeAddShows({ silent = false } = {}) {
  clearTimeout(addShowsTimer);
  addShowsAbort?.abort();
  closeModal(els.addShowsModal);
  const added = state.addShowsAdded;
  const removed = state.addShowsRemoved;
  state.addShowsAdded = 0;
  state.addShowsRemoved = 0;
  if (state.listenMode !== 'podcasts') return;
  if (added) {
    applyPodcastGroup('My podcasts');
    if (!silent) showToast(`Added ${added} show${added === 1 ? '' : 's'} to My podcasts.`);
  } else {
    renderPodcastsView();
    if (!silent && removed) showToast(`Removed ${removed} show${removed === 1 ? '' : 's'} from My podcasts.`);
  }
}

function openShowFromAddShows(showId) {
  clearTimeout(addShowsTimer);
  addShowsAbort?.abort();
  state.addShowsAdded = 0;
  state.addShowsRemoved = 0;
  closeModal(els.addShowsModal);
  state.podcastQuery = '';
  if (state.listenMode === 'podcasts') applyPodcastSelection(showId);
}

function followDirectoryShow(item) {
  if (!item) return null;
  const existing = findShowInLibrary(item);
  if (existing) {
    if (!isShowFollowed(existing)) {
      followPodcastShow(existing.id);
      state.addShowsAdded += 1;
      renderAddShowsResults();
    }
    return existing;
  }
  const show = directoryShowToConfig(item);
  if (!show) return null;
  persistCustomPodcast(show);
  state.addShowsAdded += 1;
  renderAddShowsResults();
  return show;
}

async function importOpmlFile(file) {
  const text = await file.text();
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error('That file is not valid OPML.');
  let added = 0;
  for (const node of [...doc.getElementsByTagName('outline')]) {
    if (added >= 40) break;
    const attrs = {};
    for (const attr of node.attributes) attrs[attr.name.toLowerCase()] = attr.value;
    const feedUrl = attrs.xmlurl || '';
    if (!/^https?:\/\//i.test(feedUrl)) continue;
    if (findShowInLibrary({ feedUrl })) continue;
    let name = attrs.title || attrs.text || '';
    if (!name) {
      try { name = new URL(feedUrl).hostname.replace(/^www\./, ''); } catch { name = 'Podcast'; }
    }
    persistCustomPodcast({
      id: `custom-rss-${Date.now().toString(36)}-${added}`,
      name,
      publisher: 'OPML import',
      hosts: '',
      region: 'Global',
      category: 'My podcasts',
      feedUrl,
      site: attrs.htmlurl || feedUrl,
      description: 'Podcast imported from an OPML file.',
      imageUrl: '',
    });
    added += 1;
  }
  return added;
}

async function fetchTextForImport(url) {
  // /rss caches feed XML at the edge with CORS; /article stays as the
  // non-cached Worker fallback for anything the feed sniff rejects (OPML…).
  const proxies = [
    `${REMOTE_DATA_BASE}/rss?url=${encodeURIComponent(url)}`,
    `${REMOTE_DATA_BASE}/article?url=${encodeURIComponent(url)}`,
    url,
  ];
  for (const target of proxies) {
    try {
      const response = await fetch(target, { signal: AbortSignal.timeout(15000) });
      if (response.ok) {
        const text = await response.text();
        if (text && text.length > 200) return text;
      }
    } catch { /* try the next source */ }
  }
  return '';
}

function xmlText(doc, selector) {
  return doc?.querySelector(selector)?.textContent?.trim() || '';
}

async function buildAppleShowById(id) {
  const response = await fetch(`https://itunes.apple.com/lookup?id=${encodeURIComponent(id)}&entity=podcast`);
  const data = await response.json();
  const result = data?.results?.[0];
  if (!result?.feedUrl) throw new Error('That Apple podcast has no public RSS feed.');
  return {
    id: `custom-apple-${result.collectionId || Date.now()}`,
    name: result.collectionName || 'Apple podcast',
    publisher: result.artistName || 'Apple Podcasts',
    hosts: result.artistName || '',
    region: result.country || 'Global',
    category: result.primaryGenreName || 'Podcast',
    feedUrl: result.feedUrl,
    site: result.collectionViewUrl || '',
    description: result.description || 'Podcast imported from Apple Podcasts.',
    imageUrl: result.artworkUrl600 || result.artworkUrl100 || '',
  };
}

async function buildAppleShowByName(term) {
  const response = await fetch(`https://itunes.apple.com/search?term=${encodeURIComponent(term)}&entity=podcast&limit=1`);
  const data = await response.json();
  const result = data?.results?.[0];
  if (!result?.feedUrl) throw new Error('No podcast with a public RSS feed was found.');
  return {
    id: `custom-apple-${result.collectionId || Date.now()}`,
    name: result.collectionName || term,
    publisher: result.artistName || 'Apple Podcasts',
    hosts: result.artistName || '',
    region: result.country || 'Global',
    category: result.primaryGenreName || 'Podcast',
    feedUrl: result.feedUrl,
    site: result.collectionViewUrl || '',
    description: result.description || 'Podcast imported from Apple Podcasts.',
    imageUrl: result.artworkUrl600 || result.artworkUrl100 || '',
  };
}

async function buildRssShow(url, hint = {}) {
  let name = hint.name || '';
  let description = hint.description || '';
  let imageUrl = hint.imageUrl || '';
  const text = await fetchTextForImport(url);
  if (text) {
    const doc = new DOMParser().parseFromString(text, 'text/xml');
    if (!name) name = xmlText(doc, 'channel > title') || xmlText(doc, 'feed > title');
    if (!description) description = xmlText(doc, 'channel > description') || xmlText(doc, 'feed > subtitle');
    if (!imageUrl) {
      imageUrl = doc.querySelector('channel > image > url')?.textContent?.trim()
        || doc.querySelector('itunes\\:image')?.getAttribute('href')
        || '';
    }
  }
  if (!name) {
    try { name = new URL(url).hostname.replace(/^www\./, ''); } catch { name = 'Custom RSS podcast'; }
  }
  return {
    id: `custom-rss-${Date.now()}`,
    name,
    publisher: hint.publisher || 'RSS',
    hosts: '',
    region: 'Global',
    category: 'My podcasts',
    feedUrl: url,
    site: url,
    description: description || 'Podcast imported from an RSS feed.',
    imageUrl,
  };
}

async function buildSpotifyShow(id, kind = 'show') {
  let name = kind === 'episode' ? 'Spotify episode' : 'Spotify podcast';
  let imageUrl = '';
  try {
    const target = kind === 'episode'
      ? `https://open.spotify.com/episode/${id}`
      : `https://open.spotify.com/show/${id}`;
    const response = await fetch(`https://open.spotify.com/oembed?url=${encodeURIComponent(target)}`);
    const data = await response.json();
    name = data?.title || name;
    imageUrl = data?.thumbnail_url || '';
  } catch { /* use the fallback title */ }
  if (name === 'Spotify podcast' || name === 'Spotify episode') {
    try {
      const resolved = await resolvePodcastLink(kind === 'episode'
        ? `https://open.spotify.com/episode/${id}`
        : `https://open.spotify.com/show/${id}`);
      if (resolved?.title) name = resolved.title;
      if (!imageUrl && resolved?.imageUrl) imageUrl = resolved.imageUrl;
    } catch { /* keep the fallback title */ }
  }
  return {
    id: kind === 'episode' ? `custom-spotify-episode-${id}` : `custom-spotify-${id}`,
    name,
    publisher: 'Spotify',
    hosts: '',
    region: 'Global',
    category: 'Spotify',
    sourceType: 'spotify',
    embedUrl: kind === 'episode'
      ? `https://open.spotify.com/embed/episode/${id}`
      : `https://open.spotify.com/embed/show/${id}`,
    externalUrl: kind === 'episode'
      ? `https://open.spotify.com/episode/${id}`
      : `https://open.spotify.com/show/${id}`,
    site: kind === 'episode'
      ? `https://open.spotify.com/episode/${id}`
      : `https://open.spotify.com/show/${id}`,
    description: kind === 'episode' ? 'Spotify episode.' : 'Spotify podcast.',
    imageUrl,
  };
}

async function buildYouTubeChannelShow(channelId, { music = false, nameHint = '', imageUrl = '' } = {}) {
  let name = nameHint || (music ? 'YouTube Music podcast' : 'YouTube podcast');
  if (!nameHint) {
    const feedUrl = `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
    const text = await fetchTextForImport(feedUrl);
    if (text) {
      const doc = new DOMParser().parseFromString(text, 'text/xml');
      name = xmlText(doc, 'feed > title') || name;
    }
  }
  const uploads = channelId.startsWith('UC') ? `UU${channelId.slice(2)}` : '';
  return {
    id: `custom-youtube-${channelId}`,
    name,
    publisher: music ? 'YouTube Music' : 'YouTube',
    hosts: '',
    region: 'Global',
    category: music ? 'YouTube Music' : 'YouTube',
    sourceType: music ? 'ytmusic' : 'youtube',
    embedUrl: uploads ? `https://www.youtube.com/embed/videoseries?list=${uploads}` : '',
    externalUrl: music
      ? `https://music.youtube.com/channel/${channelId}`
      : `https://www.youtube.com/channel/${channelId}`,
    site: music
      ? `https://music.youtube.com/channel/${channelId}`
      : `https://www.youtube.com/channel/${channelId}`,
    description: music ? 'YouTube Music podcast channel.' : 'YouTube podcast channel.',
    imageUrl,
  };
}

function buildYouTubePlaylistShow(listId, { music = false, name = '', imageUrl = '' } = {}) {
  return {
    id: music ? `custom-ytmusic-${listId}` : `custom-youtube-playlist-${listId}`,
    name: name || (music ? 'YouTube Music playlist' : 'YouTube playlist'),
    publisher: music ? 'YouTube Music' : 'YouTube',
    hosts: '',
    region: 'Global',
    category: music ? 'YouTube Music' : 'YouTube',
    sourceType: music ? 'ytmusic' : 'youtube',
    embedUrl: `https://www.youtube.com/embed/videoseries?list=${encodeURIComponent(listId)}`,
    externalUrl: music
      ? `https://music.youtube.com/playlist?list=${listId}`
      : `https://www.youtube.com/playlist?list=${listId}`,
    site: music
      ? `https://music.youtube.com/playlist?list=${listId}`
      : `https://www.youtube.com/playlist?list=${listId}`,
    description: music ? 'YouTube Music podcast playlist.' : 'YouTube podcast playlist.',
    imageUrl,
  };
}

function buildYouTubeVideoShow(videoId, { music = false, name = '', imageUrl = '' } = {}) {
  return {
    id: `custom-youtube-video-${videoId}`,
    name: name || 'YouTube video podcast',
    publisher: music ? 'YouTube Music' : 'YouTube',
    hosts: '',
    region: 'Global',
    category: music ? 'YouTube Music' : 'YouTube',
    sourceType: music ? 'ytmusic' : 'youtube',
    embedUrl: `https://www.youtube.com/embed/${encodeURIComponent(videoId)}`,
    externalUrl: `https://www.youtube.com/watch?v=${videoId}`,
    site: `https://www.youtube.com/watch?v=${videoId}`,
    description: 'YouTube video podcast.',
    imageUrl,
  };
}

function buildDeezerShow(showId, { name = '', imageUrl = '' } = {}) {
  return {
    id: `custom-deezer-${showId}`,
    name: name || 'Deezer podcast',
    publisher: 'Deezer',
    hosts: '',
    region: 'Global',
    category: 'Deezer',
    sourceType: 'deezer',
    embedUrl: `https://widget.deezer.com/plugins/player?format=classic&autoplay=false&playlist=${showId}&width=100%&height=150&layout=dark&size=medium&type=playlist&theme=1&visual=true`,
    externalUrl: `https://www.deezer.com/show/${showId}`,
    site: `https://www.deezer.com/show/${showId}`,
    description: 'Deezer podcast.',
    imageUrl,
  };
}

async function resolvePodcastLink(inputUrl) {
  try {
    const response = await fetch(`${REMOTE_DATA_BASE}/podcast-resolve?url=${encodeURIComponent(inputUrl)}`, {
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data?.ok ? data : null;
  } catch {
    return null;
  }
}

function externalHostLabel(url) {
  try {
    const host = new URL(url).hostname.replace(/^www\./, '');
    if (/amazon\./i.test(host)) return 'Amazon Music';
    if (/audible\./i.test(host)) return 'Audible';
    if (/iheart/i.test(host)) return 'iHeartRadio';
    if (/tunein/i.test(host)) return 'TuneIn';
    if (/pocketcasts/i.test(host)) return 'Pocket Casts';
    if (/overcast/i.test(host)) return 'Overcast';
    if (/deezer/i.test(host)) return 'Deezer';
    if (/spotify/i.test(host)) return 'Spotify';
    return host;
  } catch {
    return 'External source';
  }
}

async function buildShowFromLink(rawValue) {
  const input = String(rawValue || '').trim();
  if (!input) throw new Error('Paste a podcast link or type a show name.');
  let match = input.match(/spotify\.com\/(?:intl-[a-z]{2}\/)?show\/([A-Za-z0-9]+)/i)
    || input.match(/spotify:show:([A-Za-z0-9]+)/i);
  if (match) return buildSpotifyShow(match[1], 'show');
  match = input.match(/spotify\.com\/(?:intl-[a-z]{2}\/)?episode\/([A-Za-z0-9]+)/i)
    || input.match(/spotify:episode:([A-Za-z0-9]+)/i);
  if (match) return buildSpotifyShow(match[1], 'episode');
  match = input.match(/deezer\.com\/(?:[a-z]{2}\/)?show\/(\d+)/i);
  if (match) {
    const resolved = await resolvePodcastLink(input);
    return buildDeezerShow(match[1], { name: resolved?.title || '', imageUrl: resolved?.imageUrl || '' });
  }
  match = input.match(/channel\/(UC[A-Za-z0-9_-]+)/i);
  if (match && /youtube\.com/i.test(input)) {
    return buildYouTubeChannelShow(match[1], { music: /music\.youtube\.com/i.test(input) });
  }
  match = input.match(/[?&]list=([A-Za-z0-9_-]{10,})/i);
  if (match && /(music\.)?youtube\.com|youtu\.be/i.test(input)) {
    const resolved = await resolvePodcastLink(input);
    return buildYouTubePlaylistShow(match[1], {
      music: /music\.youtube\.com/i.test(input),
      name: resolved?.title || '',
      imageUrl: resolved?.imageUrl || '',
    });
  }
  match = input.match(/youtu\.be\/([\w-]{6,})/i) || input.match(/[?&]v=([\w-]{6,})/i);
  if (match && /youtube\.com|youtu\.be/i.test(input)) {
    const resolved = await resolvePodcastLink(input);
    return buildYouTubeVideoShow(match[1], {
      music: /music\.youtube\.com/i.test(input),
      name: resolved?.title || '',
      imageUrl: resolved?.imageUrl || '',
    });
  }
  const appleId = input.match(/podcasts\.apple\.com[^ ]*?id(\d{5,})/i)?.[1]
    || input.match(/music\.apple\.com[^ ]*?id(\d{5,})/i)?.[1]
    || input.match(/overcast\.fm\/itunes(\d{5,})/i)?.[1]
    || (/^id\d{5,}$/i.test(input) ? input.replace(/^id/i, '') : '')
    || (/^\d{5,}$/.test(input) ? input : '');
  if (appleId) return buildAppleShowById(appleId);
  if (/^https?:\/\//i.test(input)) {
    // Handles @handles, Pocket Casts share pages, redirects and raw RSS.
    const resolved = await resolvePodcastLink(input);
    if (resolved) {
      if (resolved.kind === 'rss' && resolved.feedUrl) {
        return buildRssShow(resolved.feedUrl, {
          name: resolved.title || '',
          description: resolved.description || '',
          imageUrl: resolved.imageUrl || '',
        });
      }
      if (resolved.kind === 'spotify-show') return buildSpotifyShow(resolved.sourceId, 'show');
      if (resolved.kind === 'spotify-episode') return buildSpotifyShow(resolved.sourceId, 'episode');
      if (resolved.kind === 'youtube-channel') {
        return buildYouTubeChannelShow(resolved.sourceId, {
          music: /music\.youtube\.com/i.test(resolved.url || input),
          nameHint: resolved.title || '',
          imageUrl: resolved.imageUrl || '',
        });
      }
      if (resolved.kind === 'youtube-playlist') {
        return buildYouTubePlaylistShow(resolved.sourceId, {
          music: /music\.youtube\.com/i.test(resolved.url || input),
          name: resolved.title || '',
          imageUrl: resolved.imageUrl || '',
        });
      }
      if (resolved.kind === 'youtube-video') {
        return buildYouTubeVideoShow(resolved.sourceId, {
          music: /music\.youtube\.com/i.test(resolved.url || input),
          name: resolved.title || '',
          imageUrl: resolved.imageUrl || '',
        });
      }
      if (resolved.kind === 'apple') return buildAppleShowById(resolved.sourceId);
      if (resolved.kind === 'deezer-show') {
        return buildDeezerShow(resolved.sourceId, { name: resolved.title || '', imageUrl: resolved.imageUrl || '' });
      }
      if (resolved.kind === 'webpage' && (resolved.title || resolved.url)) {
        const target = resolved.url || input;
        const label = externalHostLabel(target);
        let fallbackName = label;
        try { fallbackName = new URL(target).hostname.replace(/^www\./, ''); } catch { /* keep the label */ }
        return {
          id: `custom-external-${Date.now()}`,
          name: resolved.title || fallbackName,
          publisher: label,
          hosts: '',
          region: 'Global',
          category: label,
          sourceType: 'external',
          embedUrl: '',
          externalUrl: target,
          site: target,
          description: resolved.description || `${label} podcast.`,
          imageUrl: resolved.imageUrl || '',
        };
      }
    }
    return buildRssShow(input);
  }
  return buildAppleShowByName(input);
}

async function addPodcastFromPrompt() {
  const value = window.prompt('Paste a link from Apple Podcasts, Spotify, YouTube, YouTube Music, Pocket Casts, Deezer or any RSS feed — or just type a show name:');
  if (!value || !value.trim()) return;
  try {
    const show = await buildShowFromLink(value.trim());
    const existing = findShowInLibrary(show);
    if (existing) {
      const alreadyMine = isShowFollowed(existing);
      if (!alreadyMine) followPodcastShow(existing.id);
      showToast(alreadyMine ? `“${existing.name}” is already in your library.` : `Added ${existing.name}`);
      if (state.listenMode === 'podcasts') applyPodcastSelection(existing.id);
      return;
    }
    useCustomPodcast(show);
  } catch (error) {
    showToast(error?.message || 'Could not add that podcast.');
  }
}

function selectedPodcastShow() {
  return PODCAST_SHOWS.find((show) => show.id === state.podcastShowId) || PODCAST_SHOWS[0];
}

function podcastOptionsMarkup(query = '', selectedId = '', filter = 'all') {
  const normalized = String(query || '').trim().toLowerCase();
  const tokens = searchTokens(query);
  const grouped = new Map();
  for (const item of visiblePodcastShows()) {
    const group = podcastGroupFor(item);
    if (!grouped.has(group)) grouped.set(group, []);
    grouped.get(group).push(item);
  }
  const scoreCache = new Map();
  const scoreFor = (item) => {
    let score = scoreCache.get(item.id);
    if (score === undefined) {
      score = podcastSearchScore(item, query);
      scoreCache.set(item.id, score);
    }
    return score;
  };
  const matches = (item) => !tokens.length || scoreFor(item) >= 0;
  const effectiveFilter = normalized ? 'all' : filter;
  const options = PODCAST_GROUPS.filter((group) => grouped.has(group) && (effectiveFilter === 'all' || group === effectiveFilter))
    .map((group) => {
      const items = [...grouped.get(group)].filter(matches).sort((left, right) => {
        if (tokens.length) {
          const diff = scoreFor(right) - scoreFor(left);
          if (diff) return diff;
        }
        return left.name.localeCompare(right.name);
      });
      if (!items.length) return '';
      return `<optgroup label="${esc(group)}">${items.map((item) => (
        `<option value="${esc(item.id)}"${item.id === selectedId ? ' selected' : ''}>${esc(item.name)} — ${esc(item.publisher || item.region || '')}</option>`
      )).join('')}</optgroup>`;
    }).join('');
  return options || `<option value="">No podcasts match “${esc(query)}”</option>`;
}

function podcastSearchResultsMarkup(query = '') {
  const tokens = searchTokens(query);
  if (!tokens.length) return '';
  const allShows = visiblePodcastShows();
  const shows = allShows
    .map((item) => ({ item, score: podcastSearchScore(item, query) }))
    .filter((entry) => entry.score >= 0)
    .sort((left, right) => right.score - left.score || left.item.name.localeCompare(right.item.name))
    .slice(0, 8)
    .map((entry) => entry.item);
  const scoredEpisodes = [];
  for (const show of allShows) {
    const episodesForShow = state.podcastEpisodeMap[show.id];
    if (!episodesForShow?.length) continue;
    const showMeta = `${show.name} ${show.publisher || ''} ${show.hosts || ''}`;
    for (const episode of episodesForShow) {
      const score = searchFieldsScore([episode.title, showMeta, episode.description || ''], query);
      if (score < 0) continue;
      scoredEpisodes.push({ show, episode, score });
    }
  }
  const episodes = scoredEpisodes
    .sort((left, right) => right.score - left.score)
    .slice(0, 16);
  const directoryRow = `<button type="button" class="podcast-search-result podcast-search-dir" data-open-add-shows="${esc(query)}">
    <span class="podcast-search-result-name">Search every source for “${esc(query)}”</span>
    <span class="podcast-search-result-meta">Apple Podcasts, YouTube, YouTube Music, Spotify and more — add any show to your library</span>
  </button>`;
  const directoryDone = state.podcastDirectoryQuery === String(query || '').trim() && !state.podcastDirectoryLoading;
  const directoryItems = (state.podcastDirectoryResults || [])
    .map((rawItem, index) => ({ rawItem, index }))
    .filter(({ rawItem }) => {
      const item = normalizeDirectoryResult(rawItem) || rawItem;
      return !isLockedTitle(item?.name || '');
    });
  const directoryMarkup = state.podcastDirectoryLoading
    ? `<div class="podcast-search-group"><span class="podcast-search-group-title">Add shows</span><p class="podcast-search-empty">Searching shows everywhere…</p></div>`
    : directoryItems.length
      ? `<div class="podcast-search-group"><span class="podcast-search-group-title">Add shows</span>${directoryItems.slice(0, 6).map(({ rawItem, index }) => {
          const item = normalizeDirectoryResult(rawItem) || rawItem;
          const inMine = Boolean(myPodcastsShowFor(item));
          const sourceLabel = PODCAST_SOURCE_LABELS[item.source] || item.source || '';
          const metaParts = [...new Set([item.meta, item.publisher, item.genre].filter(Boolean).filter((part) => part !== item.name))];
          return `<div class="podcast-directory-row">
            <button type="button" class="podcast-search-result" data-directory-open="${index}" aria-label="Open ${esc(item.name)}">
              ${podcastArtworkMarkup({ name: item.name, imageUrl: item.imageUrl || '' }, 'podcast-search-art')}
              <span class="podcast-directory-text">
                <span class="podcast-search-result-name">${esc(item.name)}</span>
                <span class="podcast-search-result-meta">${sourceLabel ? `<span class="add-shows-badge">${esc(sourceLabel)}</span>` : ''}${esc(metaParts.join(' · '))}</span>
              </span>
            </button>
            <button type="button" class="add-shows-add${inMine ? ' added' : ''}" data-directory-add="${index}" aria-label="${inMine ? `Remove ${esc(item.name)} from My podcasts` : `Add ${esc(item.name)} to My podcasts`}" title="${inMine ? 'In your library — tap to remove' : 'Add to My podcasts'}">${inMine ? '✓' : '+'}</button>
          </div>`;
        }).join('')}</div>`
      : '';
  const addByLinkPrompt = !shows.length && !episodes.length && directoryDone
    ? `<button type="button" class="podcast-search-result podcast-search-addlink" data-add-by-link>
        <span class="podcast-search-result-name">Not available yet? Add it by link</span>
        <span class="podcast-search-result-meta">Paste a Spotify, YouTube, YouTube Music, Apple, Pocket Casts, Deezer or RSS link to add the show to My podcasts</span>
      </button>`
    : '';
  if (!shows.length && !episodes.length) {
    const emptyNote = directoryItems.length || state.podcastDirectoryLoading ? '' : '<p class="podcast-search-empty">No podcasts or episodes match that search.</p>';
    return `${directoryMarkup}${emptyNote}${addByLinkPrompt}${directoryRow}`;
  }
  const showMarkup = shows.length ? `<div class="podcast-search-group"><span class="podcast-search-group-title">Podcasts</span>${shows.map((item) => `<button type="button" class="podcast-search-result" data-podcast-result="${esc(item.id)}">
    <span class="podcast-search-result-name">${esc(item.name)}</span>
    <span class="podcast-search-result-meta">${esc(item.publisher || item.hosts || item.region || podcastGroupFor(item))}</span>
  </button>`).join('')}</div>` : '';
  const episodeMarkup = episodes.length ? `<div class="podcast-search-group"><span class="podcast-search-group-title">Episodes</span>${episodes.map(({ show, episode }) => {
    const snippet = String(episode.description || '').replace(/\s+/g, ' ').trim().slice(0, 110);
    return `<button type="button" class="podcast-search-result" data-podcast-episode-result="${esc(show.id)}|${esc(episode.id)}">
      <span class="podcast-search-result-name">${esc(episode.title || 'Episode')}</span>
      <span class="podcast-search-result-meta">${esc(show.name)}${snippet ? ` · ${esc(snippet)}` : ''}</span>
    </button>`;
  }).join('')}</div>` : '';
  return showMarkup + episodeMarkup + directoryMarkup + addByLinkPrompt + directoryRow;
}

/* ---- AI summary & transcript for podcast episodes ----
 * Runs on-device: Transformers.js Whisper (English / Bahasa Melayu) turns
 * the episode audio into text, then extractive summarisation picks the key
 * points. Nothing leaves the device. */
let podcastAiEpisode = null;
let podcastAiRunToken = 0;
const podcastAiPipelinePromises = new Map();
const podcastAiCache = new Map();
const PODCAST_AI_MODELS = {
  server: { id: '', label: 'Server Whisper Large', size: 'online' },
  tiny: { id: 'Xenova/whisper-tiny', label: 'Whisper Tiny', size: '~45 MB' },
  base: { id: 'Xenova/whisper-base', label: 'Whisper Base', size: '~80 MB' },
  small: { id: 'Xenova/whisper-small', label: 'Whisper Small', size: '~250 MB' },
};
function selectedPodcastAiModelKey(value) {
  const key = value || safeGet('newsreader_podcast_ai_model_v2') || 'server';
  return PODCAST_AI_MODELS[key] ? key : 'server';
}
function loadPodcastAiTranscriber(modelKey = 'tiny') {
  const key = selectedPodcastAiModelKey(modelKey);
  const model = PODCAST_AI_MODELS[key];
  if (!model?.id) throw new Error('server-model');
  if (!podcastAiPipelinePromises.has(key)) {
    const promise = (async () => {
      const mod = await import('https://cdn.jsdelivr.net/npm/@huggingface/transformers@3.7.5');
      mod.env.allowLocalModels = false;
      mod.env.useBrowserCache = true;
      return mod.pipeline('automatic-speech-recognition', model.id, { dtype: 'q8' });
    })().catch((error) => {
      podcastAiPipelinePromises.delete(key);
      throw error;
    });
    podcastAiPipelinePromises.set(key, promise);
  }
  return podcastAiPipelinePromises.get(key);
}

async function checkPodcastAiServer() {
  try {
    const response = await fetch(`${REMOTE_DATA_BASE}/podcast-transcribe`, {
      method: 'GET',
      signal: AbortSignal.timeout(10000),
    });
    const data = await response.json().catch(() => null);
    if (response.ok && data?.ok) return { ok: true };
    return { ok: false, reason: data?.error || `http-${response.status}` };
  } catch {
    return { ok: false, reason: 'offline' };
  }
}

async function transcribePodcastAiServerChunk(buffer, lang) {
  const response = await fetch(`${REMOTE_DATA_BASE}/podcast-transcribe?lang=${encodeURIComponent(lang === 'malay' ? 'ms' : 'en')}`, {
    method: 'POST',
    headers: { 'Content-Type': 'audio/mpeg' },
    body: buffer,
    signal: AbortSignal.timeout(90000),
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data?.ok) throw new Error(`server-${data?.error || response.status}`);
  return String(data.text || '');
}

function podcastAiModalElements() {
  return {
    modal: document.getElementById('podcastAiModal'),
    episode: document.getElementById('podcastAiEpisode'),
    language: document.getElementById('podcastAiLanguage'),
    model: document.getElementById('podcastAiModel'),
    run: document.getElementById('podcastAiRunBtn'),
    status: document.getElementById('podcastAiStatus'),
    progressWrap: document.getElementById('podcastAiProgressWrap'),
    progressBar: document.getElementById('podcastAiProgressBar'),
    summarySection: document.getElementById('podcastAiSummarySection'),
    summary: document.getElementById('podcastAiSummary'),
    transcriptSection: document.getElementById('podcastAiTranscriptSection'),
    transcript: document.getElementById('podcastAiTranscript'),
  };
}

function podcastAiLanguageLabel(language) {
  return language === 'malay' ? 'Bahasa Melayu' : 'English';
}

function setPodcastAiProgress(fraction) {
  const { progressWrap, progressBar } = podcastAiModalElements();
  if (progressWrap) progressWrap.hidden = false;
  if (progressBar) progressBar.style.width = `${Math.max(0, Math.min(100, Math.round(fraction * 100)))}%`;
}

function setPodcastAiStatus(message) {
  const { status } = podcastAiModalElements();
  if (status) status.textContent = message;
}

function renderPodcastAiResult(result) {
  const { summarySection, summary, transcriptSection, transcript } = podcastAiModalElements();
  if (summarySection) summarySection.hidden = false;
  if (summary) {
    const value = result?.summary;
    const points = Array.isArray(value) ? value : (Array.isArray(value?.points) ? value.points : []);
    const tldr = !Array.isArray(value) && value?.tldr ? String(value.tldr) : '';
    const parts = [];
    if (tldr) parts.push(`<p class="podcast-ai-tldr"><span class="podcast-ai-tldr-label">TL;DR</span> ${esc(tldr)}</p>`);
    if (points.length) parts.push(`<ul>${points.map((point) => `<li>${esc(point)}</li>`).join('')}</ul>`);
    summary.innerHTML = parts.length ? parts.join('') : `<p>${esc('No summary could be made from this transcript.')}</p>`;
  }
  if (transcriptSection) transcriptSection.hidden = false;
  if (transcript) transcript.textContent = result?.transcript || '';
}

function resetPodcastAiView(episode) {
  const ui = podcastAiModalElements();
  if (ui.episode) ui.episode.textContent = episode ? `${episode.showName || selectedPodcastShow()?.name || 'Podcast'} — ${episode.title || 'Episode'}` : '';
  if (ui.summarySection) ui.summarySection.hidden = true;
  if (ui.transcriptSection) ui.transcriptSection.hidden = true;
  if (ui.summary) ui.summary.innerHTML = '';
  if (ui.transcript) ui.transcript.textContent = '';
  if (ui.progressWrap) ui.progressWrap.hidden = true;
  if (ui.progressBar) ui.progressBar.style.width = '0%';
  if (ui.status) ui.status.textContent = '';
}

function cancelPodcastAi() {
  podcastAiRunToken += 1;
  const { run } = podcastAiModalElements();
  if (run) run.disabled = false;
}

async function resamplePodcastAiBuffer(decoded) {
  const OfflineCtx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  if (!OfflineCtx) throw new Error('audio-unsupported');
  const targetRate = 16000;
  const length = Math.max(1, Math.ceil(decoded.duration * targetRate));
  const offline = new OfflineCtx(1, length, targetRate);
  const source = offline.createBufferSource();
  source.buffer = decoded;
  source.connect(offline.destination);
  source.start(0);
  const rendered = await offline.startRendering();
  return rendered.getChannelData(0);
}

async function decodePodcastAiAudio(arrayBuffer, audioCtx) {
  const ctx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
  const ownCtx = !audioCtx;
  let decoded;
  try {
    decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
  } finally {
    if (ownCtx) { try { await ctx.close(); } catch { /* noop */ } }
  }
  return resamplePodcastAiBuffer(decoded);
}

function trimPodcastAiMp3Sync(arrayBuffer) {
  const bytes = new Uint8Array(arrayBuffer);
  if (!bytes.length) return arrayBuffer;
  if (bytes[0] === 0xFF && (bytes[1] & 0xE0) === 0xE0) return arrayBuffer;
  const limit = Math.min(bytes.length - 1, 4096);
  for (let index = 1; index < limit; index += 1) {
    if (bytes[index] === 0xFF && (bytes[index + 1] & 0xE0) === 0xE0) {
      return arrayBuffer.slice(index);
    }
  }
  return arrayBuffer;
}

async function decodePodcastAiMp3Chunk(arrayBuffer, audioCtx) {
  const ctx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
  const ownCtx = !audioCtx;
  let decoded;
  try {
    decoded = await ctx.decodeAudioData(trimPodcastAiMp3Sync(arrayBuffer).slice(0));
  } finally {
    if (ownCtx) { try { await ctx.close(); } catch { /* noop */ } }
  }
  return resamplePodcastAiBuffer(decoded);
}

async function fetchPodcastAiRange(source, start, end) {
  if (source?.blob) {
    return source.blob.slice(start, end + 1).arrayBuffer();
  }
  const response = await fetch(source.url, {
    headers: { Range: `bytes=${start}-${end}` },
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok && response.status !== 206) throw new Error(`audio-${response.status}`);
  return response.arrayBuffer();
}

const PODCAST_AI_SPONSOR_RE = /\b(sponsored by|brought to you by|this episode is (?:sponsored|supported|brought)|support for (?:this|our) (?:podcast|show) comes from|today'?s episode is sponsored|advertisement|paid (?:partner|promotion)|promo code|promocode|coupon code|discount code|exclusive offer|free trial|money[- ]back guarantee|terms (?:and|&) conditions|terms apply)\b/i;
const PODCAST_AI_CTA_RE = /\b(use (?:code|promo)|sign up (?:today|now|for)|visit|go to|head to|learn more|order now|call now|book now|download (?:the|our)|available on (?:the )?app store|link in (?:the )?(?:show notes|description)|see (?:the )?show notes|check out|start (?:your )?free|get (?:yours|it) (?:today|now|free)|layari|kunjungi|muat turun|pautan di|penerangan)\b/i;
const PODCAST_AI_URL_RE = /(?:https?:\/\/|www\.[a-z0-9-]+|[a-z0-9-]+\.(?:com|co|io|net|org|au|uk|app|fm|ly|tv)\b)/i;
const PODCAST_AI_AD_EXTRA_RE = /\b(offer|discount|promo|sponsor|subscription|trial|voucher|deal|save \d+%|% off|diskaun|tawaran|promosi|langganan|percuma|jimat)\b/i;
const PODCAST_AI_MUSIC_ONLY_RE = /^(?:music|applause|laughter|silence|inaudible|foreign language|speaking in foreign language|singing|instrumental)[\s.,!?…]*$/i;
const PODCAST_AI_BOILERPLATE_RE = /^(?:thanks? (?:you )?for listening|thank you for tuning in|welcome to (?:the|our) (?:show|podcast)|like and subscribe|don'?t forget to subscribe|subscribe (?:and|for)|leave us a (?:review|rating)|see you (?:next time|soon)|catch you (?:next time|in the next episode))\b/i;

function isPodcastAiAdSentence(sentence) {
  const text = String(sentence || '').toLowerCase();
  if (!text.trim()) return false;
  if (PODCAST_AI_SPONSOR_RE.test(text)) return true;
  if (/\b(ditaja oleh|ditaja|tajaan|penaja|iklan berbayar|kod promosi|tawaran eksklusif)\b/.test(text)) return true;
  let hits = 0;
  if (PODCAST_AI_CTA_RE.test(text)) hits += 1;
  if (PODCAST_AI_URL_RE.test(text)) hits += 1;
  if (PODCAST_AI_AD_EXTRA_RE.test(text)) hits += 1;
  return hits >= 2;
}

/* Drop ad reads and music/noise markers from a Whisper window. */
function filterPodcastAiSpeech(text) {
  let out = String(text || '');
  out = out.replace(/[♪♫♬🎵🎶🔊]/g, ' ');
  out = out.replace(/\[[^\]]{0,80}(?:music|applause|laughter|silence|inaudible|singing|song|instrumental|foreign language)[^\]]*\]/gi, ' ');
  out = out.replace(/\((?:music|applause|laughter|silence|inaudible|singing|song)[^)]{0,50}\)/gi, ' ');
  out = out.replace(/\b(?:la la la|na na na|ooh ooh ooh|doo doo doo|yeah yeah yeah yeah)\b/gi, ' ');
  // Protect URLs and decimal numbers so sentence splitting does not break on
  // their dots (e.g. "acme.com" splitting into "...acme" and "com.").
  const protectedTokens = [];
  const protect = (match) => {
    protectedTokens.push(match);
    return ` __P${protectedTokens.length - 1}__ `;
  };
  out = out.replace(/https?:\/\/\S+|www\.[^\s,]+|[a-z0-9-]+\.(?:com|co|io|net|org|au|uk|app|fm|ly|tv)\b/gi, protect);
  out = out.replace(/\b(\d+)\.(\d+)\b/g, protect);
  const restore = (fragment) => String(fragment || '').replace(/__P(\d+)__/g, (_m, index) => protectedTokens[Number(index)] || '');
  const sentences = out.match(/[^.!?…]+[.!?…]+|[^.!?…]+$/g) || [out];
  const kept = [];
  for (const rawSentence of sentences) {
    const sentence = restore(rawSentence).replace(/\s+/g, ' ').trim();
    if (!sentence) continue;
    if (PODCAST_AI_MUSIC_ONLY_RE.test(sentence)) continue;
    if (PODCAST_AI_BOILERPLATE_RE.test(sentence)) continue;
    if (isPodcastAiAdSentence(sentence)) continue;
    if ((sentence.match(/[a-zA-ZÀ-ÿ0-9]/g) || []).length < 2) continue;
    kept.push(sentence);
  }
  return kept.join(' ').replace(/\s+/g, ' ').trim();
}

/* Silence gate: skip windows that contain no speech before running Whisper. */
function podcastAiWindowHasSpeech(audio) {
  if (!audio?.length) return false;
  const frame = 1600;
  let total = 0;
  let frames = 0;
  let max = 0;
  for (let offset = 0; offset < audio.length; offset += frame) {
    const end = Math.min(audio.length, offset + frame);
    let sum = 0;
    for (let i = offset; i < end; i += 1) sum += audio[i] * audio[i];
    const rms = Math.sqrt(sum / Math.max(1, end - offset));
    total += rms;
    frames += 1;
    if (rms > max) max = rms;
  }
  return total / Math.max(1, frames) > 0.0012 && max > 0.006;
}

function cleanPodcastAiTranscript(text) {
  let out = String(text || '').replace(/\r/g, '\n').replace(/[ \t]+/g, ' ').trim();
  if (!out) return '';
  // Collapse stuttered letters inside tokens: "necnecnec..." -> "nec".
  out = out.replace(/([a-z]{2,})\1{2,}/gi, '$1');
  const tokenKey = (token) => foldSearchText(token).replace(/[^a-z0-9]+/g, '');
  // Find consecutive repeated token blocks (2-12 words, or one word 4+ times)
  // and keep only the first occurrence. Loops in Whisper output look exactly
  // like this: "make it possible to make it possible to ...".
  const tokens = out.split(/\s+/).filter(Boolean);
  const sameBlock = (startA, startB, length) => {
    for (let offset = 0; offset < length; offset += 1) {
      if (tokenKey(tokens[startA + offset]) !== tokenKey(tokens[startB + offset])) return false;
    }
    return true;
  };
  let index = 0;
  let edits = 0;
  while (index < tokens.length && edits < 4000) {
    let collapsed = false;
    for (let length = 1; length <= 12 && index + length * 2 <= tokens.length; length += 1) {
      const minRepeats = length === 1 ? 4 : 2;
      let repeats = 1;
      while (index + (repeats + 1) * length <= tokens.length && sameBlock(index, index + repeats * length, length)) {
        repeats += 1;
      }
      if (repeats >= minRepeats) {
        const removeCount = (repeats - 1) * length;
        tokens.splice(index + length, removeCount);
        edits += 1;
        collapsed = true;
        break;
      }
    }
    if (!collapsed) index += 1;
  }
  out = tokens.join(' ').replace(/\s+([,.!?;:])/g, '$1').replace(/([.!?])\1{2,}/g, '$1').trim();
  // Drop exact duplicate sentences later in the transcript (a common loop
  // artefact when a long episode drifts into silence or music).
  const sentenceMatches = out.match(/[^.!?…]+[.!?…]+/g);
  if (sentenceMatches && sentenceMatches.length > 1) {
    const seen = new Set();
    const kept = [];
    for (const raw of sentenceMatches) {
      const sentence = raw.trim();
      if (!sentence) continue;
      const key = foldSearchText(sentence).replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, ' ').trim();
      if (key.length > 24 && seen.has(key)) continue;
      if (key.length > 24) seen.add(key);
      kept.push(sentence);
    }
    const tail = out.slice(out.lastIndexOf(sentenceMatches[sentenceMatches.length - 1]) + sentenceMatches[sentenceMatches.length - 1].length).trim();
    out = (kept.join(' ') + (tail ? ` ${tail}` : '')).trim();
  }
  return out;
}

function splitPodcastAiSentences(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const matches = clean.match(/[^.!?…]+[.!?…]+/g);
  const sentences = (matches || [clean])
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence.length > 12);
  if (!sentences.length) return [clean];
  const tail = clean.slice((matches || []).join(' ').length).trim();
  if (tail.length > 20) sentences.push(tail);
  return sentences;
}

function professionalizePodcastSentence(sentence) {
  let out = String(sentence || '').replace(/\s+/g, ' ').trim();
  out = out.replace(/\b(?:um+|uh+|erm+|hmm+)\b[,]?\s*/gi, ' ');
  out = out.replace(/\b(?:you know(?: what i mean)?|i mean|kind of|sort of|kinda|sorta|basically|literally|if you will|to be honest|at the end of the day|or whatever|and stuff(?: like that)?|and things like that)\b[,]?\s*/gi, ' ');
  out = out.replace(/^(?:(?:and|so|but|well|yeah|okay|ok|right|now|then|also|actually|basically)\b[,]?\s*)+/i, '');
  out = out.replace(/^(?:i|we)\s+(?:think|guess|feel like|mean)\s+(?:that\s+)?/i, '');
  out = out.replace(/\b(\w+)\s+\1\b/gi, '$1');
  out = out.replace(/\s+([,.!?;:])/g, '$1').replace(/([,;:])\s*([.!?…])/g, '$2').replace(/([,.!?;:])(?=[A-Za-z0-9])/g, '$1 ');
  out = out.replace(/\s+/g, ' ').replace(/^[,;:\-–—\s]+|[,;:\-–—\s]+$/g, '').trim();
  if (out) out = out.charAt(0).toUpperCase() + out.slice(1);
  if (out && !/[.!?…]$/.test(out)) out = `${out.replace(/[\s,;:–—-]+$/, '')}.`;
  out = out.replace(/,?\s+(?:and|but|so|or|because|which|that|with|for|to|of|in|on|at|from|by|as)\s*([.!?…])$/i, '$1');
  out = out.replace(/\.{2,}/g, '.').replace(/\s+/g, ' ').trim();
  return out;
}

function summarizePodcastTranscript(text, language = 'english', context = '') {
  const lang = language === 'malay' ? 'malay' : 'english';
  const stop = new Set((lang === 'malay'
    ? 'yang dan di ke dari untuk pada dengan dalam ini itu adalah ialah akan tidak tak saya kami kita anda mereka sebagai juga oleh atau tetapi kerana sebab boleh ada telah sudah lebih sangat tentang kepada bagi antara apabila jika kalau supaya agar bahwa bahawa para seorang satu dua tiga serta maka namun jadi sehingga atas bawah luar hanya masih belum pernah sedang merupakan secara banyak sedikit semua setiap beberapa nya pun lah kah macam memang saja sahaja pula lagi hendak mahu perlu kena buat dibuat membuat kata berkata cakap bercakap orang benda perkara hal sini situ sana sekarang tadi nanti kemudian sebelum selepas'
    : 'a an the and or but if then than that this these those of in on at to for from by with as is are was were be been being have has had do does did will would can could should may might not no nor so very more most much many some any all each every other into over under again once here there when where why how what which who whom whose about after before between during through above below up down out off just also only own same too yeah okay ok right well like just really actually basically literally kinda sorta going gonna wanna gotta know think thought mean said say says talking talk thing things stuff kind sort lot lots people person time times way ways make makes made making get gets got getting want wants want to'
  ).split(/\s+/).filter(Boolean));
  const rawSentences = String(text || '').replace(/\s+/g, ' ').trim().match(/[^.!?…]+[.!?…]+/g) || [String(text || '').trim()];
  const candidates = [];
  const df = new Map();
  let orderIndex = 0;
  for (const raw of rawSentences) {
    orderIndex += 1;
    const sentence = professionalizePodcastSentence(raw);
    if (sentence.length < 50 || sentence.length > 260) continue;
    if (/^(?:hello|hi|hey|good (?:morning|afternoon|evening)|welcome|my name is)\b/i.test(sentence)) continue;
    if (/^(?:welcome to|thank you for|thanks for|i'm joined by|we're joined by|let's get started)\b/i.test(sentence)) continue;
    const badFiller = (sentence.match(/\b(?:um|uh|you know|i mean|kinda|sorta|basically|literally|gonna|wanna|gotta|thingy)\b/gi) || []).length;
    if (badFiller > 0) continue;
    const words = foldSearchText(sentence).match(/[a-z0-9]+/g) || [];
    const content = words.filter((word) => word.length >= 3 && !stop.has(word));
    if (content.length < 5) continue;
    const contentRatio = content.length / Math.max(1, words.length);
    if (contentRatio < 0.36) continue;
    const set = new Set(content);
    for (const word of set) df.set(word, (df.get(word) || 0) + 1);
    const fillerMatches = (sentence.match(/\b(?:you know|i mean|um+|uh+|basically|literally|kind of|sort of|kinda|sorta|if you will|i guess|i think|but again|to be honest|at the end of the day)\b/gi) || []).length;
    candidates.push({ sentence, orderIndex, wordCount: words.length, content, set, fillerMatches, contentRatio });
  }
  if (!candidates.length) {
    const fallback = professionalizePodcastSentence(String(text || '').replace(/\s+/g, ' ').trim()).slice(0, 280);
    return fallback ? { tldr: fallback, points: [] } : { tldr: '', points: [] };
  }
  const totalSentences = candidates.length;
  const contextSet = new Set((foldSearchText(context).match(/[a-z0-9]+/g) || []).filter((word) => word.length >= 4 && !stop.has(word)));
  for (const candidate of candidates) {
    let weight = 0;
    for (const word of candidate.set) {
      const docFreq = df.get(word) || 1;
      const idf = Math.log(1 + totalSentences / docFreq);
      let tf = 0;
      for (const token of candidate.content) if (token === word) tf += 1;
      const contextBoost = contextSet.has(word) ? 1.08 : 1;
      weight += (1 + Math.log(tf)) * idf * contextBoost;
    }
    let score = weight / Math.sqrt(Math.max(6, candidate.wordCount));
    const lower = candidate.sentence.toLowerCase();
    if (/\b(?:conclusion|in conclusion|the key|the point|important|remember|summary|strategy|result|therefore|the answer|the lesson|the main thing|biggest|challenge|opportunity|productivity|inflation|economy|growth)\b/i.test(lower)
      || (lang === 'malay' && /\b(?:kesimpulan|kunci|penting|ingat|ringkasan|strategi|hasil|oleh itu|jawapan|pelajaran|utama|cabaran|peluang|produktiviti|inflasi|ekonomi|pertumbuhan)\b/i.test(lower))) {
      score *= 1.18;
    }
    const fillerRatio = candidate.fillerMatches / Math.max(8, candidate.wordCount);
    score *= Math.max(0.45, 1 - fillerRatio * 1.6);
    score *= Math.max(0.35, 1 - (1 - candidate.contentRatio) * 1.1);
    if (/^(?:i|we)\s+(?:think|guess|mean|want|just|gonna|wanna|kind of|sort of|have)\b/i.test(candidate.sentence)) score *= 0.68;
    if (/\?$/.test(candidate.sentence)) score *= 0.5;
    if (candidate.sentence.length < 70) score *= 0.82;
    if (candidate.sentence.length > 190) score *= 0.78;
    candidate.baseScore = score;
  }
  const maxScore = Math.max(...candidates.map((candidate) => candidate.baseScore));
  for (const candidate of candidates) candidate.score = maxScore > 0 ? candidate.baseScore / maxScore : 0;
  const maxSelect = Math.min(5, Math.max(3, Math.ceil(totalSentences * 0.07) + 1));
  const pool = [...candidates].sort((left, right) => right.score - left.score).slice(0, 80);
  const jaccard = (left, right) => {
    let intersection = 0;
    for (const word of left) if (right.has(word)) intersection += 1;
    const union = left.size + right.size - intersection;
    return union ? intersection / union : 0;
  };
  const selected = [];
  while (selected.length < maxSelect && pool.length) {
    let bestIndex = -1;
    let bestValue = -Infinity;
    for (let index = 0; index < pool.length; index += 1) {
      const candidate = pool[index];
      if (candidate.picked) continue;
      let maxSimilarity = 0;
      for (const chosen of selected) {
        maxSimilarity = Math.max(maxSimilarity, jaccard(candidate.set, chosen.set));
      }
      const mmr = candidate.score - 0.62 * maxSimilarity;
      if (mmr > bestValue) {
        bestValue = mmr;
        bestIndex = index;
      }
    }
    if (bestIndex === -1) break;
    const chosen = pool[bestIndex];
    chosen.picked = true;
    selected.push(chosen);
  }
  const top = [...selected].sort((left, right) => right.score - left.score);
  const tldrCandidate = top.find((candidate) => candidate.sentence.length <= 220) || top[0];
  const tldr = tldrCandidate ? professionalizePodcastSentence(tldrCandidate.sentence) : '';
  const points = selected
    .filter((candidate) => candidate !== tldrCandidate)
    .sort((left, right) => left.orderIndex - right.orderIndex)
    .map((candidate) => professionalizePodcastSentence(candidate.sentence))
    .filter(Boolean);
  return { tldr, points };
}

async function startPodcastAiForEpisode(episode, language = 'english', { force = false, modelKey = '' } = {}) {
  if (!episode) return;
  const lang = language === 'malay' ? 'malay' : 'english';
  const malay = lang === 'malay';
  const modelChoice = selectedPodcastAiModelKey(modelKey);
  podcastAiEpisode = episode;
  podcastAiRunToken += 1;
  const token = podcastAiRunToken;
  const ui = podcastAiModalElements();
  if (ui.language) ui.language.value = lang;
  if (ui.model) ui.model.value = modelChoice;
  safeSet('newsreader_podcast_ai_language_v1', lang);
  safeSet('newsreader_podcast_ai_model_v2', modelChoice);
  resetPodcastAiView(episode);
  const cancelled = () => token !== podcastAiRunToken;
  let useServer = false;
  let serverFallback = '';
  if (modelChoice === 'server') {
    setPodcastAiStatus(malay ? 'Menyemak pelayan AI…' : 'Checking AI server…');
    const check = await checkPodcastAiServer();
    if (cancelled()) return;
    if (check.ok) useServer = true;
    else {
      serverFallback = check.reason || 'unavailable';
    }
  }
  const effectiveModelChoice = modelChoice === 'server' && !useServer ? 'base' : modelChoice;
  const model = PODCAST_AI_MODELS[effectiveModelChoice];
  const cacheKey = `${episode.id}|${lang}|${effectiveModelChoice}`;
  const cached = podcastAiCache.get(cacheKey);
  if (cached && !force) {
    renderPodcastAiResult(cached);
    setPodcastAiStatus(lang === 'malay' ? 'Dimuatkan daripada cache peranti ini.' : 'Loaded from this device’s cache.');
    return;
  }
  if (ui.run) ui.run.disabled = true;
  let activeAudioCtx = null;
  try {
    setPodcastAiStatus(malay ? 'Menyemak audio…' : 'Checking audio…');
    setPodcastAiProgress(0.02);
    let totalBytes = 0;
    let contentType = '';
    let headBuffer = new ArrayBuffer(0);
    let source = null;
    if (state.downloads.has(String(episode.id))) {
      const record = await getDownload(episode.id).catch(() => null);
      if (record?.blob) source = { blob: record.blob };
    }
    if (source?.blob) {
      totalBytes = source.blob.size || 0;
      contentType = String(source.blob.type || '').toLowerCase();
      headBuffer = await source.blob.slice(0, 64).arrayBuffer();
    } else {
      const audioUrl = episode.audioUrl || '';
      if (!audioUrl) throw new Error('no-audio');
      const proxyUrl = audioUrl.includes('/audio?url=') ? audioUrl : `${REMOTE_DATA_BASE}/audio?url=${encodeURIComponent(audioUrl)}`;
      const candidates = [];
      // Try the publisher's own CDN first when it allows CORS; fall back to
      // the Worker proxy. This avoids an extra hop on phones where it works.
      if (/^https?:\/\//i.test(audioUrl) && !audioUrl.includes('/audio?url=')) candidates.push(audioUrl);
      candidates.push(proxyUrl);
      let chosen = null;
      let lastError = null;
      for (const candidate of candidates) {
        try {
          let candidateType = '';
          let candidateLength = 0;
          try {
            const head = await fetch(candidate, { method: 'HEAD', signal: AbortSignal.timeout(12000) });
            if (head.ok) {
              candidateType = String(head.headers.get('content-type') || '').toLowerCase();
              candidateLength = Number(head.headers.get('content-length') || 0);
            }
          } catch { /* ranged probe below may still work */ }
          const probe = await fetch(candidate, {
            headers: { Range: 'bytes=0-63' },
            signal: AbortSignal.timeout(20000),
          });
          if (!probe.ok && probe.status !== 206) throw new Error(`audio-${probe.status}`);
          const probeType = String(probe.headers.get('content-type') || '').toLowerCase();
          const probeLength = Number(probe.headers.get('content-length') || 0);
          const rangeMatch = String(probe.headers.get('content-range') || '').match(/\/(\d+)\s*$/);
          if (rangeMatch && !candidateLength) candidateLength = Number(rangeMatch[1]);
          let probeBuffer;
          if (probe.status === 206) {
            probeBuffer = await probe.arrayBuffer();
          } else if (!probeLength || probeLength <= 12 * 1024 * 1024) {
            probeBuffer = await probe.arrayBuffer();
            if (!candidateLength) candidateLength = probeBuffer.byteLength;
          } else {
            try { await probe.body?.cancel?.(); } catch { /* noop */ }
          }
          if (!probeBuffer || !probeBuffer.byteLength) throw new Error('audio-empty');
          if (!candidateLength) throw new Error('audio-no-length');
          chosen = { url: candidate, totalBytes: candidateLength, contentType: candidateType || probeType, headBuffer: probeBuffer };
          break;
        } catch (error) {
          lastError = error;
        }
      }
      if (!chosen) throw lastError || new Error('audio-unreachable');
      source = { url: chosen.url };
      totalBytes = chosen.totalBytes;
      contentType = chosen.contentType;
      headBuffer = chosen.headBuffer;
    }
    if (cancelled()) return;
    const headBytes = new Uint8Array(headBuffer);
    const headMagic = String.fromCharCode(...headBytes.slice(0, 12));
    const looksId3 = headBytes[0] === 0x49 && headBytes[1] === 0x44 && headBytes[2] === 0x33;
    const looksFrame = headBytes[0] === 0xFF && (headBytes[1] & 0xE0) === 0xE0;
    const looksMp4 = headMagic.slice(4, 8) === 'ftyp';
    const isMp3 = /mpeg|mp3/.test(contentType) || looksId3 || (looksFrame && !looksMp4);
    const isMp4 = /mp4|m4a|aac/.test(contentType) || looksMp4;
    if (!isMp3 && (!totalBytes || totalBytes > 12 * 1024 * 1024)) {
      throw new Error(isMp4 ? 'format-too-large' : 'format-unsupported');
    }
    let audioStart = 0;
    if (isMp3 && looksId3 && headBytes.length >= 10) {
      const size = ((headBytes[6] & 0x7f) << 21) | ((headBytes[7] & 0x7f) << 14) | ((headBytes[8] & 0x7f) << 7) | (headBytes[9] & 0x7f);
      const footer = (headBytes[5] & 0x10) ? 10 : 0;
      const endOfTag = 10 + size + footer;
      audioStart = totalBytes && endOfTag >= totalBytes ? 0 : endOfTag;
    }
    setPodcastAiProgress(0.05);
    let transcriber = null;
    if (useServer) {
      setPodcastAiStatus(malay ? 'Menghantar audio ke pelayan AI (Whisper Large)…' : 'Sending audio to the AI server (Whisper Large)…');
    } else {
      const loadingLine = malay
        ? `Memuatkan ${model.label} (${model.size} — muat turun pertama)…`
        : `Loading ${model.label} (${model.size} first download)…`;
      const fallbackLine = modelChoice === 'server'
        ? (serverFallback === 'ai-not-configured'
          ? (malay ? 'Pelayan AI belum dikonfigurasi — guna Whisper Base pada peranti.' : 'AI server not configured — using Whisper Base on device.')
          : (malay ? 'Pelayan AI tidak tersedia — guna Whisper Base pada peranti.' : 'AI server unavailable — using Whisper Base on device.'))
        : '';
      setPodcastAiStatus(fallbackLine ? `${fallbackLine} ${loadingLine}` : loadingLine);
      transcriber = await loadPodcastAiTranscriber(effectiveModelChoice);
      if (cancelled()) return;
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) throw new Error('audio-unsupported');
      activeAudioCtx = new AudioCtx();
      try { await activeAudioCtx.resume(); } catch { /* decode still works when suspended */ }
    }
    const parts = [];
    const appendServerText = (rawText) => {
      const raw = String(rawText || '');
      const speech = filterPodcastAiSpeech(raw);
      if (!speech) return;
      const text = cleanPodcastAiTranscript(speech);
      if (!text) return;
      if (raw.length > 400 && text.length < raw.length * 0.22) return;
      if (!/[a-zA-ZÀ-ÿ]{3,}/.test(text)) return;
      parts.push(text);
    };
    const CHUNK_BYTES = 1024 * 1024;
    const whisperWindow = 16000 * 30;
    const transcribeAudio = async (audio) => {
      for (let start = 0; start < audio.length; start += whisperWindow) {
        if (cancelled()) return;
        const slice = audio.subarray(start, Math.min(audio.length, start + whisperWindow));
        if (!podcastAiWindowHasSpeech(slice)) continue;
        const output = await transcriber(slice, { language: lang, task: 'transcribe', no_repeat_ngram_size: 4, repetition_penalty: 1.15 });
        if (cancelled()) return;
        const raw = String(output?.text || '');
        const speech = filterPodcastAiSpeech(raw);
        if (!speech) continue;
        const text = cleanPodcastAiTranscript(speech);
        if (!text) continue;
        // A long raw output that collapses to almost nothing was a music /
        // noise hallucination loop — drop the whole window.
        if (raw.length > 400 && text.length < raw.length * 0.22) continue;
        if (!/[a-zA-ZÀ-ÿ]{3,}/.test(text)) continue;
        parts.push(text);
        await new Promise((resolve) => setTimeout(resolve, 0));
      }
    };

    if (isMp3) {
      let offset = audioStart;
      let chunkNumber = 0;
      let failedChunks = 0;
      const pendingChunks = new Map();
      const totalChunks = totalBytes ? Math.max(1, Math.ceil((totalBytes - audioStart) / CHUNK_BYTES)) : 0;
      const schedule = (start, end) => {
        if (pendingChunks.has(start)) return;
        const promise = fetchPodcastAiRange(source, start, end)
          .then((buffer) => ({ buffer }))
          .catch((error) => ({ error }));
        pendingChunks.set(start, promise);
      };
      while (!totalBytes || offset < totalBytes) {
        if (cancelled()) return;
        const end = totalBytes ? Math.min(totalBytes - 1, offset + CHUNK_BYTES - 1) : offset + CHUNK_BYTES - 1;
        chunkNumber += 1;
        schedule(offset, end);
        if (totalBytes) {
          for (let ahead = 1; ahead <= 2; ahead += 1) {
            const aheadStart = offset + ahead * CHUNK_BYTES;
            if (aheadStart >= totalBytes) break;
            schedule(aheadStart, Math.min(totalBytes - 1, aheadStart + CHUNK_BYTES - 1));
          }
        }
        const fraction = totalBytes ? Math.min(1, offset / totalBytes) : 0;
        const percent = Math.round(fraction * 100);
        setPodcastAiProgress(0.06 + fraction * 0.86);
        const modeLabel = useServer
          ? (malay ? 'transkripsi pelayan' : 'cloud transcription')
          : (malay ? 'memuat turun & menstranskripsi' : 'downloading & transcribing');
        setPodcastAiStatus(malay
          ? `Bahagian ${chunkNumber}${totalChunks ? ` daripada ${totalChunks}` : ''}: ${modeLabel} — ${percent}% audio`
          : `Part ${chunkNumber}${totalChunks ? ` of ${totalChunks}` : ''}: ${modeLabel} — ${percent}% of audio`);
        const settled = await pendingChunks.get(offset);
        pendingChunks.delete(offset);
        if (settled?.error) {
          failedChunks += 1;
          if (failedChunks >= 4 && !parts.length) throw settled.error;
          if (totalBytes && end + 1 >= totalBytes) break;
          if (!totalBytes) break;
          offset = end + 1;
          continue;
        }
        const buffer = settled?.buffer;
        if (!buffer || buffer.byteLength === 0) break;
        if (useServer) {
          try {
            const rawText = await transcribePodcastAiServerChunk(buffer, lang);
            failedChunks = 0;
            appendServerText(rawText);
          } catch {
            failedChunks += 1;
            if (failedChunks >= 2) throw new Error('server-failed');
          }
        } else {
          let audio = null;
          try {
            audio = await decodePodcastAiMp3Chunk(buffer, activeAudioCtx);
            failedChunks = 0;
          } catch {
            // A range can start/end mid-frame. Skip that boundary and keep going.
            failedChunks += 1;
            if (failedChunks >= 6 && !parts.length) throw new Error('decode-failed');
          }
          if (audio && audio.length) await transcribeAudio(audio);
          audio = null;
        }
        if (cancelled()) return;
        offset = end + 1;
        if (!totalBytes && buffer.byteLength < CHUNK_BYTES) break;
      }
      pendingChunks.clear();
    } else {
      // Small non-MP3 file: send to server or decode in one go on device.
      if (!totalBytes) throw new Error('format-unsupported');
      setPodcastAiProgress(0.12);
      setPodcastAiStatus(malay ? 'Memuat turun audio…' : 'Downloading audio…');
      const full = await fetchPodcastAiRange(source, 0, totalBytes - 1);
      if (cancelled()) return;
      if (useServer) {
        setPodcastAiProgress(0.24);
        setPodcastAiStatus(malay ? 'Menghantar audio ke pelayan AI…' : 'Sending audio to the AI server…');
        const rawText = await transcribePodcastAiServerChunk(full, lang);
        appendServerText(rawText);
      } else {
        setPodcastAiProgress(0.22);
        setPodcastAiStatus(malay ? 'Menyahkod audio…' : 'Decoding audio…');
        const audio = await decodePodcastAiAudio(full, activeAudioCtx);
        if (cancelled()) return;
        setPodcastAiProgress(0.3);
        setPodcastAiStatus(malay ? 'Menstranskripsi…' : 'Transcribing…');
        await transcribeAudio(audio);
      }
    }
    const transcript = cleanPodcastAiTranscript(filterPodcastAiSpeech(parts.join('\n\n')));
    if (!transcript) throw new Error('empty-transcript');
    setPodcastAiProgress(0.96);
    setPodcastAiStatus(malay ? 'Menyediakan ringkasan…' : 'Writing summary…');
    const summary = summarizePodcastTranscript(transcript, lang, `${selectedPodcastShow()?.name || ''} ${episode.title || ''}`);
    const result = { transcript, summary, language: lang };
    podcastAiCache.set(cacheKey, result);
    if (cancelled()) return;
    renderPodcastAiResult(result);
    setPodcastAiProgress(1);
    setPodcastAiStatus(malay
      ? `Selesai — transkrip dan ringkasan dijana${useServer ? ' melalui pelayan AI' : ' pada peranti ini'}.`
      : `Done — transcript and summary generated${useServer ? ' via the AI server' : ' on this device'}.`);
  } catch (error) {
    if (cancelled()) return;
    const code = String(error?.message || error);
    if (useServer && code === 'server-failed') {
      startPodcastAiForEpisode(episode, lang, { force: true, modelKey: 'base' });
      return;
    }
    const friendly = code === 'format-too-large'
      ? (malay ? 'Format audio episod ini terlalu besar untuk diproses pada peranti ini.' : 'This episode’s audio format is too large to transcribe on this device.')
      : code === 'format-unsupported'
        ? (malay ? 'Format audio episod ini tidak disokong untuk transkripsi pada peranti ini.' : 'This episode’s audio format is not supported for on-device transcription.')
        : code === 'empty-transcript'
          ? (malay ? 'Tiada pertuturan dapat dikesan dalam audio ini.' : 'No speech could be detected in this episode’s audio.')
          : (malay ? `Maaf, audio ini tidak dapat diproses (${code}).` : `Sorry, this episode could not be processed (${code}).`);
    setPodcastAiStatus(friendly);
  } finally {
    if (activeAudioCtx) { try { await activeAudioCtx.close(); } catch { /* noop */ } }
    if (token === podcastAiRunToken && ui.run) ui.run.disabled = false;
  }
}

function openPodcastAiModal(episode) {
  if (!episode) return;
  const ui = podcastAiModalElements();
  if (!ui.modal) return;
  const savedLang = safeGet('newsreader_podcast_ai_language_v1') === 'malay' ? 'malay' : 'english';
  const savedModel = selectedPodcastAiModelKey();
  if (ui.language) ui.language.value = savedLang;
  if (ui.model) ui.model.value = savedModel;
  podcastAiEpisode = episode;
  resetPodcastAiView(episode);
  openModal(ui.modal);
  startPodcastAiForEpisode(episode, savedLang, { modelKey: savedModel });
}

function currentPodcastAiEpisode() {
  const show = selectedPodcastShow();
  const list = state.podcastEpisodes?.length ? state.podcastEpisodes : (show ? state.podcastEpisodeMap[show.id] || [] : []);
  if (!list.length) return null;
  if (state.player.type === 'podcast') {
    const playing = list.find((episode) => String(episode.id) === String(state.player.id));
    if (playing) return playing;
  }
  return list[0];
}

function renderPodcastsView() {
  if (els.marketPanel) els.marketPanel.hidden = true;
  state.listenMode = 'podcasts';
  hideFeedStates();
  setRefreshSpinning(false);
  els.feedList.hidden = false;
  els.feedSourcesDetails.hidden = true;
  els.editorialActions.hidden = true;

  const show = selectedPodcastShow();
  state.podcastShowId = show.id;
  const episodes = state.podcastEpisodes.slice(0, 40);
  const savedProgress = readPodcastProgress();
  const episodeCard = (episode) => {
    const playing = isEpisodePlaying(episode.id);
    const resume = savedProgress[episode.id];
    const thumb = episode.imageUrl
      ? `<img class="episode-thumb" src="${esc(episode.imageUrl)}" alt="" loading="lazy" decoding="async">`
      : '';
    return `<article class="episode-card${playing ? ' playing' : ''}" data-episode-id="${esc(episode.id)}">
      <div class="episode-thumb-wrap">
        <span class="episode-thumb-fallback" aria-hidden="true">${esc(initialFor(episode.showName || show.name))}</span>
        ${thumb}
      </div>
      <div class="episode-body">
        <h3 class="episode-title">${esc(episode.title)}</h3>
        ${episode.description ? `<p class="episode-desc">${esc(episode.description)}</p>` : ''}
        <div class="episode-meta">
          <span>${esc(show.name)}</span>
          ${podcastDate(episode.pubDate) ? `<span aria-hidden="true">·</span><span>${esc(podcastDate(episode.pubDate))}</span>` : ''}
          ${shortDuration(episode.duration) ? `<span aria-hidden="true">·</span><span>${esc(shortDuration(episode.duration))}</span>` : ''}
          ${resume ? `<span class="episode-resume">Resume at ${esc(clock(resume.position))}</span>` : ''}
        </div>
      </div>
      <div class="episode-actions">
        <button type="button" class="episode-ai" data-podcast-ai="${esc(episode.id)}" aria-label="AI summary and transcript for ${esc(episode.title)}" title="AI summary &amp; transcript">✨</button>
        <button type="button" class="episode-download" data-download-episode="${esc(episode.id)}" data-state="${state.downloads.has(String(episode.id)) ? 'done' : (state.downloadProgress.has(String(episode.id)) ? 'active' : 'idle')}" aria-label="${state.downloads.has(String(episode.id)) ? 'Remove the offline download' : 'Download for offline listening'}">
          ${downloadButtonInner(episode.id)}
        </button>
        <button type="button" class="episode-play" data-play-episode="${esc(episode.id)}" aria-label="${playing ? 'Pause' : 'Play'} ${esc(episode.title)}">
          ${playerIcon(playing)}
        </button>
      </div>
    </article>`;
  };

  let listMarkup = '';
  if (isExternalPodcast(show)) {
    const platform = podcastPlatformLabel(show);
    const openUrl = show.externalUrl || show.embedUrl || show.site || '';
    const isVideoPlatform = show.sourceType === 'youtube' || show.sourceType === 'ytmusic';
    const embedClass = isVideoPlatform ? 'podcast-embed-youtube' : 'podcast-embed-spotify';
    const platformNote = show.sourceType === 'spotify'
      ? 'Spotify’s embedded player shows a limited episode list — use “Open in Spotify” for the full catalogue. A Spotify login may be required.'
      : show.sourceType === 'deezer'
        ? 'Deezer’s embedded player previews the latest episodes — use “Open in Deezer” for the full catalogue.'
        : show.sourceType === 'external'
          ? `This show lives on ${esc(platform)} and cannot be embedded here — “Open” plays it on the original source.`
          : 'Playback stays in this player; YouTube may show ads.';
    const rssPlatform = show.sourceType === 'spotify' || show.sourceType === 'deezer';
    const externalStatus = rssPlatform ? state.externalEpisodeStatus[show.id] : '';
    const recentEpisodes = rssPlatform ? episodes.slice(0, 30) : [];
    const rssRecentMarkup = !rssPlatform
      ? ''
      : recentEpisodes.length
        ? `<div class="podcast-spotify-episodes">
            <h3 class="podcast-spotify-episodes-title">Recent episodes</h3>
            <div class="podcast-list">${recentEpisodes.map(episodeCard).join('')}</div>
            <p class="podcast-external-note">Recent episodes from the show’s RSS feed — playable here and downloadable for offline listening. Full catalogue on ${esc(platform)}.</p>
          </div>`
        : externalStatus === 'loading'
          ? '<p class="podcast-external-note">Finding recent episodes…</p>'
          : externalStatus === 'none'
            ? `<p class="podcast-external-note">Recent episode listings aren’t available for this show here — the ${esc(platform)} player above has the full catalogue.</p>`
            : '';
    const isVideoShow = show.sourceType === 'youtube' || show.sourceType === 'ytmusic';
    const recentVideos = isVideoShow ? (state.youtubeRecentVideos[show.id] || []) : [];
    const youtubeStatus = isVideoShow ? state.youtubeRecentStatus[show.id] : '';
    const youtubeRecentMarkup = !isVideoShow
      ? ''
      : recentVideos.length
        ? `<div class="podcast-recent-videos">
            <h3 class="podcast-recent-title">Recent videos</h3>
            <div class="recent-video-list">${recentVideos.map((video) => {
              const viewsLabel = !video.views
                ? ''
                : /^\d+$/.test(String(video.views)) ? `${Number(video.views).toLocaleString()} views` : String(video.views);
              const meta = [video.published ? podcastDate(video.published) : '', video.publishedText || '', viewsLabel, video.length || ''].filter(Boolean).join(' · ');
              return `<button type="button" class="recent-video-card" data-play-recent-video="${esc(video.videoId)}" data-embed-url="https://www.youtube-nocookie.com/embed/${esc(video.videoId)}?autoplay=1&rel=0&playsinline=1" aria-label="Play ${esc(video.title)}">
                <span class="recent-video-thumb">${video.imageUrl ? `<img src="${esc(video.imageUrl)}" alt="" loading="lazy" decoding="async">` : ''}<span class="recent-video-play" aria-hidden="true">\u25B6</span></span>
                <span class="recent-video-body">
                  <span class="recent-video-title">${esc(video.title)}</span>
                  ${meta ? `<span class="recent-video-meta">${esc(meta)}</span>` : ''}
                  ${video.description ? `<span class="recent-video-desc">${esc(video.description.slice(0, 180))}</span>` : ''}
                </span>
              </button>`;
            }).join('')}</div>
            <p class="podcast-external-note">Latest videos from the channel feed — tap one to play it above. Full catalogue on ${esc(platform)}.</p>
          </div>`
        : youtubeStatus === 'loading'
          ? '<p class="podcast-external-note">Finding recent videos…</p>'
          : youtubeStatus === 'none'
            ? `<p class="podcast-external-note">Recent video listings aren’t available for this show here — the ${esc(platform)} player above has the full catalogue.</p>`
            : '';
    listMarkup = `<div class="podcast-external">
      <div class="podcast-external-bar">
        <span>Listen on ${esc(platform)}</span>
        ${openUrl ? `<a href="${esc(openUrl)}" target="_blank" rel="noopener noreferrer">Open in ${esc(platform)}</a>` : ''}
      </div>
      ${show.embedUrl ? `<iframe class="podcast-embed ${embedClass}" src="${esc(show.embedUrl)}" title="${esc(show.name)} on ${esc(platform)}" loading="lazy" allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture" referrerpolicy="strict-origin-when-cross-origin"></iframe>` : ''}
      <p class="podcast-external-note">This show is hosted on ${esc(platform)}. ${platformNote}</p>
      ${rssRecentMarkup}
      ${youtubeRecentMarkup}
    </div>`;
  } else if (episodes.length) {
    listMarkup = `<div class="podcast-list">${episodes.map(episodeCard).join('')}</div>`;
  } else if (state.podcastLoading) {
    listMarkup = '<div class="listen-empty">Loading podcast episodes…</div>';
  } else if (state.podcastError) {
    listMarkup = `<div class="listen-empty">Episodes could not be loaded right now.<br><button type="button" class="form-btn" data-retry-podcasts style="margin-top:10px;">Try again</button></div>`;
  } else {
    listMarkup = '<div class="listen-empty">No episodes are available yet.</div>';
  }

  const grouped = new Map();
  for (const item of PODCAST_SHOWS) {
    const group = podcastGroupFor(item);
    if (!grouped.has(group)) grouped.set(group, []);
    grouped.get(group).push(item);
  }
  const filter = state.podcastFilter || 'all';
  const query = state.podcastQuery || '';
  const options = podcastOptionsMarkup(query, show.id, filter);
  const groupOptions = `<option value="all"${filter === 'all' ? ' selected' : ''}>All categories</option>${PODCAST_GROUPS.filter((group) => grouped.has(group)).map((group) => (
    `<option value="${esc(group)}"${filter === group ? ' selected' : ''}>${esc(group.replace('Sports · ', ''))}${group === AFTER_DARK_GROUP && afterDarkIsLocked() ? ' 🔒' : ''}</option>`
  )).join('')}`;
  const subtitle = [show.hosts, show.publisher, show.region].filter(Boolean).join(' · ');

  els.feedList.innerHTML = `<div class="listen-view">
    <div class="listen-hero podcast-hero">
      <span class="listen-hero-kicker">Podcast · ${esc(show.category || show.region || 'Global')}</span>
      <h2>${esc(show.name)}</h2>
      <p>${esc(show.description || 'Latest episodes from this podcast.')}</p>
      <div class="podcast-search-box">
        <button type="button" class="podcast-search-btn" data-podcast-search-focus aria-label="Search podcasts">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="11" cy="11" r="7"></circle><path d="m16 16 5 5"></path></svg>
        </button>
        <label class="visually-hidden" for="podcastSearchInput">Search podcasts</label>
        <input id="podcastSearchInput" type="search" class="podcast-search-input" data-podcast-search placeholder="Search by show title, author or episode…" value="${esc(query)}" autocomplete="off">
        <button type="button" class="podcast-search-clear" data-clear-podcast-search aria-label="Clear podcast search"${query ? '' : ' hidden'}>×</button>
      </div>
      <div class="podcast-search-results" data-podcast-search-results${query ? '' : ' hidden'}>
        ${podcastSearchResultsMarkup(query)}
      </div>
      <div class="podcast-selects">
        <div class="podcast-picker">
          <label class="podcast-picker-label" for="podcastGroupSelect">Category</label>
          <select id="podcastGroupSelect" class="podcast-select" data-podcast-group-select aria-label="Filter podcasts by category">
            ${groupOptions}
          </select>
        </div>
        <div class="podcast-picker">
          <label class="podcast-picker-label" for="podcastShowSelect">Choose a podcast</label>
          <select id="podcastShowSelect" class="podcast-select" data-podcast-show-select aria-label="Choose a podcast">
            ${options}
          </select>
        </div>
      </div>
      <label class="podcast-autoplay-toggle">
        <input type="checkbox" data-podcast-autoplay${state.podcastAutoNext ? ' checked' : ''}>
        <span>Autoplay next episode</span>
      </label>
      <div class="podcast-actions-row">
        <button type="button" class="podcast-add-btn" data-add-shows>+ Add shows</button>
        ${!isExternalPodcast(show) && episodes.length ? '<button type="button" class="podcast-add-btn podcast-ai-btn" data-podcast-ai-hero>✨ AI summary &amp; transcript</button>' : ''}
        ${isShowFollowed(show)
          ? `<button type="button" class="podcast-add-btn podcast-remove-btn" data-remove-show="${esc(show.id)}" aria-label="Remove ${esc(show.name)} from My podcasts">Remove from My podcasts</button>`
          : (getPodcastGroup(show) !== 'My podcasts' && !isExternalPodcast(show) ? `<button type="button" class="podcast-add-btn" data-follow-show="${esc(show.id)}">Follow</button>` : '')}
        <button type="button" class="podcast-add-btn podcast-add-link" data-add-podcast>Add by link</button>
        <button type="button" class="podcast-add-btn podcast-lock-btn" data-after-dark-password>${afterDarkUnlocked ? 'Change password' : 'Set password'}</button>
        ${afterDarkUnlocked ? '<button type="button" class="podcast-add-btn podcast-lock-btn" data-after-dark-lock>Lock After Dark</button>' : ''}
      </div>
      <div class="podcast-downloads-meta" id="podcastDownloadsMeta"${state.downloads.size ? '' : ' hidden'}></div>
      <span class="podcast-picker-meta">${esc(subtitle)}</span>
    </div>
    ${yourShowsMarkup()}
    ${suggestedShowsMarkup()}
    <div data-podcast-trending>${trendingShowsMarkup()}</div>
    <div class="listen-section-head">
      <h3 class="listen-section-title">${isExternalPodcast(show) ? 'Listen' : 'Latest episodes'}</h3>
      <span class="listen-section-line" aria-hidden="true"></span>
      ${episodes.length ? `<span class="count-badge">${episodes.length}</span>` : ''}
    </div>
    ${listMarkup}
  </div>`;

  renderPodcastDownloadsMeta();
  ensurePodcastTrending();
  if (episodes.length) {
    const updated = state.podcastUpdatedAt ? formatRelativeTime(state.podcastUpdatedAt) : '';
    els.feedUpdateStatus.hidden = false;
    els.feedUpdateStatus.textContent = `${episodes.length} episodes${updated ? ` · updated ${updated}` : ''}`;
    setStatus(`${show.name} · ${episodes.length} episodes${updated ? ` · updated ${updated}` : ''}`);
  } else {
    els.feedUpdateStatus.hidden = true;
    setStatus(state.podcastLoading ? 'Refreshing podcast episodes…' : '');
  }
}

function sortEpisodes(episodes) {
  return [...episodes].sort((left, right) => {
    const leftTime = left.pubDate ? Date.parse(left.pubDate) : 0;
    const rightTime = right.pubDate ? Date.parse(right.pubDate) : 0;
    return rightTime - leftTime;
  });
}

function applyPodcastGroup(group) {
  if (group === AFTER_DARK_GROUP && afterDarkIsLocked()) {
    requireAfterDarkUnlock(() => applyPodcastGroup(AFTER_DARK_GROUP));
    renderPodcastsView();
    return;
  }
  state.podcastFilter = group;
  safeSet('newsreader_podcast_group', group);
  if (group === 'all') {
    renderPodcastsView();
    return;
  }
  if (podcastGroupFor(selectedPodcastShow()) !== group) {
    const first = visiblePodcastShows().find((item) => podcastGroupFor(item) === group);
    if (first) applyPodcastSelection(first.id);
    else renderPodcastsView();
  } else {
    renderPodcastsView();
  }
}

function applyPodcastSelection(showId, { fetch = true } = {}) {
  const found = PODCAST_SHOWS.find((item) => item.id === showId) || PODCAST_SHOWS[0];
  if (isAfterDarkShow(found) && afterDarkIsLocked()) {
    requireAfterDarkUnlock(() => applyPodcastSelection(found.id, { fetch }));
    renderPodcastsView();
    return;
  }
  const show = found;
  state.podcastShowId = show.id;
  const external = isExternalPodcast(show);
  state.podcastEpisodes = external
    ? ((show.sourceType === 'spotify' || show.sourceType === 'deezer') ? sortEpisodes(state.podcastEpisodeMap[show.id] || []) : [])
    : sortEpisodes(state.podcastEpisodeMap[show.id] || []);
  state.podcastUpdatedAt = state.podcastUpdatedMap[show.id] || '';
  state.podcastLoading = external ? false : !state.podcastEpisodes.length;
  state.podcastError = '';
  safeSet('newsreader_podcast_show', show.id);
  renderPodcastsView();
  const stale = podcastFeedAgeMs(show.id) > PODCAST_CACHE_TTL_MS;
  if (fetch && (show.sourceType === 'spotify' || show.sourceType === 'deezer') && (!state.podcastEpisodes.length || stale)) fetchExternalShowEpisodes(show);
  else if (fetch && (show.sourceType === 'youtube' || show.sourceType === 'ytmusic') && !state.youtubeRecentVideos[show.id]) fetchYouTubeRecentVideos(show);
  else if (fetch && !external && (stale || !state.podcastEpisodes.length)) fetchPodcastShowLive(show);
}

const externalEpisodesInFlight = new Set();
const youtubeRecentInFlight = new Set();

function spotifyIdForShow(show) {
  if (!show) return '';
  if (String(show.id || '').startsWith('custom-spotify-')) return String(show.id).slice('custom-spotify-'.length);
  return String(show.embedUrl || show.externalUrl || show.site || '').match(/spotify\.com\/(?:embed\/)?(?:show|episode)\/([A-Za-z0-9]+)/)?.[1] || '';
}

function looseTitleKey(value) {
  return String(value || '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(/\s+/)
    .filter((word) => word && !['the', 'podcast', 'show', 'podcasts'].includes(word))
    .join('');
}

function rssDurationSeconds(raw) {
  const text = String(raw || '').trim();
  if (!text) return 0;
  if (/^\d+$/.test(text)) return Number(text);
  const parts = text.split(':').map(Number);
  if (parts.some((part) => Number.isNaN(part))) return 0;
  return parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + (parts[1] || 0);
}

function simpleHashCode(text) {
  let hash = 5381;
  const value = String(text || '');
  for (let index = 0; index < value.length; index += 1) {
    hash = ((hash << 5) + hash + value.charCodeAt(index)) >>> 0;
  }
  return hash.toString(36);
}

async function fetchRssEpisodes(feedUrl, canonicalTitle, showId) {
  const text = await fetchTextForImport(feedUrl);
  if (!text) return [];
  const doc = new DOMParser().parseFromString(text, 'text/xml');
  const channelImage = doc.querySelector('channel > image > url')?.textContent?.trim()
    || doc.querySelector('itunes\\:image')?.getAttribute('href')
    || '';
  const channelTitle = xmlText(doc, 'channel > title') || canonicalTitle;
  const episodes = [];
  for (const item of [...doc.querySelectorAll('item')]) {
    const audioUrl = item.querySelector('enclosure')?.getAttribute('url')?.trim() || '';
    if (!audioUrl) continue;
    const guid = xmlText(item, 'guid') || audioUrl;
    const pubRaw = xmlText(item, 'pubDate') || xmlText(item, 'published');
    const when = Date.parse(pubRaw);
    episodes.push({
      id: `rss-${simpleHashCode(`${showId}|${guid}`)}`,
      showId,
      showName: channelTitle,
      title: xmlText(item, 'title') || 'Episode',
      description: String(xmlText(item, 'description') || xmlText(item, 'summary')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(),
      pubDate: Number.isFinite(when) ? new Date(when).toISOString() : '',
      duration: rssDurationSeconds(xmlText(item, 'itunes\\:duration')),
      audioUrl,
      imageUrl: item.querySelector('itunes\\:image')?.getAttribute('href')?.trim() || channelImage || '',
      link: xmlText(item, 'link'),
    });
    if (episodes.length >= 120) break;
  }
  return sortEpisodes(episodes).slice(0, 30);
}

async function fetchExternalShowEpisodes(show) {
  const isSpotify = show?.sourceType === 'spotify';
  if (!isSpotify && show?.sourceType !== 'deezer') return;
  const spotifyId = isSpotify ? spotifyIdForShow(show) : '';
  if (isSpotify && !spotifyId) return;
  const key = show.id;
  if (externalEpisodesInFlight.has(key)) return;
  externalEpisodesInFlight.add(key);
  const hadEpisodes = (state.podcastEpisodeMap[key] || []).length > 0;
  if (!hadEpisodes) state.externalEpisodeStatus[key] = 'loading';
  try {
    const country = /^[A-Za-z]{2}$/.test(state.countryCode || '') ? state.countryCode : 'US';
    let canonicalTitle = String(show.name || '').trim();
    if (isSpotify) {
      const titleUrl = `${REMOTE_DATA_BASE}/spotify-episodes?id=${encodeURIComponent(spotifyId)}&title=${encodeURIComponent(show.name || '')}&country=${country}`;
      const titleResponse = await fetch(titleUrl, { signal: AbortSignal.timeout(30000) });
      if (!titleResponse.ok) throw new Error('spotify-title-failed');
      const titleData = await titleResponse.json();
      canonicalTitle = String(titleData?.title || canonicalTitle).trim();
      if (canonicalTitle && canonicalTitle !== show.name) {
        show.name = canonicalTitle;
        if (isStoredCustomShow(show)) {
          safeSet(CUSTOM_PODCASTS_KEY, JSON.stringify(readCustomPodcasts().map((item) => (
            item.id === show.id ? { ...item, name: canonicalTitle } : item
          ))));
        }
      }
    }
    let episodes = [];
    if (canonicalTitle) {
      const searchResponse = await fetch(
        `https://itunes.apple.com/search?term=${encodeURIComponent(canonicalTitle)}&entity=podcast&limit=12&country=${country}`,
        { signal: AbortSignal.timeout(20000) },
      );
      if (searchResponse.ok) {
        const searchData = await searchResponse.json();
        const wanted = looseTitleKey(canonicalTitle);
        const match = (searchData?.results || []).find((item) => (
          item?.feedUrl && wanted && looseTitleKey(item.collectionName) === wanted
        ));
        if (match?.feedUrl) episodes = await fetchRssEpisodes(match.feedUrl, canonicalTitle, show.id);
      }
    }
    if (episodes.length) {
      state.podcastEpisodeMap[key] = episodes;
      state.podcastUpdatedMap[key] = new Date().toISOString();
      savePodcastCache(key, { episodes, fetchedAt: state.podcastUpdatedMap[key] });
      state.externalEpisodeStatus[key] = 'done';
      if (state.podcastShowId === key) {
        state.podcastEpisodes = episodes;
        state.podcastUpdatedAt = state.podcastUpdatedMap[key];
      }
    } else {
      state.externalEpisodeStatus[key] = 'none';
    }
  } catch {
    state.externalEpisodeStatus[key] = hadEpisodes ? 'done' : 'none';
  } finally {
    externalEpisodesInFlight.delete(key);
    if (state.podcastShowId === key && state.listenMode === 'podcasts') renderPodcastsView();
  }
}

function youTubeFeedTargetForShow(show) {
  const id = String(show?.id || '');
  let match = id.match(/^custom-youtube-(UC[A-Za-z0-9_-]+)$/);
  if (match) return { kind: 'channel', id: match[1] };
  match = id.match(/^custom-youtube-playlist-([A-Za-z0-9_-]+)$/);
  if (match) return { kind: 'playlist', id: match[1] };
  match = id.match(/^custom-ytmusic-([A-Za-z0-9_-]+)$/);
  if (match) return { kind: 'playlist', id: match[1] };
  const list = String(show?.embedUrl || '').match(/[?&]list=([A-Za-z0-9_-]+)/)?.[1] || '';
  if (list.startsWith('UU')) return { kind: 'channel', id: `UC${list.slice(2)}` };
  if (list) return { kind: 'playlist', id: list };
  match = String(show?.externalUrl || show?.site || '').match(/channel\/(UC[A-Za-z0-9_-]+)/);
  if (match) return { kind: 'channel', id: match[1] };
  return null;
}

/* Parse a YouTube playlist page into video entries. The RSS feed only
 * returns the latest 15 items; the playlist page carries the complete
 * series (all 22 episodes of the OCS series, for example). */
function parseYouTubePlaylistPage(html) {
  try {
    const match = String(html || '').match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/);
    if (!match) return [];
    const data = JSON.parse(match[1]);
    const videos = [];
    const seen = new Set();
    const toNumber = (label) => {
      const text = String(label || '').trim().toUpperCase().replace(/,/g, '');
      const value = parseFloat(text);
      if (!Number.isFinite(value)) return '';
      if (text.endsWith('K')) return String(Math.round(value * 1000));
      if (text.endsWith('M')) return String(Math.round(value * 1000000));
      if (text.endsWith('B')) return String(Math.round(value * 1000000000));
      return /^\d+$/.test(text) ? text : '';
    };
    const walk = (node) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) { node.forEach(walk); return; }
      const lockup = node.lockupViewModel;
      if (lockup?.contentId && !seen.has(lockup.contentId)
        && (!lockup.contentType || String(lockup.contentType).includes('VIDEO'))) {
        seen.add(lockup.contentId);
        const meta = lockup.metadata?.lockupMetadataViewModel;
        const title = meta?.title?.content || 'Video';
        const sources = lockup.contentImage?.thumbnailViewModel?.image?.sources || [];
        const thumb = [...sources].sort((a, b) => (b.width || 0) - (a.width || 0))[0]?.url || '';
        const rows = meta?.metadata?.contentMetadataViewModel?.metadataRows || [];
        let views = '';
        let publishedText = '';
        for (const row of rows) {
          const parts = (row.metadataParts || []).map((part) => part.text?.content || '').filter(Boolean);
          if (parts.some((part) => /ago$/i.test(part)) || parts.some((part) => /views?$/i.test(part))) {
            views = toNumber(parts[0]);
            publishedText = parts.slice(1).join(' · ');
          }
        }
        let length = '';
        for (const overlay of lockup.contentImage?.thumbnailViewModel?.overlays || []) {
          for (const badge of overlay.thumbnailBottomOverlayViewModel?.badges || []) {
            const text = badge.thumbnailBadgeViewModel?.text || '';
            if (/^\d+:\d+/.test(text)) length = text;
          }
        }
        videos.push({
          videoId: lockup.contentId,
          title,
          description: '',
          published: '',
          publishedText,
          views,
          length,
          imageUrl: thumb,
          externalUrl: `https://www.youtube.com/watch?v=${lockup.contentId}`,
        });
      }
      for (const value of Object.values(node)) walk(value);
    };
    walk(data);
    return videos;
  } catch { return []; }
}

async function fetchYouTubePlaylistVideos(playlistId) {
  const pageUrl = `https://www.youtube.com/playlist?list=${encodeURIComponent(playlistId)}`;
  try {
    const response = await fetch(
      `${REMOTE_DATA_BASE}/article?url=${encodeURIComponent(pageUrl)}`,
      { signal: AbortSignal.timeout(25000) },
    );
    if (response.ok) {
      const videos = parseYouTubePlaylistPage(await response.text());
      if (videos.length) return videos;
    }
  } catch { /* fall through to the RSS feed below */ }
  return [];
}

async function fetchYouTubeRecentVideos(show) {
  const target = youTubeFeedTargetForShow(show);
  if (!target) return;
  const key = show.id;
  if (youtubeRecentInFlight.has(key)) return;
  youtubeRecentInFlight.add(key);
  if (!state.youtubeRecentVideos[key]) state.youtubeRecentStatus[key] = 'loading';
  try {
    let videos = [];
    if (target.kind === 'playlist') {
      videos = await fetchYouTubePlaylistVideos(target.id);
    }
    if (!videos.length && target.kind === 'channel') {
      try {
        const response = await fetch(
          `${REMOTE_DATA_BASE}/youtube-recent?channelId=${encodeURIComponent(target.id)}&limit=30`,
          { signal: AbortSignal.timeout(30000) },
        );
        if (response.ok) {
          const data = await response.json();
          videos = Array.isArray(data?.videos) ? data.videos : [];
        }
      } catch { /* fall through to the channel RSS feed below */ }
    }
    if (!videos.length) {
      const feedUrl = target.kind === 'channel'
        ? `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(target.id)}`
        : target.id.startsWith('PL')
          ? `https://www.youtube.com/feeds/videos.xml?playlist_id=${encodeURIComponent(target.id)}`
          : '';
      if (!feedUrl) throw new Error('youtube-feed-unsupported');
      const text = await fetchTextForImport(feedUrl);
      if (!text) throw new Error('youtube-feed-empty');
      const doc = new DOMParser().parseFromString(text, 'text/xml');
      for (const entry of [...doc.querySelectorAll('entry')].slice(0, 30)) {
        const href = entry.querySelector('link')?.getAttribute('href') || '';
        const videoId = entry.getElementsByTagName('yt:videoId')[0]?.textContent?.trim()
          || href.match(/[?&]v=([\w-]{6,})/)?.[1]
          || '';
        if (!videoId) continue;
        videos.push({
          videoId,
          title: xmlText(entry, 'title') || 'Video',
          description: String(entry.getElementsByTagName('media:description')[0]?.textContent || '').replace(/\s+/g, ' ').trim(),
          published: xmlText(entry, 'published'),
          publishedText: '',
          views: entry.getElementsByTagName('media:statistics')[0]?.getAttribute('views') || '',
          length: '',
          imageUrl: entry.getElementsByTagName('media:thumbnail')[0]?.getAttribute('url') || '',
          externalUrl: href || `https://www.youtube.com/watch?v=${videoId}`,
        });
      }
    }
    state.youtubeRecentVideos[key] = videos;
    state.youtubeRecentStatus[key] = videos.length ? 'done' : 'none';
  } catch {
    state.youtubeRecentStatus[key] = state.youtubeRecentVideos[key]?.length ? 'done' : 'none';
  } finally {
    youtubeRecentInFlight.delete(key);
    if (state.podcastShowId === key && state.listenMode === 'podcasts') renderPodcastsView();
  }
}

async function fetchPodcastShowLive(show, { force = false } = {}) {
  if (!show || isExternalPodcast(show)) return;
  // A locked After Dark show never has its feed fetched.
  if (isAfterDarkShow(show) && afterDarkIsLocked()) return;
  const request = ++state.podcastRequest;
  if (show.id === state.podcastShowId) {
    state.podcastLoading = true;
    state.podcastError = '';
    renderPodcastsView();
  }
  setRefreshSpinning(true);
  try {
    const result = await fetchPodcastShow(show);
    if (request !== state.podcastRequest && !force) return;
    const episodes = sortEpisodes(result.episodes || []);
    state.podcastEpisodeMap[show.id] = episodes;
    state.podcastUpdatedMap[show.id] = result.fetchedAt || new Date().toISOString();
    savePodcastCache(show.id, {
      episodes,
      fetchedAt: result.fetchedAt,
    });
    if (show.id === state.podcastShowId) {
      state.podcastEpisodes = episodes;
      state.podcastUpdatedAt = state.podcastUpdatedMap[show.id];
      state.podcastLoading = false;
      state.podcastError = '';
      renderPodcastsView();
    }
  } catch (error) {
    if (show.id === state.podcastShowId) {
      state.podcastLoading = false;
      state.podcastError = error?.message || 'Podcast feed unavailable';
      renderPodcastsView();
      if (state.podcastEpisodes.length) showToast('Podcast refresh failed. Showing saved episodes.');
    }
  } finally {
    if (show.id === state.podcastShowId) setRefreshSpinning(false);
  }
}

const PODCAST_CACHE_TTL_MS = 15 * 60 * 1000;

function podcastFeedAgeMs(showId) {
  const timestamp = Date.parse(state.podcastUpdatedMap[showId] || '');
  return Number.isFinite(timestamp) ? Date.now() - timestamp : Infinity;
}

async function loadPodcasts({ force = false } = {}) {
  state.listenMode = 'podcasts';
  await refreshDownloadCache({ render: false });
  state.podcastAutoNext = safeGet('newsreader_podcast_autoplay') !== 'off';
  const savedGroup = safeGet('newsreader_podcast_group');
  const hasMyPodcasts = PODCAST_SHOWS.some((item) => isShowFollowed(item));
  state.podcastFilter = savedGroup && (savedGroup === 'all' || PODCAST_GROUPS.includes(savedGroup)) && (savedGroup !== 'My podcasts' || hasMyPodcasts) ? savedGroup : 'all';
  // A locked After Dark shelf never opens on its own, even from a saved session.
  if (state.podcastFilter === AFTER_DARK_GROUP && afterDarkIsLocked()) state.podcastFilter = 'all';
  const saved = safeGet('newsreader_podcast_show');
  const restored = PODCAST_SHOWS.find((show) => show.id === saved) || PODCAST_SHOWS[0];
  const initialShow = isAfterDarkShow(restored) && afterDarkIsLocked()
    ? visiblePodcastShows()[0] || restored
    : restored;
  state.podcastShowId = initialShow.id;
  state.podcastEpisodeMap = {};
  state.podcastUpdatedMap = {};

  for (const show of PODCAST_SHOWS) {
    if (isAfterDarkShow(show) && afterDarkIsLocked()) continue;
    const cached = readPodcastCache(show.id);
    if (!cached) continue;
    state.podcastEpisodeMap[show.id] = sortEpisodes(cached.episodes || []);
    state.podcastUpdatedMap[show.id] = cached.fetchedAt || '';
  }

  const snapshot = await loadPodcastSnapshot();
  if (state.listenMode !== 'podcasts') return;
  for (const item of snapshot?.shows || []) {
    if (!item?.id || !Array.isArray(item.episodes)) continue;
    const snapshotShow = PODCAST_SHOWS.find((show) => show.id === item.id);
    if (snapshotShow && isAfterDarkShow(snapshotShow) && afterDarkIsLocked()) continue;
    if (!state.podcastEpisodeMap[item.id]?.length) {
      state.podcastEpisodeMap[item.id] = sortEpisodes(item.episodes);
      state.podcastUpdatedMap[item.id] = snapshot.updatedAt || '';
    }
  }

  applyPodcastSelection(initialShow.id, { fetch: false });
  if (!isExternalPodcast(initialShow) && (force || !state.podcastEpisodes.length || podcastFeedAgeMs(initialShow.id) > PODCAST_CACHE_TTL_MS)) {
    fetchPodcastShowLive(selectedPodcastShow(), { force: true });
  }
}

/* ------------------------------------------------------------------ */
/* Audiobooks                                                          */
/* ------------------------------------------------------------------ */

const AUDIOBOOK_PROGRESS_KEY = 'newsreader_audiobook_progress_v1';
const AUDIOBOOK_MARKS_KEY = 'newsreader_audiobook_marks_v1';

function readAudiobookProgress() {
  try {
    const value = JSON.parse(safeGet(AUDIOBOOK_PROGRESS_KEY) || '{}');
    return value && typeof value === 'object' ? value : {};
  } catch { return {}; }
}

function readAudiobookMarks() {
  try {
    const value = JSON.parse(safeGet(AUDIOBOOK_MARKS_KEY) || '[]');
    return Array.isArray(value) ? value : [];
  } catch { return []; }
}

function writeAudiobookMarks(marks) {
  state.audiobookMarks = marks.slice(0, 100);
  safeSet(AUDIOBOOK_MARKS_KEY, JSON.stringify(state.audiobookMarks));
}

function selectedAudiobook() {
  return state.audiobooks.find((book) => book.id === state.audiobookBookId) || state.audiobooks[0] || null;
}

function audiobookChapterLabel(section, index) {
  return section?.title || `Chapter ${index + 1}`;
}

function isAudiobookChapterPlaying(sectionId) {
  return state.player.type === 'audiobook' && state.player.id === sectionId && state.player.playing;
}

async function loadAudiobooksData(force = false) {
  if (state.audiobookLoading) return;
  if (state.audiobooks.length && !force) return;
  state.audiobookLoading = true;
  state.audiobookError = '';
  try {
    const response = await fetch(`./data/audiobooks.json?ts=${Date.now()}`, { cache: 'no-cache' });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const data = await response.json();
    state.audiobooks = Array.isArray(data?.books) ? data.books : [];
    if (!state.audiobooks.length) throw new Error('No audiobooks available.');
    if (!state.audiobooks.some((book) => book.id === state.audiobookBookId)) {
      const saved = safeGet('newsreader_audiobook_book');
      state.audiobookBookId = state.audiobooks.some((book) => book.id === saved) ? saved : state.audiobooks[0].id;
    }
  } catch (error) {
    state.audiobookError = error?.message || 'Audiobooks could not be loaded.';
  } finally {
    state.audiobookLoading = false;
  }
}

function playAudiobookChapter(bookId, index, { position = 0 } = {}) {
  const book = state.audiobooks.find((item) => item.id === bookId);
  if (!book) return null;
  const section = book.sections?.[Number(index)];
  if (!section) return null;
  state.audiobookBookId = book.id;
  safeSet('newsreader_audiobook_book', book.id);
  if (state.player.type === 'audiobook' && state.player.id === section.id) {
    togglePlayback();
    return { book, section, index: Number(index) };
  }
  state.audiobookPlaying = { bookId: book.id, chapterIndex: Number(index), sectionId: section.id };
  startPlayback({
    type: 'audiobook',
    id: section.id,
    title: audiobookChapterLabel(section, Number(index)),
    kicker: `${book.title} · ${book.author}`,
    source: section.url,
    artwork: book.cover || '',
    startAt: Number(position) || 0,
  });
  if (state.listenMode === 'audiobooks') renderAudiobooksView();
  return { book, section, index: Number(index) };
}

function saveAudiobookPosition(force = false) {
  if (state.player.type !== 'audiobook' || !state.audiobookPlaying) return;
  const duration = els.audioPlayer.duration;
  if (!Number.isFinite(duration) || duration <= 0) return;
  const now = Date.now();
  if (!force && now - Number(state.audiobookSavedAt || 0) < 5000) return;
  state.audiobookSavedAt = now;
  const progress = readAudiobookProgress();
  progress[state.audiobookPlaying.bookId] = {
    sectionId: state.audiobookPlaying.sectionId,
    chapterIndex: state.audiobookPlaying.chapterIndex,
    position: els.audioPlayer.currentTime || 0,
    duration,
    updatedAt: now,
  };
  safeSet(AUDIOBOOK_PROGRESS_KEY, JSON.stringify(progress));
}

function addAudiobookMark() {
  if (state.player.type !== 'audiobook' || !state.audiobookPlaying) {
    showToast('Play a chapter first, then bookmark the spot.');
    return;
  }
  const book = state.audiobooks.find((item) => item.id === state.audiobookPlaying.bookId);
  const section = book?.sections?.[state.audiobookPlaying.chapterIndex];
  if (!book || !section) return;
  const position = els.audioPlayer.currentTime || 0;
  const mark = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    bookId: book.id,
    bookTitle: book.title,
    author: book.author,
    sectionId: section.id,
    sectionTitle: audiobookChapterLabel(section, state.audiobookPlaying.chapterIndex),
    chapterIndex: state.audiobookPlaying.chapterIndex,
    position,
    duration: Number.isFinite(els.audioPlayer.duration) ? els.audioPlayer.duration : 0,
    createdAt: Date.now(),
  };
  writeAudiobookMarks([mark, ...readAudiobookMarks()]);
  saveAudiobookPosition(true);
  if (state.listenMode === 'audiobooks') renderAudiobooksView();
  showToast(`Bookmarked ${mark.sectionTitle} at ${clock(position)}`);
}

function resumeAudiobookMark(markId) {
  const mark = readAudiobookMarks().find((item) => item.id === markId);
  if (!mark) return;
  playAudiobookChapter(mark.bookId, mark.chapterIndex, { position: mark.position });
  if (state.listenMode === 'audiobooks') renderAudiobooksView();
}

/* ---- After Dark lock ----
 * The After Dark shelf is private: while it is locked its shows are
 * invisible to every search bar, picker, suggestion list and trending
 * row. The reader unlocks it with their password (default 001200, changeable
 * on the device); the password is stored only as a SHA-256 hash. */
const AFTER_DARK_PASSWORD_KEY = 'newsreader_after_dark_password_v1';
const AFTER_DARK_UNLOCK_KEY = 'newsreader_after_dark_unlock_v1';

let afterDarkHash = '';
let afterDarkUnlocked = false;
let afterDarkPendingAction = null;
let afterDarkHashReady = Promise.resolve();

async function hashPassword(value) {
  const text = String(value || '');
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) return `plain:${text}`;
  try {
    const digest = await subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  } catch {
    return `plain:${text}`;
  }
}

function initAfterDarkLock() {
  afterDarkUnlocked = safeGet(AFTER_DARK_UNLOCK_KEY) === '1';
  const stored = safeGet(AFTER_DARK_PASSWORD_KEY);
  if (stored) {
    afterDarkHash = stored;
    afterDarkHashReady = Promise.resolve();
    return afterDarkHashReady;
  }
  afterDarkHashReady = hashPassword(AFTER_DARK_DEFAULT_PASSWORD).then((hash) => {
    afterDarkHash = hash;
    safeSet(AFTER_DARK_PASSWORD_KEY, hash);
  });
  return afterDarkHashReady;
}

function isAfterDarkShow(show) {
  if (!show) return false;
  return getPodcastGroup(show) === AFTER_DARK_GROUP
    || show.category === AFTER_DARK_GROUP
    || show.group === AFTER_DARK_GROUP;
}

function afterDarkIsLocked() {
  return !afterDarkUnlocked;
}

/* Every list of shows that feeds a picker, a search or a shelf goes
 * through this, so a locked show cannot leak out of any of them. */
function visiblePodcastShows() {
  if (!afterDarkIsLocked()) return PODCAST_SHOWS;
  return PODCAST_SHOWS.filter((show) => !isAfterDarkShow(show));
}

function filterLockedShows(list) {
  if (!afterDarkIsLocked()) return list || [];
  return (list || []).filter((show) => !isAfterDarkShow(show));
}

/* Directory results (Apple/Spotify/Deezer search) are matched against the
 * locked catalogue so the same show cannot be re-added by name while the
 * shelf is closed. */
function isLockedTitle(name) {
  if (!afterDarkIsLocked()) return false;
  const needle = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
  if (!needle) return false;
  return PODCAST_SHOWS.filter(isAfterDarkShow).some((show) => {
    const title = String(show.name || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    return title && (title === needle || needle.includes(title) || title.includes(needle));
  });
}

function afterDarkModalElements() {
  return {
    modal: document.getElementById('afterDarkModal'),
    form: document.getElementById('afterDarkForm'),
    password: document.getElementById('afterDarkPassword'),
    newPassword: document.getElementById('afterDarkNewPassword'),
    status: document.getElementById('afterDarkStatus'),
    intro: document.getElementById('afterDarkIntro'),
    submit: document.getElementById('afterDarkSubmit'),
    cancel: document.getElementById('afterDarkCancel'),
  };
}

function openAfterDarkGate(mode = 'unlock', action = null) {
  const ui = afterDarkModalElements();
  if (!ui.modal) {
    if (action) action();
    return;
  }
  afterDarkPendingAction = action;
  const changing = mode === 'change';
  if (ui.intro) {
    ui.intro.textContent = changing
      ? 'Set a new password for this device. You will need it to open After Dark again.'
      : 'This shelf is locked. Enter the password to open it.';
  }
  if (ui.submit) ui.submit.textContent = changing ? 'Save password' : 'Unlock';
  if (ui.newPassword) ui.newPassword.hidden = !changing;
  if (ui.password) {
    ui.password.value = '';
    ui.password.placeholder = changing ? 'Current password' : 'Password';
  }
  if (ui.newPassword) ui.newPassword.value = '';
  if (ui.status) { ui.status.hidden = true; ui.status.textContent = ''; }
  openModal(ui.modal);
  setTimeout(() => ui.password?.focus({ preventScroll: true }), 60);
}

function closeAfterDarkGate() {
  const ui = afterDarkModalElements();
  afterDarkPendingAction = null;
  if (ui.modal) closeModal(ui.modal);
}

async function submitAfterDarkGate(event) {
  event?.preventDefault?.();
  const ui = afterDarkModalElements();
  const value = ui.password?.value || '';
  const changing = !ui.newPassword?.hidden;
  if (!value) {
    if (ui.status) { ui.status.textContent = 'Enter the password.'; ui.status.hidden = false; }
    return;
  }
  const candidate = await hashPassword(value);
  await afterDarkHashReady;
  if (candidate !== afterDarkHash) {
    if (ui.status) { ui.status.textContent = 'That password is not right.'; ui.status.hidden = false; }
    if (ui.password) { ui.password.value = ''; ui.password.focus({ preventScroll: true }); }
    return;
  }
  if (changing) {
    const next = ui.newPassword?.value || '';
    if (!next || next.length < 4) {
      if (ui.status) { ui.status.textContent = 'Use at least four characters.'; ui.status.hidden = false; }
      return;
    }
    afterDarkHash = await hashPassword(next);
    safeSet(AFTER_DARK_PASSWORD_KEY, afterDarkHash);
    afterDarkUnlocked = true;
    safeSet(AFTER_DARK_UNLOCK_KEY, '1');
    closeAfterDarkGate();
    renderPodcastsView();
    return;
  }
  afterDarkUnlocked = true;
  safeSet(AFTER_DARK_UNLOCK_KEY, '1');
  const action = afterDarkPendingAction;
  closeAfterDarkGate();
  if (action) action();
  else renderPodcastsView();
}

/* Ask for the password before opening the shelf; the action runs once the
 * reader is in. */
function requireAfterDarkUnlock(action = null) {
  if (!afterDarkIsLocked()) {
    if (action) action();
    return;
  }
  openAfterDarkGate('unlock', action);
}

function lockAfterDark() {
  afterDarkUnlocked = false;
  safeSet(AFTER_DARK_UNLOCK_KEY, '0');
  if (state.podcastShowId && isAfterDarkShow(PODCAST_SHOWS.find((show) => show.id === state.podcastShowId))) {
    const fallback = visiblePodcastShows()[0];
    state.podcastShowId = fallback?.id || '';
  }
  renderPodcastsView();
}

async function loadLessonsData(force = false) {
  if (state.lessonsLoading) return;
  state.lessonsLoading = true;
  state.lessonsError = '';
  try {
    // Version gate: version.json carries the lessons sync timestamp, so an
    // unchanged catalogue costs one tiny request and no re-download. New
    // Deepstash releases bump the token (Worker cron + refresh pipeline).
    let token = '';
    if (!force) {
      for (const url of dataSources('version.json', Date.now())) {
        try {
          const response = await fetch(url, { cache: 'no-store' });
          if (!response.ok) continue;
          const data = await response.json();
          if (data?.lessons) { token = data.lessons; break; }
        } catch { /* try the next source */ }
      }
      if (token && state.lessons.length && token === state.lessonsVersion) return;
    }
    // Worker KV catalogue first, bundled static file as fallback — keep
    // whichever is fuller so a warming KV never shrinks the desk, and merge
    // collection tags from both (the static file carries the rich tagging).
    let best = null;
    let bestCollections = [];
    let bestTopics = [];
    let bestPaladinCharacters = [];
    const enrichById = new Map();
    for (const url of dataSources('lessons.json', Date.now())) {
      try {
        const response = await fetch(url, { cache: 'no-cache' });
        if (!response.ok) continue;
        const data = await response.json();
        const arr = Array.isArray(data?.lessons) ? data.lessons : [];
        if (!best || arr.length > best.length) best = arr;
        if (Array.isArray(data?.collections) && data.collections.length > bestCollections.length) {
          bestCollections = data.collections;
        }
        if (Array.isArray(data?.topics) && data.topics.length > bestTopics.length) {
          bestTopics = data.topics;
        }
        if (Array.isArray(data?.paladinCharacters) && data.paladinCharacters.length > bestPaladinCharacters.length) {
          bestPaladinCharacters = data.paladinCharacters;
        }
        for (const item of arr) {
          const rich = {};
          if (Array.isArray(item.collections) && item.collections.length) rich.collections = item.collections;
          if (Array.isArray(item.topics) && item.topics.length) rich.topics = item.topics;
          if (Number(item.reads) > 0) rich.reads = Number(item.reads);
          if (Number(item.saves) > 0) rich.saves = Number(item.saves);
          if (item.cover) rich.cover = item.cover;
          if (item.subtitle) rich.subtitle = item.subtitle;
          if (Object.keys(rich).length) {
            enrichById.set(String(item.id), { ...(enrichById.get(String(item.id)) || {}), ...rich });
          }
        }
      } catch { /* try the next source */ }
    }
    if (!best?.length) throw new Error('No lessons available.');
    best.forEach((item) => {
      const rich = enrichById.get(String(item.id));
      if (rich) Object.assign(item, rich);
    });
    state.lessons = best;
    state.lessonCollections = bestCollections;
    state.lessonTopics = bestTopics;
    state.paladinCharacters = bestPaladinCharacters;
    if (token) state.lessonsVersion = token;
  } catch (error) {
    if (!state.lessons.length) state.lessonsError = error?.message || 'Lessons could not be loaded.';
  } finally {
    state.lessonsLoading = false;
  }
}

/* Deepstash-style lessons: bite-size book summaries. Cards carry metadata
 * only; tapping one opens the lesson in the reader (fetched live from
 * Deepstash), where Listen reads it aloud with our voices. */
/* My Stash: the user's OWN Deepstash data export (Privacy → Right to Data
 * Portability: Deepstash provides a structured copy of your data on
 * request). Importing that file here keeps saved ideas on this device only —
 * the sanctioned way to bring layer-2 content into the app. */
const STASH_KEY = 'newsreader_deepstash_stash_v1';
function readStashItems() {
  try {
    const parsed = JSON.parse(safeGet(STASH_KEY) || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}
function writeStashItems(items) {
  try { safeSet(STASH_KEY, JSON.stringify(items.slice(0, 200))); } catch { /* storage full — best effort */ }
}
function parseStashExport(text) {
  const items = [];
  const seen = new Set();
  const stripTags = (value) => String(value || '')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
    .replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ').trim();
  const push = (title, body, url) => {
    const t = stripTags(title);
    const b = stripTags(body);
    if (!t && !b) return;
    const key = `${t}|${b.slice(0, 80)}`;
    if (seen.has(key)) return;
    seen.add(key);
    items.push({
      title: t || 'Untitled idea',
      body: b.slice(0, 4000),
      url: String(url || '').trim(),
    });
  };
  try {
    const data = JSON.parse(text);
    const walk = (node) => {
      if (Array.isArray(node)) { node.forEach(walk); return; }
      if (!node || typeof node !== 'object') return;
      const title = node.title || node.name || node.book_title || node.headline || '';
      const body = node.text || node.content || node.idea || node.description || node.body || node.note || '';
      if (body) {
        push(title, body, node.url || node.link || node.source_url || '');
        return;
      }
      Object.values(node).forEach(walk);
    };
    walk(data);
  } catch {
    // Plain-text / CSV / saved-HTML fallback: strip markup (keeping line
    // breaks), then split into title + body chunks (blank-line separated).
    const noMarkup = String(text || '')
      .replace(/<script[\s\S]*?<\/script>/gi, ' ')
      .replace(/<style[\s\S]*?<\/style>/gi, ' ')
      .replace(/<[^>]+>/g, '\n')
      .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"')
      .replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>');
    for (const chunk of noMarkup.split(/\n\s*\n/).filter(Boolean).slice(0, 200)) {
      const lines = chunk.split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean);
      if (!lines.length) continue;
      if (lines.length === 1) {
        // Lone short lines are page furniture (e.g. <title>); lone long
        // lines are whole paragraphs from saved pages — keep those.
        if (lines[0].length < 61) continue;
        push(`${lines[0].slice(0, 70)}…`, lines[0], '');
      } else {
        push(lines[0], lines.slice(1).join(' '), '');
      }
    }
  }
  return items.slice(0, 200);
}
async function importStashFile(file) {
  const text = await file.text();
  const incoming = parseStashExport(text);
  if (!incoming.length) return 0;
  const existing = readStashItems();
  const keys = new Set(existing.map((item) => `${item.title}|${String(item.body || '').slice(0, 80)}`));
  const fresh = incoming.filter((item) => !keys.has(`${item.title}|${item.body.slice(0, 80)}`));
  writeStashItems([...fresh, ...existing]);
  return fresh.length;
}

/* Brainstash sister apps (same family as Deepstash). Their catalogues are
 * app-only — no public sitemap — so Lessons surfaces them honestly: watch
 * their official YouTube lessons here, or open the app (your own account). */
const SISTER_APPS = [
  {
    id: 'empirio', name: 'Empirio', icon: '💼',
    tagline: 'Business lessons in 5 minutes a day — finance, strategy & growth.',
    youtubeShowId: 'empirio-youtube',
    youtubeChannelId: 'UC9Xkme7i21E9LrIr3goO0XQ',
    ios: 'https://apps.apple.com/us/app/empirio-learn-business/id6759285666?uo=4',
    android: '',
    site: 'https://empirioapp.com',
  },
  {
    id: 'dilemmo', name: 'Dilemmo', icon: '⚖️',
    tagline: 'Make better decisions — daily dilemmas, Stoic quotes & shortcasts.',
    youtubeShowId: 'dilemmo-youtube',
    youtubeChannelId: 'UC4cGU5msbJpXbW59npHyjfw',
    ios: 'https://apps.apple.com/us/app/dilemmo-make-better-decisions/id6758148536?uo=4',
    android: 'https://play.google.com/store/apps/details?id=app.dilemmo',
    site: 'https://dilemmo.app',
  },
  {
    id: 'paladin', name: 'Paladin', icon: '🏛️',
    tagline: 'Learn history in 5 minutes a day — legendary figures & epic stories.',
    youtubeShowId: 'paladin-youtube',
    youtubeChannelId: 'UCYCyyfNWSMoxbuQg8igEcFw',
    ios: 'https://apps.apple.com/us/app/paladin-learn-history/id6511242367?uo=4',
    android: 'https://play.google.com/store/apps/details?id=com.learnpaladin',
    site: 'https://learnpaladin.com',
  },
  {
    id: 'protocol', name: 'Protocol', icon: '🧬',
    tagline: 'Health & longevity protocols — habits for a longer, healthier life.',
    youtubeShowId: '',
    ios: 'https://apps.apple.com/us/app/protocol-health-longevity/id6748813085?uo=4',
    android: 'https://play.google.com/store/apps/details?id=app.protocolhealth',
    site: '',
  },
];

function sisterVideosMarkup(app) {
  const videos = state.sisterVideos?.[app.id] || [];
  if (!videos.length) return '';
  return `<span class="sister-videos">${videos.slice(0, 3).map((v) => `
    <button type="button" class="sister-video" data-sister-watch="${app.youtubeShowId}" aria-label="Watch ${esc(v.title || app.name)}">
      <img src="${esc(v.imageUrl || '')}" alt="" loading="lazy" decoding="async">
      ${v.length ? `<span class="ds-video-len">${esc(v.length)}</span>` : ''}
      <span class="sister-video-title">${esc(v.title || '')}</span>
    </button>`).join('')}</span>`;
}

async function ensureSisterVideos(app) {
  if (!app.youtubeChannelId || state.sisterVideos?.[app.id]?.length || !REMOTE_DATA_BASE) return;
  try {
    const response = await fetch(
      `${REMOTE_DATA_BASE}/youtube-recent?channelId=${encodeURIComponent(app.youtubeChannelId)}&limit=6`,
      { cache: 'no-cache' },
    );
    if (!response.ok) return;
    const data = await response.json();
    if (!Array.isArray(data?.videos) || !data.videos.length) return;
    state.sisterVideos[app.id] = data.videos;
    const host = document.querySelector(`[data-sister-videos="${app.id}"]`);
    if (host && state.listenMode === 'lessons') host.innerHTML = sisterVideosMarkup(app);
  } catch { /* sister strips are garnish — never disturb the desk */ }
}

function sisterAppsMarkup() {
  const cards = SISTER_APPS.map((app) => `
    <article class="sister-card">
      <span class="sister-icon" aria-hidden="true">${app.icon}</span>
      <span class="lesson-card-main">
        <span class="lesson-title">${esc(app.name)}</span>
        <span class="lesson-author">${esc(app.tagline)}</span>
        ${app.id === 'paladin' && state.paladinCharacters?.length ? `<span class="paladin-chars">${state.paladinCharacters.map((c) => `
          <button type="button" class="paladin-char" data-external-url="https://learnpaladin.com/stories" aria-label="Meet ${esc(c.name)} on Paladin">
            <img src="${esc(c.img)}" alt="" loading="lazy" decoding="async">
            <span>${esc(c.name)}</span>
          </button>`).join('')}</span>` : ''}
        <span class="sister-actions">
          ${app.youtubeShowId ? `<button type="button" class="form-btn" data-sister-watch="${app.youtubeShowId}">▶ Watch lessons</button>` : ''}
          ${app.ios ? `<button type="button" class="form-btn" data-external-url="${esc(app.ios)}">iOS ↗</button>` : ''}
          ${app.android ? `<button type="button" class="form-btn" data-external-url="${esc(app.android)}">Android ↗</button>` : ''}
          ${app.site ? `<button type="button" class="form-btn" data-external-url="${esc(app.site)}">Website ↗</button>` : ''}
        </span>
        <span data-sister-videos="${app.id}">${sisterVideosMarkup(app)}</span>
      </span>
    </article>`).join('');
  return `<details class="sister-dropdown">
    <summary class="sister-dropdown-summary">More from Brainstash — Empirio · Dilemmo · Paladin · Protocol <span class="sister-dropdown-count">${SISTER_APPS.length} apps</span></summary>
    <div class="sister-grid">${cards}</div>
  </details>`;
}

/* Magazine rack: the Magazines desk groups the latest stories by title —
 * one card per publication with its newest headlines, tap to read.
 * (Paywalled titles stay briefs-only per their reading rules.) */
async function renderMagazineRack(topic, { token = state.fetchToken, forceLive = false } = {}) {
  if (els.marketPanel) els.marketPanel.hidden = true;
  state.listenMode = '';
  hideFeedStates();
  setRefreshSpinning(false);
  els.feedList.hidden = false;
  els.feedSourcesDetails.hidden = true;
  els.feedUpdateStatus.hidden = true;
  els.feedList.innerHTML = `<div class="listen-view"><div class="listen-hero podcast-hero">
    <span class="listen-hero-kicker">Magazines</span>
    <h2>MAGAZINES</h2>
    <div class="listen-empty">Loading the magazine rack…</div>
  </div></div>`;

  let articles = [];
  let updatedAt = '';
  if (!forceLive) {
    const snapshot = await getSnapshotForTopic(topic).catch(() => null);
    if (token !== state.fetchToken) return;
    articles = snapshot?.articles || [];
    updatedAt = snapshot?.updatedAt || '';
  }
  if (!articles.length) {
    await refreshTopic(topic, { token, background: false });
    if (token !== state.fetchToken) return;
    articles = state.articles || [];
  }
  state.magazineArticles = articles;
  // Readable titles first: brief-only (paywalled/blocked) publishers stay in
  // the rack but at the back, so a tap always lands on a real article.
  const hostOf = (item) => {
    try { return new URL(item.url || '').hostname.replace(/^www\./, ''); } catch { return ''; }
  };
  const isBrief = (item) => {
    const host = hostOf(item);
    return BRIEF_ONLY_DOMAINS.some((entry) => host === entry || host.endsWith(`.${entry}`));
  };
  articles = [...articles].sort((a, b) => Number(isBrief(a)) - Number(isBrief(b)));
  if (!articles.length) {
    els.feedList.innerHTML = `<div class="listen-view"><div class="listen-hero podcast-hero">
      <span class="listen-hero-kicker">Magazines</span><h2>MAGAZINES</h2>
      <div class="listen-empty">No magazine stories right now.<br><button type="button" class="form-btn" data-mag-refresh style="margin-top:10px;">Try again</button></div>
    </div></div>`;
    return;
  }
  const groups = new Map();
  for (const article of articles) {
    const key = article.source || article.domain || 'Magazines';
    if (!groups.has(key)) groups.set(key, { name: key, domain: article.domain || '', articles: [] });
    groups.get(key).articles.push(article);
  }
  const sorted = [...groups.values()].sort(
    (a, b) => b.articles.length - a.articles.length || a.name.localeCompare(b.name),
  );
  const cards = sorted.map((group) => `
    <section class="mag-card">
      <header class="mag-card-head">
        ${faviconMarkup({ domain: group.domain, source: group.name })}
        <h3>${esc(group.name)}</h3>
        <span class="count-badge">${group.articles.length}</span>
      </header>
      <div class="mag-headlines">
        ${group.articles.slice(0, 5).map((article) => `
        <button type="button" class="mag-headline" data-mag-open="${esc(article.id)}">
          <span class="mag-headline-title">${esc(article.title)}</span>
          <span class="mag-headline-meta">${esc([article.section, formatRelativeTime(article.pubDate)].filter(Boolean).join(' · '))}</span>
        </button>`).join('')}
      </div>
    </section>`).join('');
  els.feedList.innerHTML = `<div class="listen-view">
    <div class="listen-hero podcast-hero">
      <span class="listen-hero-kicker">Magazines · Latest issues</span>
      <h2>MAGAZINES</h2>
      <p>The rack — latest stories grouped by title. Tap any headline to read it${updatedAt ? ` · updated ${formatRelativeTime(updatedAt)}` : ''}.</p>
      <div class="podcast-actions-row"><button type="button" class="form-btn" data-mag-refresh>↻ Refresh rack</button></div>
    </div>
    <div class="mag-grid">${cards}</div>
  </div>`;
  setStatus(`Magazines · ${sorted.length} titles · ${articles.length} stories`);
}

function renderLessonsView() {
  if (els.marketPanel) els.marketPanel.hidden = true;
  state.listenMode = 'lessons';
  hideFeedStates();
  setRefreshSpinning(false);
  els.feedList.hidden = false;
  els.feedSourcesDetails.hidden = true;
  els.feedUpdateStatus.hidden = true;

  if (!state.lessons.length && !state.lessonsError) {
    els.feedList.innerHTML = `<div class="listen-view"><div class="listen-hero podcast-hero">
      <span class="listen-hero-kicker">Lessons</span>
      <h2>LESSONS</h2>
      <p>Bite-size book lessons in minutes — read here, or press Listen in the reader to hear them.</p>
      <div class="listen-empty">Loading lessons…</div>
    </div></div>`;
    loadLessonsData().then(() => { if (state.listenMode === 'lessons') renderLessonsView(); });
    return;
  }
  if (state.lessonsError) {
    els.feedList.innerHTML = `<div class="listen-view"><div class="listen-hero podcast-hero">
      <span class="listen-hero-kicker">Lessons</span>
      <h2>LESSONS</h2>
      <div class="listen-empty">${esc(state.lessonsError)}<br><button type="button" class="form-btn" data-retry-lessons style="margin-top:10px;">Try again</button></div>
    </div></div>`;
    return;
  }

  const collectionNameById = new Map((state.lessonCollections || []).map((c) => [String(c.id), c.name]));
  const formatCount = (n) => (n >= 1_000_000
    ? `${(n / 1_000_000).toFixed(1).replace(/\.0$/, '')}M`
    : (n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, '')}k` : String(n)));
  const sortedEntries = state.lessons.map((lesson, index) => ({ lesson, index }));
  if (state.lessonSort === 'reads') sortedEntries.sort((a, b) => (b.lesson.reads || 0) - (a.lesson.reads || 0));
  else if (state.lessonSort === 'saves') sortedEntries.sort((a, b) => (b.lesson.saves || 0) - (a.lesson.saves || 0));
  else if (state.lessonSort === 'title') sortedEntries.sort((a, b) => a.lesson.title.localeCompare(b.lesson.title));
  else sortedEntries.sort((a, b) => String(b.lesson.publishedAt || '').localeCompare(String(a.lesson.publishedAt || ''))
    || a.lesson.title.localeCompare(b.lesson.title));
  const cards = sortedEntries.map(({ lesson, index }) => {
    const collIds = Array.isArray(lesson.collections) ? lesson.collections.map(String) : [];
    const firstCollName = collIds.length ? collectionNameById.get(collIds[0]) : '';
    const topicSlugs = Array.isArray(lesson.topics) ? lesson.topics : [];
    return `
    <button type="button" class="lesson-card" data-lesson-open="${index}" data-lesson-title="${esc(foldSearchText(lesson.title))}" data-lesson-author="${esc(foldSearchText(lesson.author || ''))}" data-lesson-collections="${esc(collIds.join(','))}" data-lesson-topics="${esc(topicSlugs.join(','))}">
      ${lesson.cover ? `<img class="lesson-cover" src="${esc(lesson.cover)}" alt="" loading="lazy" decoding="async">` : ''}
      <span class="lesson-card-main">
        <span class="lesson-badge">🐺 Deepstash</span>
        <span class="lesson-title">${esc(lesson.title)}</span>
        ${lesson.author ? `<span class="lesson-author">by ${esc(lesson.author)}${lesson.publishedAt ? ` · ${String(lesson.publishedAt).slice(0, 4)}` : ''}</span>` : (lesson.publishedAt ? `<span class="lesson-author">${String(lesson.publishedAt).slice(0, 4)}</span>` : '')}
        ${firstCollName ? `<span class="lesson-author">📂 ${esc(firstCollName)}</span>` : ''}
        ${lesson.reads ? `<span class="lesson-author">👁 ${formatCount(lesson.reads)} reads</span>` : ''}
        ${lesson.ideaCount ? `<span class="lesson-author">💡 ${lesson.ideaCount} ideas${lesson.audioMin ? ` · ~${lesson.audioMin} min 🎧` : ''}</span>` : ''}
        <span class="lesson-cta">Read · Listen →</span>
      </span>
    </button>`;
  }).join('');
  const stashItems = readStashItems();
  const stashMarkup = stashItems.length ? `<div class="listen-section-head">
      <h3 class="listen-section-title">📥 My Stash</h3>
      <span class="listen-section-line" aria-hidden="true"></span>
      <span class="count-badge">${stashItems.length} saved</span>
      <button type="button" class="form-btn" data-clear-stash>Clear</button>
    </div>
    <div class="lesson-grid">${stashItems.map((item, i) => `
      <button type="button" class="lesson-card" data-open-stash="${i}">
        <span class="lesson-card-main">
          <span class="lesson-badge">📥 My Deepstash data</span>
          <span class="lesson-title">${esc(item.title)}</span>
          ${item.body ? `<span class="lesson-author">${esc(item.body.slice(0, 110))}…</span>` : ''}
          <span class="lesson-cta">Read mine →</span>
        </span>
      </button>`).join('')}</div>` : '';
  const topicChips = (state.lessonTopics || [])
    .filter((t) => t.slug !== 'books')
    .slice(0, 10)
    .map((t) => `<button type="button" class="lesson-chip${state.lessonTopic === t.slug ? ' active' : ''}" data-lesson-topic="${esc(t.slug)}" aria-pressed="${state.lessonTopic === t.slug}">${esc(t.name)} · ${t.count}</button>`)
    .join('');
  const collectionOptions = (state.lessonCollections || []).map((c) => (
    `<option value="${esc(String(c.id))}"${state.lessonCollection === String(c.id) ? ' selected' : ''}>${esc(c.name)} (${c.count})</option>`
  )).join('');

  els.feedList.innerHTML = `<div class="listen-view">
    <div class="listen-hero podcast-hero">
      <span class="listen-hero-kicker">Lessons · Book ideas in minutes</span>
      <h2>LESSONS</h2>
      <p>Bite-size book summaries from Deepstash. Tap a lesson to read it here — or press Listen in the reader and hear it read aloud.</p>
      <div class="podcast-search-box">
        <label class="visually-hidden" for="lessonSearchInput">Search lessons</label>
        <input id="lessonSearchInput" type="search" class="podcast-search-input" data-lesson-search placeholder="Search lessons by title or author…" value="${esc(state.lessonQuery || '')}" autocomplete="off">
        <button type="button" class="podcast-search-clear" data-clear-lesson-search aria-label="Clear lesson search"${state.lessonQuery ? '' : ' hidden'}>×</button>
      </div>
      <p class="radio-search-status" data-lesson-status hidden></p>
      ${collectionOptions ? `<div class="podcast-picker" style="margin-top:12px;max-width:360px">
        <label class="podcast-picker-label" for="lessonCollectionSelect">Collection</label>
        <select id="lessonCollectionSelect" class="podcast-select" data-lesson-collection aria-label="Filter lessons by collection">
          <option value="">All collections</option>
          ${collectionOptions}
        </select>
      </div>` : ''}
      ${topicChips ? `<div class="lesson-chips" role="group" aria-label="Filter by topic">
        <button type="button" class="lesson-chip${!state.lessonTopic ? ' active' : ''}" data-lesson-topic="" aria-pressed="${!state.lessonTopic}">All topics</button>
        ${topicChips}
      </div>` : ''}
      <div class="podcast-picker" style="margin-top:10px;max-width:220px">
        <label class="podcast-picker-label" for="lessonSortSelect">Sort</label>
        <select id="lessonSortSelect" class="podcast-select" data-lesson-sort aria-label="Sort lessons">
          <option value="newest"${state.lessonSort === 'newest' ? ' selected' : ''}>Newest first</option>
          <option value="title"${state.lessonSort === 'title' ? ' selected' : ''}>Title A–Z</option>
          <option value="reads"${state.lessonSort === 'reads' ? ' selected' : ''}>Most read</option>
          <option value="saves"${state.lessonSort === 'saves' ? ' selected' : ''}>Most saved</option>
        </select>
      </div>
      <div class="lesson-import-row">
        <button type="button" class="form-btn" data-import-stash>📥 Import my Deepstash data</button>
        <button type="button" class="form-btn" data-external-url="https://deepstash.com">Sign in to Deepstash ↗</button>
        <input type="file" data-stash-file accept=".json,.csv,.txt,.html,.htm,application/json,text/plain,text/csv,text/html" hidden>
        <span class="lesson-import-hint">Members-only full text lives in your own Deepstash account — free accounts can read everything; Pro adds audio for all ideas + offline in their app. Get it: <a href="https://apps.apple.com/us/app/deepstash-smarter-every-day/id1445023295?uo=4" data-external="1">iOS</a> · <a href="https://play.google.com/store/apps/details?id=com.deepstash" data-external="1">Android</a>. To bring your saved ideas here, request your data copy (Privacy → Right to Data Portability), then import the file — it stays on this device. You can also save any lesson page from your browser (Save Page As) and import that file. <a href="https://deepstash.com/privacy-policy" data-external="1">Privacy policy</a></span>
      </div>
    </div>
    ${stashMarkup}
    <div class="lesson-grid">${cards}</div>
    <p class="listen-empty" data-lesson-empty hidden>No lessons match your search.</p>
    ${sisterAppsMarkup()}
  </div>`;
  setStatus(`Lessons · ${state.lessons.length} bite-size book summaries from Deepstash`);
  applyLessonFilter();
  // Revalidate against the synced catalogue in the background: new Deepstash
  // releases show up the next time this desk is opened.
  const renderedCount = state.lessons.length;
  loadLessonsData().then(() => {
    if (state.listenMode === 'lessons' && state.lessons.length !== renderedCount) renderLessonsView();
  });
  SISTER_APPS.forEach((app) => ensureSisterVideos(app));
}

function applyLessonFilter() {
  const query = foldSearchText(state.lessonQuery || '').trim();
  const collection = String(state.lessonCollection || '');
  const topic = String(state.lessonTopic || '');
  const cards = [...document.querySelectorAll('.lesson-card[data-lesson-open]')];
  const status = document.querySelector('[data-lesson-status]');
  const empty = document.querySelector('[data-lesson-empty]');
  const clearBtn = document.querySelector('[data-clear-lesson-search]');
  if (!query && !collection && !topic) {
    cards.forEach((card) => { card.hidden = false; });
    if (status) status.hidden = true;
    if (empty) empty.hidden = true;
    if (clearBtn) clearBtn.hidden = true;
    return;
  }
  const tokens = searchTokens(query);
  let visible = 0;
  cards.forEach((card) => {
    const hay = `${card.dataset.lessonTitle || ''} ${card.dataset.lessonAuthor || ''}`;
    const textMatch = tokens.every((token) => hay.includes(token));
    const collMatch = !collection
      || (card.dataset.lessonCollections || '').split(',').filter(Boolean).includes(collection);
    const topicMatch = !topic
      || (card.dataset.lessonTopics || '').split(',').filter(Boolean).includes(topic);
    const match = textMatch && collMatch && topicMatch;
    card.hidden = !match;
    if (match) visible += 1;
  });
  if (status) {
    const collName = (state.lessonCollections || []).find((c) => String(c.id) === collection)?.name || '';
    const topicName = (state.lessonTopics || []).find((t) => t.slug === topic)?.name || '';
    const what = [query ? `“${state.lessonQuery}”` : '', collName, topicName].filter(Boolean).join(' · ');
    status.textContent = `${visible} lesson${visible === 1 ? '' : 's'} match ${what}`;
    status.hidden = false;
  }
  if (empty) empty.hidden = visible > 0;
  if (clearBtn) clearBtn.hidden = !query;
}

function renderAudiobooksView() {
  if (els.marketPanel) els.marketPanel.hidden = true;
  state.listenMode = 'audiobooks';
  hideFeedStates();
  setRefreshSpinning(false);
  els.feedList.hidden = false;
  els.feedSourcesDetails.hidden = true;
  els.editorialActions.hidden = true;

  if (state.audiobookLoading || (!state.audiobooks.length && !state.audiobookError)) {
    els.feedList.innerHTML = `<div class="listen-view"><div class="listen-hero podcast-hero">
      <span class="listen-hero-kicker">Audiobooks</span>
      <h2>AUDIOBOOKS</h2>
      <p>Free public-domain audiobooks, read by volunteers and streamed online.</p>
      <div class="listen-empty">Loading audiobooks…</div>
    </div></div>`;
    if (!state.audiobookLoading) loadAudiobooksData().then(() => { if (state.listenMode === 'audiobooks') renderAudiobooksView(); });
    return;
  }

  if (state.audiobookError) {
    els.feedList.innerHTML = `<div class="listen-view"><div class="listen-hero podcast-hero">
      <span class="listen-hero-kicker">Audiobooks</span>
      <h2>AUDIOBOOKS</h2>
      <div class="listen-empty">${esc(state.audiobookError)}<br><button type="button" class="form-btn" data-retry-audiobooks style="margin-top:10px;">Try again</button></div>
    </div></div>`;
    return;
  }

  const book = selectedAudiobook();
  if (!book) return;
  state.audiobookBookId = book.id;
  const progress = readAudiobookProgress()[book.id];
  const progressSection = progress ? book.sections[progress.chapterIndex] : null;
  state.audiobookMarks = readAudiobookMarks();
  const marks = state.audiobookMarks;
  const options = state.audiobooks.map((item) => (
    `<option value="${esc(item.id)}"${item.id === book.id ? ' selected' : ''}>${esc(item.title)} — ${esc(item.author)}</option>`
  )).join('');
  const chapters = book.sections.map((section, index) => {
    const playing = isAudiobookChapterPlaying(section.id);
    return `<article class="episode-card audiobook-chapter${playing ? ' playing' : ''}" data-audiobook-chapter="${esc(book.id)}|${index}">
      <div class="episode-thumb-wrap">
        <span class="episode-thumb-fallback" aria-hidden="true">${esc(initialFor(book.title))}</span>
        ${book.cover ? `<img class="episode-thumb" src="${esc(book.cover)}" alt="" loading="lazy" decoding="async">` : ''}
      </div>
      <div class="episode-body">
        <h3 class="episode-title">${index + 1}. ${esc(audiobookChapterLabel(section, index))}</h3>
        <div class="episode-meta">
          <span>${esc(book.author)}</span>
          ${shortDuration(section.duration) ? `<span aria-hidden="true">·</span><span>${esc(shortDuration(section.duration))}</span>` : ''}
        </div>
      </div>
      <button type="button" class="episode-play" data-audiobook-play="${esc(book.id)}|${index}" aria-label="${playing ? 'Pause' : 'Play'} ${esc(audiobookChapterLabel(section, index))}">
        ${playerIcon(playing)}
      </button>
    </article>`;
  }).join('');

  const marksMarkup = marks.length ? `<div class="audiobook-marks">${marks.map((mark) => `
    <div class="audiobook-mark">
      <div class="audiobook-mark-body">
        <span class="audiobook-mark-title">${esc(mark.sectionTitle)}</span>
        <span class="audiobook-mark-meta">${esc(mark.bookTitle)} · ${clock(mark.position)}${mark.duration ? ` / ${clock(mark.duration)}` : ''}</span>
      </div>
      <button type="button" class="form-btn" data-audiobook-resume="${esc(mark.id)}">Resume</button>
      <button type="button" class="library-delete-btn" data-audiobook-delete-mark="${esc(mark.id)}" aria-label="Delete bookmark">Delete</button>
    </div>`).join('')}</div>` : '<p class="listen-empty">No bookmarks yet. Play a chapter and press Bookmark this spot.</p>';

  const bookmarkDisabled = state.player.type !== 'audiobook';

  els.feedList.innerHTML = `<div class="listen-view">
    <div class="listen-hero podcast-hero">
      <span class="listen-hero-kicker">Audiobooks · Free public-domain recordings</span>
      <h2>AUDIOBOOKS</h2>
      <p>Stream complete audiobooks from LibriVox. Your chapter and position are saved automatically, and you can bookmark any moment.</p>
      <div class="podcast-picker">
        <label class="podcast-picker-label" for="audiobookSelect">Choose an audiobook</label>
        <select id="audiobookSelect" class="podcast-select" data-audiobook-select aria-label="Choose an audiobook">
          ${options}
        </select>
      </div>
      <div class="audiobook-feature">
        <div class="audiobook-cover">${book.cover ? `<img src="${esc(book.cover)}" alt="" loading="lazy" decoding="async">` : `<span>${esc(initialFor(book.title))}</span>`}</div>
        <div class="audiobook-feature-body">
          <h3>${esc(book.title)}</h3>
          <p class="audiobook-author">${esc(book.author)}${book.totalTime ? ` · ${esc(book.totalTime)}` : ''} · ${book.sections.length} chapters</p>
          <p class="audiobook-description">${esc(book.description || '')}</p>
          <div class="audiobook-actions">
            ${progressSection ? `<button type="button" class="form-btn form-btn-primary" data-audiobook-continue="${esc(book.id)}">Continue ${esc(audiobookChapterLabel(progressSection, progress.chapterIndex))} · ${clock(progress.position)}</button>` : ''}
            <button type="button" class="form-btn" data-audiobook-mark="1"${bookmarkDisabled ? ' disabled title="Play a chapter first"' : ''}>Bookmark this spot</button>
          </div>
        </div>
      </div>
    </div>
    <div class="listen-section-head">
      <h3 class="listen-section-title">Saved spots</h3>
      <span class="listen-section-line" aria-hidden="true"></span>
      ${marks.length ? `<span class="count-badge">${marks.length}</span>` : ''}
    </div>
    ${marksMarkup}
    <div class="listen-section-head">
      <h3 class="listen-section-title">Chapters</h3>
      <span class="listen-section-line" aria-hidden="true"></span>
      <span class="count-badge">${book.sections.length}</span>
    </div>
    <div class="podcast-list">${chapters}</div>
  </div>`;
  setStatus(`${book.title} · ${book.sections.length} chapters`);
}

/* ------------------------------------------------------------------ */
/* Audio player                                                        */
/* ------------------------------------------------------------------ */

function clock(seconds) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  const hours = Math.floor(value / 3600);
  const minutes = Math.floor((value % 3600) / 60);
  const rest = value % 60;
  if (hours) return `${hours}:${String(minutes).padStart(2, '0')}:${String(rest).padStart(2, '0')}`;
  return `${minutes}:${String(rest).padStart(2, '0')}`;
}

function updatePlayingCards() {
  $$('[data-station-id]', els.feedList).forEach((card) => {
    const playing = isRadioPlaying(card.dataset.stationId);
    card.classList.toggle('playing', playing);
    const button = card.querySelector('[data-play-station]');
    if (button) {
      button.innerHTML = playerIcon(playing);
      const station = RADIO_STATIONS.find((item) => item.id === card.dataset.stationId);
      button.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} ${station?.name || 'station'}`);
    }
    const liveBadge = card.querySelector('.station-live');
    const equalizer = card.querySelector('.equalizer');
    if (playing && liveBadge) {
      liveBadge.outerHTML = '<span class="equalizer" aria-hidden="true"><span></span><span></span><span></span><span></span></span>';
    } else if (!playing && equalizer) {
      equalizer.outerHTML = '<span class="station-live">Live</span>';
    }
  });

  $$('[data-episode-id]', els.feedList).forEach((card) => {
    const playing = isEpisodePlaying(card.dataset.episodeId);
    card.classList.toggle('playing', playing);
    const button = card.querySelector('[data-play-episode]');
    if (button) {
      button.innerHTML = playerIcon(playing);
        const episode = state.podcastEpisodes.find((item) => item.id === card.dataset.episodeId);
      button.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} ${episode?.title || 'episode'}`);
    }
  });

  $$('[data-audiobook-chapter]', els.feedList).forEach((card) => {
    const [bookId, indexRaw] = String(card.dataset.audiobookChapter || '').split('|');
    const book = state.audiobooks.find((item) => item.id === bookId);
    const section = book?.sections?.[Number(indexRaw)];
    if (!section) return;
    const playing = isAudiobookChapterPlaying(section.id);
    card.classList.toggle('playing', playing);
    const button = card.querySelector('[data-audiobook-play]');
    if (button) {
      button.innerHTML = playerIcon(playing);
      button.setAttribute('aria-label', `${playing ? 'Pause' : 'Play'} ${audiobookChapterLabel(section, Number(indexRaw))}`);
    }
  });
}

function updateDockControls() {
  const playing = state.player.playing;
  els.dockPlayBtn.innerHTML = playerIcon(playing);
  els.dockPlayBtn.setAttribute('aria-label', playing ? 'Pause' : 'Play');
  updatePlayingCards();
  updateDriveOverlay();
}

function showDock() {
  els.audioDock.hidden = false;
  document.body.classList.add('has-audio-dock');
  els.dockKicker.textContent = state.player.kicker;
  els.dockTitle.textContent = state.player.title;
  const radio = state.player.type === 'radio';
  els.dockLive.hidden = !radio;
  els.dockProgress.hidden = radio;
  els.dockBackBtn.hidden = radio;
  els.dockForwardBtn.hidden = radio;
  els.dockRate.hidden = radio;
  if (els.dockRateBtn) els.dockRateBtn.hidden = radio;
  els.dockPrevBtn.hidden = false;
  els.dockNextBtn.hidden = false;
  const audiobook = state.player.type === 'audiobook';
  els.dockPrevBtn.setAttribute('aria-label', radio ? 'Previous station' : audiobook ? 'Previous chapter' : 'Previous episode');
  els.dockNextBtn.setAttribute('aria-label', radio ? 'Next station' : audiobook ? 'Next chapter' : 'Next episode');
  if (els.dockBookmarkBtn) els.dockBookmarkBtn.hidden = !audiobook;
  updateDockControls();
}

function closeAudioDock() {
  podcastWantPlaying = false;
  clearPodcastStallTimer();
  setPodcastReconnecting(null);
  podcastResumeAttempts = 0;
  clearRadioStallTimer();
  clearSleepTimer(true);
  stopRadioTrackPoll();
  clearRadioTrack();
  if (state.player.type === 'podcast') savePodcastPosition(true);
  suppressAudioError = true;
  destroyHlsPlayer();
  els.audioPlayer.pause();
  els.audioPlayer.removeAttribute('src');
  els.audioPlayer.load();
  suppressAudioError = false;
  state.player = { type: '', id: '', playing: false, title: '', kicker: '' };
  els.audioDock.hidden = true;
  document.body.classList.remove('has-audio-dock');
  updatePlayingCards();
  updateMediaSessionPlayback('none');
  closeDriveMode();
  releaseWakeLock();
}

/* ---- Drive mode: glanceable full-screen controls, wake lock, voice ---- */
const LAST_STATION_KEY = 'newsreader_last_station_v1';
let screenWakeLock = null;

async function acquireWakeLock() {
  try {
    if (!('wakeLock' in navigator)) return;
    screenWakeLock = await navigator.wakeLock.request('screen');
    screenWakeLock.addEventListener('release', () => { screenWakeLock = null; });
  } catch { /* wake lock unsupported or denied */ }
}

function releaseWakeLock() {
  try { screenWakeLock?.release(); } catch { /* already released */ }
  screenWakeLock = null;
}

// Wake lock is a Drive-mode-only tool (screen stays on while the overlay is
// up). Ordinary pocket listening must NOT hold the screen on: on lock the
// playback continues via the media session with the screen dark.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && state.player.playing && !els.driveOverlay.hidden) acquireWakeLock();
});

/* ---- HLS sources (BBC streams) ----
 * Safari plays .m3u8 natively in <audio>; other browsers get the vendored
 * hls.js (js/vendor/hls.min.js) driving Media Source Extensions. Returns
 * true when hls.js owns the element (callers then skip audio.load()). */
let hlsPlayer = null;
function isHlsSource(src) { return /\.m3u8(?:\?|$)/i.test(String(src || '')); }
/* Hosts whose HLS CDNs send no usable CORS headers (qtfm.cn family) must go
 * through the Worker HLS proxy in Chrome; Safari/native HLS needs neither. */
const HLS_PROXY_HOSTS = ['qtfm.cn', 'qingting.fm', 'cnr.cn'];
function hlsPlayableSource(src) {
  if (!isHlsSource(src) || !REMOTE_DATA_BASE) return src;
  try {
    const host = new URL(src).hostname.toLowerCase();
    if (HLS_PROXY_HOSTS.some((suffix) => host.endsWith(suffix))) {
      return `${REMOTE_DATA_BASE}/hls?url=${encodeURIComponent(src)}`;
    }
  } catch { /* fall through to the direct URL */ }
  return src;
}
function destroyHlsPlayer() {
  if (!hlsPlayer) return;
  try { hlsPlayer.destroy(); } catch { /* already gone */ }
  hlsPlayer = null;
}
function setAudioSource(src) {
  destroyHlsPlayer();
  const audio = els.audioPlayer;
  const HlsCtor = globalThis.Hls;
  // MSE-first (hls.js) whenever available: some Chromium builds answer
  // "maybe" for HLS without actually playing it natively, which would bypass
  // the proxy/error handling below. Only a confident native "probably"
  // (real Safari) takes the direct <audio> path.
  if (isHlsSource(src) && HlsCtor?.isSupported?.() && audio.canPlayType('application/vnd.apple.mpegurl') !== 'probably') {
    const effectiveSrc = hlsPlayableSource(src);
    let proxyRetried = false;
    hlsPlayer = new HlsCtor({ enableWorker: true, backBufferLength: 90 });
    hlsPlayer.on(HlsCtor.Events.ERROR, (_event, data) => {
      if (!data?.fatal || !hlsPlayer) return;
      if (data.type === HlsCtor.ErrorTypes.NETWORK_ERROR) {
        // First fatal network failure on a direct URL is often CORS — retry
        // once through the Worker HLS proxy before generic reloads.
        if (!proxyRetried && effectiveSrc === src && REMOTE_DATA_BASE && isHlsSource(src)) {
          proxyRetried = true;
          try { hlsPlayer.loadSource(`${REMOTE_DATA_BASE}/hls?url=${encodeURIComponent(src)}`); } catch { /* generic retry below */ }
          return;
        }
        try { hlsPlayer.startLoad(); } catch { /* retrying via playlist */ }
      } else if (data.type === HlsCtor.ErrorTypes.MEDIA_ERROR) {
        try { hlsPlayer.recoverMediaError(); } catch { /* next segment usually heals */ }
      }
    });
    hlsPlayer.loadSource(effectiveSrc);
    hlsPlayer.attachMedia(audio);
    return true;
  }
  audio.src = src;
  return false;
}

function saveLastStation(station) {
  try { safeSet(LAST_STATION_KEY, JSON.stringify({ ...station, at: Date.now() })); } catch { /* optional */ }
}

function readSavedStation() {
  try { return JSON.parse(safeGet(LAST_STATION_KEY) || 'null'); } catch { return null; }
}

/* Last-played wins: whichever of podcast/radio was played most recently is
 * what the dock restores on open. Podcast progress carries updatedAt;
 * the saved station now carries `at` (legacy saves without it lose ties). */
function lastPlaybackChoice() {
  const latest = latestPodcastProgress();
  const podcastAt = latest ? Number(latest[1]?.updatedAt) || 0 : 0;
  const saved = readSavedStation();
  const stationAt = saved?.stream && saved?.id ? Number(saved.at) || 0 : 0;
  if (stationAt > podcastAt) return 'radio';
  if (podcastAt > 0) return 'podcast';
  return stationAt > 0 || saved?.stream ? 'radio' : null;
}

function restoreLastStation() {
  if (state.player.type) return; // the other restore already claimed playback
  let saved = null;
  try { saved = JSON.parse(safeGet(LAST_STATION_KEY) || 'null'); } catch { /* corrupt */ }
  if (!saved?.stream || !saved?.id) return;
  const station = RADIO_STATIONS.find((item) => item.id === saved.id) || saved;
  const artwork = stationLogoUrl(station) || './icon-192.png';
  state.player = {
    type: 'radio',
    id: saved.id,
    showId: '',
    title: saved.name || station.name || 'Radio',
    kicker: `Live radio · ${saved.region || station.region || 'Radio'}`,
    playing: false,
    artwork,
    stream: saved.stream,
  };
  setAudioSource(saved.stream);
  showDock();
  updateDockControls();
  updatePlaybackMediaSession({ type: 'radio', title: state.player.title, kicker: state.player.kicker, artwork });
  updateMediaSessionPlayback('paused');
  showToast(`Last station: ${state.player.title}. Press Play to resume.`, { duration: 6000 });
}

function openDriveMode() {
  els.driveOverlay.hidden = false;
  document.body.classList.add('drive-active');
  document.querySelector('[data-open-drive]')?.setAttribute('aria-pressed', 'true');
  updateDriveOverlay();
  renderDrivePicker();
  if (state.player.playing) acquireWakeLock();
}

function closeDriveMode() {
  els.driveOverlay.hidden = true;
  document.body.classList.remove('drive-active');
  document.querySelector('[data-open-drive]')?.setAttribute('aria-pressed', 'false');
  releaseWakeLock();
  if (els.driveStatus) els.driveStatus.textContent = '';
}

/* ---- Drive picker: every radio station and podcast, in the overlay ----
 * Chips choose a shelf (favourites, radio, podcasts, or any radio region);
 * the list below plays a station or the latest episode with one tap, so
 * switching while driving never leaves the big-controls screen. */
let driveFilter = '';

function driveStationRow(station) {
  const playing = isRadioPlaying(station.id);
  return `<button type="button" class="drive-station${playing ? ' playing' : ''}" data-drive-station="${esc(station.id)}">
    <span class="drive-station-name">${esc(station.name)}</span>
    <span class="drive-station-meta">${esc(station.region)}${station.frequency ? ` · ${esc(station.frequency)}` : ''}</span>
    ${playing ? '<span class="equalizer" aria-hidden="true"><span></span><span></span><span></span><span></span></span>' : ''}
  </button>`;
}

function drivePodcastRow(show) {
  const playing = state.player.type === 'podcast' && String(state.player.showId) === String(show.id);
  return `<button type="button" class="drive-station${playing ? ' playing' : ''}" data-drive-podcast="${esc(show.id)}">
    <span class="drive-station-name">${esc(show.name)}</span>
    <span class="drive-station-meta">${esc(show.publisher || show.hosts || 'Podcast')}</span>
    ${playing ? '<span class="equalizer" aria-hidden="true"><span></span><span></span><span></span><span></span></span>' : ''}
  </button>`;
}

function renderDrivePicker() {
  const chipsHost = els.driveChips;
  const listHost = els.driveStationList;
  if (!chipsHost || !listHost) return;
  const favouriteIds = readFavoriteStationIds();
  const favouriteStations = RADIO_STATIONS.filter((station) => favouriteIds.has(station.id));
  const regions = [...new Set(RADIO_STATIONS.map((station) => station.region))]
    .sort((left, right) => radioRegionRank(left) - radioRegionRank(right) || left.localeCompare(right));
  if (!driveFilter) driveFilter = favouriteStations.length ? 'favourites' : 'radio';

  const chips = [
    ['favourites', `★ Favourites${favouriteStations.length ? ` ${favouriteStations.length}` : ''}`],
    ['radio', 'Radio'],
    ['podcasts', 'Podcasts'],
    ...regions.map((region) => [`region:${region}`, region]),
  ];
  chipsHost.innerHTML = chips.map(([value, label]) => (
    `<button type="button" class="drive-chip${driveFilter === value ? ' active' : ''}" data-drive-filter="${esc(value)}" aria-pressed="${driveFilter === value ? 'true' : 'false'}">${esc(label)}</button>`
  )).join('');

  let rows = [];
  if (driveFilter === 'favourites') {
    rows = favouriteStations.map(driveStationRow);
  } else if (driveFilter === 'radio') {
    rows = RADIO_STATIONS.map(driveStationRow);
  } else if (driveFilter === 'podcasts') {
    const shows = visiblePodcastShows();
    const followed = shows.filter((show) => isShowFollowed(show));
    const rest = shows.filter((show) => !isShowFollowed(show))
      .sort((left, right) => String(podcastGroupFor(left)).localeCompare(String(podcastGroupFor(right))) || left.name.localeCompare(right.name));
    rows = [...followed, ...rest].map(drivePodcastRow);
  } else if (driveFilter.startsWith('region:')) {
    const region = driveFilter.slice('region:'.length);
    const stations = RADIO_STATIONS.filter((station) => station.region === region);
    if (region === ARTIST_REGION_NAME) stations.sort((left, right) => String(left.name).localeCompare(String(right.name)));
    rows = stations.map(driveStationRow);
  }
  listHost.innerHTML = rows.join('') || '<p class="drive-list-empty">Nothing here yet.</p>';
}

/* Tap a podcast in drive mode: play its latest episode, or open the show
 * if its episodes have not been loaded yet. */
function playDrivePodcast(showId) {
  const show = PODCAST_SHOWS.find((item) => item.id === showId);
  if (!show) return;
  if (isAfterDarkShow(show) && afterDarkIsLocked()) {
    requireAfterDarkUnlock(() => playDrivePodcast(showId));
    return;
  }
  const episodes = sortEpisodes(state.podcastEpisodeMap[show.id] || []);
  if (episodes.length) {
    playEpisode(episodes[0]);
    setTimeout(() => { updateDriveOverlay(); renderDrivePicker(); }, 300);
    return;
  }
  closeDriveMode();
  state.podcastQuery = '';
  applyPodcastSelection(show.id);
  if (state.podcastEpisodes.length) playEpisode(state.podcastEpisodes[0]);
}

function updateDriveOverlay() {
  if (els.driveOverlay.hidden) return;
  const radio = state.player.type === 'radio';
  els.driveKicker.textContent = state.player.kicker || 'Now playing';
  els.driveTitle.textContent = state.player.title || 'Nothing playing';
  const parts = [];
  if (radio) parts.push('Live');
  if (els.audioPlayer.src) parts.push(state.player.playing ? 'Playing' : 'Paused');
  if (!radio && Number.isFinite(els.audioPlayer.duration) && els.audioPlayer.duration > 0) {
    parts.push(`${clock(els.audioPlayer.currentTime)} / ${clock(els.audioPlayer.duration)}`);
  }
  els.driveSub.textContent = parts.join(' · ');
  els.drivePlayBtn.innerHTML = playerIcon(state.player.playing);
  els.drivePlayBtn.setAttribute('aria-label', state.player.playing ? 'Pause' : 'Play');
  els.driveBackBtn.hidden = radio;
  els.driveFwdBtn.hidden = radio;
  if (els.driveRateBtn) {
    els.driveRateBtn.hidden = radio;
    els.driveRateBtn.textContent = formatPlaybackRate(state.playbackRate);
  }
  const art = state.player.artwork;
  if (art && els.driveArtwork.dataset.src !== art) {
    els.driveArtwork.dataset.src = art;
    const noteSvg = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/></svg>';
    els.driveArtwork.innerHTML = `<img src="${esc(art)}" alt="">`;
    const logoImg = els.driveArtwork.querySelector('img');
    const onLogoError = () => { els.driveArtwork.innerHTML = noteSvg; };
    if (logoImg) {
      logoImg.addEventListener('error', onLogoError, { once: true });
      if (logoImg.complete && logoImg.naturalWidth === 0) onLogoError();
    }
  } else if (!art && els.driveArtwork.dataset.src) {
    delete els.driveArtwork.dataset.src;
    els.driveArtwork.innerHTML = '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 3v10.55A4 4 0 1 0 14 17V7h4V3h-6z"/></svg>';
  }
}

/* ---- Station logos (drive mode / lock screen) ----
 * Prefer an explicit station.logo. Otherwise resolve a brand domain and use
 * Google's favicon service (stable, no key). Falls back to the app icon. */
const RADIO_LOGO_DOMAINS = {
  // US alt/rock pack + KROQ peers (domains probed: real 128px favicons)
  'kroq': 'kroq.com', 'alt-987': 'alt987fm.iheart.com', 'dc101': 'dc101.iheart.com',
  'the-end-clt': '1065.iheart.com', 'buzz-houston': 'thebuzz.iheart.com', 'wjrr-orlando': 'wjrr.iheart.com',
  'q1033': 'q1033.iheart.com', 'kink-pdx': 'kink.fm', 'alt-x': '113.fm', 'bob-rocks': 'thebobrocks.com',
  'third-rock': 'thirdrockradio.net', 'wmms': 'wmms.iheart.com', 'wdve': 'dve.iheart.com', 'q1043': 'q1043.iheart.com',
  'us-kexp': 'kexp.org',
  // UK
  'radio-x': 'radiox.co.uk', 'capital-uk': 'capitalfm.com', 'heart-london': 'heart.co.uk',
  'classic-fm': 'classicfm.com', 'bbc-ws': 'bbc.co.uk', 'lbc-news': 'lbc.co.uk', 'uk-lbc': 'lbc.co.uk',
  'times-radio': 'thetimes.co.uk', 'talksport': 'talksport.com',
  // US pop / news / AU majors
  'z100': 'z100.iheart.com', 'kiis-la': 'kiisfm.iheart.com', 'hot-97': 'hot97.com', 'power-105': 'power1051.iheart.com',
  'npr': 'npr.org', 'abc-news-radio': 'abc.net.au', 'au-nova969': 'novafm.com.au',
  'fip-reggae': 'radiofrance.fr',
  'au-kiis1065': 'kiis1065.com.au', 'au-triplem-sydney': 'triplem.com.au',
};

function stationLogoUrl(station) {
  if (!station) return '';
  if (station.logo) return station.logo;
  const domain = RADIO_LOGO_DOMAINS[station.id]
    || (String(station.id || '').startsWith('bbc-') ? 'bbc.co.uk' : '');
  if (!domain) return '';
  return `https://www.google.com/s2/favicons?domain=${encodeURIComponent(domain)}&sz=128`;
}

/* ---- Radio now-playing: ICY track metadata sampled by the worker ----
 * The <audio> element cannot expose in-stream metadata, so the worker
 * opens the stream with Icy-MetaData: 1 and reports the current title.
 * Polled only while a station is actually playing. */
let radioTrackTimer = null;
let radioTrackToken = 0;

function stopRadioTrackPoll() {
  if (radioTrackTimer) {
    clearInterval(radioTrackTimer);
    radioTrackTimer = null;
  }
  radioTrackToken += 1;
}

function clearRadioTrack() {
  state.player.track = '';
  state.player.trackId = '';
  if (els.dockTrack) {
    els.dockTrack.hidden = true;
    els.dockTrack.textContent = '';
  }
  if (els.driveTrack) {
    els.driveTrack.hidden = true;
    els.driveTrack.textContent = '';
  }
}

function applyRadioTrack(title, trackId) {
  const clean = String(title || '').trim();
  if (!clean || clean === state.player.track) return;
  state.player.track = clean;
  state.player.trackId = String(trackId || '');
  if (els.dockTrack) {
    els.dockTrack.textContent = clean;
    els.dockTrack.hidden = false;
  }
  if (els.driveTrack) {
    els.driveTrack.textContent = clean;
    els.driveTrack.hidden = false;
  }
  // The lock screen and drive mode should show the song, not the station:
  // station name moves to the artist slot.
  setMediaMetadata({
    title: clean,
    artist: state.player.title || 'Live radio',
    album: 'Tawin Newsreader',
    artwork: state.player.artwork || './icon-192.png',
  });
}

async function pollRadioTrack(token) {
  if (token !== radioTrackToken) return;
  const stream = state.player.stream;
  if (state.player.type !== 'radio' || !stream) {
    stopRadioTrackPoll();
    return;
  }
  try {
    const response = await fetch(`${REMOTE_DATA_BASE}/radio-meta?url=${encodeURIComponent(stream)}`, { cache: 'no-store' });
    if (!response.ok) return;
    const data = await response.json();
    if (token !== radioTrackToken || state.player.type !== 'radio') return;
    if (!data?.ok || !data.title) return;
    applyRadioTrack(data.title, data.trackId);
  } catch { /* metadata is optional — never disturb playback */ }
}

function startRadioTrackPoll() {
  stopRadioTrackPoll();
  if (state.player.type !== 'radio' || !state.player.stream) return;
  const token = radioTrackToken;
  pollRadioTrack(token);
  radioTrackTimer = setInterval(() => pollRadioTrack(token), 25000);
}

const PODCAST_PROGRESS_KEY = 'newsreader_podcast_progress_v1';
const PODCAST_PROGRESS_TTL_MS = 3 * 24 * 60 * 60 * 1000;
const PODCAST_PROGRESS_LIMIT = 60;
const PODCAST_PROGRESS_MIN_SECONDS = 10;
/* "Finished" means inside the last 12 seconds AND past 90% — a fixed 12s
 * tail would mark a short clip finished halfway through. */
function podcastNearEnd(position, duration) {
  return Number.isFinite(duration) && duration > 0
    && position >= duration - 12 && position >= duration * 0.9;
}

function readPodcastProgress() {
  try {
    const parsed = JSON.parse(safeGet(PODCAST_PROGRESS_KEY) || '{}');
    if (!parsed || typeof parsed !== 'object') return {};
    const now = Date.now();
    const kept = {};
    let pruned = false;
    for (const [id, entry] of Object.entries(parsed)) {
      const position = Number(entry?.position);
      const updatedAt = Number(entry?.updatedAt);
      if (!entry || typeof entry !== 'object' || !Number.isFinite(position) || !Number.isFinite(updatedAt)
        || position < PODCAST_PROGRESS_MIN_SECONDS
        || now - updatedAt > PODCAST_PROGRESS_TTL_MS) {
        pruned = true;
        continue;
      }
      kept[id] = entry;
    }
    if (pruned) safeSet(PODCAST_PROGRESS_KEY, JSON.stringify(kept));
    return kept;
  } catch { return {}; }
}

function writePodcastProgress(progress) {
  const now = Date.now();
  const entries = Object.entries(progress || {})
    .filter(([, entry]) => entry && now - Number(entry.updatedAt || 0) <= PODCAST_PROGRESS_TTL_MS)
    .sort((left, right) => Number(right[1].updatedAt || 0) - Number(left[1].updatedAt || 0))
    .slice(0, PODCAST_PROGRESS_LIMIT);
  safeSet(PODCAST_PROGRESS_KEY, JSON.stringify(Object.fromEntries(entries)));
}

function podcastProgressFor(episodeId) {
  return readPodcastProgress()[episodeId] || null;
}

function clearPodcastProgress(episodeId) {
  if (!episodeId) return;
  const progress = readPodcastProgress();
  if (!progress[episodeId]) return;
  delete progress[episodeId];
  writePodcastProgress(progress);
}

function savePodcastPosition(force = false) {
  if (state.player.type !== 'podcast' || !state.player.id) return;
  if (Date.now() < Number(state.podcastSwitchUntil || 0)) return;
  const duration = els.audioPlayer.duration;
  if (!Number.isFinite(duration) || duration <= 0) return;
  const now = Date.now();
  if (!force && now - Number(state.podcastSavedAt || 0) < 5000) return;
  state.podcastSavedAt = now;
  const position = Number(els.audioPlayer.currentTime) || 0;
  const progress = readPodcastProgress();
  if (position < PODCAST_PROGRESS_MIN_SECONDS || podcastNearEnd(position, duration)) {
    if (progress[state.player.id]) {
      delete progress[state.player.id];
      writePodcastProgress(progress);
    }
    return;
  }
  progress[state.player.id] = {
    showId: state.player.showId || '',
    showName: state.player.kicker || '',
    title: state.player.title || '',
    audioUrl: els.audioPlayer.currentSrc || els.audioPlayer.src || '',
    imageUrl: state.player.artwork || '',
    position,
    duration,
    updatedAt: now,
  };
  writePodcastProgress(progress);
}

function latestPodcastProgress() {
  return Object.entries(readPodcastProgress())
    .sort((left, right) => Number(right[1].updatedAt || 0) - Number(left[1].updatedAt || 0))[0] || null;
}

function restorePodcastSession() {
  if (state.player.type) return; // the other restore already claimed playback
  const latest = latestPodcastProgress();
  if (!latest) return;
  const [episodeId, entry] = latest;
  const position = Number(entry.position) || 0;
  const duration = Number(entry.duration) || 0;
  if (!entry.audioUrl || position < PODCAST_PROGRESS_MIN_SECONDS) return;
  state.player = {
    type: 'podcast',
    id: episodeId,
    showId: entry.showId || '',
    title: entry.title || 'Podcast',
    kicker: entry.showName || 'Podcast',
    playing: false,
    artwork: entry.imageUrl || '',
  };
  podcastWantPlaying = false;
  state.podcastSwitchUntil = Date.now() + 2000;
  state.pendingPodcastSeek = position;
  const usedHlsRestore = setAudioSource(entry.audioUrl);
  applyPlaybackRate(state.playbackRate || Number(els.dockRate.value) || 1);
  els.dockCurrentTime.textContent = clock(position);
  els.dockDuration.textContent = duration > 0 ? clock(duration) : '0:00';
  els.dockSeek.value = duration > 0 ? String(Math.min(100, (position / duration) * 100)) : '0';
  showDock();
  updateDockControls();
  updatePlaybackMediaSession({ type: 'podcast', title: state.player.title, kicker: state.player.kicker, artwork: entry.imageUrl || '' });
  updateMediaSessionPlayback('paused');
  const apply = () => {
    try {
      els.audioPlayer.currentTime = position;
      state.pendingPodcastSeek = 0;
    } catch { /* seeking is optional */ }
  };
  if (els.audioPlayer.readyState >= 1) apply();
  else els.audioPlayer.addEventListener('loadedmetadata', apply, { once: true });
  if (!usedHlsRestore) els.audioPlayer.load();
  showToast(`Last podcast saved at ${clock(position)}. Press Play to resume.`);
}

function startPlayback({ type, id, title, kicker, source, artwork = '', startAt = 0, showId = '' }) {
  if (state.listeningActive) stopReaderSpeech();
  const switchingPodcast = type === 'podcast' && state.player.type === 'podcast' && state.player.id !== id;
  if (state.player.type === 'podcast' && state.player.id && state.player.id !== id) savePodcastPosition(true);
  if (switchingPodcast) state.podcastSwitchUntil = Date.now() + 1500;
  suppressAudioError = true;
  els.audioPlayer.pause();
  suppressAudioError = false;
  if (type === 'radio') {
    const station = RADIO_STATIONS.find((item) => item.id === id) || { id, name: title, stream: source };
    artwork = stationLogoUrl(station) || artwork || './icon-192.png';
  }
  state.player = { type, id, showId, title, kicker, playing: true, artwork, stream: type === 'radio' ? source : '' };
  clearRadioTrack();
  podcastWantPlaying = type === 'podcast';
  podcastResumeAttempts = 0;
  podcastStallSince = 0;
  setPodcastReconnecting(null);
  podcastLastTime = 0;
  clearPodcastStallTimer();
  // Buffer aggressively from the tap: sharp-stream edges (NME) answer in
  // ~2s and live MP3 needs seconds of audio before Chrome will play.
  els.audioPlayer.preload = 'auto';
  state.pendingPodcastSeek = type === 'podcast' && Number(startAt) > 1 ? Number(startAt) : 0;
  const usedHls = setAudioSource(source);
  if (type === 'radio') {
    radioSrcSetAt = Date.now();
    radioReconnectAttempts = 0;
    clearRadioStallTimer();
  }
  podcastSrcSetAt = Date.now();
  podcastPlayFailedAt = 0;
  applyPlaybackRate(state.playbackRate || Number(els.dockRate.value) || 1);
  els.dockSeek.value = '0';
  els.dockCurrentTime.textContent = '0:00';
  els.dockDuration.textContent = '0:00';
  showDock();
  updatePlaybackMediaSession({ type, title, kicker, artwork });
  els.audioPlayer.addEventListener('loadedmetadata', () => {
    const target = Number(state.pendingPodcastSeek) || 0;
    if (target > 1) {
      try { els.audioPlayer.currentTime = target; } catch { /* seeking is optional */ }
    }
    state.pendingPodcastSeek = 0;
  }, { once: true });
  if (!usedHls) els.audioPlayer.load();
  if (type === 'radio') {
    saveLastStation({ id, name: title, region: String(kicker || '').replace(/^Live radio · /, ''), stream: source });
  }
  els.audioPlayer.play().catch((error) => {
    // A source switch or a stall-ladder reload interrupts play() with
    // AbortError — that is not a real failure, so recovery must continue.
    if (error?.name === 'AbortError') return;
    if (state.player.type !== type || state.player.id !== id) return; // a newer playback owns the state
    // Radio blocked in your country (e.g. Singapore feeds geo-fenced by
    // region): retry once through the Worker audio proxy server-side.
    if (type === 'radio' && error?.name !== 'NotAllowedError' && tryRadioProxyOnce()) return;
    if (type === 'podcast' && podcastWantPlaying && error?.name !== 'NotAllowedError') {
      // Keep the stall ladder alive (play → reload → Worker proxy) instead of
      // giving up on the first failure; it reports the final verdict.
      podcastPlayFailedAt = Date.now();
      state.player.playing = false;
      updateDockControls();
      schedulePodcastResume(800);
      return;
    }
    podcastWantPlaying = false;
    state.player.playing = false;
    updateDockControls();
    showToast('This audio stream could not be played. Please try another station.');
  });
}

function togglePlayback() {
  if (!els.audioPlayer.src) return;
  if (els.audioPlayer.paused) {
    if (els.audioPlayer.ended && state.player.type === 'podcast' && state.podcastAutoNext && adjacentEpisode(1, { wrap: false })) {
      nextPodcastEpisode({ auto: true });
      return;
    }
    if (state.player.type === 'podcast') {
      podcastWantPlaying = true;
      podcastResumeAttempts = 0;
    }
    els.audioPlayer.play().catch((error) => {
      if (state.player.type === 'podcast' && podcastWantPlaying && error?.name !== 'NotAllowedError') {
        podcastPlayFailedAt = Date.now();
        state.player.playing = false;
        updateDockControls();
        schedulePodcastResume(800);
        return;
      }
      showToast('This audio stream could not be played.');
    });
  } else {
    podcastWantPlaying = false;
    clearPodcastStallTimer();
    podcastWantPlaying = false;
    clearPodcastStallTimer();
    els.audioPlayer.pause();
    if (state.player.type === 'podcast') savePodcastPosition(true);
  }
}

function playStation(station) {
  if (station.playlistId) {
    if (state.playlistStationId === station.id && state.videoOpen) {
      closeVideo();
      return;
    }
    state.playlistStationId = station.id;
    updatePlayingCards();
    openVideo({ title: station.name, source: `${station.region} · YouTube playlist`, playlistId: station.playlistId, video: true });
    return;
  }
  if (state.player.type === 'radio' && state.player.id === station.id) {
    togglePlayback();
    return;
  }
  state.playlistStationId = '';
  startPlayback({
    type: 'radio',
    id: station.id,
    title: station.name,
    kicker: `Live radio · ${station.region}`,
    source: station.stream,
  });
}

async function playEpisode(episode) {
  if (state.player.type === 'podcast' && state.player.id === episode.id) {
    togglePlayback();
    return;
  }
  const saved = podcastProgressFor(episode.id);
  const savedPosition = Number(saved?.position) || 0;
  const savedDuration = Number(saved?.duration) || 0;
  const startAt = savedPosition > PODCAST_PROGRESS_MIN_SECONDS && (!savedDuration || !podcastNearEnd(savedPosition, savedDuration)) ? savedPosition : 0;
  let source = episode.audioUrl || '';
  if (state.downloads.has(String(episode.id))) {
    const record = await getDownload(episode.id).catch(() => null);
    if (record?.blob) source = blobUrlFor(episode.id, record.blob);
  }
  if (!source) {
    showToast('This episode has no audio link to play.');
    return;
  }
  startPlayback({
    type: 'podcast',
    id: episode.id,
    showId: episode.showId || '',
    title: episode.title,
    kicker: episode.showName || 'Podcast',
    source,
    artwork: episode.imageUrl || '',
    startAt,
  });
  if (startAt) showToast(`Resuming ${episode.showName || 'podcast'} at ${clock(startAt)}`);
}

function mediaSessionReady() {
  return 'mediaSession' in navigator && typeof MediaMetadata !== 'undefined';
}

function setMediaMetadata({ title, artist, album = 'Tawin Newsreader', artwork = '' }) {
  if (!mediaSessionReady() || !title) return;
  let art = artwork;
  try { if (art) art = new URL(art, location.href).href; } catch { /* keep as-is */ }
  try {
    navigator.mediaSession.metadata = new MediaMetadata({
      title,
      artist: artist || 'Tawin Newsreader',
      album,
      artwork: art ? [{ src: art, sizes: '192x192', type: 'image/png' }] : [],
    });
  } catch { /* metadata is optional */ }
}

function updatePlaybackMediaSession({ type, title, kicker, artwork }) {
  if (!mediaSessionReady()) return;
  setMediaMetadata({
    title,
    artist: type === 'radio' ? 'Live radio' : (kicker || 'Podcast'),
    album: 'Tawin Newsreader',
    artwork,
  });
  updateMediaSessionPlayback(state.player.playing ? 'playing' : 'paused');
}

function updateListeningMediaSession() {
  if (!mediaSessionReady() || !state.readerArticle) return;
  const article = state.readerArticle;
  setMediaMetadata({
    title: article.title || 'Tawin Newsreader',
    artist: state.readerSpeechVoice.startsWith('server:')
      ? 'Server voice'
      : (state.readerSpeechMode === 'piper' ? 'In-app voice' : 'Device voice'),
    album: article.source || 'Tawin Newsreader',
    artwork: article.imageUrl || article.image || '',
  });
  updateMediaSessionPlayback(state.listeningPaused ? 'paused' : 'playing');
}

function updateMediaSessionPlayback(value) {
  if (!('mediaSession' in navigator)) return;
  try { navigator.mediaSession.playbackState = value; } catch { /* optional */ }
}

function updateMediaSessionPosition() {
  if (!('mediaSession' in navigator) || !('setPositionState' in navigator.mediaSession)) return;
  const duration = els.audioPlayer.duration;
  if (!Number.isFinite(duration) || duration <= 0) return;
  try {
    navigator.mediaSession.setPositionState({
      duration,
      playbackRate: els.audioPlayer.playbackRate || 1,
      position: Math.min(Math.max(0, els.audioPlayer.currentTime), duration),
    });
  } catch { /* optional */ }
}

function adjacentEpisode(direction, { wrap = true } = {}) {
  const list = state.podcastEpisodes || [];
  if (!list.length) return null;
  const current = list.findIndex((episode) => episode.id === state.player.id);
  if (current < 0) return null;
  let index = current + direction;
  if (index < 0) {
    if (!wrap) return null;
    index = list.length - 1;
  }
  if (index >= list.length) {
    if (!wrap) return null;
    index = 0;
  }
  return list[index] || null;
}

function adjacentAudiobookChapter(direction) {
  if (state.player.type !== 'audiobook' || !state.audiobookPlaying) return null;
  const book = state.audiobooks.find((item) => item.id === state.audiobookPlaying.bookId);
  if (!book) return null;
  const index = Number(state.audiobookPlaying.chapterIndex) + direction;
  if (index < 0 || index >= book.sections.length) return null;
  return { book, index, section: book.sections[index] };
}

function stepAudiobookChapter(direction) {
  const next = adjacentAudiobookChapter(direction);
  if (next) playAudiobookChapter(next.book.id, next.index);
}

function nextPodcastEpisode({ auto = false } = {}) {
  if (state.player.type !== 'podcast') return;
  const episode = adjacentEpisode(1, { wrap: !auto });
  if (episode) playEpisode(episode);
}

function previousPodcastEpisode() {
  if (state.player.type !== 'podcast') return;
  if (els.audioPlayer.currentTime > 5) {
    els.audioPlayer.currentTime = 0;
    return;
  }
  const episode = adjacentEpisode(-1);
  if (episode) playEpisode(episode);
}

function adjacentStation(direction) {
  if (!RADIO_STATIONS.length) return null;
  const current = RADIO_STATIONS.findIndex((station) => station.id === state.player.id);
  const base = current < 0 ? 0 : current;
  const index = (base + direction + RADIO_STATIONS.length) % RADIO_STATIONS.length;
  return RADIO_STATIONS[index] || null;
}

function stepPlayback(direction) {
  if (state.listeningActive) {
    listeningStep(direction);
    return;
  }
  if (state.player.type === 'podcast') {
    if (direction > 0) nextPodcastEpisode();
    else previousPodcastEpisode();
    return;
  }
  if (state.player.type === 'audiobook') {
    stepAudiobookChapter(direction);
    return;
  }
  if (state.player.type === 'radio') {
    const station = adjacentStation(direction);
    if (station) playStation(station);
  }
}

function setupMediaSessionHandlers() {
  if (!('mediaSession' in navigator)) return;
  const set = (action, handler) => {
    try { navigator.mediaSession.setActionHandler(action, handler); } catch { /* unsupported action */ }
  };
  set('play', () => {
    if (state.listeningActive) {
      if (state.listeningPaused) toggleListeningPause();
      return;
    }
    if (state.player.type === 'podcast') podcastWantPlaying = true;
    if (els.audioPlayer.src) els.audioPlayer.play().catch(() => {});
  });
  set('pause', () => {
    if (state.listeningActive && state.readerSpeaking) {
      if (!state.listeningPaused) toggleListeningPause();
      return;
    }
    // A lock-screen/headset pause is a deliberate user action: never
    // let the stall ladder auto-resume over it.
    if (state.player.type === 'podcast') {
      podcastWantPlaying = false;
      clearPodcastStallTimer();
    }
    els.audioPlayer.pause();
    if (state.player.type === 'podcast') savePodcastPosition(true);
  });
  set('previoustrack', () => stepPlayback(-1));
  set('nexttrack', () => stepPlayback(1));
  set('seekbackward', (details) => {
    if (state.listeningActive) return;
    els.audioPlayer.currentTime = Math.max(0, els.audioPlayer.currentTime - (details?.seekOffset || 15));
  });
  set('seekforward', (details) => {
    if (state.listeningActive) return;
    els.audioPlayer.currentTime = Math.min(els.audioPlayer.duration || 0, els.audioPlayer.currentTime + (details?.seekOffset || 15));
  });
  set('seekto', (details) => {
    if (state.listeningActive || !Number.isFinite(details?.seekTime)) return;
    els.audioPlayer.currentTime = details.seekTime;
  });
  set('stop', () => {
    if (state.listeningActive) stopReaderSpeech();
    else {
      podcastWantPlaying = false;
      clearPodcastStallTimer();
      els.audioPlayer.pause();
      if (state.player.type === 'podcast') savePodcastPosition(true);
    }
  });
}

/* Podcast stall recovery: when playback was intended but the stream
 * stalls (waiting/stalled, or a pause/error imposed by the network),
 * resume quickly — play() first, then reload at the same position,
 * then the Worker audio proxy — instead of sitting paused. */
let podcastWantPlaying = false;
let podcastStallTimer = null;
let podcastStallSince = 0;
let podcastResumeAttempts = 0;
let podcastLastTime = 0;
const PODCAST_STALL_RESUME_MS = 1200;
const PODCAST_MAX_RESUME_ATTEMPTS = 3;
/* A freshly-set source needs time to walk redirect chains and buffer.
 * Reloading it too early aborts a healthy first load — the aborted play()
 * then used to tear this ladder down — so gentle nudges run during the
 * grace window before any src mutation or give-up is allowed. */
const PODCAST_FIRST_LOAD_GRACE_MS = 8000;
let podcastSrcSetAt = 0;
let podcastPlayFailedAt = 0;

function clearPodcastStallTimer() {
  if (podcastStallTimer) {
    clearTimeout(podcastStallTimer);
    podcastStallTimer = null;
  }
}

/* Radio reconnect ladder: live streams drop (network switches, HLS segment
 * failures, dead edges). Instead of sitting silently paused, reload the
 * station a few times with backoff while the dock pill says so. */
let radioStallTimer = null;
let radioReconnectAttempts = 0;
let radioSrcSetAt = 0;
const RADIO_MAX_RECONNECT_ATTEMPTS = 3;
function clearRadioStallTimer() {
  if (radioStallTimer) {
    clearTimeout(radioStallTimer);
    radioStallTimer = null;
  }
}
/* One-shot Worker-proxy retry for radio: some feeds (e.g. Singapore
 * Mediacorp streams) are geo-fenced by country — the direct connection is
 * refused with a "not available in your country" page. Routing the same
 * stream through our Worker audio proxy (server-side fetch, normal
 * playback for the listener) gets it playing. */
function radioProxyUrl(original) {
  return `${REMOTE_DATA_BASE}/audio?url=${encodeURIComponent(original)}`;
}
function tryRadioProxyOnce() {
  if (state.player.type !== 'radio' || state.player.proxied || !REMOTE_DATA_BASE) return false;
  const original = state.player.stream || '';
  if (!/^https?:\/\//i.test(original) || original.includes('/audio?url=')) return false;
  state.player.proxied = true;
  const audio = els.audioPlayer;
  suppressAudioError = true;
  setAudioSource(radioProxyUrl(original));
  radioSrcSetAt = Date.now();
  suppressAudioError = false;
  audio.play().catch(() => scheduleRadioReconnect(2500));
  scheduleRadioReconnect(5000);
  return true;
}

function onRadioStall() {
  if (state.player.type !== 'radio' || !state.player.playing) return;
  scheduleRadioReconnect(4000);
}
function scheduleRadioReconnect(delayMs = 4000) {
  if (state.player.type !== 'radio' || !state.player.playing) return;
  setPodcastReconnecting(Date.now() - radioSrcSetAt < 15000 ? 'buffering' : 'reconnecting');
  clearRadioStallTimer();
  const forId = state.player.id;
  radioStallTimer = setTimeout(() => resumeRadioStall(forId), delayMs);
}
function resumeRadioStall(forId) {
  radioStallTimer = null;
  if (state.player.type !== 'radio' || state.player.id !== forId || !state.player.playing) return;
  const audio = els.audioPlayer;
  if (!audio.paused && audio.readyState >= 3) {
    radioReconnectAttempts = 0;
    setPodcastReconnecting(null);
    return;
  }
  // First-load grace: slow CDNs (qtfm segments answer in ~4s) need well over
  // 10s of uninterrupted buffering before Chrome will play. Reloading
  // mid-fill resets that progress forever, so just re-check.
  if (Date.now() - radioSrcSetAt < 15000) {
    scheduleRadioReconnect(4000);
    return;
  }
  if (radioReconnectAttempts >= RADIO_MAX_RECONNECT_ATTEMPTS) {
    setPodcastReconnecting(null);
    state.player.playing = false;
    updateDockControls();
    updateMediaSessionPlayback('paused');
    showToast('That station keeps dropping — tap Play to reconnect.');
    return;
  }
  radioReconnectAttempts += 1;
  const original = state.player.stream || audio.currentSrc || audio.src || '';
  const src = state.player.proxied && original && !original.includes('/audio?url=')
    ? radioProxyUrl(original)
    : original;
  if (!src) {
    scheduleRadioReconnect(3000);
    return;
  }
  suppressAudioError = true;
  setAudioSource(src);
  radioSrcSetAt = Date.now();
  suppressAudioError = false;
  audio.play().catch(() => scheduleRadioReconnect(2500));
  scheduleRadioReconnect(radioReconnectAttempts >= 2 ? 8000 : 5000);
}

/* Dock status pill: while the ladder is retrying, the player says so
 * instead of looking frozen. "Buffering…" covers a fresh source inside its
 * grace window; anything harder is a reconnect. */
function setPodcastReconnecting(mode) {
  const el = els.dockStatus;
  if (!el) return;
  if (!mode) {
    el.hidden = true;
    return;
  }
  const text = mode === 'buffering' ? 'Buffering…' : 'Reconnecting…';
  if (el.textContent !== text) el.textContent = text;
  el.hidden = false;
}

function schedulePodcastResume(delayMs = PODCAST_STALL_RESUME_MS) {
  if (state.player.type !== 'podcast' || !podcastWantPlaying) return;
  const freshLoad = !podcastPlayFailedAt && Date.now() - (podcastSrcSetAt || 0) < PODCAST_FIRST_LOAD_GRACE_MS;
  setPodcastReconnecting(freshLoad ? 'buffering' : 'reconnecting');
  const forId = state.player.id;
  clearPodcastStallTimer();
  podcastStallTimer = setTimeout(() => {
    podcastStallTimer = null;
    resumePodcastStall(forId);
  }, delayMs);
}

function resumePodcastStall(forId) {
  const audio = els.audioPlayer;
  if (state.player.type !== 'podcast' || !podcastWantPlaying || state.player.id !== forId) return;
  const progressing = !audio.paused && audio.readyState >= 3 && audio.currentTime > podcastLastTime + 0.1;
  if (progressing) {
    podcastResumeAttempts = 0;
    podcastStallSince = 0;
    return;
  }
  // Grace window for a fresh source: only nudge playback. A hard media error
  // or a recent play() rejection skips the wait because reloading a failing
  // stream is the right move — only slow-but-healthy loads get the grace.
  const playFailing = podcastPlayFailedAt && Date.now() - podcastPlayFailedAt < 2500;
  if (!audio.error && !playFailing && Date.now() - (podcastSrcSetAt || 0) < PODCAST_FIRST_LOAD_GRACE_MS) {
    if (audio.paused && !audio.ended) {
      audio.play().catch(() => { podcastPlayFailedAt = Date.now(); });
    }
    schedulePodcastResume(2000);
    return;
  }
  if (podcastResumeAttempts >= PODCAST_MAX_RESUME_ATTEMPTS) {
    podcastWantPlaying = false;
    state.player.playing = false;
    setPodcastReconnecting(null);
    updateDockControls();
    updateMediaSessionPlayback('paused');
    showToast('Playback paused — connection too slow. Tap Play to resume.');
    return;
  }
  podcastResumeAttempts += 1;
  if (audio.paused && podcastResumeAttempts === 1) {
    audio.play().catch(() => { podcastPlayFailedAt = Date.now(); schedulePodcastResume(1000); });
    schedulePodcastResume(2500);
    return;
  }
  const position = Math.max(Number(audio.currentTime) || 0, podcastLastTime || 0);
  const originalSrc = audio.currentSrc || audio.src || '';
  if (!originalSrc) return;
  let target = originalSrc;
  const isBlob = originalSrc.startsWith('blob:');
  if (podcastResumeAttempts >= 3 && !isBlob && /^https?:\/\//i.test(originalSrc) && !originalSrc.includes('/audio?url=')) {
    target = `${REMOTE_DATA_BASE}/audio?url=${encodeURIComponent(originalSrc)}`;
  }
  state.pendingPodcastSeek = position;
  suppressAudioError = true;
  const usedHlsResume = setAudioSource(target);
  podcastSrcSetAt = Date.now();
  if (!usedHlsResume) audio.load();
  suppressAudioError = false;
  audio.play().catch(() => { podcastPlayFailedAt = Date.now(); schedulePodcastResume(1500); });
  schedulePodcastResume(3000);
}

function onPodcastStall() {
  if (state.player.type !== 'podcast' || !podcastWantPlaying) return;
  if (!podcastStallSince) podcastStallSince = Date.now();
  schedulePodcastResume(PODCAST_STALL_RESUME_MS);
}

els.audioPlayer.addEventListener('waiting', onPodcastStall);
els.audioPlayer.addEventListener('stalled', onPodcastStall);
els.audioPlayer.addEventListener('waiting', onRadioStall);
els.audioPlayer.addEventListener('stalled', onRadioStall);
els.audioPlayer.addEventListener('playing', () => {
  clearPodcastStallTimer();
  clearRadioStallTimer();
  radioReconnectAttempts = 0;
  podcastStallSince = 0;
  podcastResumeAttempts = 0;
  podcastPlayFailedAt = 0;
  podcastLastTime = els.audioPlayer.currentTime || 0;
  setPodcastReconnecting(null);
});

let suppressAudioError = false;

els.piperAudio?.addEventListener('timeupdate', () => {
  if (state.readerSpeechMode === 'piper' && state.readerSpeaking) updatePiperMediaPosition();
});

els.piperAudio?.addEventListener('loadedmetadata', updatePiperMediaPosition);

els.audioPlayer.addEventListener('play', () => {
  if (state.player.type === 'podcast') podcastWantPlaying = true;
  clearPodcastStallTimer();
  podcastResumeAttempts = 0;
  podcastStallSince = 0;
  state.player.playing = true;
  if (state.pendingPodcastSeek > 1 && state.player.type === 'podcast') {
    const target = state.pendingPodcastSeek;
    try {
      els.audioPlayer.currentTime = target;
      state.pendingPodcastSeek = 0;
    } catch { /* seeking is optional */ }
  }
  updateDockControls();
  updateMediaSessionPlayback('playing');
  updateMediaSessionPosition();
  // Re-assert the iOS playback audio session on every play (calls and Siri
  // can reset it), and hold the screen wake lock only in Drive mode.
  configureAudioSession();
  if (!els.driveOverlay.hidden) acquireWakeLock();
  if (state.player.type === 'radio') startRadioTrackPoll();
});

els.audioPlayer.addEventListener('pause', () => {
  if (state.player.type === 'podcast' && podcastWantPlaying && !els.audioPlayer.ended) {
    schedulePodcastResume(600);
    return;
  }
  setPodcastReconnecting(null);
  clearRadioStallTimer();
  state.player.playing = false;
  updateDockControls();
  updateMediaSessionPlayback('paused');
  releaseWakeLock();
  // Force-save on pause: timeupdate saves are throttled to 5s, so without
  // this a pause just after a save can leave nothing resumable behind.
  if (state.player.type === 'podcast') savePodcastPosition(true);
  else if (state.player.type === 'audiobook') saveAudiobookPosition(true);
  if (state.player.type === 'radio') stopRadioTrackPoll();
});

els.audioPlayer.addEventListener('ended', () => {
  podcastWantPlaying = false;
  clearPodcastStallTimer();
  state.player.playing = false;
  if (state.player.type === 'podcast') clearPodcastProgress(state.player.id);
  els.dockSeek.value = '0';
  updateDockControls();
  updateMediaSessionPlayback('paused');
  if (state.player.type === 'podcast' && state.podcastAutoNext && adjacentEpisode(1, { wrap: false })) {
    setTimeout(() => {
      if (state.player.type === 'podcast' && !state.player.playing) nextPodcastEpisode({ auto: true });
    }, 900);
  }
  if (state.player.type === 'audiobook' && adjacentAudiobookChapter(1)) {
    saveAudiobookPosition(true);
    setTimeout(() => {
      if (state.player.type === 'audiobook' && !state.player.playing) stepAudiobookChapter(1);
    }, 900);
  }
});

els.audioPlayer.addEventListener('timeupdate', () => {
  if (state.player.type !== 'podcast' && state.player.type !== 'audiobook') return;
  const duration = els.audioPlayer.duration;
  if (!Number.isFinite(duration) || duration <= 0) return;
  if (els.audioPlayer.currentTime > podcastLastTime + 0.25) {
    podcastLastTime = els.audioPlayer.currentTime;
    podcastResumeAttempts = 0;
    podcastStallSince = 0;
  }
  els.dockCurrentTime.textContent = clock(els.audioPlayer.currentTime);
  els.dockDuration.textContent = clock(duration);
  els.dockSeek.value = String((els.audioPlayer.currentTime / duration) * 100);
  updateDriveOverlay();
  updateMediaSessionPosition();
  if (state.player.type === 'podcast') savePodcastPosition();
  else if (state.player.type === 'audiobook') saveAudiobookPosition();
});

els.audioPlayer.addEventListener('seeked', () => {
  if (state.player.type === 'podcast') savePodcastPosition(true);
});

els.audioPlayer.addEventListener('loadedmetadata', () => {
  const duration = els.audioPlayer.duration;
  if (Number.isFinite(duration) && duration > 0) els.dockDuration.textContent = clock(duration);
  updateMediaSessionPosition();
});

els.audioPlayer.addEventListener('error', () => {
  if (suppressAudioError) return;
  if (!state.player.type) return;
  if (state.player.type === 'podcast' && podcastWantPlaying) {
    schedulePodcastResume(800);
    return;
  }
  if (state.player.type === 'radio' && state.player.playing) {
    // Geo-blocked or dropped stream: first retry via the Worker proxy,
    // then the reconnect ladder on whichever source is active.
    if (tryRadioProxyOnce()) return;
    scheduleRadioReconnect(1200);
    return;
  }
  state.player.playing = false;
  updateDockControls();
  showToast('That audio stream is unavailable right now. Try another station.');
});

els.dockPlayBtn.addEventListener('click', togglePlayback);

els.dockSeek.addEventListener('input', () => {
  const duration = els.audioPlayer.duration;
  if (!Number.isFinite(duration) || duration <= 0) return;
  els.audioPlayer.currentTime = (Number(els.dockSeek.value) / 100) * duration;
});

els.dockPrevBtn.addEventListener('click', () => stepPlayback(-1));

els.dockNextBtn.addEventListener('click', () => stepPlayback(1));

els.dockBackBtn.addEventListener('click', () => {
  els.audioPlayer.currentTime = Math.max(0, els.audioPlayer.currentTime - 15);
});

els.dockForwardBtn.addEventListener('click', () => {
  els.audioPlayer.currentTime = Math.min(els.audioPlayer.duration || 0, els.audioPlayer.currentTime + 15);
});

/* ---- Playback speed (podcasts, audiobooks, anything with a timeline) --- */
const PLAYBACK_RATE_KEY = 'newsreader_playback_rate_v1';
const PLAYBACK_RATES = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

function formatPlaybackRate(value) {
  const rate = Number(value) || 1;
  return `${rate % 1 === 0 ? rate.toFixed(0) : rate.toFixed(2).replace(/0$/, '')}×`;
}

function applyPlaybackRate(value, { announce = false, save = true } = {}) {
  const rate = Math.min(2, Math.max(0.5, Number(value) || 1));
  state.playbackRate = rate;
  if (els.dockRate && els.dockRate.value !== String(rate)) els.dockRate.value = String(rate);
  if (els.dockRateBtn) {
    els.dockRateBtn.textContent = formatPlaybackRate(rate);
    els.dockRateBtn.setAttribute('aria-label', `Playback speed ${formatPlaybackRate(rate)}`);
  }
  if (els.audioPlayer) {
    els.audioPlayer.playbackRate = rate;
    // Keep voices natural at 1.5× and 2×.
    els.audioPlayer.preservesPitch = true;
  }
  if (els.driveRateBtn) {
    els.driveRateBtn.textContent = formatPlaybackRate(rate);
    els.driveRateBtn.setAttribute('aria-label', `Playback speed ${formatPlaybackRate(rate)}`);
  }
  if (save) safeSet(PLAYBACK_RATE_KEY, String(rate));
  if (announce) showToast(`Playback speed ${formatPlaybackRate(rate)}`);
  return rate;
}

function stepPlaybackRate(direction = 1) {
  const current = Number(state.playbackRate) || 1;
  const index = PLAYBACK_RATES.findIndex((rate) => Math.abs(rate - current) < 0.01);
  const next = PLAYBACK_RATES[(index + direction + PLAYBACK_RATES.length) % PLAYBACK_RATES.length];
  applyPlaybackRate(next, { announce: true });
}

els.dockRate.addEventListener('change', () => {
  applyPlaybackRate(Number(els.dockRate.value) || 1, { announce: true });
});
els.dockRateBtn?.addEventListener('click', () => stepPlaybackRate(1));

els.dockVolume.addEventListener('input', () => {
  els.audioPlayer.volume = Number(els.dockVolume.value);
  safeSet('newsreader_volume', els.dockVolume.value);
  // During the fade-out window, a manual volume change re-bases the fade
  // from the newly chosen level instead of fighting the slider.
  if (sleepTimer.endsAt && sleepTimer.endsAt - Date.now() <= 30000) {
    sleepTimer.savedVolume = Number(els.dockVolume.value);
  }
});

/* ---- Sleep timer: fall asleep listening, playback fades out and pauses.
 * Tap 🌙 to cycle 15 → 30 → 45 → 60 → off. The last 30 seconds fade the
 * volume down; on expiry the player pauses and volume is restored. ---- */
const SLEEP_TIMER_OPTIONS = [0, 15, 30, 45, 60];
const sleepTimer = { minutes: 0, endsAt: 0, interval: null, savedVolume: null };

function updateSleepTimerButton() {
  const btn = els.dockSleepBtn;
  if (!btn) return;
  if (!sleepTimer.endsAt) {
    btn.textContent = '🌙';
    btn.classList.remove('active');
    btn.setAttribute('aria-label', 'Sleep timer off');
    btn.title = 'Sleep timer — tap to cycle 15 / 30 / 45 / 60 minutes';
    return;
  }
  const remain = Math.max(0, sleepTimer.endsAt - Date.now());
  const totalSeconds = Math.ceil(remain / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  btn.textContent = `🌙 ${mins}:${String(secs).padStart(2, '0')}`;
  btn.classList.add('active');
  btn.setAttribute('aria-label', `Sleep timer on — ${mins} minutes ${secs} seconds left. Tap to change.`);
  btn.title = 'Sleep timer running — tap to change';
}

function clearSleepTimer(restoreVolume = true) {
  if (sleepTimer.interval) {
    clearInterval(sleepTimer.interval);
    sleepTimer.interval = null;
  }
  sleepTimer.endsAt = 0;
  sleepTimer.minutes = 0;
  if (restoreVolume && sleepTimer.savedVolume != null) {
    els.audioPlayer.volume = sleepTimer.savedVolume;
  }
  sleepTimer.savedVolume = null;
  updateSleepTimerButton();
}

function tickSleepTimer() {
  if (!sleepTimer.endsAt) return;
  const remain = sleepTimer.endsAt - Date.now();
  if (remain <= 0) {
    const wasPlaying = !els.audioPlayer.paused;
    clearSleepTimer(true);
    if (wasPlaying) els.audioPlayer.pause();
    showToast('Sleep timer ended — playback paused.');
    return;
  }
  if (remain <= 30000 && sleepTimer.savedVolume != null) {
    els.audioPlayer.volume = Math.max(0, sleepTimer.savedVolume * (remain / 30000));
  }
  updateSleepTimerButton();
}

function setSleepTimer(minutes) {
  clearSleepTimer(true);
  if (!minutes || minutes <= 0) return;
  sleepTimer.minutes = minutes;
  sleepTimer.endsAt = Date.now() + minutes * 60000;
  sleepTimer.savedVolume = Number(els.dockVolume.value) || 0.8;
  sleepTimer.interval = setInterval(tickSleepTimer, 1000);
  updateSleepTimerButton();
  showToast(`Sleep timer set — ${minutes} minute${minutes === 1 ? '' : 's'}`);
}

els.dockSleepBtn?.addEventListener('click', () => {
  const current = SLEEP_TIMER_OPTIONS.indexOf(sleepTimer.minutes);
  const next = SLEEP_TIMER_OPTIONS[(current + 1) % SLEEP_TIMER_OPTIONS.length] || 0;
  setSleepTimer(next);
});

// Test/diagnostic hook.
globalThis.tawinSleepTimer = {
  set: (minutes) => setSleepTimer(Number(minutes) || 0),
  remainingMs: () => Math.max(0, (sleepTimer.endsAt || 0) - Date.now()),
};

/* Desktop keyboard shortcuts for the dock player: Space/K play-pause,
 * [ and ] previous/next, M mute, D drive mode, S slower / Shift+S faster.
 * Ignored while typing or when focus is on a button (native Space
 * activation still works there). */
document.addEventListener('keydown', (event) => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.repeat) return;
  const target = event.target;
  if (target && (target.tagName === 'INPUT' || target.tagName === 'SELECT'
    || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
  const key = event.key;
  // Space/Enter on a focused button/link keep their native activation;
  // letter shortcuts still work while a control has focus.
  if ((key === ' ' || key === 'Enter') && target?.closest?.('button, a')) return;
  if (!els.audioDock || els.audioDock.hidden) return;
  if (key === ' ' || key.toLowerCase() === 'k') {
    event.preventDefault();
    togglePlayback();
  } else if (key === ']') {
    stepPlayback(1);
  } else if (key === '[') {
    stepPlayback(-1);
  } else if (key.toLowerCase() === 'm') {
    els.audioPlayer.muted = !els.audioPlayer.muted;
    showToast(els.audioPlayer.muted ? 'Muted.' : 'Sound on.');
  } else if (key.toLowerCase() === 's') {
    event.preventDefault();
    stepPlaybackRate(event.shiftKey ? 1 : -1);
  } else if (key.toLowerCase() === 'd') {
    if (els.driveOverlay.hidden) openDriveMode();
    else closeDriveMode();
  }
});

window.addEventListener('pagehide', () => {
  if (state.player.playing) savePodcastPosition(true);
});
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (state.player.type === 'podcast' && podcastWantPlaying && els.audioPlayer.paused) schedulePodcastResume(400);
    return;
  }
  if (state.player.playing) savePodcastPosition(true);
  if (state.player.type === 'podcast' && podcastWantPlaying && els.audioPlayer.paused) schedulePodcastResume(400);
  // Re-assert playback after a lock/blackout so iOS keeps narration alive.
  if (state.listeningActive || state.player.playing) configureAudioSession();
});

els.dockCloseBtn.addEventListener('click', closeAudioDock);
els.dockBookmarkBtn?.addEventListener('click', () => addAudiobookMark());

/* Drive mode controls */
els.dockDriveBtn.addEventListener('click', openDriveMode);
els.driveCloseBtn.addEventListener('click', closeDriveMode);
els.drivePlayBtn.addEventListener('click', togglePlayback);
els.drivePrevBtn.addEventListener('click', () => stepPlayback(-1));
els.driveNextBtn.addEventListener('click', () => stepPlayback(1));
els.driveBackBtn.addEventListener('click', () => {
  els.audioPlayer.currentTime = Math.max(0, els.audioPlayer.currentTime - 15);
});
els.driveFwdBtn.addEventListener('click', () => {
  els.audioPlayer.currentTime = Math.min(els.audioPlayer.duration || 0, els.audioPlayer.currentTime + 15);
});
els.driveRateBtn.addEventListener('click', () => stepPlaybackRate(1));
document.querySelector('[data-open-drive]')?.addEventListener('click', openDriveMode);
els.driveChips?.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-drive-filter]');
  if (!chip) return;
  driveFilter = chip.dataset.driveFilter || '';
  renderDrivePicker();
});
els.driveStationList?.addEventListener('click', (event) => {
  const stationBtn = event.target.closest('[data-drive-station]');
  if (stationBtn) {
    const station = RADIO_STATIONS.find((item) => item.id === stationBtn.dataset.driveStation);
    if (station) {
      playStation(station);
      updateDriveOverlay();
      renderDrivePicker();
    }
    return;
  }
  const podcastBtn = event.target.closest('[data-drive-podcast]');
  if (podcastBtn) playDrivePodcast(podcastBtn.dataset.drivePodcast || '');
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && !els.driveOverlay.hidden) closeDriveMode();
});

els.feedList.addEventListener('click', (event) => {
  if (event.target.closest('[data-add-podcast]')) {
    event.preventDefault();
    addPodcastFromPrompt();
    return;
  }
  if (event.target.closest('[data-add-shows]')) {
    event.preventDefault();
    openAddShows();
    return;
  }
  const addShowsFromSearch = event.target.closest('[data-open-add-shows]');
  if (addShowsFromSearch) {
    event.preventDefault();
    openAddShows(addShowsFromSearch.dataset.openAddShows || '');
    return;
  }
  const downloadBtn = event.target.closest('[data-download-episode]');
  if (downloadBtn) {
    const episodeId = downloadBtn.dataset.downloadEpisode || '';
    if (state.downloads.has(episodeId)) {
      if (window.confirm('Remove this downloaded episode from this device?')) removeEpisodeDownload(episodeId);
      return;
    }
    const episode = state.podcastEpisodes.find((item) => String(item.id) === episodeId);
    if (episode) startEpisodeDownload(episode);
    return;
  }
  if (event.target.closest('[data-clear-downloads]')) {
    if (!window.confirm('Remove all downloaded episodes?')) return;
    clearDownloads().then(() => {
      state.downloads = new Map();
      renderPodcastsView();
      showToast('Offline downloads cleared.');
    });
    return;
  }
  const podcastAiBtn = event.target.closest('[data-podcast-ai], [data-podcast-ai-hero]');
  if (podcastAiBtn) {
    event.preventDefault();
    let episode = null;
    const epId = podcastAiBtn.dataset.podcastAi || '';
    if (epId) {
      const episodes = state.podcastEpisodes || [];
      episode = episodes.find((item) => String(item.id) === String(epId))
        || (state.podcastEpisodeMap[state.podcastShowId] || []).find((item) => String(item.id) === String(epId))
        || (state.podcastEpisodeMap[selectedPodcastShow()?.id] || []).find((item) => String(item.id) === String(epId));
    } else {
      episode = currentPodcastAiEpisode();
    }
    if (episode) openPodcastAiModal(episode);
    else showToast('Tap an episode with audio to use AI summary & transcript.');
    return;
  }
  const removeShowBtn = event.target.closest('[data-remove-show]');
  if (removeShowBtn) {
    event.preventDefault();
    removeShowFromLibrary(removeShowBtn.dataset.removeShow || '');
    return;
  }
  if (event.target.closest('[data-after-dark-password]')) {
    event.preventDefault();
    openAfterDarkGate('change');
    return;
  }
  if (event.target.closest('[data-after-dark-lock]')) {
    event.preventDefault();
    lockAfterDark();
    showToast('After Dark is locked.');
    return;
  }
  const followBtn = event.target.closest('[data-follow-show]');
  if (followBtn) {
    const show = PODCAST_SHOWS.find((item) => item.id === (followBtn.dataset.followShow || ''));
    if (!show) return;
    if (isShowFollowed(show)) unfollowPodcastShow(show.id);
    else followPodcastShow(show.id);
    if (state.podcastFilter === 'My podcasts' && !isShowFollowed(selectedPodcastShow())) {
      state.podcastFilter = 'all';
      safeSet('newsreader_podcast_group', 'all');
    }
    renderPodcastsView();
    return;
  }
  const myShow = event.target.closest('[data-my-show]');
  if (myShow) {
    state.podcastQuery = '';
    applyPodcastSelection(myShow.dataset.myShow || '');
    return;
  }
  const directoryAddBtn = event.target.closest('[data-directory-add]');
  if (directoryAddBtn) {
    const item = state.podcastDirectoryResults[Number(directoryAddBtn.dataset.directoryAdd)];
    if (item) {
      const mine = myPodcastsShowFor(item);
      if (mine) {
        const wasSelected = state.podcastShowId === mine.id;
        removeShowFromLibrary(mine.id, { confirmRemove: false, render: false, toast: false }).then((removed) => {
          if (!removed) return;
          if (wasSelected) renderPodcastsView();
          else refreshPodcastSearchResults();
        });
      } else {
        followDirectoryShow(item);
        refreshPodcastSearchResults();
      }
    }
    return;
  }
  const externalUrlBtn = event.target.closest('[data-external-url]');
  if (externalUrlBtn) {
    event.preventDefault();
    const target = externalUrlBtn.dataset.externalUrl || '';
    if (/^https?:/i.test(target)) window.open(target, '_blank', 'noopener');
    return;
  }
  const externalLink = event.target.closest('[data-external]');
  if (externalLink) {
    event.preventDefault();
    const target = externalLink.dataset.readerHref || externalLink.getAttribute('href') || '';
    if (/^https?:/i.test(target)) window.open(target, '_blank', 'noopener');
    return;
  }
  const sisterWatchBtn = event.target.closest('[data-sister-watch]');
  if (sisterWatchBtn) {
    applyPodcastSelection(sisterWatchBtn.dataset.sisterWatch);
    return;
  }
  const trendingOpenBtn = event.target.closest('[data-trending-open]');
  if (trendingOpenBtn) {
    const item = (state.podcastTrendingResults || [])[Number(trendingOpenBtn.dataset.trendingOpen)];
    if (item) {
      const existing = findShowInLibrary(item);
      let targetId = '';
      if (existing) {
        if (!isShowFollowed(existing)) followPodcastShow(existing.id);
        targetId = existing.id;
      } else {
        targetId = followDirectoryShow(item)?.id || '';
      }
      if (targetId) {
        state.podcastQuery = '';
        clearPodcastDirectorySearch();
        applyPodcastSelection(targetId);
      }
    }
    return;
  }
  const directoryOpenBtn = event.target.closest('[data-directory-open]');
  if (directoryOpenBtn) {
    const item = state.podcastDirectoryResults[Number(directoryOpenBtn.dataset.directoryOpen)];
    if (item) {
      const existing = findShowInLibrary(item);
      let targetId = '';
      if (existing) {
        if (!isShowFollowed(existing)) followPodcastShow(existing.id);
        targetId = existing.id;
      } else {
        targetId = followDirectoryShow(item)?.id || '';
      }
      if (targetId) {
        state.podcastQuery = '';
        clearPodcastDirectorySearch();
        applyPodcastSelection(targetId);
      }
    }
    return;
  }
  if (event.target.closest('[data-add-by-link]')) {
    event.preventDefault();
    openAddShowsLink();
    return;
  }
  const podcastEpisodeResult = event.target.closest('[data-podcast-episode-result]');
  if (podcastEpisodeResult) {
    const [showId, episodeId] = String(podcastEpisodeResult.dataset.podcastEpisodeResult || '').split('|');
    state.podcastQuery = '';
    applyPodcastSelection(showId);
    setTimeout(() => {
      const card = document.querySelector(`[data-episode-id="${CSS.escape(episodeId)}"]`);
      if (card) {
        card.scrollIntoView({ block: 'center', behavior: 'smooth' });
        card.classList.add('search-highlight');
        setTimeout(() => card.classList.remove('search-highlight'), 2400);
      }
    }, 80);
    return;
  }
  const podcastResult = event.target.closest('[data-podcast-result]');
  if (podcastResult) {
    state.podcastQuery = '';
    applyPodcastSelection(podcastResult.dataset.podcastResult);
    return;
  }
  if (event.target.closest('[data-podcast-search-focus]')) {
    document.getElementById('podcastSearchInput')?.focus();
    return;
  }
  const clearRadioSearch = event.target.closest('[data-clear-radio-search]');
  if (clearRadioSearch) {
    state.radioQuery = '';
    renderRadioView();
    const input = document.getElementById('radioSearchInput');
    if (input) { input.value = ''; input.focus(); }
    return;
  }
  const clearPodcastSearch = event.target.closest('[data-clear-podcast-search]');
  if (clearPodcastSearch) {
    state.podcastQuery = '';
    const input = document.getElementById('podcastSearchInput');
    if (input) { input.value = ''; input.focus(); }
    const select = document.getElementById('podcastShowSelect');
    if (select) select.innerHTML = podcastOptionsMarkup('', selectedPodcastShow().id, state.podcastFilter);
    clearPodcastDirectorySearch();
    const results = document.querySelector('[data-podcast-search-results]');
    if (results) { results.innerHTML = ''; results.hidden = true; }
    clearPodcastSearch.hidden = true;
    return;
  }
  const groupEl = event.target.closest('[data-podcast-group]');
  if (groupEl) {
    applyPodcastGroup(groupEl.dataset.podcastGroup);
    return;
  }
  if (event.target.closest('[data-import-stash]')) {
    document.querySelector('[data-stash-file]')?.click();
    return;
  }
  if (event.target.closest('[data-clear-stash]')) {
    writeStashItems([]);
    renderLessonsView();
    showToast('My Stash cleared.');
    return;
  }
  const stashEl = event.target.closest('[data-open-stash]');
  if (stashEl) {
    const item = readStashItems()[Number(stashEl.dataset.openStash)];
    if (item) {
      openArticle({
        id: `stash-${stashEl.dataset.openStash}`,
        url: `deepstash-stash://${stashEl.dataset.openStash}`,
        title: item.title,
        source: 'My Deepstash export',
        domain: 'deepstash.com',
        summary: item.body || '',
        stashBody: item.body || item.title,
      });
    }
    return;
  }
  const lessonTopicChip = event.target.closest('[data-lesson-topic]');
  if (lessonTopicChip) {
    state.lessonTopic = lessonTopicChip.dataset.lessonTopic || '';
    document.querySelectorAll('[data-lesson-topic]').forEach((chip) => {
      const active = (chip.dataset.lessonTopic || '') === state.lessonTopic;
      chip.classList.toggle('active', active);
      chip.setAttribute('aria-pressed', String(active));
    });
    applyLessonFilter();
    return;
  }
  if (event.target.closest('[data-mag-refresh]')) {
    loadTopic('magazine', { forceLive: true });
    return;
  }
  const magOpen = event.target.closest('[data-mag-open]');
  if (magOpen) {
    const article = (state.magazineArticles || []).find((item) => item.id === magOpen.dataset.magOpen);
    if (article) openArticle(article);
    return;
  }
  const lessonEl = event.target.closest('[data-lesson-open]');
  if (lessonEl) {
    const lesson = (state.lessons || [])[Number(lessonEl.dataset.lessonOpen)];
    if (lesson?.url) {
      openArticle({
        id: `lesson-${lesson.id}`,
        url: lesson.url,
        title: lesson.title,
        source: 'Deepstash',
        domain: 'deepstash.com',
        summary: lesson.author ? `Book lesson by ${lesson.author}` : 'Book lesson from Deepstash',
      });
    }
    return;
  }
  if (event.target.closest('[data-retry-lessons]')) {
    state.lessonsError = '';
    loadLessonsData(true).then(() => renderLessonsView());
    return;
  }
  const clearLessonSearch = event.target.closest('[data-clear-lesson-search]');
  if (clearLessonSearch) {
    state.lessonQuery = '';
    const input = document.getElementById('lessonSearchInput');
    if (input) { input.value = ''; input.focus(); }
    applyLessonFilter();
    return;
  }
  const favBtn = event.target.closest('[data-fav-station]');
  if (favBtn) {
    toggleFavoriteStation(favBtn.dataset.favStation);
    renderRadioView();
    return;
  }
  const stationEl = event.target.closest('[data-station-id]');
  if (stationEl) {
    const station = RADIO_STATIONS.find((item) => item.id === stationEl.dataset.stationId);
    if (station) playStation(station);
    return;
  }
  const recentVideoBtn = event.target.closest('[data-play-recent-video]');
  if (recentVideoBtn) {
    const wrap = recentVideoBtn.closest('.podcast-external');
    const frame = wrap?.querySelector('iframe.podcast-embed');
    if (frame && recentVideoBtn.dataset.embedUrl) {
      frame.src = recentVideoBtn.dataset.embedUrl;
      frame.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    wrap?.querySelectorAll('.recent-video-card.active').forEach((card) => card.classList.remove('active'));
    recentVideoBtn.classList.add('active');
    return;
  }
  const episodeEl = event.target.closest('[data-episode-id]');
  if (episodeEl) {
    const episode = state.podcastEpisodes.find((item) => item.id === episodeEl.dataset.episodeId);
    if (episode) playEpisode(episode);
    return;
  }
  if (event.target.closest('[data-retry-podcasts]')) {
    fetchPodcastShowLive(selectedPodcastShow(), { force: true });
    return;
  }
  if (event.target.closest('[data-retry-audiobooks]')) {
    state.audiobooks = [];
    state.audiobookError = '';
    renderAudiobooksView();
    return;
  }
  const audiobookPlay = event.target.closest('[data-audiobook-play]');
  if (audiobookPlay) {
    const [bookId, index] = String(audiobookPlay.dataset.audiobookPlay || '').split('|');
    playAudiobookChapter(bookId, Number(index));
    return;
  }
  const audiobookChapter = event.target.closest('[data-audiobook-chapter]');
  if (audiobookChapter) {
    const [bookId, index] = String(audiobookChapter.dataset.audiobookChapter || '').split('|');
    playAudiobookChapter(bookId, Number(index));
    return;
  }
  const audiobookContinue = event.target.closest('[data-audiobook-continue]');
  if (audiobookContinue) {
    const book = state.audiobooks.find((item) => item.id === audiobookContinue.dataset.audiobookContinue);
    const progress = book ? readAudiobookProgress()[book.id] : null;
    if (book && progress) playAudiobookChapter(book.id, progress.chapterIndex, { position: progress.position });
    return;
  }
  if (event.target.closest('[data-audiobook-mark]')) {
    addAudiobookMark();
    return;
  }
  const audiobookResume = event.target.closest('[data-audiobook-resume]');
  if (audiobookResume) {
    resumeAudiobookMark(audiobookResume.dataset.audiobookResume);
    return;
  }
  const audiobookDelete = event.target.closest('[data-audiobook-delete-mark]');
  if (audiobookDelete) {
    writeAudiobookMarks(readAudiobookMarks().filter((mark) => mark.id !== audiobookDelete.dataset.audiobookDeleteMark));
    renderAudiobooksView();
    showToast('Bookmark removed.');
    return;
  }
});

els.feedList.addEventListener('input', (event) => {
  const lessonInput = event.target.closest('[data-lesson-search]');
  if (lessonInput) {
    state.lessonQuery = lessonInput.value;
    applyLessonFilter();
    return;
  }
  const radioInput = event.target.closest('[data-radio-search]');
  if (radioInput) {
    state.radioQuery = radioInput.value;
    renderRadioView();
    const freshInput = document.getElementById('radioSearchInput');
    if (freshInput) {
      freshInput.focus();
      const end = freshInput.value.length;
      try { freshInput.setSelectionRange(end, end); } catch { /* noop */ }
    }
    return;
  }
  const input = event.target.closest('[data-podcast-search]');
  if (!input) return;
  const value = input.value;
  state.podcastQuery = value;
  if (value) {
    state.podcastFilter = 'all';
    const groupSelect = document.getElementById('podcastGroupSelect');
    if (groupSelect) groupSelect.value = 'all';
  }
  const clear = document.querySelector('[data-clear-podcast-search]');
  if (clear) clear.hidden = !value;
  clearTimeout(podcastSearchTimer);
  const applySearch = () => {
    if (state.podcastQuery !== value) return;
    const select = document.getElementById('podcastShowSelect');
    if (select) select.innerHTML = podcastOptionsMarkup(state.podcastQuery, selectedPodcastShow().id, state.podcastFilter);
    refreshPodcastSearchResults();
    schedulePodcastDirectorySearch(value);
  };
  if (!value) {
    applySearch();
    return;
  }
  podcastSearchTimer = setTimeout(applySearch, 140);
});

els.feedList.addEventListener('keydown', (event) => {
  const lessonInput = event.target.closest('[data-lesson-search]');
  if (lessonInput && event.key === 'Enter') {
    event.preventDefault();
    const firstVisible = [...document.querySelectorAll('.lesson-card[data-lesson-open]')]
      .find((card) => !card.hidden);
    firstVisible?.click();
    return;
  }
  const radioInput = event.target.closest('[data-radio-search]');
  if (radioInput && event.key === 'Enter') {
    event.preventDefault();
    const firstVisible = [...document.querySelectorAll('.station-card[data-station-id]')]
      .find((card) => !card.hidden);
    const station = firstVisible && RADIO_STATIONS.find((item) => item.id === firstVisible.dataset.stationId);
    if (station) playStation(station);
    return;
  }
  const input = event.target.closest('[data-podcast-search]');
  if (!input || event.key !== 'Enter') return;
  event.preventDefault();
  const firstResult = document.querySelector('[data-podcast-result]');
  const select = document.getElementById('podcastShowSelect');
  const target = firstResult?.dataset.podcastResult || select?.value;
  if (target) {
    state.podcastQuery = '';
    applyPodcastSelection(target);
  }
});

els.feedList.addEventListener('change', (event) => {
  const radioRegionSelect = event.target.closest('[data-radio-region]');
  if (radioRegionSelect) {
    state.radioRegion = radioRegionSelect.value;
    state.radioQuery = '';
    safeSet('newsreader_radio_region_v1', state.radioRegion);
    renderRadioView();
    return;
  }
  const stashFile = event.target.closest('[data-stash-file]');
  if (stashFile && stashFile.files?.[0]) {
    const file = stashFile.files[0];
    stashFile.value = '';
    importStashFile(file).then((count) => {
      if (count > 0) {
        renderLessonsView();
        showToast(`Imported ${count} saved idea${count === 1 ? '' : 's'} into My Stash.`);
      } else {
        showToast('No ideas found in that file — try the copy Deepstash sends you.');
      }
    }).catch(() => showToast('That file could not be read.'));
    return;
  }
  const lessonCollection = event.target.closest('[data-lesson-collection]');
  if (lessonCollection) {
    state.lessonCollection = lessonCollection.value;
    applyLessonFilter();
    return;
  }
  const lessonSort = event.target.closest('[data-lesson-sort]');
  if (lessonSort) {
    state.lessonSort = lessonSort.value;
    renderLessonsView();
    return;
  }
  const autoplay = event.target.closest('[data-podcast-autoplay]');
  if (autoplay) {
    state.podcastAutoNext = autoplay.checked;
    safeSet('newsreader_podcast_autoplay', autoplay.checked ? 'on' : 'off');
    return;
  }
  const select = event.target.closest('[data-podcast-show-select]');
  if (select) {
    const chosen = PODCAST_SHOWS.find((show) => show.id === select.value);
    if (chosen && isAfterDarkShow(chosen) && afterDarkIsLocked()) {
      requireAfterDarkUnlock(() => applyPodcastSelection(chosen.id));
      renderPodcastsView();
      return;
    }
    applyPodcastSelection(select.value);
    return;
  }
  const groupSelect = event.target.closest('[data-podcast-group-select]');
  if (groupSelect) {
    const wanted = groupSelect.value;
    if (wanted === AFTER_DARK_GROUP && afterDarkIsLocked()) {
      requireAfterDarkUnlock(() => applyPodcastGroup(AFTER_DARK_GROUP));
      renderPodcastsView();
      return;
    }
    applyPodcastGroup(wanted);
    return;
  }
  const audiobookSelect = event.target.closest('[data-audiobook-select]');
  if (audiobookSelect) {
    state.audiobookBookId = audiobookSelect.value;
    safeSet('newsreader_audiobook_book', state.audiobookBookId);
    renderAudiobooksView();
    return;
  }
  const fishingSelect = event.target.closest('#fishingSpotSelect');
  if (fishingSelect) {
    state.fishingSpotId = fishingSelect.value;
    safeSet('newsreader_fishing_spot', state.fishingSpotId);
    state.fishingData = null;
    loadFishingConditions(true);
  }
});


function findArticle(id) {
  return state.articles.find((article) => article.id === id) || null;
}

function openArticle(article) {
  if (!article) return;
  openReader(article);
}

/* ------------------------------------------------------------------ */
/* Archive checks                                                      */
/* ------------------------------------------------------------------ */

function updateCardDom(article) {
  const card = els.feedList.querySelector(`[data-card-id="${article.id}"]`);
  if (!card) return;

  card.classList.toggle('is-locked', article.status === 'locked');

  const badge = card.querySelector(`[data-badge-for="${article.id}"]`);
  if (badge) {
    const hasHero = badge.classList.contains('badge-hero');
    badge.className = `badge ${badgeClass(article)} badge-action${hasHero ? ' badge-hero' : ''}`;
    badge.innerHTML = `${esc(badgeLabel(article))}<svg class="badge-caret" viewBox="0 0 10 6" width="8" height="5" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.6"/></svg>`;
    badge.setAttribute('aria-label', `Reading rule: ${badgeLabel(article)}. Change rule for ${article.domain}.`);
  }

  const anchors = card.querySelectorAll('a[href]');
  anchors.forEach((anchor) => {
    if (article.status === 'locked') return;
    anchor.href = article.targetUrl || article.url;
  });

  const existingHint = card.querySelector('.locked-hint');
  if (article.status === 'locked' && !existingHint) {
    const meta = card.querySelector('.flip-hero-meta, .flip-banner-meta, .flip-row-meta, .flip-tile-meta');
    if (meta) {
      meta.insertAdjacentHTML('afterbegin', lockedHint(article));
    }
  } else if (article.status === 'bypassed' && existingHint) {
    existingHint.remove();
  }

  if (article.status === 'locked' && state.hideLocked) {
    card.remove();
    if (!els.feedList.querySelector('.news-card')) {
      renderFeed();
    }
  }
}

async function runArchiveChecks(token) {
  if (state.archiveRunning) return;
  const pending = state.articles
    .filter((article) => (article.strategy === 'archive_is' || article.strategy === 'wayback') && article.status === 'checking')
    .slice(0, 8);
  if (!pending.length) return;

  state.archiveRunning = true;
  try {
    let cursor = 0;
    const worker = async () => {
      while (cursor < pending.length) {
        const article = pending[cursor];
        cursor += 1;
        if (token !== state.fetchToken) return;
        const result = await checkArchive(article);
        if (token !== state.fetchToken) return;
        const current = findArticle(article.id);
        if (!current) continue;
        const index = state.articles.indexOf(current);
        if (result.available && result.archiveUrl) {
          current.status = 'bypassed';
          current.badge = 'Archived';
          current.locked = false;
          current.targetUrl = result.archiveUrl;
          current.archiveUrl = result.archiveUrl;
        } else {
          current.status = 'locked';
          current.badge = 'Locked';
          current.locked = true;
          current.targetUrl = current.url;
        }
        state.articles[index] = current;
        updateCardDom(current);
      }
    };
    await Promise.all([worker(), worker(), worker()]);
  } finally {
    state.archiveRunning = false;
  }
}

function scheduleArchiveChecks(token = state.fetchToken) {
  if (!state.articles.some((article) => article.status === 'checking')) return;
  setTimeout(() => runArchiveChecks(token), 350);
}

function reapplyRules() {
  state.articles = state.articles.map((article) => applyRule(article));
  if (state.pendingArticles) state.pendingArticles = state.pendingArticles.map((article) => applyRule(article));
  if (state.listenMode === 'radio') {
    renderRadioView();
    return;
  }
  if (state.listenMode === 'podcasts') {
    renderPodcastsView();
    return;
  }
  renderFeed();
  updateStatusLine();
}

/* ------------------------------------------------------------------ */
/* Feed interactions                                                   */
/* ------------------------------------------------------------------ */

els.feedList.addEventListener('click', (event) => {
  if (Date.now() < state.suppressClickUntil) {
    event.preventDefault();
    event.stopPropagation();
    state.suppressClickUntil = 0;
    return;
  }
  if (event.target.closest('[data-fishing-retry]')) {
    event.preventDefault();
    loadFishingConditions(true);
    return;
  }
  const badge = event.target.closest('[data-badge-for]');
  if (badge) {
    event.preventDefault();
    event.stopPropagation();
    openSwitcher(badge.dataset.domain);
    return;
  }
  const sourceButton = event.target.closest('[data-source-feed]');
  if (sourceButton) {
    event.preventDefault();
    event.stopPropagation();
    openSourceView(sourceButton.dataset.sourceFeed);
    return;
  }
  if (event.target.closest('[data-live-retry]')) {
    event.preventDefault();
    state.liveTvData = state.liveTvData || {};
    state.liveTvError = false;
    state.liveTvLoading = false;
    state.liveTvShowLatest = false;
    renderLiveTvView();
    loadLiveTvData();
    return;
  }
  if (event.target.closest('[data-live-latest]')) {
    event.preventDefault();
    state.liveTvShowLatest = true;
    renderLiveTvView();
    return;
  }
  const liveTvButton = event.target.closest('[data-live-tv]');
  if (liveTvButton) {
    event.preventDefault();
    openLiveTvChannel(liveTvButton.dataset.liveTv);
    return;
  }
  const oaButton = event.target.closest('[data-oa-url]');
  if (oaButton) {
    event.preventDefault();
    event.stopPropagation();
    const card = oaButton.closest('[data-card-id]');
    const article = card ? findArticle(card.dataset.cardId) : null;
    openOa(oaButton.dataset.oaUrl, article?.title);
    return;
  }
  const liveCard = event.target.closest('[data-live-channel]');
  if (liveCard) {
    event.preventDefault();
    openLiveVideo(LIVE_VIDEO_CHANNELS.find((channel) => channel.id === liveCard.dataset.liveChannel));
    return;
  }
  const card = event.target.closest('[data-card-id]');
  if (!card) return;
  const article = findArticle(card.dataset.cardId);
  if (!article) return;
  if (event.target.closest('a[href]')) event.preventDefault();
  if (isVideoArticle(article)) {
    openVideo(article);
    return;
  }
  openArticle(article);
});

els.feedList.addEventListener('auxclick', (event) => {
  if (event.button === 1 && event.target.closest('[data-card-id] a[href]')) event.preventDefault();
});

els.feedList.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter' && event.key !== ' ') return;
  const card = event.target.closest('[data-card-id]');
  if (!card || event.target.closest('a, button')) return;
  event.preventDefault();
  openArticle(findArticle(card.dataset.cardId));
});

els.feedList.addEventListener('error', (event) => {
  const image = event.target;
  if (image?.tagName === 'IMG') {
    // A picture that will not load leaves an empty frame, never a broken icon.
    image.style.display = 'none';
    image.closest('.media')?.classList.add('image-failed');
  }
}, true);

let topicSwipe = null;

function isSwipeExcluded(target) {
  return Boolean(target.closest('.topics-bar, .sports-subnav, .health-subnav, .entertainment-subnav, .research-subnav, .reader-view, .modal-overlay, .audio-dock, .video-modal, input, select, textarea'));
}

document.addEventListener('touchstart', (event) => {
  if (event.touches.length !== 1) { topicSwipe = null; return; }
  if (state.readerOpen || state.sourceView || state.listenMode || anyModalOpen()) return;
  if (isSwipeExcluded(event.target)) return;
  topicSwipe = {
    x: event.touches[0].clientX,
    y: event.touches[0].clientY,
    time: Date.now(),
  };
}, { passive: true });

function navSwipeTopics() {
  const current = getTopic(state.topicId);
  if (current?.country) return getVisibleTopics();
  if (current?.health) return getAllTopics().filter((topic) => topic.id === 'health' || topic.health);
  const category = navCategoryOf(current?.id);
  const items = category ? navTopicsForCategory(category) : [];
  return items.length ? items : getVisibleTopics();
}

document.addEventListener('touchend', (event) => {
  if (!topicSwipe) return;
  const touch = event.changedTouches[0];
  const dx = touch.clientX - topicSwipe.x;
  const dy = touch.clientY - topicSwipe.y;
  const elapsed = Date.now() - topicSwipe.time;
  topicSwipe = null;
  if (elapsed > 900 || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 1.35) return;
  const topics = navSwipeTopics();
  if (!topics.length) return;
  const index = topics.findIndex((topic) => topic.id === state.topicId);
  const direction = dx < 0 ? 1 : -1;
  const next = topics[(Math.max(index, 0) + direction + topics.length) % topics.length];
  if (!next || next.id === state.topicId) return;
  event.preventDefault();
  state.suppressClickUntil = Date.now() + 500;
  showToast(`${direction > 0 ? 'Next' : 'Previous'}: ${next.label}`, { duration: 1200 });
  loadTopic(next.id);
}, { passive: false });

document.querySelectorAll('[data-quick-topic]').forEach((button) => {
  button.addEventListener('click', () => {
    const topic = button.dataset.quickTopic;
    if (topic && getTopic(topic)) loadTopic(topic);
  });
});

els.topicsBar.addEventListener('click', (event) => {
  const categoryBtn = event.target.closest('[data-nav-category]');
  if (categoryBtn) {
    const categoryId = categoryBtn.dataset.navCategory;
    safeSet('newsreader_nav_category', categoryId);
    const first = navTopicsForCategory(categoryId)[0];
    if (first && first.id !== state.topicId) loadTopic(first.id);
    else renderTopicsBar();
    return;
  }
  if (event.target.closest('[data-nav-more]')) {
    openDesksModal();
    return;
  }
  if (event.target.closest('[data-change-country]')) {
    openLocationPrompt();
    return;
  }
  if (event.target.closest('[data-country-tab]')) {
    if (!safeGet('newsreader_country_v1')) {
      openLocationPrompt();
      return;
    }
    openCountryDesk(state.countryCode);
    return;
  }
  const pill = event.target.closest('[data-topic]');
  if (!pill) return;
  if (state.sourceView) {
    loadTopic(pill.dataset.topic);
    return;
  }
  if (pill.dataset.topic === state.topicId) return;
  loadTopic(pill.dataset.topic);
});

els.topicsBar.addEventListener('change', (event) => {
  const select = event.target.closest('[data-nav-desk-select]');
  if (!select) return;
  const value = select.value;
  const countryActive = Boolean(getTopic(state.topicId)?.country);
  const restore = () => { select.value = countryActive ? '__country' : state.topicId; };
  if (value === '__all_desks') {
    openDesksModal();
    restore();
    return;
  }
  if (value === '__change_country') {
    openLocationPrompt();
    restore();
    return;
  }
  if (value === '__country') {
    if (!safeGet('newsreader_country_v1')) {
      openLocationPrompt();
      restore();
    } else {
      openCountryDesk(state.countryCode);
    }
    return;
  }
  loadTopic(value);
});

els.sportsSubnav.addEventListener('click', (event) => {
  const pill = event.target.closest('[data-sport-topic]');
  if (!pill || pill.dataset.sportTopic === state.topicId) return;
  loadTopic(pill.dataset.sportTopic);
});


els.entertainmentSubnav?.addEventListener('click', (event) => {
  const pill = event.target.closest('[data-entertainment-topic]');
  if (!pill) return;
  loadTopic(pill.dataset.entertainmentTopic);
});
els.healthSubnav?.addEventListener('click', (event) => {
  const pill = event.target.closest('[data-health-topic]');
  if (!pill) return;
  loadTopic(pill.dataset.healthTopic);
});

els.researchSubnav?.addEventListener('click', (event) => {
  if (event.target.closest('[data-open-calculators]')) {
    openCalculators();
    return;
  }
  const pill = event.target.closest('[data-research-specialty]');
  if (!pill) return;
  state.researchSpecialty = pill.dataset.researchSpecialty;
  renderResearchNav(getTopic(state.topicId));
  renderFeed();
  updateStatusLine();
});

els.researchFormatNav?.addEventListener('click', (event) => {
  const pill = event.target.closest('[data-research-format]');
  if (!pill) return;
  state.researchFormat = pill.dataset.researchFormat;
  renderResearchFormatNav(getTopic(state.topicId));
  renderFeed();
  updateStatusLine();
});

els.calculatorSelect?.addEventListener('change', () => renderCalculator(els.calculatorSelect.value));
els.calculatorForm?.addEventListener('input', calculate);
els.calculatorForm?.addEventListener('change', calculate);
els.calculatorForm?.addEventListener('submit', (event) => event.preventDefault());
els.closeCalculatorBtn?.addEventListener('click', () => closeModal(els.calculatorModal));

els.sourceBackBtn.addEventListener('click', () => {
  loadTopic(state.sourceReturnTopic || state.topicId);
});

els.countryDeskSelect?.addEventListener('change', () => {
  openCountryDesk(els.countryDeskSelect.value);
});

els.saveLocationBtn?.addEventListener('click', saveLocation);
els.openLocationMenuBtn?.addEventListener('click', openLocationPrompt);
els.detectLocationBtn?.addEventListener('click', detectLocation);
els.closeLocationBtn?.addEventListener('click', () => closeModal(els.locationModal));

els.researchCalcBtn?.addEventListener('click', openCalculators);

els.researchFreeBtn?.addEventListener('click', () => {
  state.researchFreeOnly = !state.researchFreeOnly;
  els.researchFreeBtn.textContent = state.researchFreeOnly ? 'Free full text' : 'All studies';
  renderFeed();
  updateStatusLine();
});

els.countryLayoutBtn?.addEventListener('click', () => {
  state.countryLayout = state.countryLayout === 'list' ? 'magazine' : 'list';
  safeSet('newsreader_country_layout', state.countryLayout);
  if (els.countryLayoutBtn) {
    els.countryLayoutBtn.textContent = state.countryLayout === 'list' ? 'Magazine view' : 'Headlines';
  }
  renderFeed();
});

els.feedSortSelect.addEventListener('change', () => {
  state.sort = els.feedSortSelect.value === 'oldest' ? 'oldest' : 'newest';
  saveSettings({ sort: state.sort });
  renderFeed();
  updateStatusLine();
});

els.feedSearchInput?.addEventListener('input', () => {
  state.feedSearch = els.feedSearchInput.value;
  renderFeed();
});

els.feedSearchInput?.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape' || !els.feedSearchInput.value) return;
  els.feedSearchInput.value = '';
  state.feedSearch = '';
  renderFeed();
  event.stopPropagation();
});

els.retryFeedBtn.addEventListener('click', () => refreshCurrentTopic());
els.retrySourcesBtn.addEventListener('click', () => refreshCurrentTopic());
els.refreshBtn.addEventListener('click', () => refreshCurrentTopic());

els.showLockedHeadlinesBtn.addEventListener('click', () => {
  state.hideLocked = false;
  els.hideLockedCheckbox.checked = false;
  saveSettings({ hideLocked: false });
  renderFeed();
  updateStatusLine();
});

els.hideLockedCheckbox.addEventListener('change', () => {
  state.hideLocked = els.hideLockedCheckbox.checked;
  saveSettings({ hideLocked: state.hideLocked });
  renderFeed();
  updateStatusLine();
});

els.autoRefreshCheckbox.addEventListener('change', () => {
  const enabled = els.autoRefreshCheckbox.checked;
  saveSettings({ autoRefresh: enabled });
  scheduleAutoRefresh();
  showToast(enabled ? 'Auto-refresh on. Checking for new stories every 5 minutes.' : 'Auto-refresh off. Use Refresh headlines to check manually.');
});

els.newStoriesBtn.addEventListener('click', applyPendingStories);

/* ------------------------------------------------------------------ */
/* Rules modal                                                         */
/* ------------------------------------------------------------------ */

function strategyOptions(selected = '', includeAuto = false) {
  const options = [];
  if (includeAuto) options.push('<option value="auto">Auto — use the saved publisher rule</option>');
  for (const [key, meta] of Object.entries(STRATEGY_META)) {
    options.push(`<option value="${esc(key)}"${key === selected ? ' selected' : ''}>${esc(meta.label)}</option>`);
  }
  return options.join('');
}

function renderRulesList() {
  const filter = els.rulesSearch.value.trim().toLowerCase();
  const all = getAllRules();
  const entries = Object.entries(all)
    .filter(([domain, rule]) => {
      if (!filter) return true;
      return domain.toLowerCase().includes(filter) || String(rule.label || '').toLowerCase().includes(filter);
    })
    .sort(([leftDomain], [rightDomain]) => leftDomain.localeCompare(rightDomain));

  els.rulesCount.textContent = `${Object.keys(all).length} rules`;
  if (!entries.length) {
    els.rulesList.innerHTML = '<p class="rule-placeholder">No publishers match that filter.</p>';
    return;
  }
  els.rulesList.innerHTML = entries.map(([domain, rule]) => {
    const isCustom = Boolean(rule.updatedAt);
    return `<div class="rule-row${isCustom ? ' is-custom' : ''}" data-rule-row="${esc(domain)}">
      <div class="rule-domain">
        <span class="rule-domain-name">${esc(rule.label || domain)}</span>
        <span class="rule-domain-meta">${esc(domain)}${isCustom ? '<span class="rule-paywall">custom</span>' : ''}<span class="rule-paywall">${esc(rule.paywall || 'unknown')}</span></span>
      </div>
      <select class="form-select rule-select" data-rule-domain="${esc(domain)}" aria-label="Reading rule for ${esc(domain)}">
        ${strategyOptions(rule.strategy)}
      </select>
      ${isCustom ? `<button type="button" class="rule-delete" data-delete-rule="${esc(domain)}" title="Remove custom rule" aria-label="Remove custom rule for ${esc(domain)}">×</button>` : '<span class="rule-delete" aria-hidden="true"></span>'}
    </div>`;
  }).join('');
}

function openRules() {
  closeMenu();
  els.selectRuleStrategy.innerHTML = strategyOptions('direct');
  renderRulesList();
  openModal(els.rulesModal);
}

els.openRulesBtn.addEventListener('click', openRules);
els.closeRulesBtn.addEventListener('click', () => closeModal(els.rulesModal));

const desksModal = document.getElementById('desksModal');
document.getElementById('closeDesksBtn')?.addEventListener('click', () => closeModal(desksModal));
document.getElementById('closeDesksDoneBtn')?.addEventListener('click', () => closeModal(desksModal));
document.getElementById('desksSearch')?.addEventListener('input', (event) => renderDesksModal(event.target.value));
document.getElementById('desksCountryOpen')?.addEventListener('click', () => {
  const select = document.getElementById('desksCountrySelect');
  const code = select?.value;
  if (!code) return;
  closeModal(desksModal);
  openCountryDesk(code);
});
document.getElementById('desksCountryPrompt')?.addEventListener('click', () => {
  closeModal(desksModal);
  openLocationPrompt();
});
document.getElementById('desksList')?.addEventListener('click', (event) => {
  const item = event.target.closest('[data-desk-topic]');
  if (!item) return;
  closeModal(desksModal);
  loadTopic(item.dataset.deskTopic);
});
els.closeRulesDoneBtn.addEventListener('click', () => closeModal(els.rulesModal));
els.rulesSearch.addEventListener('input', renderRulesList);

els.rulesList.addEventListener('change', (event) => {
  const select = event.target.closest('[data-rule-domain]');
  if (!select) return;
  const domain = select.dataset.ruleDomain;
  const rule = getDomainRule(domain);
  setDomainRule(domain, { strategy: select.value, paywall: rule.paywall, label: rule.label });
  renderRulesList();
  reapplyRules();
  showToast(`Saved ${domain} → ${STRATEGY_META[select.value]?.label || select.value}`);
});

els.rulesList.addEventListener('click', (event) => {
  const button = event.target.closest('[data-delete-rule]');
  if (!button) return;
  const domain = button.dataset.deleteRule;
  deleteDomainRule(domain);
  renderRulesList();
  reapplyRules();
  showToast(`Removed the custom rule for ${domain}.`);
});

els.addRuleForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const domain = els.inputRuleDomain.value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split('/')[0];
  if (!domain || !domain.includes('.')) {
    els.ruleFormError.hidden = false;
    els.ruleFormError.textContent = 'Enter a publisher domain such as wsj.com.';
    return;
  }
  els.ruleFormError.hidden = true;
  const existing = getDomainRule(domain);
  setDomainRule(domain, {
    strategy: els.selectRuleStrategy.value,
    paywall: existing.paywall || 'custom',
    label: existing.label || domain,
  });
  els.inputRuleDomain.value = '';
  renderRulesList();
  reapplyRules();
  showToast(`Saved a reading rule for ${domain}.`);
});

els.resetRulesBtn.addEventListener('click', () => {
  if (!window.confirm('Reset every publisher rule to the built-in defaults?')) return;
  resetDomainRules();
  renderRulesList();
  reapplyRules();
  showToast('Publisher rules reset to defaults.');
});

/* ------------------------------------------------------------------ */
/* Strategy switcher                                                   */
/* ------------------------------------------------------------------ */

function openSwitcher(domainInput) {
  const domain = String(domainInput || '').replace(/^www\./, '');
  if (!domain) return;
  state.switcherDomain = domain;
  const rule = getDomainRule(domain);
  els.switcherDomain.textContent = domain;
  els.switcherFavicon.textContent = initialFor(domain);
  els.switcherFavicon.style.setProperty('--fav-hue', hueFor(domain));
  els.switcherSavedNote.textContent = rule.isCustom ? 'Uses a custom rule' : 'Uses the default rule';
  renderSwitcherOptions(rule.strategy);
  openModal(els.switcherModal);
}

function renderSwitcherOptions(selected) {
  els.strategyOptionsList.innerHTML = Object.entries(STRATEGY_META).map(([key, meta]) => `
    <button type="button" class="strategy-option${key === selected ? ' selected' : ''}" data-strategy="${esc(key)}" role="radio" aria-checked="${key === selected}">
      <span class="strategy-radio" aria-hidden="true"></span>
      <span>
        <span class="strategy-option-title">${esc(meta.label)}${key === selected ? '<span class="strategy-current-tag">Current</span>' : ''}</span>
        <span class="strategy-option-desc">${esc(meta.desc)}</span>
      </span>
    </button>
  `).join('');
}

els.strategyOptionsList.addEventListener('click', (event) => {
  const option = event.target.closest('[data-strategy]');
  if (!option) return;
  const domain = state.switcherDomain;
  const rule = getDomainRule(domain);
  setDomainRule(domain, { strategy: option.dataset.strategy, paywall: rule.paywall, label: rule.label });
  renderSwitcherOptions(option.dataset.strategy);
  els.switcherSavedNote.textContent = `Saved for ${domain}`;
  reapplyRules();
  showToast(`${domain} now opens with ${STRATEGY_META[option.dataset.strategy]?.label || option.dataset.strategy}.`);
});

els.closeSwitcherBtn.addEventListener('click', () => closeModal(els.switcherModal));
els.closeSwitcherDoneBtn.addEventListener('click', () => closeModal(els.switcherModal));

/* ------------------------------------------------------------------ */
/* Customize modal                                                     */
/* ------------------------------------------------------------------ */

function orderedAllTopics() {
  const settings = getSettings();
  const all = getAllTopics();
  const byId = new Map(all.map((topic) => [topic.id, topic]));
  const ordered = [];
  for (const id of settings.topicOrder) {
    const topic = byId.get(id);
    if (topic && !topic.sports && !topic.hiddenFromBar && !ordered.includes(topic)) ordered.push(topic);
  }
  for (const topic of all) {
    if (!topic.sports && !topic.hiddenFromBar && !ordered.includes(topic)) ordered.push(topic);
  }
  return ordered;
}

function renderTopicsSettings() {
  const settings = getSettings();
  const topics = orderedAllTopics();
  els.topicsSettingsList.innerHTML = topics.map((topic, index) => {
    const visible = !settings.hiddenTopics.includes(topic.id);
    return `<div class="setting-row" data-setting-topic="${esc(topic.id)}">
      <div class="setting-order">
        <button type="button" class="order-btn" data-move="${esc(topic.id)}" data-direction="-1" aria-label="Move ${esc(topic.label)} up" ${index === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="order-btn" data-move="${esc(topic.id)}" data-direction="1" aria-label="Move ${esc(topic.label)} down" ${index === topics.length - 1 ? 'disabled' : ''}>↓</button>
      </div>
      <label class="setting-check">
        <input type="checkbox" data-topic-visible="${esc(topic.id)}" ${visible ? 'checked' : ''}>
        <span class="setting-label">${esc(topic.label)}</span>
        ${topic.custom ? '<span class="setting-tag">custom</span>' : ''}
      </label>
      ${topic.custom ? `<button type="button" class="setting-delete" data-delete-topic="${esc(topic.id)}">Delete</button>` : ''}
    </div>`;
  }).join('');
}

function renderTopicSourceChecklist() {
  const query = state.newTopicSearch.trim().toLowerCase();
  const feeds = allFeeds().filter((feed) => {
    if (feed.aggregator) return false;
    if (!query) return true;
    return feed.name.toLowerCase().includes(query) || feed.domain.toLowerCase().includes(query);
  });
  if (!feeds.length) {
    els.topicSourceChecklist.innerHTML = '<p class="source-empty">No sources match that filter.</p>';
    return;
  }
  const groups = new Map();
  for (const feed of feeds) {
    if (!groups.has(feed.group)) groups.set(feed.group, []);
    groups.get(feed.group).push(feed);
  }
  els.topicSourceChecklist.innerHTML = [...groups.entries()].map(([group, groupFeeds]) => `
    <div class="source-group-title">${esc(group)}</div>
    ${groupFeeds.map((feed) => `<label class="source-check-row">
      <input type="checkbox" data-topic-source="${esc(feed.id)}" ${state.newTopicSelection.has(feed.id) ? 'checked' : ''}>
      <span>${esc(feed.name)}</span>
      <span class="source-check-domain">${esc(feed.domain)}</span>
    </label>`).join('')}
  `).join('');
}

function renderSourcesCatalog() {
  const settings = getSettings();
  const disabled = new Set(settings.disabledFeeds);
  const query = state.sourceSearch.trim().toLowerCase();
  const catalogFeeds = allFeeds().filter((feed) => !feed.aggregator);
  const feeds = catalogFeeds.filter((feed) => {
    if (!query) return true;
    return feed.name.toLowerCase().includes(query) || feed.domain.toLowerCase().includes(query);
  });
  const enabledCount = catalogFeeds.filter((feed) => !disabled.has(feed.id)).length;
  els.sourcesCount.textContent = `${enabledCount}/${catalogFeeds.length} enabled`;
  if (!feeds.length) {
    els.sourcesCatalog.innerHTML = '<p class="source-empty">No sources match that filter.</p>';
    return;
  }
  const groups = new Map();
  for (const feed of feeds) {
    if (!groups.has(feed.group)) groups.set(feed.group, []);
    groups.get(feed.group).push(feed);
  }
  els.sourcesCatalog.innerHTML = [...groups.entries()].map(([group, groupFeeds]) => `
    <div class="source-group-title">${esc(group)}</div>
    ${groupFeeds.map((feed) => `<div class="source-catalog-row">
      <input type="checkbox" id="source-${esc(feed.id)}" data-source-toggle="${esc(feed.id)}" ${disabled.has(feed.id) ? '' : 'checked'}>
      <label class="source-catalog-main" for="source-${esc(feed.id)}">
        <span class="source-catalog-name">${esc(feed.name)}</span>
        <span class="source-catalog-domain">${esc(feed.domain)}</span>
      </label>
      <button type="button" class="source-open-btn" data-open-source="${esc(feed.id)}">Latest</button>
      ${feed.custom ? `<button type="button" class="source-remove-btn" data-remove-source="${esc(feed.id)}">Remove</button>` : ''}
    </div>`).join('')}
  `).join('');
}

function switchCustomizePanel(panel) {
  els.tabButtons.forEach((button) => {
    const active = button.dataset.panel === panel;
    button.classList.toggle('active', active);
    button.setAttribute('aria-selected', String(active));
  });
  els.panelTopics.hidden = panel !== 'topics';
  els.panelNewTopic.hidden = panel !== 'new-topic';
  els.panelSources.hidden = panel !== 'sources';
  if (panel === 'sources') renderSourcesCatalog();
  if (panel === 'new-topic') renderTopicSourceChecklist();
}

function openCustomize(panel = 'topics') {
  closeMenu();
  state.newTopicSearch = '';
  state.sourceSearch = '';
  els.topicSourceSearch.value = '';
  els.sourceSearch.value = '';
  els.newTopicError.hidden = true;
  els.newSourceError.hidden = true;
  renderTopicsSettings();
  renderTopicSourceChecklist();
  renderSourcesCatalog();
  switchCustomizePanel(panel);
  openModal(els.customizeModal);
}

els.openCustomizeBtn.addEventListener('click', () => openCustomize('topics'));
els.closeCustomizeBtn.addEventListener('click', () => closeModal(els.customizeModal));
// The Reload app button is wired in index.html so it also works when the
// cached app.js is older than the page.
els.closeCustomizeDoneBtn.addEventListener('click', () => closeModal(els.customizeModal));

els.tabButtons.forEach((button) => {
  button.addEventListener('click', () => switchCustomizePanel(button.dataset.panel));
});

els.topicsSettingsList.addEventListener('change', (event) => {
  const checkbox = event.target.closest('[data-topic-visible]');
  if (!checkbox) return;
  const settings = getSettings();
  const id = checkbox.dataset.topicVisible;
  const hidden = new Set(settings.hiddenTopics);
  if (checkbox.checked) hidden.delete(id);
  else hidden.add(id);
  saveSettings({ hiddenTopics: [...hidden] });
  renderTopicsSettings();
  renderTopicsBar();
  if (hidden.has(state.topicId)) {
    const first = getVisibleTopics()[0];
    if (first) loadTopic(first.id);
  }
});

els.topicsSettingsList.addEventListener('click', (event) => {
  const move = event.target.closest('[data-move]');
  if (move) {
    const topics = orderedAllTopics();
    const index = topics.findIndex((topic) => topic.id === move.dataset.move);
    const direction = Number(move.dataset.direction);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= topics.length) return;
    [topics[index], topics[target]] = [topics[target], topics[index]];
    saveSettings({ topicOrder: topics.map((topic) => topic.id) });
    renderTopicsSettings();
    renderTopicsBar();
    return;
  }

  const remove = event.target.closest('[data-delete-topic]');
  if (remove) {
    const id = remove.dataset.deleteTopic;
    if (!window.confirm('Delete this custom topic? Your sources and rules stay intact.')) return;
    removeCustomTopic(id);
    renderTopicsSettings();
    if (id === state.topicId) {
      const first = getVisibleTopics()[0];
      if (first) loadTopic(first.id);
    } else {
      renderTopicsBar();
    }
    showToast('Custom topic deleted.');
  }
});

/* New topic form */

function fillPresets() {
  els.selectTopicPreset.innerHTML = '<option value="">Choose a preset or write your own…</option>' + TOPIC_PRESETS.map((preset, index) => (
    `<option value="${index}">${esc(preset.label)}</option>`
  )).join('');
}

els.selectTopicPreset.addEventListener('change', () => {
  const preset = TOPIC_PRESETS[Number(els.selectTopicPreset.value)];
  if (!preset) return;
  els.inputTopicLabel.value = preset.label;
  els.inputTopicKeywords.value = preset.keywords.join(', ');
  state.newTopicSelection = new Set(preset.feeds);
  renderTopicSourceChecklist();
});

els.topicSourceSearch.addEventListener('input', () => {
  state.newTopicSearch = els.topicSourceSearch.value;
  renderTopicSourceChecklist();
});

els.topicSourceChecklist.addEventListener('change', (event) => {
  const checkbox = event.target.closest('[data-topic-source]');
  if (!checkbox) return;
  if (checkbox.checked) state.newTopicSelection.add(checkbox.dataset.topicSource);
  else state.newTopicSelection.delete(checkbox.dataset.topicSource);
});

els.selectVisibleSourcesBtn.addEventListener('click', () => {
  const query = state.newTopicSearch.trim().toLowerCase();
  allFeeds()
    .filter((feed) => !query || feed.name.toLowerCase().includes(query) || feed.domain.toLowerCase().includes(query))
    .forEach((feed) => state.newTopicSelection.add(feed.id));
  renderTopicSourceChecklist();
});

els.clearVisibleSourcesBtn.addEventListener('click', () => {
  const query = state.newTopicSearch.trim().toLowerCase();
  allFeeds()
    .filter((feed) => !query || feed.name.toLowerCase().includes(query) || feed.domain.toLowerCase().includes(query))
    .forEach((feed) => state.newTopicSelection.delete(feed.id));
  renderTopicSourceChecklist();
});

els.addTopicForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const label = els.inputTopicLabel.value.trim();
  const keywords = els.inputTopicKeywords.value.split(',').map((keyword) => keyword.trim()).filter(Boolean);
  if (!label) {
    els.newTopicError.hidden = false;
    els.newTopicError.textContent = 'Give your topic a label.';
    return;
  }
  if (!state.newTopicSelection.size) {
    els.newTopicError.hidden = false;
    els.newTopicError.textContent = 'Choose at least one source for this topic.';
    return;
  }
  els.newTopicError.hidden = true;
  els.newTopicSpinner.hidden = false;
  els.newTopicSubmitBtn.disabled = true;

  const result = addCustomTopic({
    label,
    title: label,
    keywords,
    feeds: [...state.newTopicSelection],
  });

  els.newTopicSpinner.hidden = true;
  els.newTopicSubmitBtn.disabled = false;

  if (!result.ok) {
    els.newTopicError.hidden = false;
    els.newTopicError.textContent = result.error;
    return;
  }

  els.inputTopicLabel.value = '';
  els.inputTopicKeywords.value = '';
  els.selectTopicPreset.value = '';
  state.newTopicSelection.clear();
  closeModal(els.customizeModal);
  renderTopicsBar();
  loadTopic(result.topic.id);
  showToast(`Created the “${result.topic.title}” topic.`);
});

/* Sources */

els.sourceSearch.addEventListener('input', () => {
  state.sourceSearch = els.sourceSearch.value;
  renderSourcesCatalog();
});

els.sourcesCatalog.addEventListener('change', (event) => {
  const checkbox = event.target.closest('[data-source-toggle]');
  if (!checkbox) return;
  const settings = getSettings();
  const disabled = new Set(settings.disabledFeeds);
  if (checkbox.checked) disabled.delete(checkbox.dataset.sourceToggle);
  else disabled.add(checkbox.dataset.sourceToggle);
  saveSettings({ disabledFeeds: [...disabled] });
  const feed = getFeed(checkbox.dataset.sourceToggle);
  els.sourceLibraryStatus.textContent = `${feed?.name || 'Source'} ${checkbox.checked ? 'enabled' : 'disabled'}.`;
  renderSourcesCatalog();
});

els.sourcesCatalog.addEventListener('click', (event) => {
  const open = event.target.closest('[data-open-source]');
  if (open) {
    closeModal(els.customizeModal);
    openSourceView(open.dataset.openSource);
    return;
  }
  const button = event.target.closest('[data-remove-source]');
  if (!button) return;
  const feed = getFeed(button.dataset.removeSource);
  if (!feed) return;
  if (!window.confirm(`Remove ${feed.name} from your source library?`)) return;
  removeCustomFeed(feed.id);
  renderSourcesCatalog();
  els.sourceLibraryStatus.textContent = `${feed.name} removed.`;
  showToast(`${feed.name} removed from the library.`);
});

els.addSourceForm.addEventListener('submit', (event) => {
  event.preventDefault();
  const name = els.inputSourceName.value.trim();
  const url = els.inputSourceUrl.value.trim();
  const result = addCustomFeed({ name, url });
  if (!result.ok) {
    els.newSourceError.hidden = false;
    els.newSourceError.textContent = result.error;
    return;
  }
  els.newSourceError.hidden = true;
  els.inputSourceName.value = '';
  els.inputSourceUrl.value = '';
  renderSourcesCatalog();
  els.sourceLibraryStatus.textContent = `${result.feed.name} added. Select it inside a custom topic to use it.`;
  showToast(`${result.feed.name} added to your library.`);
});

/* ------------------------------------------------------------------ */
/* Quick URL                                                           */
/* ------------------------------------------------------------------ */

function parseUrlInput(raw) {
  let value = String(raw || '').trim();
  if (!value) return null;
  if (!/^[a-z][a-z0-9+.-]*:\/\//i.test(value)) value = `https://${value}`;
  try {
    const url = new URL(value);
    if (!/^https?:$/.test(url.protocol)) return null;
    if (!url.hostname.includes('.')) return null;
    return url;
  } catch {
    return null;
  }
}

function updateQuickUrlPreview() {
  const parsed = parseUrlInput(els.inputQuickUrl.value);
  els.quickUrlClearBtn.hidden = !els.inputQuickUrl.value;
  els.quickUrlError.hidden = true;
  els.quickUrlOpenBtn.disabled = !parsed;

  if (!parsed) {
    els.quickUrlBanner.hidden = true;
    els.quickUrlRememberDomain.textContent = 'this site';
    els.quickUrlHint.textContent = 'Paste a full article URL to see its saved rule.';
    return;
  }

  const domain = parsed.hostname.replace(/^www\./, '');
  const rule = getDomainRule(domain);
  const chosen = els.quickUrlStrategySelect.value;
  const effectiveStrategy = chosen === 'auto' ? rule.strategy : chosen;
  const meta = STRATEGY_META[effectiveStrategy] || STRATEGY_META.direct;

  els.quickUrlBanner.hidden = false;
  els.quickUrlDomainName.textContent = domain;
  els.quickUrlFavicon.textContent = initialFor(domain);
  els.quickUrlFavicon.style.setProperty('--fav-hue', hueFor(domain));
  els.quickUrlBadge.textContent = meta.badge;
  els.quickUrlBadge.className = `badge ${effectiveStrategy === 'archive_is' || effectiveStrategy === 'wayback' ? 'badge-checking' : effectiveStrategy === 'direct' ? 'badge-free' : 'badge-bypassed'}`;
  els.quickUrlRuleSource.textContent = rule.isCustom ? 'Custom rule' : 'Default rule';
  els.quickUrlRememberDomain.textContent = domain;
  els.quickUrlHint.textContent = chosen === 'auto'
    ? `Uses the saved rule for ${domain}: ${STRATEGY_META[rule.strategy]?.label || rule.strategy}.`
    : meta.desc;
}

function openQuickUrl() {
  closeMenu();
  state.quickUrlTouched = false;
  els.quickUrlError.hidden = true;
  els.quickUrlForm.reset();
  els.quickUrlRemember.checked = false;
  els.quickUrlStrategySelect.innerHTML = strategyOptions('auto', true);
  els.quickUrlStrategySelect.value = 'auto';
  els.inputQuickUrl.value = '';
  updateQuickUrlPreview();
  openModal(els.quickUrlModal);
  setTimeout(() => els.inputQuickUrl.focus(), 60);
}

els.openQuickUrlBtn.addEventListener('click', openQuickUrl);
els.closeQuickUrlBtn.addEventListener('click', () => closeModal(els.quickUrlModal));
els.closeQuickUrlDoneBtn.addEventListener('click', () => closeModal(els.quickUrlModal));

els.inputQuickUrl.addEventListener('input', updateQuickUrlPreview);
els.quickUrlStrategySelect.addEventListener('change', () => {
  state.quickUrlTouched = true;
  updateQuickUrlPreview();
});

els.quickUrlClearBtn.addEventListener('click', () => {
  els.inputQuickUrl.value = '';
  updateQuickUrlPreview();
  els.inputQuickUrl.focus();
});

els.quickUrlPasteBtn.addEventListener('click', async () => {
  try {
    const text = await navigator.clipboard.readText();
    if (!text) return;
    els.inputQuickUrl.value = text.trim();
    state.quickUrlTouched = false;
    els.quickUrlStrategySelect.value = 'auto';
    updateQuickUrlPreview();
  } catch {
    els.quickUrlError.hidden = false;
    els.quickUrlError.textContent = 'Clipboard access was blocked. Paste the link into the field instead.';
  }
});

els.quickUrlForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const parsed = parseUrlInput(els.inputQuickUrl.value);
  if (!parsed) {
    els.quickUrlError.hidden = false;
    els.quickUrlError.textContent = 'Enter a valid http:// or https:// article URL.';
    return;
  }
  const domain = parsed.hostname.replace(/^www\./, '');
  const rule = getDomainRule(domain);
  const chosen = els.quickUrlStrategySelect.value;
  const strategy = chosen === 'auto' ? rule.strategy : chosen;

  if (els.quickUrlRemember.checked) {
    setDomainRule(domain, { strategy, paywall: rule.paywall, label: rule.label });
    reapplyRules();
  }

  els.quickUrlOpenBtn.disabled = true;
  try {
    closeModal(els.quickUrlModal);
    openReader({
      url: parsed.href,
      title: `Article on ${domain}`,
      source: domain,
      domain,
      pubDate: '',
      summary: '',
    });
  } finally {
    els.quickUrlOpenBtn.disabled = false;
  }
});

/* ------------------------------------------------------------------ */
/* Export & install                                                    */
/* ------------------------------------------------------------------ */

function downloadSettings() {
  const payload = exportSettings();
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'newsreader-settings.json';
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  showToast('Settings exported as JSON.');
}

els.exportSettingsBtn.addEventListener('click', () => { closeMenu(); downloadSettings(); });
els.exportSettingsModalBtn.addEventListener('click', downloadSettings);

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  state.installPrompt = event;
  els.installAppBtn.style.display = 'flex';
});

els.installAppBtn.addEventListener('click', async () => {
  closeMenu();
  if (!state.installPrompt) {
    showToast('Use your browser menu and choose “Install app” or “Add to Home Screen”.');
    return;
  }
  state.installPrompt.prompt();
  await state.installPrompt.userChoice;
  state.installPrompt = null;
  els.installAppBtn.style.display = 'none';
});

window.addEventListener('appinstalled', () => {
  state.installPrompt = null;
  els.installAppBtn.style.display = 'none';
  showToast('Tawin Newsreader installed.');
});


/* ------------------------------------------------------------------ */
/* Reader events                                                       */
/* ------------------------------------------------------------------ */

els.readerBackBtn.addEventListener('click', readerBack);
els.readerCloseBtn.addEventListener('click', closeReader);

els.readerChapterSelect?.addEventListener('change', (event) => {
  if (state.listeningActive) stopReaderSpeech();
  const index = Number(event.target.value) || 0;
  renderLibraryChapter(state.readerLibraryDoc, index);
  persistLibraryChapter(index);
});

els.readerPrevChapter?.addEventListener('click', () => {
  if (!state.readerChapters.length) return;
  const index = Math.max(0, state.readerChapterIndex - 1);
  if (state.listeningActive) stopReaderSpeech();
  renderLibraryChapter(state.readerLibraryDoc, index);
  persistLibraryChapter(index);
});

els.readerNextChapter?.addEventListener('click', () => {
  if (!state.readerChapters.length) return;
  const index = Math.min(state.readerChapters.length - 1, state.readerChapterIndex + 1);
  if (state.listeningActive) stopReaderSpeech();
  renderLibraryChapter(state.readerLibraryDoc, index);
  persistLibraryChapter(index);
});

document.getElementById('syncMenuBtn')?.addEventListener('click', syncOpen);
document.getElementById('closeSyncBtn')?.addEventListener('click', () => closeModal(els.syncModal));
els.syncModal?.addEventListener('click', (event) => {
  if (event.target === els.syncModal) closeModal(els.syncModal);
});
document.getElementById('syncGenerateBtn')?.addEventListener('click', syncGenerateCode);
document.getElementById('syncCopyBtn')?.addEventListener('click', async () => {
  const code = syncCode();
  if (!code) return;
  try { await navigator.clipboard.writeText(code); showToast('Sync code copied.'); }
  catch { showToast(code); }
});
document.getElementById('syncUseCodeBtn')?.addEventListener('click', () => {
  const value = String(els.syncCodeInput?.value || '').trim().toLowerCase();
  if (!/^[a-z0-9_-]{6,32}$/.test(value)) { syncSetStatus('That code is not valid.'); return; }
  safeSet(SYNC_CODE_KEY, value);
  syncSetStatus('Code saved. Tap Sync now.');
});
document.getElementById('syncNowBtn')?.addEventListener('click', syncNow);

document.getElementById('sourceHealthBtn')?.addEventListener('click', openSourceHealth);
document.getElementById('closeSourceHealthBtn')?.addEventListener('click', () => closeModal(els.sourceHealthModal));
els.sourceHealthModal?.addEventListener('click', (event) => {
  if (event.target === els.sourceHealthModal) closeModal(els.sourceHealthModal);
});
document.getElementById('checkRadioHealthBtn')?.addEventListener('click', checkRadioHealth);

['wheel', 'touchstart'].forEach((eventName) => {
  els.readerScroll?.addEventListener(eventName, () => {
    readerFollow = false;
    readerHighlighterInstance?.setFollow(false);
  }, { passive: true });
});
els.readerScroll?.addEventListener('keydown', (event) => {
  if (['PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(event.key)) {
    readerFollow = false;
    readerHighlighterInstance?.setFollow(false);
  }
});

document.getElementById('listenPreviewBtn')?.addEventListener('click', previewSelectedVoice);

els.globalSearchBtn?.addEventListener('click', openGlobalSearch);
document.getElementById('closeGlobalSearchBtn')?.addEventListener('click', closeGlobalSearch);
els.globalSearchModal?.addEventListener('click', (event) => {
  if (event.target === els.globalSearchModal) closeGlobalSearch();
});
els.globalSearchInput?.addEventListener('input', () => {
  clearTimeout(globalSearchTimer);
  const value = els.globalSearchInput.value;
  globalSearchTimer = setTimeout(() => renderGlobalSearch(value), 140);
});
els.globalSearchResults?.addEventListener('click', (event) => {
  const result = event.target.closest('[data-search-kind]');
  if (!result) return;
  openGlobalSearchResult(result.dataset.searchKind, result.dataset.searchId);
});

/* Add Shows (podcast directory) */
els.addShowsInput?.addEventListener('input', (event) => {
  scheduleAddShowsSearch(event.target.value || '');
});
els.addShowsInput?.addEventListener('keydown', (event) => {
  if (event.key !== 'Enter') return;
  event.preventDefault();
  const first = state.addShowsResults.find((item) => !myPodcastsShowFor(item));
  if (first) followDirectoryShow(first);
});
els.addShowsResults?.addEventListener('click', async (event) => {
  const addButton = event.target.closest('[data-add-show]');
  if (addButton) {
    const item = state.addShowsResults[Number(addButton.dataset.addShow)];
    if (!item) return;
    const existing = myPodcastsShowFor(item);
    if (existing) {
      const removed = await removeShowFromLibrary(existing.id, { confirmRemove: false, render: false, toast: false });
      if (removed) {
        state.addShowsRemoved += 1;
        renderAddShowsResults();
      }
    } else {
      followDirectoryShow(item);
    }
    return;
  }
  const row = event.target.closest('[data-add-show-row]');
  if (!row) return;
  const item = state.addShowsResults[Number(row.dataset.addShowRow)];
  if (!item) return;
  const existing = findShowInLibrary(item);
  if (existing) openShowFromAddShows(existing.id);
  else followDirectoryShow(item);
});
document.getElementById('addShowsDoneBtn')?.addEventListener('click', () => closeAddShows());
document.getElementById('closeAddShowsBtn')?.addEventListener('click', () => closeAddShows());
document.getElementById('afterDarkForm')?.addEventListener('submit', submitAfterDarkGate);
document.getElementById('closeAfterDarkBtn')?.addEventListener('click', () => closeAfterDarkGate());
document.getElementById('afterDarkCancel')?.addEventListener('click', () => closeAfterDarkGate());
document.getElementById('closePodcastAiBtn')?.addEventListener('click', () => closeModal(document.getElementById('podcastAiModal')));
document.getElementById('podcastAiRunBtn')?.addEventListener('click', () => {
  if (!podcastAiEpisode) return;
  const language = document.getElementById('podcastAiLanguage')?.value || 'english';
  const modelKey = document.getElementById('podcastAiModel')?.value || 'tiny';
  startPodcastAiForEpisode(podcastAiEpisode, language, { force: true, modelKey });
});
document.getElementById('podcastAiLanguage')?.addEventListener('change', (event) => {
  const language = event.target?.value === 'malay' ? 'malay' : 'english';
  safeSet('newsreader_podcast_ai_language_v1', language);
  const modelKey = document.getElementById('podcastAiModel')?.value || 'tiny';
  if (podcastAiEpisode) startPodcastAiForEpisode(podcastAiEpisode, language, { modelKey });
});
document.getElementById('podcastAiModel')?.addEventListener('change', (event) => {
  const modelKey = selectedPodcastAiModelKey(event.target?.value);
  safeSet('newsreader_podcast_ai_model_v2', modelKey);
  const language = document.getElementById('podcastAiLanguage')?.value === 'malay' ? 'malay' : 'english';
  if (podcastAiEpisode) startPodcastAiForEpisode(podcastAiEpisode, language, { modelKey });
});
document.querySelector('[data-import-opml]')?.addEventListener('click', () => document.getElementById('opmlInput')?.click());
document.querySelector('[data-add-podcast-link]')?.addEventListener('click', () => addPodcastFromPrompt());
els.addShowsLinkForm?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = els.addShowsLinkInput;
  const status = els.addShowsLinkStatus;
  const value = (input?.value || '').trim();
  if (!value || state.addShowsLinkBusy) return;
  state.addShowsLinkBusy = true;
  if (els.addShowsLinkBtn) els.addShowsLinkBtn.disabled = true;
  if (status) { status.hidden = false; status.textContent = 'Adding…'; }
  try {
    const show = await buildShowFromLink(value);
    const existing = findShowInLibrary(show);
    if (existing && isShowFollowed(existing)) {
      if (status) status.textContent = `“${existing.name}” is already in your library.`;
    } else if (existing) {
      followPodcastShow(existing.id);
      state.addShowsAdded += 1;
      if (input) input.value = '';
      if (status) status.textContent = `Added “${existing.name}”.`;
      renderAddShowsResults();
    } else {
      persistCustomPodcast(show);
      state.addShowsAdded += 1;
      if (input) input.value = '';
      if (status) status.textContent = `Added “${show.name}”.`;
      renderAddShowsResults();
    }
  } catch (error) {
    if (status) status.textContent = error?.message || 'Could not add that podcast. Check the link and try again.';
  } finally {
    state.addShowsLinkBusy = false;
    if (els.addShowsLinkBtn) els.addShowsLinkBtn.disabled = false;
  }
});
const opmlInput = document.getElementById('opmlInput');
opmlInput?.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try {
    const count = await importOpmlFile(file);
    renderAddShowsResults();
    showToast(count
      ? `Imported ${count} show${count === 1 ? '' : 's'} from OPML.`
      : 'Those shows are already in your library.');
  } catch (error) {
    showToast(error?.message || 'Could not read that OPML file.');
  }
});

els.readerTypeBtn?.addEventListener('click', () => {
  const panel = els.readerTypePanel;
  if (!panel) return;
  panel.hidden = !panel.hidden;
  els.readerTypeBtn.setAttribute('aria-expanded', String(!panel.hidden));
});

for (const [input, key] of [
  [els.readerFontSize, 'size'],
  [els.readerLineHeight, 'line'],
  [els.readerWidth, 'width'],
  [els.readerWordSpacing, 'word'],
]) {
  input?.addEventListener('input', () => saveReaderType({ [key]: Number(input.value) }));
}

els.readerDyslexic?.addEventListener('change', () => saveReaderType({ dyslexic: Boolean(els.readerDyslexic.checked) }));
els.readerTypeResetBtn?.addEventListener('click', () => saveReaderType({ ...READER_TYPE_DEFAULT }));
els.readerSaveBtn?.addEventListener('click', saveReaderArticle);
els.readerCopyBtn?.addEventListener('click', copyReaderArticle);

document.getElementById('librarySearchInput')?.addEventListener('input', (event) => {
  state.libraryQuery = event.target.value;
  renderLibraryList();
});
document.getElementById('openLibraryBtn')?.addEventListener('click', () => {
  closeMenu();
  openLibraryModal();
});
document.getElementById('closeLibraryBtn')?.addEventListener('click', () => closeModal(libraryModal()));
document.getElementById('closeLibraryDoneBtn')?.addEventListener('click', () => closeModal(libraryModal()));
document.getElementById('libraryPickBtn')?.addEventListener('click', () => document.getElementById('libraryFileInput')?.click());
document.getElementById('libraryFileInput')?.addEventListener('change', async (event) => {
  const files = [...(event.target.files || [])];
  if (!files.length) return;
  for (const file of files) {
    try {
      libraryStatus(`Reading ${file.name}…`);
      const doc = await importFile(file);
      libraryStatus(`Added “${doc.title}”.`);
    } catch (error) {
      libraryStatus(error?.message || `Could not read ${file.name}.`, true);
    }
  }
  event.target.value = '';
  await renderLibraryList();
});
document.getElementById('libraryUrlForm')?.addEventListener('submit', async (event) => {
  event.preventDefault();
  const input = document.getElementById('libraryUrlInput');
  const button = event.target.querySelector('button[type="submit"]');
  if (button) button.disabled = true;
  try {
    const doc = await saveArticleToLibrary(input?.value || '');
    if (input) input.value = '';
    libraryStatus(`Saved “${doc.title}”.`);
    await renderLibraryList();
  } catch (error) {
    libraryStatus(error?.message || 'The article could not be saved.', true);
  } finally {
    if (button) button.disabled = false;
  }
});
document.getElementById('libraryList')?.addEventListener('click', async (event) => {
  const open = event.target.closest('[data-library-open]');
  if (open) {
    openLibraryDocument(open.dataset.libraryOpen);
    return;
  }
  const collect = event.target.closest('[data-library-collect]');
  if (collect) {
    const doc = await getDocument(collect.dataset.libraryCollect);
    if (!doc) return;
    const current = Array.isArray(doc.collections) ? doc.collections.join(', ') : '';
    const name = window.prompt('Collection name (separate multiple with commas):', current);
    if (name !== null) await setLibraryCollection(doc.id, name);
    return;
  }
  const remove = event.target.closest('[data-library-delete]');
  if (!remove) return;
  await deleteDocument(remove.dataset.libraryDelete);
  if (state.readerArticle?.libraryId === remove.dataset.libraryDelete) closeReader();
  await renderLibraryList();
});

document.getElementById('libraryCollectionSelect')?.addEventListener('change', (event) => {
  state.libraryCollection = event.target.value || 'all';
  renderLibraryList();
});

document.getElementById('readingHistoryList')?.addEventListener('click', (event) => {
  const button = event.target.closest('[data-history-open]');
  if (!button) return;
  const entry = readReadingHistory()[Number(button.dataset.historyOpen)];
  if (!entry) return;
  closeModal(libraryModal());
  openReader(entry);
});

document.getElementById('clearReadingHistoryBtn')?.addEventListener('click', () => {
  if (!window.confirm('Clear your recent reading history?')) return;
  safeSet(READING_HISTORY_KEY, '[]');
  renderReadingRoom();
});

document.getElementById('readingReminderEnabled')?.addEventListener('change', async (event) => {
  if (event.target.checked && 'Notification' in window && Notification.permission === 'default') {
    try { await Notification.requestPermission(); } catch { /* toast fallback */ }
  }
  writeReadingReminder({ enabled: event.target.checked });
});

document.getElementById('readingReminderTime')?.addEventListener('change', (event) => {
  writeReadingReminder({ time: event.target.value || '20:00', lastShown: '' });
});

document.getElementById('libraryBackupBtn')?.addEventListener('click', () => {
  backupLibrary().catch(() => showToast('Could not create the backup.'));
});

document.getElementById('libraryRestoreBtn')?.addEventListener('click', () => {
  document.getElementById('libraryRestoreInput')?.click();
});

document.getElementById('libraryRestoreInput')?.addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  try {
    await restoreLibraryBackup(file);
  } catch (error) {
    showToast(error?.message || 'Could not restore that backup.');
  }
});

els.readerShareBtn?.addEventListener('click', openShare);
els.shareAppBtn?.addEventListener('click', () => { closeMenu(); openShare(); });
els.closeShareBtn?.addEventListener('click', () => closeModal(els.shareModal));
els.shareCopyBtn?.addEventListener('click', copyShareLink);
els.shareNativeBtn?.addEventListener('click', nativeShare);

els.readerListenBtn?.addEventListener('click', () => {
  if (state.readerSpeaking) stopReaderSpeech();
  else startListening(state.readerArticle);
});

els.listenPrevBtn?.addEventListener('click', () => listeningStep(-1));
els.listenNextBtn?.addEventListener('click', () => listeningStep(1));
els.listenPlayBtn?.addEventListener('click', toggleListeningPause);
els.listenStopBtn?.addEventListener('click', stopReaderSpeech);
els.listenAutoNext?.addEventListener('change', () => {
  state.listeningAutoNext = Boolean(els.listenAutoNext.checked);
});
els.listenVoiceSelect?.addEventListener('change', () => setPiperVoice(els.listenVoiceSelect.value));
els.listenRateSelect?.addEventListener('input', () => setPiperRate(Number(els.listenRateSelect.value)));
els.listenStoriesBtn?.addEventListener('click', () => {
  closeMenu();
  const first = visibleArticleList()[0];
  if (first) startListening(first);
  else showToast('Open a desk with stories first.');
});

setupMediaSessionHandlers();

document.addEventListener('keydown', (event) => {
  if (event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
  if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
  const target = event.target;
  if (target?.closest?.('input, select, textarea, [contenteditable="true"]')) return;
  if (state.readerOpen) {
    if (!state.listeningActive) return;
    event.preventDefault();
    listeningStep(event.key === 'ArrowLeft' ? -1 : 1);
    return;
  }
  if (!els.audioDock.hidden && state.player.type) {
    event.preventDefault();
    stepPlayback(event.key === 'ArrowLeft' ? -1 : 1);
  }
});

els.readerOaBtn?.addEventListener('click', () => {
  openOa(els.readerOaBtn.dataset.oaUrl, state.readerArticle?.title);
});

els.closeOaBtn?.addEventListener('click', () => {
  if (els.oaFrame) els.oaFrame.src = 'about:blank';
  closeModal(els.oaModal);
});

els.readerArchiveBtn.addEventListener('click', () => {
  if (state.readerArticle) loadReaderContent(state.readerArticle, { archiveOnly: true });
});

els.readerRetryBtn.addEventListener('click', () => {
  if (state.readerArticle) loadReaderContent(state.readerArticle);
});

els.readerScroll.addEventListener('scroll', () => {
  const max = els.readerScroll.scrollHeight - els.readerScroll.clientHeight;
  const percent = max > 0 ? (els.readerScroll.scrollTop / max) * 100 : 0;
  els.readerProgressBar.style.width = `${Math.min(100, Math.max(0, percent))}%`;
}, { passive: true });

els.readerBody.addEventListener('click', (event) => {
  const external = event.target.closest('[data-external]');
  if (external) {
    event.preventDefault();
    const target = external.dataset.readerHref || external.getAttribute('href') || '';
    if (/^https?:/i.test(target)) window.open(target, '_blank', 'noopener');
    return;
  }
  const ideaPlay = event.target.closest('.ds-idea-play');
  if (ideaPlay) {
    event.preventDefault();
    const bookTitle = document.getElementById('readerTitle')?.textContent?.trim() || 'Deepstash lesson';
    startPlayback({
      type: 'podcast',
      id: `deepstash-${ideaPlay.dataset.ideaTitle || ''}-${(ideaPlay.dataset.ideaAudio || '').slice(-24)}`,
      title: ideaPlay.dataset.ideaTitle || 'Deepstash idea',
      kicker: `${bookTitle} · Deepstash`,
      source: ideaPlay.dataset.ideaAudio || '',
      artwork: ideaPlay.dataset.ideaArt || '',
    });
    return;
  }
  const link = event.target.closest('[data-reader-href]');
  if (!link) return;
  event.preventDefault();
  const href = link.dataset.readerHref;
  if (!/^https?:/i.test(href)) return;
  let host = '';
  try { host = new URL(href).hostname.replace(/^www\./, ''); } catch { /* ignore */ }
  openReader({
    url: href,
    title: link.textContent.trim() || href,
    source: host || 'Reader',
    domain: host,
    pubDate: '',
    summary: '',
  }, { fromLink: true });
});

els.readerBody.addEventListener('error', (event) => {
  if (event.target?.tagName === 'IMG') event.target.style.display = 'none';
}, true);

window.addEventListener('popstate', () => {
  if (state.readerOpen && !history.state?.reader) finalizeReaderClose();
});

/* ------------------------------------------------------------------ */
/* Global events                                                       */
/* ------------------------------------------------------------------ */

els.menuToggleBtn.addEventListener('click', (event) => {
  event.stopPropagation();
  toggleMenu();
});

document.addEventListener('click', (event) => {
  if (!els.headerMenu.classList.contains('open')) return;
  if (!event.target.closest('.header-menu-container')) closeMenu();
});

els.videoCloseBtn?.addEventListener('click', closeVideo);
els.videoModal?.addEventListener('click', (event) => {
  if (event.target === els.videoModal || event.target.closest('[data-close-video]')) closeVideo();
});

document.addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  if (state.videoOpen) {
    closeVideo();
    return;
  }
  if (state.readerOpen) {
    closeReader();
    return;
  }
  if (els.addShowsModal?.classList.contains('open')) {
    closeAddShows();
    return;
  }
  if (anyModalOpen()) {
    closeAllModals();
  } else {
    closeMenu();
  }
});

$$('.modal-overlay').forEach((modal) => {
  modal.addEventListener('click', (event) => {
    if (event.target !== modal) return;
    if (modal === els.addShowsModal) closeAddShows();
    else closeModal(modal);
  });
});

window.addEventListener('online', () => {
  showToast('Back online. Checking for new headlines.');
  if (getSettings().autoRefresh) pollCurrentTopic();
});
window.addEventListener('offline', () => showToast('You are offline. Saved headlines will remain available.'));

function checkDueRefresh() {
  pruneCurrentDeskNews();
  if (Date.now() - state.lastAutoPoll >= 5 * 60 * 1000) pollCurrentTopic({ forceLive: true });
  scheduleIdleCrawl();
}

document.addEventListener('visibilitychange', checkDueRefresh);
window.addEventListener('focus', checkDueRefresh);
window.addEventListener('pageshow', checkDueRefresh);

/* ------------------------------------------------------------------ */
/* Service worker                                                      */
/* ------------------------------------------------------------------ */

async function enableBackgroundCrawl(registration) {
  let enabled = false;
  try {
    if (registration.periodicSync) {
      const permission = await navigator.permissions
        .query({ name: 'periodic-background-sync' })
        .catch(() => null);
      if (permission?.state !== 'denied') {
        await registration.periodicSync.register('news-crawl', { minInterval: 10 * 60 * 1000 });
        enabled = true;
      }
    }
  } catch {
    // Periodic sync is unavailable (or the PWA is not installed yet).
  }
  try {
    if (registration.sync) {
      await registration.sync.register('news-crawl');
      enabled = true;
    }
  } catch {
    // One-off sync is unavailable on this browser.
  }
  if (enabled && !safeGet('newsreader_bg_crawl_notified')) {
    safeSet('newsreader_bg_crawl_notified', '1');
    setTimeout(() => showToast('Background news crawl is on. Desks refresh even while the app is idle.'), 2600);
  }
}

// When the app is sent to the background, ask the service worker to grab a
// quick batch of feeds before the page is frozen.
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) return;
  if (!navigator.serviceWorker?.controller) return;
  const nudgedAt = Number(safeGet('newsreader_crawl_nudge') || 0);
  if (Date.now() - nudgedAt < 3 * 60 * 1000) return;
  safeSet('newsreader_crawl_nudge', String(Date.now()));
  navigator.serviceWorker.controller.postMessage({ type: 'crawl-now' });
});

const UPDATE_RELOAD_GUARD_MS = 60 * 1000;

function hardReloadForUpdate() {
  try { sessionStorage.setItem('newsreader_auto_reload_at', String(Date.now())); } catch { /* optional */ }
  const url = new URL(location.href);
  url.searchParams.set('_v', String(Date.now()));
  location.replace(url.toString());
}

function mediaIsPlaying() {
  if (state.player?.playing) return true;
  try {
    const media = [...document.querySelectorAll('audio, video')];
    if (media.some((element) => !element.paused && !element.ended && element.readyState > 2)) return true;
  } catch { /* optional */ }
  try {
    if (window.speechSynthesis && (window.speechSynthesis.speaking || window.speechSynthesis.pending)) return true;
  } catch { /* optional */ }
  return false;
}

function updateIsBusy() {
  return Boolean(
    state.readerOpen
    || state.listeningActive
    || state.readerSpeaking
    || state.videoOpen
    || anyModalOpen()
    || mediaIsPlaying()
    // A podcast that still intends to play (buffering, stall recovery) counts
    // as busy: reloading mid-recovery would strand the episode at 0:00.
    || (state.player?.type === 'podcast' && podcastWantPlaying)
    || state.pendingListenResume,
  );
}

function applyReadyUpdate(force = false) {
  if (!state.updatePending) return false;
  // Never reload while the app is still painting its first edition. A reload
  // during boot is what makes the page appear to stop halfway and refresh.
  if (!force && Date.now() - Number(state.bootedAt || 0) < 15000) return false;
  if (!force && updateIsBusy()) return false;
  let lastReload = 0;
  try { lastReload = Number(sessionStorage.getItem('newsreader_auto_reload_at') || 0); } catch { /* optional */ }
  if (Date.now() - lastReload < UPDATE_RELOAD_GUARD_MS) return false;
  hardReloadForUpdate();
  return true;
}

function markUpdateReady(message) {
  state.updatePending = true;
  if (applyReadyUpdate()) return;
  showToast(message || 'New version downloaded. It will reload when you finish reading.');
  if (!state.updateRetryTimer) {
    const retry = () => {
      state.updateRetryTimer = null;
      if (!state.updatePending) return;
      if (applyReadyUpdate()) return;
      state.updateRetryTimer = setTimeout(retry, 15000);
    };
    state.updateRetryTimer = setTimeout(retry, 15000);
  }
}

if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
  let controllerSeen = Boolean(navigator.serviceWorker.controller);
  navigator.serviceWorker.register('./sw.js')
    .then(async (registration) => {
      await navigator.serviceWorker.ready;
      let checking = false;
      const checkForUpdate = async () => {
        if (checking || document.hidden || navigator.onLine === false) return;
        checking = true;
        try {
          await registration.update();
        } catch {
          // Offline or a flaky connection; the next check retries.
        } finally {
          checking = false;
        }
      };
      // Check every five minutes, and whenever the app comes back to the
      // foreground. Mobile browsers keep pages alive for days, so this is what
      // makes a deployed update appear without tapping Reload.
      setInterval(checkForUpdate, 5 * 60 * 1000);
      setTimeout(checkForUpdate, 3000);
      document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
          // Leaving the app is a safe moment to finish a pending update,
          // unless audio is playing.
          applyReadyUpdate();
        } else {
          checkForUpdate();
          applyReadyUpdate();
        }
      });
      window.addEventListener('pageshow', () => { checkForUpdate(); applyReadyUpdate(); });
      window.addEventListener('focus', () => { applyReadyUpdate(); });
      window.addEventListener('online', checkForUpdate);

      // A new service worker taking control is itself proof of an update,
      // including on iOS where the activation message can be missed.
      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!controllerSeen) {
          controllerSeen = true;
          return;
        }
        markUpdateReady('New version installed. Reloading…');
      });

      enableBackgroundCrawl(registration);
      navigator.serviceWorker.addEventListener('message', (event) => {
        if (event.data?.type === 'crawl-finished') {
          if (!state.readerOpen && !state.listeningActive && Date.now() - state.lastAutoPoll > 2 * 60 * 1000) {
            pollCurrentTopic({ forceLive: true });
          }
          return;
        }
        if (event.data?.type !== 'sw-updated') return;
        // The first install is already running the newest files.
        if (!controllerSeen) {
          controllerSeen = true;
          return;
        }
        markUpdateReady('New version downloaded. Reloading…');
      });
    })
    .catch((error) => {
      console.warn('Service worker registration failed', error);
    });
}

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

function boot() {
  if (location.hash === '#read') history.replaceState(null, '', location.pathname + location.search);
  loadPublisherUrls();
  loadSnapshotVersion();
  const settings = getSettings();
  state.countryCode = detectCountryCode();
  state.liveTvChannelId = safeGet('newsreader_live_tv_channel') || LIVE_TV_CHANNELS[0].id;
  loadLiveTvData();
  state.countryLayout = safeGet('newsreader_country_layout') === 'magazine' ? 'magazine' : 'list';
  if (els.countryDeskSelect) {
    els.countryDeskSelect.innerHTML = COUNTRY_DESKS
      .map((desk) => `<option value="${esc(desk.code)}">${esc(desk.name)}</option>`)
      .join('');
    els.countryDeskSelect.value = state.countryCode;
  }
  state.sort = settings.sort === 'oldest' ? 'oldest' : 'newest';
  if (settings.sort !== state.sort) saveSettings({ sort: state.sort });
  state.hideLocked = Boolean(settings.hideLocked);
  els.feedSortSelect.value = state.sort;
  els.hideLockedCheckbox.checked = state.hideLocked;
  els.autoRefreshCheckbox.checked = Boolean(settings.autoRefresh);
  els.selectRuleStrategy.innerHTML = strategyOptions('direct');
  fillPresets();
  scheduleAutoRefresh();

  initPiperControls();
  configureAudioSession();

  const savedFishingSpot = safeGet('newsreader_fishing_spot');
  if (FISHING_SPOTS.some((spot) => spot.id === savedFishingSpot)) state.fishingSpotId = savedFishingSpot;

  const savedVolume = Number(safeGet('newsreader_volume'));
  els.dockVolume.value = String(Number.isFinite(savedVolume) && savedVolume > 0 ? savedVolume : 0.8);
  els.audioPlayer.volume = Number(els.dockVolume.value);

  // Playback speed is remembered across sessions.
  const savedRate = Number(safeGet(PLAYBACK_RATE_KEY));
  applyPlaybackRate(Number.isFinite(savedRate) && savedRate >= 0.5 ? savedRate : 1);

  const lastChoice = lastPlaybackChoice();
  if (lastChoice === 'radio') restoreLastStation();
  else if (lastChoice === 'podcast') restorePodcastSession();
  wireFaviconFallback();

  loadCustomPodcasts();
  state.podcastFollowed = readFollowedShowIds();
  if (state.podcastFollowed.size && !PODCAST_GROUPS.includes('My podcasts')) PODCAST_GROUPS.push('My podcasts');
  initAfterDarkLock().catch(() => {});
  refreshDownloadCache();
  applyReaderType();
  const initial = chooseInitialTopic();
  renderTopicsBar();
  if (initial) {
    loadTopic(initial);
  } else {
    renderFeed();
  }

  checkReadingReminder();
  setInterval(checkReadingReminder, 60000);
  setTimeout(restoreListenSession, 1800);

  setInterval(() => {
    if (state.listenMode || state.sourceView) return;
    updateVisibleTimes();
    if (!state.loading && state.articles.length && !state.pendingNewCount) updateStatusLine();
  }, 60000);
}

boot();
