import { useState, useEffect, useCallback, useMemo, useRef, lazy, Suspense } from 'react'
import Globe, { hitsIslandEllipse } from './components/Globe'
import GamePanel from './components/GamePanel'
import CommandPalette, { PALETTE_SHORTCUT } from './components/CommandPalette'
import RailNav from './components/RailNav'
import Icon, { SECTION_ICON } from './components/Icon'
import GameIcon from './components/GameIcon'
import MobileNav from './components/MobileNav'
import MobileGamesSheet from './components/MobileGamesSheet'
import GameHud from './components/GameHud'
import { useIsMobile, useKeyboardInset, useTypingBar, SheetHandle, useSheet, snapHeights } from './components/MobileSheet'
import { randomGame, GAME_GROUPS, SECTION_HUBS, gamesInGroup, groupOf, menuGames } from './utils/gameRegistry'
import { playCorrect, playWrong, playWin } from './utils/sounds'
import StreakBadge from './components/StreakBadge'
import QuizHub from './components/QuizHub'
import { getDistanceInfo, computeAdjacency, distanceLabel } from './utils/geoUtils'
import { resolveAlias } from './utils/aliases'
import { geoDistance, geoCentroid, geoContains, geoBounds } from 'd3-geo'
import { feature as topoFeature } from 'topojson-client'
import { MOUNTAIN_RANGES } from './utils/mountainRanges'
import { WORLD_RIVERS } from './utils/rivers'
import { COUNTRY_INFO } from './utils/countryInfo'
import { pickDailyCountry, todayLabel } from './utils/daily'
import { getStats, recordWin, recordGiveUp } from './utils/stats'
import { useAuth } from './auth/AuthContext'
import { startSession, trackAnswer, finishGame, flushSessions, hasActiveGame, activeGame } from './utils/results'
import { routeFor, parseRoute, INFO_PAGES } from './utils/router'
import { GAME_CATALOG } from './utils/gameCatalog'
import ConfirmLeave from './components/ConfirmLeave'
import { useListTracking } from './utils/useListTracking'
import StampToast from './components/StampToast'
import GlobeFeedback from './components/GlobeFeedback'
import UserMenu from './components/UserMenu'
import RulesHint from './components/RulesHint'
import { TABLE_QUIZ_IDS, TABLE_QUIZZES } from './quizzes/tableQuizzes'
import { COUNTRY_MAP_QUIZZES, COUNTRY_MAP_IDS } from './data/countryMaps'
import { TRIPOINT_QUIZZES, TRIPOINT_IDS } from './quizzes/tripointQuizzes'
import { LANDFORM_IDS } from './quizzes/landformQuizzes'
import { DIAGRAM_IDS } from './quizzes/diagramIds'
import { COUNTRY_PAGES, COUNTRY_PAGE_IDS, COUNTRY_GAME_HOME, countryName } from './data/countryPages'
import { clearRules } from './utils/rulesStore'
import HomePage from './components/HomePage'
import Confetti from './components/Confetti'
import CompletionModal from './components/CompletionModal'
import './App.css'
import { Analytics } from "@vercel/analytics/react"
import { trackPageView } from './utils/pageViews'
import { fetchData } from './utils/fetchData'
import { t, isRo } from './i18n'

// Code-split: each game / page is loaded the first time it's opened
const HydroGlobe = lazy(() => import('./components/HydroGlobe'))
const NameAllPanel = lazy(() => import('./components/NameAllPanel'))
const SeaPanel = lazy(() => import('./components/SeaPanel'))
const LocatePanel = lazy(() => import('./components/LocatePanel'))
const BorderChainPanel = lazy(() => import('./components/BorderChainPanel'))
const MissingPanel = lazy(() => import('./components/MissingPanel'))
const SpotlightPanel = lazy(() => import('./components/SpotlightPanel'))
const SilhouettePanel = lazy(() => import('./components/SilhouettePanel'))
const CapitalDropPanel = lazy(() => import('./components/CapitalDropPanel'))
const LandmarkDropPanel = lazy(() => import('./components/LandmarkDropPanel'))
const AntipodePanel = lazy(() => import('./components/AntipodePanel'))
const DistancePanel = lazy(() => import('./components/DistancePanel'))
const ConquestPanel = lazy(() => import('./components/ConquestPanel'))
const LineUpPanel = lazy(() => import('./components/LineUpPanel'))
const TimeZonesPanel = lazy(() => import('./components/TimeZonesPanel'))
const NameAllCapitalsPanel = lazy(() => import('./components/NameAllCapitalsPanel'))
const NameAllCurrenciesPanel = lazy(() => import('./components/NameAllCurrenciesPanel'))
const NameAllLanguagesPanel = lazy(() => import('./components/NameAllLanguagesPanel'))
const NameAllMountainsPanel = lazy(() => import('./components/NameAllMountainsPanel'))
const NameAllSeasPanel = lazy(() => import('./components/NameAllSeasPanel'))
const NameAllRiversPanel = lazy(() => import('./components/NameAllRiversPanel'))
const RiverGlobe = lazy(() => import('./components/RiverGlobe'))
const HistoryMapPanel = lazy(() => import('./components/HistoryMapPanel'))
const HistoryGlobe = lazy(() => import('./components/HistoryGlobe'))
const NeighborPanel = lazy(() => import('./components/NeighborPanel'))
const ConnectionsPanel = lazy(() => import('./components/ConnectionsPanel'))
const MountainGlobe = lazy(() => import('./components/MountainGlobe'))
const NameAllSeaGlobe = lazy(() => import('./components/NameAllSeaGlobe'))
const ProfilePage = lazy(() => import('./components/ProfilePage'))
const InfoPage = lazy(() => import('./components/InfoPage'))
const TableQuiz = lazy(() => import('./components/TableQuiz'))
const CountryMapQuiz = lazy(() => import('./components/CountryMapQuiz'))
const TripointQuiz = lazy(() => import('./components/TripointQuiz'))
const LandformQuiz = lazy(() => import('./components/LandformQuiz'))
const DiagramQuiz = lazy(() => import('./components/DiagramQuiz'))
const CountryPage = lazy(() => import('./components/CountryPage'))
const CountriesHub = lazy(() => import('./components/CountriesHub'))
const GamesSection = lazy(() => import('./components/GamesSection'))
const DailyQuiz = lazy(() => import('./components/DailyQuiz'))
const HigherLower = lazy(() => import('./components/HigherLower'))
const TrueFalse = lazy(() => import('./components/TrueFalse'))
const FlagArena = lazy(() => import('./components/FlagArena'))
const SortQuiz = lazy(() => import('./components/SortQuiz'))
const Duel = lazy(() => import('./components/Duel'))
const Bluff = lazy(() => import('./components/Bluff'))
const ClassMode = lazy(() => import('./components/classroom/ClassMode'))
const Spy = lazy(() => import('./components/Spy'))
const CountryWordle = lazy(() => import('./components/CountryWordle'))
const CountryGrid = lazy(() => import('./components/CountryGrid'))
const NameChain = lazy(() => import('./components/NameChain'))

// Map data: served from /data (see `npm run fetch-maps`), remote fallback in src/data/sources.js

const DROP_TYPES = new Set(['Dependency', 'Lease', 'Occupied Territory', 'Indeterminate', 'Disputed', 'Commonwealth'])
// Always keep these even if their TYPE would normally drop them
const KEEP_ALWAYS = new Set(['Kosovo', 'Israel', 'W. Sahara', 'Antarctica'])

// Rendered on the globe but not guessable in any game
const DISPLAY_ONLY = new Set(['Greenland', 'W. Sahara', 'Antarctica', 'N. Pole'])

// Never include these regardless of TYPE
const EXCLUDE_NAMES = new Set([
  'Aruba', 'Curaçao', 'Curacao',
  'N. Cyprus', 'Northern Cyprus', 'Somaliland',
  'Abkhazia', 'South Ossetia', 'Siachen Glacier',
  'Bajo Nuevo Bank (Petrel Is.)', 'Serranilla Bank', 'Scarborough Reef',
  'Indian Ocean Ter.',
  // French overseas departments (TYPE "Country" in Natural Earth but not sovereign states)
  'French Guiana', 'Guadeloupe', 'Martinique', 'Mayotte', 'Réunion',
  // Special administrative regions
  'Hong Kong', 'Macao',
  // Other territories that slip through
  'Puerto Rico',
  // Small dependent territories
  'Guernsey', 'Isle of Man', 'Jersey',
  'Sint Maarten', 'Åland', 'Aland',
  'Faeroe Is.',  // likely 6th extra
])

const NAME_OVERRIDES = {
  'S. Sudan':                 'South Sudan',
  'Eq. Guinea':               'Equatorial Guinea',
  'eSwatini':                 'Eswatini',
  'Dem. Rep. Congo':          'Democratic Republic of Congo',
  'Central African Rep.':     'Central African Republic',
  'Bosnia and Herz.':         'Bosnia and Herzegovina',
  'Czech Rep.':               'Czech Republic',
  'Czechia':                  'Czech Republic',
  'Dominican Rep.':           'Dominican Republic',
  'St. Kitts and Nevis':      'Saint Kitts and Nevis',
  'St. Vin. and Gren.':       'Saint Vincent and the Grenadines',
  'Antigua and Barb.':        'Antigua and Barbuda',
  'Marshall Is.':             'Marshall Islands',
  'Solomon Is.':              'Solomon Islands',
  'São Tomé and Príncipe':    'Sao Tome and Principe',
  'São Tomé and Principe':    'Sao Tome and Principe',
  "Côte d'Ivoire":            'Ivory Coast',
  "Cote d'Ivoire":            'Ivory Coast',
  'Micronesia':               'Federated States of Micronesia',
}

// Pages that list games (no game running) — no rules hint, no "back to hub", bottom nav shown
const SECTION_PAGES = new Set(['countries', 'globe-hub', 'nameall-hub'])

// Quiz modes that render on the dedicated quiz page (no globe)
const QUIZ_MODES = new Set([
  'scramble', 'flag', 'capital', 'cap-to-country',
  'currency', 'language', 'area', 'pop-order', 'border-chain',
  'missing-vowels', 'flag-colors', 'connections', 'country-fact', 'endonyms',
  ...TABLE_QUIZ_IDS,
  ...COUNTRY_MAP_IDS,
  ...TRIPOINT_IDS,
  ...LANDFORM_IDS,
  ...DIAGRAM_IDS,
  ...COUNTRY_PAGE_IDS,
  'countries', 'globe-hub', 'nameall-hub',
  'daily-quiz', 'country-grid', 'name-chain',
  'higher-lower', 'true-false', 'country-wordle', 'scale-sort', 'duel', 'bluff', 'spy', 'class',
  'flags-pick', 'flags-sprint', 'flags-survival',
])

// Globe games that drive the globe through one generic "extras" object (see onGlobe)
const EXTRA_GLOBE_MODES = new Set(['silhouette', 'capital-drop', 'landmark-drop', 'antipodes', 'distance', 'line-up', 'time-zones', 'conquest'])
const NO_EXTRAS = {}
const EMPTY_LIST = []

const QUIZ_LABELS = {
  scramble:         '🔤 Scramble',
  flag:             '🚩 Flags Quiz',
  capital:          '🏛️ Capitals Quiz',
  'cap-to-country': '🗺️ Cap → Country',
  currency:         '💰 Currency Quiz',
  language:         '🗣️ Language Quiz',
  area:             '📏 Bigger or Smaller',
  'pop-order':      '📊 Population Rank',
  'border-chain':   '🔗 Border Chain',
  'missing-vowels': '🔡 Missing Vowels',
  'flag-colors':    '🎨 Flag Colors',
  connections:      '🔗 Connections',
  'country-fact':   '📖 Country by Fact',
  endonyms:         '🗺️ Endonyms',
  'higher-lower':   '⚖️ Higher or Lower',
  'true-false':     '✅ True or False',
  'country-wordle': '🟩 Country Wordle',
}


export default function App() {
  const [countries,      setCountries]      = useState([]) // all features (globe rendering)
  const [gameCountries,  setGameCountries]  = useState([]) // guessable subset
  const [adjacency,      setAdjacency]      = useState({})
  const [loading,    setLoading]    = useState(true)
  const [error,      setError]      = useState(null)

  // ── Refocus last input after globe interaction ───────────────────────────
  // Tracks the most recently focused <input> and restores focus on mouseup
  // when the click didn't land on an interactive element (e.g. spinning the globe).
  useEffect(() => {
    let lastInput = null
    const onFocus = (e) => {
      if (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA') {
        lastInput = e.target
      }
    }
    const onMouseUp = () => {
      if (!lastInput) return
      setTimeout(() => {
        const tag = document.activeElement?.tagName?.toLowerCase()
        if (!['input', 'textarea', 'button', 'select', 'a'].includes(tag)) {
          lastInput.focus()
        }
      }, 80)
    }
    window.addEventListener('focus', onFocus, true)
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      window.removeEventListener('focus', onFocus, true)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [])

  // ── Theme ────────────────────────────────────────────────────────────────
  // Dark theme only
  useEffect(() => { document.documentElement.setAttribute('data-theme', 'dark'); try { localStorage.removeItem('orbis-theme') } catch {} }, [])

  // ── Sound ────────────────────────────────────────────────────────────────
  // the game is silent: drop the old on/off setting
  useEffect(() => { try { localStorage.removeItem('orbis-sound') } catch {} }, [])

  // ── Daily challenges ─────────────────────────────────────────────────────

  // ── App page & profile ───────────────────────────────────────────────────
  const [page,        setPage]        = useState('home') // 'home' | 'game' | 'quiz' | 'profile'
  const [drawerOpen,     setDrawerOpen]     = useState(false)
  const [gamesSheetOpen, setGamesSheetOpen] = useState(false)   // phones: the bottom bar's "Games" tab
  const [completionStats,     setCompletionStats]     = useState(null)
  const auth = useAuth()
  const displayName = auth.profile?.username ?? (auth.user ? '…' : t('Guest'))
  const [prevPage, setPrevPage] = useState('home')
  const [passportTab, setPassportTab] = useState('visas')     // which page the passport opens at
  const openProfile = () => { if (page !== 'profile') setPrevPage(page); setPage('profile') }

  // ── Shared game mode ─────────────────────────────────────────────────────
  const [mode, setMode] = useState('mystery')
  const [gameKey, setGameKey] = useState(0)   // bumps every time a game is (re)opened

  // ── Phones: the game panel is a draggable bottom sheet over the globe ────
  const isMobile = useIsMobile()
  const kbOpen = useKeyboardInset()
  const sheet = useSheet(`${mode}-${gameKey}`)
  const panelRef = useRef(null)
  const typingH = useTypingBar(isMobile && kbOpen, panelRef)   // keyboard up → panel shrinks to the input row

  // Close any open (endless) game session whenever the player switches game or page
  useEffect(() => () => flushSessions(), [mode, page])

  // ── Mystery Country state ────────────────────────────────────────────────
  const [mystery,        setMystery]       = useState(null)
  const [mysteryGuesses, setMysteryGuesses] = useState([])
  const [gameWon,        setGameWon]       = useState(false)
  const [stats,          setStats]         = useState(getStats)
  const [practiceMode,   setPracticeMode]  = useState(false)
  const [gaveUp,         setGaveUp]        = useState(false)
  const [flyToFeature,   setFlyToFeature]  = useState(null)
  const [paletteOpen,    setPaletteOpen]   = useState(false)
  const [globeExtra,     setGlobeExtra]    = useState(NO_EXTRAS) // { guesses, highlighted, missed, soloMode, overlay, flyTo, onClick }
  const onGlobe = useCallback((x) => setGlobeExtra(x ?? NO_EXTRAS), [])

  // ── Name All Countries state ─────────────────────────────────────────────
  const [found, setFound] = useState([]) // [{ name, feature }]

  // ── Capital Quiz state ───────────────────────────────────────────────────

  // ── Cap-to-Country state ─────────────────────────────────────────────────

  // ── Flag Quiz state ──────────────────────────────────────────────────────

  // ── Border Chain state ───────────────────────────────────────────────────
  const [bcStart,   setBcStart]   = useState(null)
  const [bcEnd,     setBcEnd]     = useState(null)
  const [bcScore,   setBcScore]   = useState(0)
  const [bcHistory, setBcHistory] = useState([])

  // ── Population Order state ───────────────────────────────────────────────

  // ── Locate It state ─────────────────────────────────────────────────────
  const [locateCurrent,  setLocateCurrent]  = useState(null)
  const [locateGuessed,  setLocateGuessed]  = useState(false)
  const [locateResult,   setLocateResult]   = useState(null)  // { km, pts, isHit }
  const [locateHistory,  setLocateHistory]  = useState([])
  const [locateScore,    setLocateScore]    = useState(0)
  const [locateMarker,   setLocateMarker]   = useState(null)  // { lon, lat }
  const [locateMode,     setLocateMode]     = useState(null)  // null | 'classic' | 'sprint' | 'sudden'
  const [locateUsedSet,  setLocateUsedSet]  = useState(() => new Set())
  const [locateGameOver, setLocateGameOver] = useState(false)
  const [locateExpired,  setLocateExpired]  = useState(false) // sprint time up

  // ── Globe spin: auto-on when idle (home page, quiz pages), off during any game

  // ── Solo Map (Spotlight) state ───────────────────────────────────────────
  const [spotlightCurrentFeature, setSpotlightCurrentFeature] = useState(null)
  const [spotlightFoundNames,     setSpotlightFoundNames]     = useState([])
  const [spotlightMissedNames,    setSpotlightMissedNames]    = useState([])

  // ── Name All Capitals state ──────────────────────────────────────────────
  const [capsFound,      setCapsFound]      = useState([]) // [{name, capital, feature}]
  const [capsAllMissed,  setCapsAllMissed]  = useState([]) // features[]

  // ── Name All Currencies state ────────────────────────────────────────────
  const [currenciesFound,  setCurrenciesFound]  = useState([]) // [{currencyName, code, countries:[{name,feature}]}]
  const [currenciesMissed, setCurrenciesMissed] = useState([]) // features[]

  // ── Name All Languages state ─────────────────────────────────────────────
  const [languagesFound,  setLanguagesFound]  = useState([]) // [{language, countries:[{name,feature}]}]
  const [languagesMissed, setLanguagesMissed] = useState([]) // features[]

  // ── Mountain Ranges state ────────────────────────────────────────────────
  const mountains = MOUNTAIN_RANGES.features                   // static — no fetch needed
  const [mountainsFound,   setMountainsFound]   = useState([]) // found features
  const [mountainsMissed,  setMountainsMissed]  = useState([]) // missed features

  // ── Name All Seas state ──────────────────────────────────────────────────
  const [seasAllFound,  setSeasAllFound]  = useState([]) // found sea features
  const [seasAllMissed, setSeasAllMissed] = useState([]) // missed sea features

  // ── Name All Rivers state ────────────────────────────────────────────────
  const rivers = WORLD_RIVERS.features                 // static — no fetch needed
  const [riversFound,  setRiversFound]  = useState([]) // found river features
  const [riversMissed, setRiversMissed] = useState([]) // missed river features

  // ── History Maps state ───────────────────────────────────────────────────
  const [histAllFeatures,  setHistAllFeatures]  = useState([]) // all world features from historical GeoJSON
  const [histEuroFeatures, setHistEuroFeatures] = useState([]) // filtered European sovereign states
  const [histFound,        setHistFound]        = useState([]) // found features
  const [histMissed,       setHistMissed]       = useState([]) // missed features

  // ── Neighbor Challenge state ─────────────────────────────────────────────
  const [neighborTarget,  setNeighborTarget]  = useState(null)
  const [neighborFound,   setNeighborFound]   = useState([])
  const [neighborMissed,  setNeighborMissed]  = useState([])
  const [neighborDone,    setNeighborDone]    = useState(false)
  const [neighborScore,   setNeighborScore]   = useState(0)
  const [neighborHistory, setNeighborHistory] = useState([])

  // ── Odd One Out state ────────────────────────────────────────────────────

  // ── Bigger/Smaller (Area) state ──────────────────────────────────────────

  // ── Blind Map (Missing Countries) state ─────────────────────────────────
  const [missingHidden,      setMissingHidden]      = useState(new Set())
  const [missingMissedNames, setMissingMissedNames] = useState([])
  const [missingFound,       setMissingFound]       = useState([])
  const [missingComplete,    setMissingComplete]    = useState(false)

  // ── Seas Quiz state ──────────────────────────────────────────────────────
  const [seas,        setSeas]        = useState([])
  const [seaCurrent,  setSeaCurrent]  = useState(null)
  const [seaAnswered, setSeaAnswered] = useState(false)
  const [seaHistory,  setSeaHistory]  = useState([])
  const [seaScore,    setSeaScore]    = useState({ correct: 0, total: 0 })
  const [seaUsed,     setSeaUsed]     = useState(new Set())

  // ── Intro "game started" flags (suppress globe highlight until user clicks Start) ──
  const [seaGameStarted,      setSeaGameStarted]      = useState(false)
  const [neighborGameStarted, setNeighborGameStarted] = useState(false)
  const [seaStatus,   setSeaStatus]   = useState(null) // null | 'correct' | 'skipped'

  // ── Fetch GeoJSON ────────────────────────────────────────────────────────
  useEffect(() => {
    fetchData('countries')
      .then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() })
      .then(raw => {
        // The local copy is TopoJSON (half the download); the remote fallback is plain GeoJSON
        const data = raw.type === 'Topology' ? topoFeature(raw, raw.objects.countries) : raw
        const features = data.features
          .filter(f =>
            f.geometry &&
            (KEEP_ALWAYS.has(f.properties.NAME) || !DROP_TYPES.has(f.properties.TYPE)) &&
            !EXCLUDE_NAMES.has(f.properties.NAME)
          )
          .map(f => {
            const override = NAME_OVERRIDES[f.properties.NAME]
            if (override) f.properties.NAME = override
            return f
          })
        const game = features.filter(f => !DISPLAY_ONLY.has(f.properties.NAME))
        setCountries(features)
        setGameCountries(game)
        setAdjacency(computeAdjacency(features))
        pickMystery(game)
        setLoading(false)
      })
      .catch(e => {
        console.error(e)
        setError(t('Could not load country data. Check your internet connection.'))
        setLoading(false)
      })
  }, [])

  // ── Fetch marine polygons ────────────────────────────────────────────────
  // Waits for the country map so the two downloads don't compete on slow phones
  // (every sea game needs the globe first anyway).
  useEffect(() => {
    if (loading) return
    fetchData('marine')
      .then(r => r.json())
      .then(data => {
        // Marine polys use lowercase property names (name, scalerank)
        // Normalize to uppercase NAME so the rest of the app is consistent
        const features = data.features
          .filter(f => {
            if (!f.geometry || !f.properties.name) return false
            if (f.properties.scalerank > 3) return false
            // Exclude the five major oceans — keep only seas, gulfs, bays, channels etc.
            const name = f.properties.name.toLowerCase()
            if (name.endsWith('ocean')) return false
            if (f.properties.featurecla === 'ocean') return false
            return true
          })
          .map(f => ({
            ...f,
            properties: { ...f.properties, NAME: f.properties.name },
          }))
        setSeas(features)
        setSeaCurrent(pickNextSea(new Set(), features))
      })
      .catch(e => console.warn('Could not load marine data:', e))
  }, [loading])

  function pickMystery(features, practice = false) {
    const pool = features ?? gameCountries
    if (practice) {
      setMystery(pool[Math.floor(Math.random() * pool.length)])
    } else {
      setMystery(pickDailyCountry(pool))
    }
  }


  // ── Sea Quiz: pick next sea ──────────────────────────────────────────────
  function pickNextSea(used, pool) {
    const p = pool ?? seas
    const eligible = p.filter(f => !used.has(f.properties.NAME))
    if (!eligible.length) return null
    return eligible[Math.floor(Math.random() * eligible.length)]
  }

  // ── Sea Quiz handlers ────────────────────────────────────────────────────
  const handleSeaCorrect = useCallback(() => {
    if (!seaCurrent) return
    const name = seaCurrent.properties.NAME
    if (!seaAnswered) {
      setSeaScore(s => ({ correct: s.correct + 1, total: s.total + 1 }))
      setSeaHistory(h => [...h, { name, correct: true }])
      setSeaStatus('correct')
      trackAnswer('seas', null, true, 10, name)
      playCorrect()
      setTimeout(() => {
        setSeaStatus(null)
        const newUsed = new Set(seaUsed).add(name)
        setSeaUsed(newUsed)
        setSeaAnswered(false)
        setSeaCurrent(pickNextSea(newUsed))
      }, 700)
    } else {
      const newUsed = new Set(seaUsed).add(name)
      setSeaUsed(newUsed)
      setSeaAnswered(false)
      setSeaStatus(null)
      setSeaCurrent(pickNextSea(newUsed))
    }
  }, [seaCurrent, seaAnswered, seaUsed, seas])

  const handleSeaSkip = useCallback(() => {
    if (!seaCurrent || seaAnswered) return
    const name = seaCurrent.properties.NAME
    setSeaScore(s => ({ ...s, total: s.total + 1 }))
    setSeaHistory(h => [...h, { name, correct: false }])
    setSeaAnswered(true)
    setSeaStatus('skipped')
    trackAnswer('seas', null, false, 0, name)
    playWrong()
  }, [seaCurrent, seaAnswered])

  const handleSeaNewGame = useCallback(() => {
    startSession('seas')
    const fresh = new Set()
    setSeaUsed(fresh)
    setSeaScore({ correct: 0, total: 0 })
    setSeaHistory([])
    setSeaAnswered(false)
    setSeaStatus(null)
    setSeaCurrent(pickNextSea(fresh))
  }, [seas])


  // ── Fly to sea when it changes ───────────────────────────────────────────
  useEffect(() => {
    if (mode === 'seas' && seaCurrent) {
      setFlyToFeature({ ...seaCurrent, _ts: Date.now() })
    }
  }, [seaCurrent, mode])


  // ── Border Chain handlers ────────────────────────────────────────────────
  const pickBcPair = useCallback(() => {
    // Only use countries that have at least one land border
    const landlocked = gameCountries.filter(f => {
      const nb = adjacency[f.properties.NAME]
      return nb && nb.size > 0
    })
    if (landlocked.length < 2) return

    // Convert adjacency Sets to plain arrays for BFS
    const adjMap = {}
    for (const [k, v] of Object.entries(adjacency)) adjMap[k] = [...v]

    // BFS helper
    const bfs = (start, end) => {
      if (start === end) return 0
      const visited = new Set([start])
      let frontier = [start]
      let dist = 0
      while (frontier.length) {
        dist++
        const next = []
        for (const node of frontier) {
          for (const nb of (adjMap[node] ?? [])) {
            if (nb === end) return dist
            if (!visited.has(nb)) { visited.add(nb); next.push(nb) }
          }
        }
        frontier = next
      }
      return Infinity
    }

    // Pick a random start, then find a country 3-7 hops away
    for (let attempt = 0; attempt < 50; attempt++) {
      const start = landlocked[Math.floor(Math.random() * landlocked.length)]
      const startName = start.properties.NAME
      const candidates = landlocked.filter(f => {
        const d = bfs(startName, f.properties.NAME)
        return d >= 3 && d <= 7
      })
      if (candidates.length > 0) {
        const end = candidates[Math.floor(Math.random() * candidates.length)]
        setBcStart(start)
        setBcEnd(end)
        return
      }
    }
  }, [gameCountries, adjacency])

  const handleBcWin = useCallback((pts, chain, optimal) => {
    setBcScore(s => s + pts)
    setBcHistory(h => [...h, { pts, chain, optimal }])
    trackAnswer('border-chain', null, true, pts, chain?.join('>'))
  }, [])

  const handleBcNext = useCallback(() => pickBcPair(), [pickBcPair])
  const handleBcGiveUp = useCallback(() => {
    setBcHistory(h => [...h, { pts: 0, chain: [bcStart?.properties?.NAME], optimal: null }])
    trackAnswer('border-chain', null, false, 0, `${bcStart?.properties?.NAME}>${bcEnd?.properties?.NAME}`)
  }, [bcStart, bcEnd])

  useEffect(() => {
    if (mode === 'border-chain' && gameCountries.length > 0 && Object.keys(adjacency).length > 0 && !bcStart) {
      pickBcPair()
    }
  }, [mode, gameCountries, adjacency, bcStart, pickBcPair])

  // ── Fly to midpoint between start & end when a new border-chain pair loads ─
  useEffect(() => {
    if (!bcStart || !bcEnd) return
    const [lonA, latA] = geoCentroid(bcStart)
    const [lonB, latB] = geoCentroid(bcEnd)
    // Average lon, but handle antimeridian wrap: if diff > 180° go the short way
    let dLon = lonB - lonA
    if (dLon >  180) dLon -= 360
    if (dLon < -180) dLon += 360
    const midLon = lonA + dLon / 2
    const midLat = (latA + latB) / 2
    const midFeature = {
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [midLon, midLat] },
      properties: {},
      _ts: Date.now(),
    }
    setFlyToFeature(midFeature)
  }, [bcStart, bcEnd])


  const switchMode = useCallback((m) => {
    clearRules()
    setGameKey(k => k + 1)          // remount the game panel → a brand-new instance
    setGlobeExtra(NO_EXTRAS)
    setMode(m)
    setMysteryGuesses([])
    setGameWon(false)
    setGaveUp(false)
    setFound([])
    if (m === 'mystery') pickMystery(gameCountries)
    if (m === 'border-chain') {
      setBcStart(null)
      setBcEnd(null)
      setBcScore(0)
      setBcHistory([])
    }
    if (m === 'pop-order') {
    }
    if (m === 'locate') {
      setLocateCurrent(null)
      setLocateGuessed(false)
      setLocateResult(null)
      setLocateHistory([])
      setLocateScore(0)
      setLocateMarker(null)
      setLocateMode(null)
      setLocateUsedSet(new Set())
      setLocateGameOver(false)
      setLocateExpired(false)
    }
    if (m === 'flag') {
    }
    setMissingHidden(new Set())
    setMissingMissedNames([])
    setSpotlightCurrentFeature(null)
    setSpotlightFoundNames([])
    setSpotlightMissedNames([])
    setCapsFound([])
    setCapsAllMissed([])
    setCurrenciesFound([])
    setCurrenciesMissed([])
    setLanguagesFound([])
    setLanguagesMissed([])
    setMountainsFound([])
    setMountainsMissed([])
    setSeasAllFound([])
    setSeasAllMissed([])
    setRiversFound([])
    setRiversMissed([])
    setHistFound([])
    setHistMissed([])
    setNeighborTarget(null)
    setNeighborFound([])
    setNeighborMissed([])
    setNeighborDone(false)
    setNeighborScore(0)
    setNeighborHistory([])
    setNeighborGameStarted(false)
    setSeaGameStarted(false)
    setSeaHistory([])
    setSeaScore({ correct: 0, total: 0 })
    setMissingFound([])
    setMissingComplete(false)
  }, [gameCountries])

  // ── Mystery: handle a guess ──────────────────────────────────────────────
  const handleMysteryGuess = useCallback((feature) => {
    if (gameWon || !mystery) return
    const name = feature.properties.NAME
    if (mysteryGuesses.some(g => g.name === name)) return

    setFlyToFeature({ ...feature, _ts: Date.now() })

    if (name === mystery.properties.NAME) {
      setMysteryGuesses(prev => [...prev, { name, km: 0, color: '#22c55e', angle: 0, isAdjacent: false, feature }])
      setGameWon(true)
      playWin()
      if (!practiceMode) {
        setStats(recordWin())
      }
      const guesses = mysteryGuesses.length + 1
      startSession('mystery')
      trackAnswer('mystery', name, true, Math.max(100, 1100 - guesses * 100))
      finishGame('mystery', { meta: { guesses, practice: practiceMode } })
    } else {
      const { km, color, angle } = getDistanceInfo(feature, mystery)
      const isAdjacent = !!(adjacency[mystery.properties.NAME]?.has(name))
      setMysteryGuesses(prev => [...prev, { name, km, color, angle, isAdjacent, feature }])
    }
  }, [mystery, mysteryGuesses, gameWon, adjacency, practiceMode])

  const handleMysteryNewGame = useCallback(() => {
    if (!gameCountries.length) return
    pickMystery(gameCountries, practiceMode)
    setMysteryGuesses([])
    setGameWon(false)
    setGaveUp(false)
  }, [gameCountries, practiceMode])

  const handleTogglePractice = useCallback((on) => {
    setPracticeMode(on)
    pickMystery(gameCountries, on)
    setMysteryGuesses([])
    setGameWon(false)
    setGaveUp(false)
  }, [gameCountries])

  // ── Name All: handle a guess ─────────────────────────────────────────────
  const handleNameAllGuess = useCallback((feature) => {
    const name = feature.properties.NAME
    if (found.some(f => f.name === name)) return
    setFound(prev => [...prev, { name, feature }])
  }, [found])

  const [nameAllMissed, setNameAllMissed] = useState([])
  const [nameAllBlind,  setNameAllBlind]  = useState(false)

  const handleNameAllNewGame = useCallback(() => {
    setFound([])
    setNameAllMissed([])
  }, [])

  const handleNameAllMissed = useCallback((missedFeatures) => {
    setNameAllMissed(missedFeatures)
  }, [])

  // ── Capital Quiz handlers ────────────────────────────────────────────────



  // ── Locate It handlers ──────────────────────────────────────────────────
  const LOCATE_EXCLUDE = new Set([
    'Dominica', 'St. Lucia', 'Saint Kitts and Nevis', 'Saint Vincent and the Grenadines',
    'Barbados', 'Antigua and Barbuda', 'Trinidad and Tobago',
    'Luxembourg', 'Andorra', 'Monaco', 'San Marino', 'Vatican', 'Liechtenstein',
    'Singapore', 'Timor-Leste', 'Bahrain', 'Brunei',
    'Gambia', 'Gambia, The',
    'Grenada',
  ])

  const pickLocateCountry = useCallback((usedSet = new Set()) => {
    const eligible = gameCountries.filter(f => !LOCATE_EXCLUDE.has(f.properties.NAME) && !usedSet.has(f.properties.NAME))
    // If all countries used, start a new cycle
    const pool = eligible.length > 0 ? eligible : gameCountries.filter(f => !LOCATE_EXCLUDE.has(f.properties.NAME))
    return pool[Math.floor(Math.random() * pool.length)] ?? gameCountries[0]
  }, [gameCountries])

  const handleLocateClick = useCallback((lon, lat) => {
    if (locateGuessed || !locateCurrent || locateGameOver || locateExpired) return

    // ── Identify which country was actually clicked (fixed ellipses, geoContains, nearest centroid…) ──
    // Step 1: fixed-ellipse countries (Fiji, Kiribati, Micronesia, etc.)
    let clicked = countries.find(f => hitsIslandEllipse(f, lon, lat))
    // Step 2: geoContains with bbox pre-filter
    if (!clicked) {
      clicked = countries.find(f => {
        try {
          const [[w, s], [e, n]] = geoBounds(f)
          if (lon < w - 0.5 || lon > e + 0.5 || lat < s - 0.5 || lat > n + 0.5) return false
          return geoContains(f, [lon, lat])
        } catch { return false }
      })
    }
    // Step 3: nearest centroid within 2°-padded bbox
    // (nearest-centroid avoids Bahamas/hull countries shadowing Cuba etc.)
    if (!clicked) {
      let best = null, bestDist = Infinity
      for (const f of countries) {
        try {
          const [[w, s], [e, n]] = geoBounds(f)
          const p = 2.0
          if (lon < w - p || lon > e + p || lat < s - p || lat > n + p) continue
          const [clon, clat] = geoCentroid(f)
          const d = Math.hypot(lon - clon, lat - clat)
          if (d < bestDist) { bestDist = d; best = f }
        } catch { /* skip */ }
      }
      clicked = best
    }

    // ── Compare clicked country to target ──────────────────────────────────
    const isHit = clicked?.properties?.NAME === locateCurrent.properties.NAME
    const km = isHit ? 0 : Math.round(geoDistance([lon, lat], geoCentroid(locateCurrent)) * 6371)
    const pts = isHit ? 1000 : km < 500 ? Math.round(1000 * (1 - km / 500)) : 0

    setLocateMarker({ lon, lat })
    setLocateResult({ km, pts, isHit })
    setLocateGuessed(true)
    setLocateScore(s => s + pts)
    setLocateHistory(h => [...h, { name: locateCurrent.properties.NAME, km, pts, isHit }])
    trackAnswer('locate', locateCurrent.properties.NAME, isHit, pts)

    // Sudden death: score < 950 → game over after a brief pause to show the result
    if (locateMode === 'sudden' && pts < 950) {
      setTimeout(() => setLocateGameOver(true), 1200)
    }
  }, [locateGuessed, locateCurrent, locateGameOver, locateExpired, locateMode, countries])

  // A miss: dashed line from your pin to the country, with the distance on the target dot
  const locateOverlay = useMemo(() => {
    if (mode !== 'locate' || !locateGuessed || !locateMarker || !locateResult || locateResult.isHit || !locateCurrent) return null
    const [lon, lat] = geoCentroid(locateCurrent)
    return {
      lines: [{ type: 'arc', from: [locateMarker.lon, locateMarker.lat], to: [lon, lat], color: '#ff3366', width: 4, dash: [14, 10] }],
      pins: [{ lon, lat, color: '#22c55e', ring: 18, label: distanceLabel(locateResult.km) }],
    }
  }, [mode, locateGuessed, locateMarker, locateResult, locateCurrent])

  const handleLocateNext = useCallback(() => {
    const newUsed = new Set(locateUsedSet)
    if (locateCurrent) newUsed.add(locateCurrent.properties.NAME)
    const next = pickLocateCountry(newUsed)
    setLocateUsedSet(newUsed)
    setLocateCurrent(next)
    setLocateGuessed(false)
    setLocateResult(null)
    setLocateMarker(null)
  }, [locateCurrent, locateUsedSet, pickLocateCountry])

  const handleLocateNewGame = useCallback((mode = null) => {
    startSession('locate')
    setLocateMode(mode)
    setLocateGameOver(false)
    setLocateExpired(false)
    setLocateHistory([])
    setLocateScore(0)
    setLocateUsedSet(new Set())
    if (mode === null) {
      // Return to mode selection
      setLocateCurrent(null)
      setLocateGuessed(false)
      setLocateResult(null)
      setLocateMarker(null)
      return
    }
    const first = pickLocateCountry(new Set())
    setLocateCurrent(first)
    setLocateGuessed(false)
    setLocateResult(null)
    setLocateMarker(null)
  }, [pickLocateCountry])

  // Auto-advance: sprint always, sudden death only on success (pts ≥ 950)
  useEffect(() => {
    if (!locateGuessed || locateGameOver || locateExpired) return
    const isSprint = locateMode === 'sprint'
    const isSuddenSuccess = locateMode === 'sudden' && locateResult?.pts >= 950
    if (!isSprint && !isSuddenSuccess) return
    const t = setTimeout(handleLocateNext, 1200)
    return () => clearTimeout(t)
  }, [locateGuessed, locateMode, locateGameOver, locateExpired, locateResult, handleLocateNext])

  // ── Neighbor Challenge handlers ──────────────────────────────────────────
  // Normalised name map: stripped → canonical, rebuilt when gameCountries loads
  const countryNameMap = useMemo(() => {
    const map = {}
    for (const f of gameCountries) {
      const n = f.properties.NAME
      map[n.toLowerCase().replace(/[^a-z]/g, '')] = n
    }
    return map
  }, [gameCountries])

  const pickNeighborTarget = useCallback((exclude = null) => {
    const pool = gameCountries.filter(f => {
      if (f === exclude) return false
      const nb = adjacency[f.properties.NAME]
      return nb && nb.size >= 1
    })
    return pool[Math.floor(Math.random() * pool.length)] ?? null
  }, [gameCountries, adjacency])

  const handleNeighborGuess = useCallback((raw) => {
    if (!neighborTarget || neighborDone) return false
    const neighborNames = [...(adjacency[neighborTarget.properties.NAME] ?? new Set())]
    const canonical = resolveAlias(raw, neighborNames)
    if (!canonical) return false
    const neighbors = adjacency[neighborTarget.properties.NAME] ?? new Set()
    if (!neighbors.has(canonical) || neighborFound.includes(canonical)) return false

    const newFound = [...neighborFound, canonical]
    setNeighborFound(newFound)
    setNeighborScore(s => s + 100)
    trackAnswer('neighbor', canonical, true, 100)

    if (newFound.length === neighbors.size) {
      setNeighborDone(true)
      setNeighborHistory(h => [...h, { target: neighborTarget.properties.NAME, found: newFound.length, total: neighbors.size }])
    }
    return true
  }, [neighborTarget, neighborDone, neighborFound, adjacency, countryNameMap])

  const handleNeighborGiveUp = useCallback(() => {
    if (!neighborTarget || neighborDone) return
    const neighbors = adjacency[neighborTarget.properties.NAME] ?? new Set()
    const missed = [...neighbors].filter(n => !neighborFound.includes(n))
    for (const n of missed) trackAnswer('neighbor', n, false, 0, null, { silent: true })
    setNeighborMissed(missed)
    setNeighborDone(true)
    setNeighborHistory(h => [...h, { target: neighborTarget.properties.NAME, found: neighborFound.length, total: neighbors.size }])
  }, [neighborTarget, neighborDone, neighborFound, adjacency])

  const handleNeighborNext = useCallback(() => {
    const next = pickNeighborTarget(neighborTarget)
    setNeighborTarget(next)
    setNeighborFound([])
    setNeighborMissed([])
    setNeighborDone(false)
  }, [neighborTarget, pickNeighborTarget])

  // Pick neighbor target when entering the mode (pre-loads so the Start button is enabled)
  useEffect(() => {
    if (mode === 'neighbor' && gameCountries.length > 0 && Object.keys(adjacency).length > 0 && !neighborTarget) {
      setNeighborTarget(pickNeighborTarget())
    }
  }, [mode, gameCountries, adjacency, neighborTarget, pickNeighborTarget])

  // Fly to neighbor target when it changes
  useEffect(() => {
    if (mode === 'neighbor' && neighborTarget) {
      setFlyToFeature({ ...neighborTarget, _ts: Date.now() })
    }
  }, [neighborTarget, mode])


  // ── Leaving a game in progress needs a confirmation ──────────────────────
  const [pendingNav, setPendingNav] = useState(null)        // () => void, run on "Leave"
  const guard = useCallback((fn) => {
    if (hasActiveGame()) setPendingNav(() => fn)
    else fn()
  }, [])

  // Show a route (no guard) — used by openGame and by the browser's Back/Forward
  const applyRoute = useCallback((r) => {
    if (r.page === 'home') { setPage('home'); return }
    if (r.page === 'profile') { setPage('profile'); return }
    if (INFO_PAGES.has(r.page)) { setPage(r.page); return }
    if (r.mode === 'quiz-hub') { setMode('quiz-hub'); setPage('quiz'); return }
    switchMode(r.mode)
    setPage(r.page)
  }, [switchMode])

  // Open any game / page by id (used by the rail, the search palette, Home…)
  const openGame = useCallback((id) => guard(() => {
    applyRoute(id === 'quiz-hub' ? { page: 'quiz', mode: 'quiz-hub' } : { page: QUIZ_MODES.has(id) ? 'quiz' : 'game', mode: id })
  }), [guard, applyRoute])
  const goHome = useCallback(() => guard(() => setPage('home')), [guard])
  // In a game (globe or quiz page, not a list of games)? → the "✕ Leave" button in the top bar
  const playing = page === 'game' || (page === 'quiz' && QUIZ_MODES.has(mode) && !SECTION_PAGES.has(mode) && !COUNTRY_PAGE_IDS.has(mode))
  // Leaving a game goes back to where you picked it: its country, its section, or Home
  const exitGame = useCallback(() => {
    const back = COUNTRY_GAME_HOME[mode] ?? GAME_GROUPS.find(g => g.id === groupOf(mode))?.page
    if (!back || back === mode) goHome()
    else openGame(back)
  }, [mode, goHome, openGame])
  const openInfo = useCallback((doc) => guard(() => setPage(doc)), [guard])
  // Back from the profile: reopen the previous screen as a fresh game
  const backFromProfile = () => (prevPage === 'game' || prevPage === 'quiz') ? applyRoute({ page: prevPage, mode }) : setPage(prevPage)

  // ── URL ⇄ screen (Back / Forward / refresh / shared links) ───────────────
  const routeInit = useRef(false)
  const fromPop   = useRef(false)
  const here      = useRef({ page, mode })
  here.current = { page, mode }
  const routeOpts = useMemo(() => ({
    quizModes: QUIZ_MODES,
    globeModes: new Set(Object.keys(GAME_CATALOG).filter(m => !QUIZ_MODES.has(m))),
  }), [])

  useEffect(() => {
    if (loading) return
    // First load: open whatever the address points to
    if (!routeInit.current) {
      routeInit.current = true
      const r = parseRoute(window.location.pathname, routeOpts)
      const want = r ? routeFor(r.page, r.mode, QUIZ_MODES) : '/'
      if (want !== routeFor(page, mode, QUIZ_MODES)) {
        fromPop.current = true
        if (r) applyRoute(r); else window.history.replaceState(null, '', '/')
        return
      }
    }
    const path = routeFor(page, mode, QUIZ_MODES)
    // Tab title per screen: "Capitals · GeoFeverr"
    const name = page === 'home' ? null
      : page === 'profile' ? t('Profile')
      : page === 'privacy' ? t('Privacy Policy') : page === 'terms' ? t('Terms of Use') : page === 'credits' ? t('Credits')
      : mode === 'quiz-hub' ? t('Games') : mode === 'class' ? t('Class mode')
      : mode === 'countries' ? t('Countries') : COUNTRY_PAGES[mode] ? countryName(mode)
      : mode === 'globe-hub' ? t('Globe games') : mode === 'nameall-hub' ? t('Name them all')
      : GAME_CATALOG[mode]?.label ?? null
    document.title = name ? `${name} · GeoFeverr` : t('GeoFeverr — Catch the geo fever')
    // Each page is its own address for search engines and link previews (index.html only names the home page)
    const url = 'https://geofeverr.com' + (path === '/' ? '/' : path)
    document.querySelector('link[rel="canonical"]')?.setAttribute('href', url)
    document.querySelector('meta[property="og:url"]')?.setAttribute('content', url)
    if (window.location.pathname !== path) {
      if (fromPop.current) window.history.replaceState(null, '', path)
      else window.history.pushState(null, '', path)
    }
    trackPageView(path)
    fromPop.current = false
  }, [loading, page, mode, applyRoute, routeOpts])

  // Browser Back / Forward
  useEffect(() => {
    const onPop = () => {
      const r = parseRoute(window.location.pathname, routeOpts) ?? { page: 'home' }
      const go = () => { fromPop.current = true; applyRoute(r) }
      if (hasActiveGame()) {
        // Put the current screen back in the address bar until the player decides
        window.history.pushState(null, '', routeFor(here.current.page, here.current.mode, QUIZ_MODES))
        setPendingNav(() => go)
      } else go()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [applyRoute, routeOpts])

  // Closing / reloading the tab mid-game → the browser's own "Leave site?" prompt
  useEffect(() => {
    const onUnload = (e) => { if (hasActiveGame()) { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', onUnload)
    return () => window.removeEventListener('beforeunload', onUnload)
  }, [])

  // Ctrl/⌘ K → search palette
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaletteOpen(o => !o) }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const gameCountryNames = useMemo(() => gameCountries.map(f => f.properties.NAME), [gameCountries])

  // ── Result tracking for "name them all" games ───────────────────────────
  const names   = (arr) => arr.map(f => f.properties?.NAME ?? f.name)
  const nameAllKeys   = useMemo(() => found.map(f => f.name), [found])
  const nameAllMissK  = useMemo(() => names(nameAllMissed), [nameAllMissed])
  const capsKeys      = useMemo(() => capsFound.map(f => f.name), [capsFound])
  const capsMissK     = useMemo(() => names(capsAllMissed), [capsAllMissed])
  const currKeys      = useMemo(() => currenciesFound.map(c => c.code ?? c.currencyName), [currenciesFound])
  const currMissK     = useMemo(() => names(currenciesMissed), [currenciesMissed])
  const langKeys      = useMemo(() => languagesFound.map(l => l.language), [languagesFound])
  const langMissK     = useMemo(() => names(languagesMissed), [languagesMissed])
  const mtnKeys       = useMemo(() => names(mountainsFound), [mountainsFound])
  const mtnMissK      = useMemo(() => names(mountainsMissed), [mountainsMissed])
  const seaAllKeys    = useMemo(() => names(seasAllFound), [seasAllFound])
  const seaAllMissK   = useMemo(() => names(seasAllMissed), [seasAllMissed])
  const riverKeys     = useMemo(() => names(riversFound), [riversFound])
  const riverMissK    = useMemo(() => names(riversMissed), [riversMissed])
  const histKeys      = useMemo(() => names(histFound), [histFound])
  const histMissK     = useMemo(() => names(histMissed), [histMissed])
  const allDone       = !!completionStats
  const inGame        = page === 'game'

  useListTracking({ mode: 'name-all',            active: inGame && mode === 'name-all',            found: nameAllKeys, missed: nameAllMissK, complete: allDone })
  useListTracking({ mode: 'name-all-caps',       active: inGame && mode === 'name-all-caps',       found: capsKeys,    missed: capsMissK,    complete: allDone })
  useListTracking({ mode: 'name-all-currencies', active: inGame && mode === 'name-all-currencies', found: currKeys,    missed: currMissK,    complete: allDone, countryKeyed: false })
  useListTracking({ mode: 'name-all-languages',  active: inGame && mode === 'name-all-languages',  found: langKeys,    missed: langMissK,    complete: allDone, countryKeyed: false })
  useListTracking({ mode: 'mountains',           active: inGame && mode === 'mountains',           found: mtnKeys,     missed: mtnMissK,     complete: allDone, countryKeyed: false })
  useListTracking({ mode: 'name-all-seas',       active: inGame && mode === 'name-all-seas',       found: seaAllKeys,  missed: seaAllMissK,  complete: allDone, countryKeyed: false })
  useListTracking({ mode: 'name-all-rivers',     active: inGame && mode === 'name-all-rivers',     found: riverKeys,   missed: riverMissK,   complete: allDone, countryKeyed: false })
  useListTracking({ mode: 'history-maps',        active: inGame && mode === 'history-maps',        found: histKeys,    missed: histMissK,    complete: allDone, countryKeyed: false })
  useListTracking({ mode: 'spotlight',           active: inGame && mode === 'spotlight',           found: spotlightFoundNames, missed: spotlightMissedNames })
  useListTracking({ mode: 'missing',             active: inGame && mode === 'missing',             found: missingFound,        missed: missingMissedNames,  complete: missingComplete })

  // Locate: sudden-death / sprint end
  useEffect(() => {
    if (mode === 'locate' && (locateGameOver || locateExpired)) finishGame('locate', { meta: { variant: locateMode } })
  }, [locateGameOver, locateExpired]) // eslint-disable-line react-hooks/exhaustive-deps

  // Mystery Country, after giving up: the answer in red
  const mysteryMissed = useMemo(() => (gaveUp && mystery ? [mystery] : EMPTY_LIST), [gaveUp, mystery])
  // ── Missed features for end-states (show red on globe) ──────────────────
  const missingMissedFeatures  = missingMissedNames.map(n => countries.find(f => f.properties.NAME === n)).filter(Boolean)
  const spotlightMissedFeatures = spotlightMissedNames.map(n => countries.find(f => f.properties.NAME === n)).filter(Boolean)

  // ── Derive guesses + highlighted for globe ───────────────────────────────
  const missingGuesses = missingFound.map(name => {
    const f = countries.find(c => c.properties.NAME === name)
    return f ? { name, color: '#5BD18B', feature: f } : null
  }).filter(Boolean)

  const globeGuesses = mode === 'name-all-currencies'
    ? currenciesFound.flatMap(c => c.countries.map(({ name, feature }) => ({ name, color: '#5BD18B', feature })))
    : mode === 'name-all-languages'
    ? (() => {
        const seen = new Set()
        return languagesFound.flatMap(l => l.countries.map(({ name, feature }) => ({ name, color: '#5BD18B', feature })))
          .filter(g => { if (seen.has(g.name)) return false; seen.add(g.name); return true })
      })()
    : mode === 'name-all-caps'
    ? capsFound.map(f => ({ name: f.name, color: '#5BD18B', feature: f.feature }))
    : mode === 'spotlight'
    ? spotlightFoundNames.map(n => {
        const f = countries.find(c => c.properties.NAME === n)
        return f ? { name: n, color: '#5BD18B', feature: f } : null
      }).filter(Boolean)
    : mode === 'missing'
    ? missingGuesses
    : mode === 'mystery'
    ? mysteryGuesses
    : mode === 'name-all'
      ? found.map(f => ({ name: f.name, color: '#5BD18B', feature: f.feature }))
      : mode === 'locate' && locateGuessed && locateCurrent
        ? [{ name: locateCurrent.properties.NAME, color: '#5BD18B', feature: locateCurrent }]
        : mode === 'border-chain' && bcStart && bcEnd
          ? [
              { name: bcStart.properties.NAME, color: '#5BD18B', feature: bcStart },
              { name: bcEnd.properties.NAME,   color: '#f97316', feature: bcEnd },
            ]
          : mode === 'neighbor'
          ? [
              ...neighborFound.map(n => { const f = gameCountries.find(c => c.properties.NAME === n); return f ? { name: n, color: '#5BD18B', feature: f } : null }).filter(Boolean),
              ...neighborMissed.map(n => { const f = gameCountries.find(c => c.properties.NAME === n); return f ? { name: n, color: '#ef4444', feature: f } : null }).filter(Boolean),
            ]
          : []

  const globeHighlighted = mode === 'spotlight' ? spotlightCurrentFeature
    : mode === 'neighbor' ? (neighborGameStarted ? neighborTarget : null)
    : null

  // Extra-mode globe: only re-fly when the target actually changes
  const extraMode = EXTRA_GLOBE_MODES.has(mode) && page === 'game'
  const extraFlyKey = JSON.stringify(globeExtra.flyTo ?? null)
  const extraFlyTo = useMemo(() => globeExtra.flyTo ?? null, [extraFlyKey]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Render ───────────────────────────────────────────────────────────────
  // The globes redraw their whole texture whenever these props change: build the sets once
  // per change, not on every render (the game clock re-renders the app every second)
  const namesOf = (list) => new Set(list.map(f => f.properties.NAME))
  const mountainsFoundSet = useMemo(() => namesOf(mountainsFound), [mountainsFound])
  const mountainsMissedSet = useMemo(() => namesOf(mountainsMissed), [mountainsMissed])
  const seasFoundSet = useMemo(() => namesOf(seasAllFound), [seasAllFound])
  const seasMissedSet = useMemo(() => namesOf(seasAllMissed), [seasAllMissed])
  const riversFoundSet = useMemo(() => namesOf(riversFound), [riversFound])
  const riversMissedSet = useMemo(() => namesOf(riversMissed), [riversMissed])
  const histTargetSet = useMemo(() => namesOf(histEuroFeatures), [histEuroFeatures])
  const histFoundSet = useMemo(() => namesOf(histFound), [histFound])
  const histMissedSet = useMemo(() => namesOf(histMissed), [histMissed])

  if (loading) return (
    <div className="ld" role="status">
      <img className="ld-stamp" src="/icons/stamp.png" alt="" />
      <p className="ld-word">Geo<span>Feverr</span></p>
      <div className="ld-bar" />
      <p className="ld-text">{t('Loading the globe…')}</p>
    </div>
  )
  if (error) return (
    <div className="ld error-screen">
      <img className="ld-stamp ld-still" src="/icons/stamp.png" alt="" />
      <p className="error-msg">{error}</p>
      <button className="error-retry-btn" onClick={() => window.location.reload()}>{t('↺ Retry')}</button>
    </div>
  )

  return (
    <>
    <div
      className={`app-shell page-${page}${isMobile ? ` is-mobile sheet-${sheet.snap}` : ''}${isMobile && typingH ? ' kb-typing' : ''}`}
      style={isMobile && typeof window !== 'undefined' ? { '--sheet-h': `${typingH ?? snapHeights()[sheet.snap]}px` } : undefined}
    >
      {/* ── Top bar ── */}
      <header className="topbar">
        <div className="topbar-left">
          <button className="mobile-menu-btn" onClick={() => setDrawerOpen(true)} aria-label={t('Open menu')}>
            ☰
          </button>
          <div className="topbar-brand" onClick={goHome} style={{ cursor: 'pointer' }}>
            <span className="topbar-logo"><img src="/icons/logo-mark.svg" width="28" height="28" alt="" /></span>
            <span className="topbar-name">Geo<span className="topbar-name-accent">Feverr</span></span>
          </div>
          {!playing && (
            <nav className="topbar-nav" aria-label={t('Sections')}>
              {[['quiz-hub', t('Games')], ['countries', t('Countries')], ['globe-hub', t('Globe')]].map(([id, label]) => (
                <a key={id} href={routeFor('quiz', id, QUIZ_MODES)} aria-current={page === 'quiz' && mode === id ? 'page' : undefined}
                  onClick={e => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); openGame(id) }}>{label}</a>
              ))}
              <a href="/profile" aria-current={page === 'profile' ? 'page' : undefined}
                onClick={e => { if (e.metaKey || e.ctrlKey) return; e.preventDefault(); guard(openProfile) }}>{t('Passport')}</a>
            </nav>
          )}
          {playing && (
            <button className="topbar-exit" onClick={exitGame} title={t('Leave this game')}>
              <span aria-hidden="true">✕</span> {t('Leave')}
            </button>
          )}
        </div>
        <div className="topbar-auth">
          <button className="topbar-search" onClick={() => setPaletteOpen(true)} title={t('Search games')}>
            <Icon name="search" size={16} /><span className="topbar-search-text">{t('Search games')}</span><kbd>{PALETTE_SHORTCUT}</kbd>
          </button>
          <button className="topbar-random" onClick={() => { const g = randomGame(mode); if (g) openGame(g.id) }} title={t('Random game')} aria-label={t('Random game')}>
            <Icon name="dice" size={18} /><span className="topbar-random-text">{t('Random')}</span>
          </button>
          <StreakBadge
            onSelectMode={openGame}
          />
          <UserMenu
            displayName={displayName}
            onOpenInfo={openInfo}
            onProfile={() => page === 'profile' ? backFromProfile() : guard(openProfile)}
          />
        </div>
      </header>

      {INFO_PAGES.has(page) && (
        <Suspense fallback={null}><InfoPage doc={page} onBack={() => setPage('home')} onOpen={openInfo} /></Suspense>
      )}

      {page === 'profile' && (
        <Suspense fallback={null}><ProfilePage key={passportTab} firstTab={passportTab}
          countries={countries}
          onBack={backFromProfile}
          onPlay={openGame}
        /></Suspense>
      )}

      {page === 'home' && (
        <HomePage
          countries={countries}
          gameCountries={gameCountries}
          onSelectMode={openGame}
          onProfile={openProfile}
          countryNames={gameCountryNames}
          onDailyQuiz={() => { switchMode('daily-quiz'); setPage('quiz') }}
          onOpenInfo={openInfo}
        />
      )}

      {/* ── Quiz page (no globe) ── */}
      {page === 'quiz' && (
        <div className="quiz-shell paper">
          <div className={`quiz-nav-bar${!QUIZ_MODES.has(mode) || SECTION_PAGES.has(mode) ? ' top-level' : ''}`}>
            {/* Lists of games: back one level (a game has "✕ Leave" in the top bar instead) */}
            {!playing && (
              COUNTRY_PAGE_IDS.has(mode)
                ? <button className="quiz-nav-back" onClick={() => openGame('countries')}>{t('← All countries')}</button>
                : <button className="quiz-nav-back" onClick={goHome}>{t('← Home')}</button>
            )}
            <span className="quiz-nav-title">
              {mode === 'class' ? t('Class mode') : mode === 'daily-quiz' ? t('Daily Fever') : mode === 'country-grid' ? t('Country Grid') : mode === 'countries' ? t('Countries') : mode === 'globe-hub' ? t('Globe games') : mode === 'nameall-hub' ? t('Name them all') : COUNTRY_PAGE_IDS.has(mode) ? (isRo ? COUNTRY_PAGES[mode].page.name.ro : COUNTRY_PAGES[mode].page.name.en) : COUNTRY_MAP_IDS.has(mode) ? COUNTRY_MAP_QUIZZES[mode].title : TRIPOINT_IDS.has(mode) ? TRIPOINT_QUIZZES[mode].title : LANDFORM_IDS.has(mode) ? GAME_CATALOG[mode]?.label : DIAGRAM_IDS.has(mode) ? GAME_CATALOG[mode]?.label : TABLE_QUIZ_IDS.has(mode) ? TABLE_QUIZZES[mode].title : QUIZ_MODES.has(mode) ? GAME_CATALOG[mode]?.label ?? t(QUIZ_LABELS[mode]) : t('Games')}
            </span>
            {QUIZ_MODES.has(mode) && mode !== 'duel' && mode !== 'bluff' && mode !== 'spy' && mode !== 'class' && !TABLE_QUIZ_IDS.has(mode) && !COUNTRY_PAGE_IDS.has(mode) && !SECTION_PAGES.has(mode) && <RulesHint className="rules-hint-quiz" />}
          </div>

          <div className="quiz-content"><Suspense fallback={null}>
            {!QUIZ_MODES.has(mode) ? (
              <QuizHub onSelect={openGame} countryNames={gameCountryNames} />
            ) : mode === 'daily-quiz' ? (
              <DailyQuiz countryNames={gameCountryNames} />
            ) : mode === 'higher-lower' ? (
              <HigherLower key={mode} countryNames={gameCountryNames} />
            ) : mode === 'scale-sort' ? (
              <SortQuiz key={mode} />
            ) : mode === 'duel' ? (
              <Duel />
            ) : mode === 'bluff' ? (
              <Bluff />
            ) : mode === 'spy' ? (
              <Spy />
            ) : mode === 'class' ? (
              <ClassMode features={gameCountries} />
            ) : mode === 'true-false' ? (
              <TrueFalse key={mode} countryNames={gameCountryNames} />
            ) : mode === 'flags-pick' || mode === 'flags-sprint' || mode === 'flags-survival' ? (
              <FlagArena key={mode} mode={mode} countryNames={gameCountryNames} />
            ) : mode === 'country-wordle' ? (
              <CountryWordle key={mode} countryNames={gameCountryNames} />
            ) : mode === 'country-grid' ? (
              <CountryGrid key={mode} countryNames={gameCountryNames} />
            ) : mode === 'name-chain' ? (
              <NameChain key={mode} countryNames={gameCountryNames} />
            ) : COUNTRY_PAGE_IDS.has(mode) ? (
              <CountryPage key={mode} pageId={mode} onOpen={openGame} />
            ) : mode === 'countries' ? (
              <CountriesHub onOpen={openGame} />
            ) : SECTION_HUBS[mode] ? (
              <GamesSection key={mode} section={SECTION_HUBS[mode]} onOpen={openGame} />
            ) : COUNTRY_MAP_IDS.has(mode) ? (
              <CountryMapQuiz key={mode} quizId={mode} onOpen={openGame} />
            ) : TRIPOINT_IDS.has(mode) ? (
              <TripointQuiz key={mode} quizId={mode} onOpen={openGame} />
            ) : LANDFORM_IDS.has(mode) ? (
              <LandformQuiz key={mode} quizId={mode} onOpen={openGame} />
            ) : DIAGRAM_IDS.has(mode) ? (
              <DiagramQuiz key={mode} quizId={mode} onOpen={openGame} />
            ) : TABLE_QUIZ_IDS.has(mode) ? (
              <TableQuiz key={mode} quizId={mode} countryNames={gameCountryNames} onOpen={openGame} />
            ) : (
              <div className="quiz-panel-wrap">
                <div className="panel quiz-panel-inner">
                  {mode === 'border-chain' && bcStart && bcEnd && (
                    <BorderChainPanel
                      startCountry={bcStart}
                      endCountry={bcEnd}
                      adjacency={Object.fromEntries(
                        Object.entries(adjacency).map(([k, v]) => [k, [...v]])
                      )}
                      countries={gameCountries}
                      onWin={handleBcWin}
                      totalScore={bcScore}
                      history={bcHistory}
                      onNext={handleBcNext}
                      onGiveUp={handleBcGiveUp}
                    />
                  )}
                  {mode === 'connections' && (
                    <ConnectionsPanel />
                  )}
                </div>
              </div>
            )}
          </Suspense></div>
        </div>
      )}

      {/* ── Mobile drawer ── */}
      {drawerOpen && (
        <div className="mobile-drawer-backdrop" onClick={() => setDrawerOpen(false)}>
          <nav className="mobile-drawer" onClick={e => e.stopPropagation()}>
            <div className="drawer-header">
              <span className="drawer-title">GeoFeverr</span>
              <button className="drawer-close" onClick={() => setDrawerOpen(false)}>✕</button>
            </div>
            <div className="drawer-scroll md">
              <div className="md-top">
                <button className={`md-top-btn${page === 'home' ? ' active' : ''}`} onClick={() => { setDrawerOpen(false); goHome() }}><Icon name="home" size={16} /> {t('Home')}</button>
                <button className="md-top-btn" onClick={() => { setDrawerOpen(false); setPaletteOpen(true) }}><Icon name="search" size={16} /> {t('Search games')}</button>
              </div>
              {GAME_GROUPS.map(g => {
                const shown = menuGames(g.id)
                const more = g.id === 'quizzes' ? gamesInGroup('quizzes').length - 2 : 0
                const inGame = page === 'game' || page === 'quiz'
                return (
                  <section key={g.id} className="md-sec" style={{ '--cat': g.color }}>
                    <button className={`md-sec-head${inGame && mode === g.page ? ' active' : ''}`} onClick={() => { setDrawerOpen(false); openGame(g.page) }}>
                      <span className="md-sec-icon"><Icon name={SECTION_ICON[g.id]} size={24} strokeWidth={1.5} /></span>
                      <span className="md-sec-text">
                        <span className="md-sec-title">{g.label}</span>
                        <span className="md-sec-desc">{g.desc}</span>
                      </span>
                      <span className="md-sec-go">›</span>
                    </button>
                    {shown.length > 0 && (
                      <div className="md-games">
                        {shown.map(item => (
                          <button
                            key={item.id}
                            className={`md-game${inGame && mode === item.id ? ' active' : ''}`}
                            onClick={() => { setDrawerOpen(false); openGame(item.id) }}
                          >
                            <span className="md-game-icon"><GameIcon id={item.id} size={17} /></span>
                            <span className="md-game-label">{item.label}</span>
                          </button>
                        ))}
                        {more > 0 && (
                          <button className="md-game md-game-more" onClick={() => { setDrawerOpen(false); openGame(g.page) }}>
                            {t('All {n} quizzes →', { n: more })}
                          </button>
                        )}
                      </div>
                    )}
                  </section>
                )
              })}
            </div>
          </nav>
        </div>
      )}

      <div className="layout" style={{ display: page === 'game' ? 'flex' : 'none' }}>

        {/* ── Left rail: categories + flyouts ── */}
        {page === 'game' && (
          <RailNav page={page} mode={mode} onOpen={openGame} onSearch={() => setPaletteOpen(true)} onHome={goHome} />
        )}

        {/* ── Globe pane ── */}
        <div className="globe-pane"><Suspense fallback={null}>
          {page !== 'game' ? null : mode === 'seas' ? (
            <HydroGlobe
              countries={countries}
              highlightedSea={seaGameStarted ? seaCurrent : null}
              status={seaGameStarted ? seaStatus : null}
              spinEnabled={false}
            />
          ) : mode === 'mountains' ? (
            <MountainGlobe
              countries={countries}
              ranges={mountains}
              foundNames={mountainsFoundSet}
              missedNames={mountainsMissedSet}
              spinEnabled={false}
            />
          ) : mode === 'name-all-seas' ? (
            <NameAllSeaGlobe
              countries={countries}
              seas={seas}
              foundNames={seasFoundSet}
              missedNames={seasMissedSet}
              spinEnabled={false}
            />
          ) : mode === 'name-all-rivers' ? (
            <RiverGlobe
              countries={countries}
              rivers={rivers}
              foundNames={riversFoundSet}
              missedNames={riversMissedSet}
              spinEnabled={false}
            />
          ) : mode === 'history-maps' ? (
            <HistoryGlobe
              features={histAllFeatures}
              targetNames={histTargetSet}
              foundNames={histFoundSet}
              missedNames={histMissedSet}
              spinEnabled={false}
            />
          ) : (
            extraMode ? (
            <Globe
                countries={countries}
                guesses={globeExtra.guesses ?? EMPTY_LIST}
                highlighted={globeExtra.highlighted ?? null}
                missed={globeExtra.missed ?? EMPTY_LIST}
                soloMode={!!globeExtra.soloMode}
                onGlobeClick={globeExtra.onClick ?? null}
                overlay={globeExtra.overlay ?? null}
                flyToPoint={extraFlyTo}
                spinEnabled={false}
              />
            ) : (
            <Globe
                countries={(mode === 'spotlight') ? gameCountries : countries}
                guesses={globeGuesses}
                mystery={mode === 'mystery' ? mystery : null}
                gameWon={mode === 'mystery' ? gameWon : false}
                highlighted={globeHighlighted}
                missed={mode === 'mystery' ? mysteryMissed : mode === 'name-all' ? nameAllMissed : mode === 'name-all-caps' ? capsAllMissed : mode === 'name-all-currencies' ? currenciesMissed : mode === 'name-all-languages' ? languagesMissed : mode === 'missing' ? missingMissedFeatures : mode === 'spotlight' ? spotlightMissedFeatures : EMPTY_LIST}
                hiddenCountries={mode === 'missing' ? missingHidden : undefined}
                soloMode={mode === 'spotlight' || (mode === 'name-all' && nameAllBlind)}
                onGlobeClick={mode === 'locate' ? handleLocateClick : null}
                confirmTap
                locateMarker={mode === 'locate' ? locateMarker : null}
                overlay={locateOverlay}
                locateCorrectMarker={
                  mode === 'locate' && locateGuessed && locateResult && !locateResult.isHit && locateCurrent
                    ? (([lon, lat]) => ({ lon, lat }))(geoCentroid(locateCurrent))
                    : null
                }
                spinEnabled={false}
                flyToFeature={flyToFeature}
              />
            )
          )}
          {page === 'game' && <GlobeFeedback />}
          {page === 'game' && isMobile && <GameHud />}
        </Suspense></div>

      {page !== 'home' && <RulesHint className="rules-hint-floating" />}
      <div key={`${mode}-${gameKey}`} ref={panelRef} onFocus={sheet.onFocusIn} className="panel panel-float" style={{ display: page === 'game' ? undefined : 'none' }}>
        {isMobile && page === 'game' && <SheetHandle snap={sheet.snap} onSnap={sheet.setSnap} panelRef={panelRef} />}
        <Suspense fallback={<div className="panel-skeleton"><span /><span /><span /></div>}>
        {page === 'game' && <>
        {mode === 'mystery' && (
          <GamePanel
            countries={gameCountries}
            guesses={mysteryGuesses}
            mystery={mystery}
            gameWon={gameWon}
            onGuess={handleMysteryGuess}
            onNewGame={handleMysteryNewGame}
            stats={practiceMode ? null : stats}
            dateLabel={todayLabel()}
            practiceMode={practiceMode}
            onTogglePractice={handleTogglePractice}
            gaveUp={gaveUp}
            onGiveUp={() => {
              setGaveUp(true)
              if (mystery) setFlyToFeature({ ...mystery, _ts: Date.now() })
              if (!practiceMode) setStats(recordGiveUp())
              if (mystery) {
                startSession('mystery')
                trackAnswer('mystery', mystery.properties.NAME, false)
                finishGame('mystery', { meta: { guesses: mysteryGuesses.length, practice: practiceMode, gaveUp: true } })
              }
            }}
          />
        )}
        {mode === 'name-all' && (
          <NameAllPanel
            countries={gameCountries}
            found={found}
            onGuess={handleNameAllGuess}
            onNewGame={handleNameAllNewGame}
            onMissed={handleNameAllMissed}
            countryInfo={COUNTRY_INFO}
            blindMode={nameAllBlind}
            onBlindChange={setNameAllBlind}
            onComplete={setCompletionStats}
          />
        )}
        {mode === 'name-all-caps' && (
          <NameAllCapitalsPanel
            gameCountries={gameCountries}
            countryInfo={COUNTRY_INFO}
            onFoundChange={setCapsFound}
            onMissedChange={setCapsAllMissed}
            onNewGame={() => { setCapsFound([]); setCapsAllMissed([]) }}
            onComplete={setCompletionStats}
          />
        )}
        {mode === 'name-all-currencies' && (
          <NameAllCurrenciesPanel
            gameCountries={gameCountries}
            onFoundChange={setCurrenciesFound}
            onMissedChange={setCurrenciesMissed}
            onNewGame={() => { setCurrenciesFound([]); setCurrenciesMissed([]) }}
            onComplete={setCompletionStats}
          />
        )}
        {mode === 'name-all-languages' && (
          <NameAllLanguagesPanel
            gameCountries={gameCountries}
            onFoundChange={setLanguagesFound}
            onMissedChange={setLanguagesMissed}
            onNewGame={() => { setLanguagesFound([]); setLanguagesMissed([]) }}
            onComplete={setCompletionStats}
          />
        )}
        {mode === 'mountains' && (
          <NameAllMountainsPanel
            ranges={mountains}
            onFoundChange={setMountainsFound}
            onMissedChange={setMountainsMissed}
            onNewGame={() => { setMountainsFound([]); setMountainsMissed([]) }}
          />
        )}
        {mode === 'name-all-seas' && (
          <NameAllSeasPanel
            seas={seas}
            onFoundChange={setSeasAllFound}
            onMissedChange={setSeasAllMissed}
            onNewGame={() => { setSeasAllFound([]); setSeasAllMissed([]) }}
            onComplete={setCompletionStats}
          />
        )}
        {mode === 'name-all-rivers' && (
          <NameAllRiversPanel
            rivers={rivers}
            onFoundChange={setRiversFound}
            onMissedChange={setRiversMissed}
            onNewGame={() => { setRiversFound([]); setRiversMissed([]) }}
            onComplete={setCompletionStats}
          />
        )}
        {mode === 'history-maps' && (
          <HistoryMapPanel
            onFeaturesChange={(all, euro) => { setHistAllFeatures(all); setHistEuroFeatures(euro) }}
            onFoundChange={setHistFound}
            onMissedChange={setHistMissed}
            onNewGame={() => { setHistFound([]); setHistMissed([]) }}
          />
        )}
        {mode === 'locate' && (
          <LocatePanel
            current={locateCurrent}
            guessed={locateGuessed}
            clickResult={locateResult}
            totalScore={locateScore}
            history={locateHistory}
            gameMode={locateMode}
            gameOver={locateGameOver}
            onModeSelect={(m) => handleLocateNewGame(m)}
            onNext={handleLocateNext}
            onNewGame={() => handleLocateNewGame(null)}
            onTimeout={() => setLocateGameOver(true)}
            onSprintExpired={() => setLocateExpired(true)}
            finished={locateExpired}
            onFinish={() => setLocateExpired(true)}
            onOpen={openGame}
          />
        )}
        {mode === 'neighbor' && (
          <NeighborPanel
            target={neighborTarget}
            neighbors={[...(adjacency[neighborTarget?.properties?.NAME] ?? new Set())]}
            found={neighborFound}
            missed={neighborMissed}
            done={neighborDone}
            score={neighborScore}
            history={neighborHistory}
            onGuess={handleNeighborGuess}
            onGameStart={() => setNeighborGameStarted(true)}
            onGiveUp={handleNeighborGiveUp}
            onNext={handleNeighborNext}
          />
        )}
        {mode === 'seas' && (
          <SeaPanel
            current={seaCurrent}
            answered={seaAnswered}
            onCorrect={handleSeaCorrect}
            onSkip={handleSeaSkip}
            onNewGame={handleSeaNewGame}
            score={seaScore}
            history={seaHistory}
            onGameStart={() => setSeaGameStarted(true)}
          />
        )}
        {mode === 'spotlight' && (
          <SpotlightPanel
            gameCountries={gameCountries}
            countryInfo={COUNTRY_INFO}
            onCurrentChange={setSpotlightCurrentFeature}
            onFoundChange={setSpotlightFoundNames}
            onMissedChange={setSpotlightMissedNames}
          />
        )}
        {mode === 'silhouette'   && <SilhouettePanel  gameCountries={gameCountries} onGlobe={onGlobe} />}
        {mode === 'capital-drop' && <CapitalDropPanel gameCountries={gameCountries} onGlobe={onGlobe} />}
        {mode === 'landmark-drop' && <LandmarkDropPanel onGlobe={onGlobe} />}
        {mode === 'antipodes'    && <AntipodePanel onGlobe={onGlobe} />}
        {mode === 'distance'     && <DistancePanel onGlobe={onGlobe} />}
        {mode === 'conquest'     && <ConquestPanel gameCountries={gameCountries} onGlobe={onGlobe} />}
        {mode === 'line-up'      && <LineUpPanel      gameCountries={gameCountries} onGlobe={onGlobe} />}
        {mode === 'time-zones'   && <TimeZonesPanel   gameCountries={gameCountries} onGlobe={onGlobe} />}
        {mode === 'missing' && (
          <MissingPanel
            gameCountries={gameCountries}
            countryInfo={COUNTRY_INFO}
            onHiddenChange={setMissingHidden}
            onMissedChange={setMissingMissedNames}
            onFoundChange={setMissingFound}
            onComplete={() => { setMissingComplete(true); setTimeout(() => setMissingComplete(false), 4000) }}
          />
        )}
      </>}
        </Suspense>
      </div>
    </div>
    </div>
    <StampToast onOpen={tab => guard(() => { setPassportTab(tab); openProfile() })} />
    <Confetti active={(mode === 'mystery' && gameWon) || missingComplete || !!completionStats} />
    <Analytics />
    {/* hidden while playing (globe game or a quiz) — the game needs the bottom of the screen */}
    {isMobile && page !== 'game' && !(page === 'quiz' && mode !== 'quiz-hub' && !SECTION_PAGES.has(mode) && !COUNTRY_PAGE_IDS.has(mode)) && (
      <MobileNav
        page={page} mode={mode}
        onHome={goHome}
        onGames={() => setGamesSheetOpen(true)}
        onSearch={() => setPaletteOpen(true)}
        onDaily={() => openGame('daily-quiz')}
        onProfile={() => page === 'profile' ? undefined : guard(openProfile)}
      />
    )}
    {isMobile && (
      <MobileGamesSheet open={gamesSheetOpen} page={page} mode={mode} onClose={() => setGamesSheetOpen(false)}
        onOpen={openGame} onAllGames={() => setDrawerOpen(true)} />
    )}
    <ConfirmLeave open={!!pendingNav} game={pendingNav ? activeGame() : null} onStay={() => setPendingNav(null)} onLeave={() => { const fn = pendingNav; setPendingNav(null); fn?.() }} />
    <CommandPalette open={paletteOpen} onClose={() => setPaletteOpen(false)} onSelect={openGame} />
    {completionStats && (
      <CompletionModal
        stats={completionStats}
        onClose={() => setCompletionStats(null)}
        onPlayAgain={() => setCompletionStats(null)}
      />
    )}
    </>
  )
}
