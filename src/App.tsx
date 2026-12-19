import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  Download,
  Flame,
  Headphones,
  LayoutDashboard,
  Mic,
  Pause,
  Play,
  Plus,
  Save,
  Moon,
  Sparkles,
  Sun,
  Utensils,
  X,
} from 'lucide-react'
import type { User } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import './App.css'

type Activity = {
  id: string
  title: string
  start: string
  end: string
  kind: 'routine' | 'study' | 'school' | 'meal' | 'sleep'
  completed: boolean
}

type DayPlan = {
  confirmed: boolean
  activities: Activity[]
}

type CoachFeedback = {
  score: number
  words: number
  strengths: string[]
  improvements: string[]
  fluency: number
  grammar: number
  vocabulary: number
  coherence: number
  fillers: number
  sentences: number
  repeatedWords: string[]
  sampleRewrite?: string
  followUp?: string
  source: 'offline' | 'gemini'
}

type View = 'Today' | 'Plan tomorrow' | 'Speaking coach' | 'Progress'

type SpeechResultEvent = {
  results: ArrayLike<ArrayLike<{ transcript: string }>>
}

type SpeechRecognitionLike = {
  lang: string
  interimResults: boolean
  onresult: ((event: SpeechResultEvent) => void) | null
  onerror: (() => void) | null
  onend: (() => void) | null
  start: () => void
  stop: () => void
}

declare global {
  interface Window {
    SpeechRecognition?: new () => SpeechRecognitionLike
    webkitSpeechRecognition?: new () => SpeechRecognitionLike
  }
}

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>
}

const STORAGE_KEY = 'fluent-daily-plans-v3'
const REMINDER_KEY = 'fluent-plan-reminder-time'
const DEFAULT_REMINDER_TIME = '19:45'
const geminiCoachUrl = (import.meta.env.VITE_GEMINI_COACH_URL ?? '').replace(/\/+$/, '')
const appBuild = 'Personal 2.1'

const speakingPrompts = [
  { part: 'Part 1', title: 'Your English routine', prompt: 'How often do you practise English, and which activity helps you improve the most? Why?' },
  { part: 'Part 1', title: 'Reading habits', prompt: 'Do you prefer reading on a screen or on paper? Which do you find easier, and why?' },
  { part: 'Part 1', title: 'Daily technology', prompt: 'How do you use technology in your studies? Can you give one example?' },
  { part: 'Part 2', title: 'A helpful person', prompt: 'Describe a person who has helped you learn something important. Explain who the person is, what they helped you learn, and why their help was useful.' },
  { part: 'Part 2', title: 'A memorable place', prompt: 'Describe a place where you have concentrated very well. Explain where it is, what you do there, and why it helps you focus.' },
  { part: 'Part 2', title: 'A useful skill', prompt: 'Describe a skill you want to improve. Explain why you chose it, how you are practising it, and what progress you hope to make.' },
  { part: 'Part 2', title: 'A good achievement', prompt: 'Describe something difficult that you succeeded in doing. Explain the challenge, the steps you took, and how you felt afterwards.' },
  { part: 'Part 3', title: 'Learning systems', prompt: 'How has technology changed the way people learn new skills? Can this be positive and negative?' },
  { part: 'Part 3', title: 'Education and discipline', prompt: 'Why do some people find it difficult to maintain a consistent study routine? What can make a routine sustainable?' },
  { part: 'Part 3', title: 'Language and confidence', prompt: 'Why do some learners lose confidence when speaking English, even if they understand it well?' },
]

const coachTips = [
  { pattern: /\bi am agree\b/i, correction: 'Say “I agree,” not “I am agree.”' },
  { pattern: /\bi have \d+\s+year\b/i, correction: 'Use “I am … years old” or “I have been … for … years.”' },
  { pattern: /\bhe go\b/i, correction: 'In the present simple, say “he goes.”' },
  { pattern: /\bshe go\b/i, correction: 'In the present simple, say “she goes.”' },
  { pattern: /\bi very like\b/i, correction: 'Say “I really like” or “I like ... very much.”' },
  { pattern: /\bpeople is\b/i, correction: '“People” is plural, so say “people are.”' },
  { pattern: /\bmany information\b/i, correction: '“Information” is uncountable: say “a lot of information.”' },
  { pattern: /\b(discuss|talk|speaking) about about\b/i, correction: 'Remove the repeated “about”: “talk/discuss” does not need it twice.' },
  { pattern: /\bdoesn['’]?t have to\b/gi, correction: 'For a person or singular subject, “doesn’t” is correct.' },
  { pattern: /\bi didn['’]?t went\b/i, correction: 'After “didn’t,” use the base verb: “I didn’t go.”' },
  { pattern: /\bin the next \d+ years\b/i, correction: 'A natural alternative is “over the next few years” or “in the next few years.”' },
  { pattern: /\blearn englishs\b/i, correction: 'The correct form is “learn English”; “English” is uncountable.' },
]

function localDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function shiftDate(date: Date, amount: number) {
  const result = new Date(date)
  result.setDate(result.getDate() + amount)
  return result
}

function readPlans(): Record<string, DayPlan> {
  const saved = localStorage.getItem(STORAGE_KEY)
  if (!saved) return {}
  try {
    return JSON.parse(saved) as Record<string, DayPlan>
  } catch (error) {
    console.error('Could not read the saved daily plans. Starting with an empty personal plan instead.', error)
    return {}
  }
}

function activityIcon(kind: Activity['kind']) {
  if (kind === 'meal') return Utensils
  if (kind === 'school') return BookOpen
  if (kind === 'sleep') return Clock3
  if (kind === 'study') return Headphones
  return Flame
}

function formatDay(date: Date, options: Intl.DateTimeFormatOptions = { weekday: 'long', month: 'long', day: 'numeric' }) {
  return new Intl.DateTimeFormat('en-US', options).format(date)
}

function createPlan(confirmed: boolean): DayPlan {
  return {
    confirmed,
    activities: [],
  }
}

function getActivityMinutes(activity: Activity) {
  if (!/^\d{2}:\d{2}$/.test(activity.start) || !/^\d{2}:\d{2}$/.test(activity.end)) return 0
  const [startHour, startMinute] = activity.start.split(':').map(Number)
  const [endHour, endMinute] = activity.end.split(':').map(Number)
  const start = startHour * 60 + startMinute
  let end = endHour * 60 + endMinute
  if (end <= start) end += 24 * 60
  return end - start
}

function getCoachFeedback(answer: string): CoachFeedback {
  const words = answer.trim().split(/\s+/).filter(Boolean)
  const cleanWords = words.map((word) => word.toLowerCase().replace(/[^a-z'-]/g, '')).filter(Boolean)
  const lower = answer.toLowerCase()
  const uniqueRatio = cleanWords.length ? new Set(cleanWords).size / cleanWords.length : 0
  const linkingWords = ['because', 'however', 'although', 'for example', 'also', 'firstly', 'finally', 'as a result', 'on the other hand', 'in addition']
  const usedLinks = linkingWords.filter((word) => lower.includes(word))
  const sentenceCount = answer.split(/[.!?]+/).filter((sentence) => sentence.trim()).length
  const fillerWords = (lower.match(/\b(um|uh|er|actually|basically|you know|like)\b/g) ?? []).length
  const repeatedCounter = new Map<string, number>()
  cleanWords.forEach((word) => {
    if (word.length > 4) repeatedCounter.set(word, (repeatedCounter.get(word) ?? 0) + 1)
  })
  const repeatedWords = [...repeatedCounter.entries()]
    .filter(([word, count]) => count >= 3 && !['because', 'english', 'people', 'really', 'thing', 'things'].includes(word))
    .sort((a, b) => b[1] - a[1])
    .slice(0, 3)
    .map(([word]) => word)
  const corrections = coachTips.filter((tip) => tip.pattern.test(answer)).map((tip) => tip.correction)
  const strengths: string[] = []
  const improvements: string[] = []

  const fluency = words.length >= 130 ? 7 : words.length >= 90 ? 6 : words.length >= 55 ? 5 : 4
  const coherence = usedLinks.length >= 3 && /\b(why|because|example|for instance|as a result|finally|after that)\b/i.test(answer) ? 7
    : usedLinks.length >= 2 ? 6
      : usedLinks.length >= 1 ? 5
        : 4
  const vocabulary = uniqueRatio >= 0.72 ? 7 : uniqueRatio >= 0.62 ? 6 : uniqueRatio >= 0.52 ? 5 : 4
  const grammar = corrections.length === 0 ? 7 : corrections.length <= 2 ? 5 : 4
  const overall = Math.max(4, Math.min(9, Math.round((fluency + coherence + vocabulary + grammar) / 4)))

  if (words.length >= 130) strengths.push(`Strong answer length: ${words.length} words gives you enough space to develop your ideas.`)
  else if (words.length >= 55) strengths.push(`Your answer is substantial: ${words.length} words is an appropriate start for a long speaking response.`)
  else improvements.push(`Your answer is only ${words.length} words. Develop it to 90–130 words with a reason, example, contrast, and result.`)

  if (usedLinks.length >= 3) strengths.push(`Clear organisation: you used ${usedLinks.slice(0, 4).join(', ')}.`)
  else improvements.push('Add stronger logical markers: use “for example” for evidence and “as a result” or “however” to show cause and contrast.')

  if (uniqueRatio >= 0.62 && words.length >= 35) strengths.push('Vocabulary is varied enough to avoid serious repetition.')
  else if (words.length >= 35) improvements.push(repeatedWords.length
    ? `You repeat “${repeatedWords.join('”, “')}”. Replace these words with more precise alternatives.`
    : 'Use more precise vocabulary instead of general words such as “good,” “important,” “nice,” or “thing.”')

  if (/\b(example|for instance|one time|once|when i)\b/i.test(answer)) strengths.push('A specific example makes the answer feel personal and credible.')
  else improvements.push('Do not only explain; add a short personal example with a time, place, action, and result.')

  if (sentenceCount >= 4) strengths.push(`Your answer contains ${sentenceCount} clear sentence units, which supports control of ideas.`)
  else improvements.push('Build at least 4–6 complete sentences instead of joining several ideas into one long sentence.')

  if (fillerWords > 0) improvements.push(`Remove repeated fillers (${fillerWords} detected). Pause instead of saying “um,” “uh,” “like,” or “you know.”`)
  if (corrections.length) improvements.push(...corrections)

  const sampleRewrite = words.length >= 20
    ? `A stronger structure: “First, ... Then, ... For example, ... As a result, ...” Preserve your own details, but connect every point to the speaking prompt.`
    : 'Before speaking, plan 4 points: a direct answer, a reason, a specific example, and a conclusion.'

  return {
    score: overall,
    words: words.length,
    fluency,
    grammar,
    vocabulary,
    coherence,
    fillers: fillerWords,
    sentences: sentenceCount,
    repeatedWords,
    strengths,
    improvements: improvements.slice(0, 4),
    sampleRewrite,
    followUp: 'Now answer for 60–90 seconds again. What is the clearest detail you could add to make the answer more memorable?',
    source: 'offline',
  }
}

function parseGeminiFeedback(value: unknown, wordCount: number): CoachFeedback {
  if (!value || typeof value !== 'object') throw new Error('The teacher returned an invalid response.')
  const feedback = value as Record<string, unknown>
  if (
    typeof feedback.score !== 'number'
    || !Array.isArray(feedback.strengths)
    || !feedback.strengths.every((item) => typeof item === 'string')
    || !Array.isArray(feedback.improvements)
    || !feedback.improvements.every((item) => typeof item === 'string')
    || typeof feedback.sampleRewrite !== 'string'
    || typeof feedback.followUp !== 'string'
  ) {
    throw new Error('The teacher returned an incomplete review.')
  }
  return {
    score: Math.max(1, Math.min(9, Math.round(feedback.score))),
    words: wordCount,
    fluency: 6,
    grammar: 6,
    vocabulary: 6,
    coherence: 6,
    fillers: 0,
    sentences: 0,
    repeatedWords: [],
    strengths: feedback.strengths.slice(0, 4),
    improvements: feedback.improvements.slice(0, 4),
    sampleRewrite: feedback.sampleRewrite,
    followUp: feedback.followUp,
    source: 'gemini',
  }
}

function App() {
  const [view, setView] = useState<View>('Today')
  const [user, setUser] = useState<User | null>(null)
  const [showAuth, setShowAuth] = useState(false)
  const [cloudSyncStatus, setCloudSyncStatus] = useState(supabase ? 'Local mode · signing in to sync' : 'Local mode')
  const [theme, setTheme] = useState<'midnight' | 'light'>(() =>
    (localStorage.getItem('fluent-theme-v1') as 'midnight' | 'light' | null) ?? 'midnight',
  )
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const cloudLoadedRef = useRef(false)
  const [now, setNow] = useState(() => new Date())
  const [plans, setPlans] = useState<Record<string, DayPlan>>(readPlans)
  const [reminderTime, setReminderTime] = useState(() => localStorage.getItem(REMINDER_KEY) ?? DEFAULT_REMINDER_TIME)
  const [reminderDismissedKey, setReminderDismissedKey] = useState('')
  const [notificationStatus, setNotificationStatus] = useState('In-app reminder is on')
  const [showAddActivity, setShowAddActivity] = useState(false)
  const [speakingPrompt, setSpeakingPrompt] = useState(speakingPrompts[0])
  const [answer, setAnswer] = useState('')
  const [coachFeedback, setCoachFeedback] = useState<CoachFeedback | null>(null)
  const [coachLoading, setCoachLoading] = useState(false)
  const [coachError, setCoachError] = useState('')
  const [teacherStatus, setTeacherStatus] = useState<'offline' | 'checking' | 'connected' | 'unavailable'>(
    geminiCoachUrl ? 'checking' : 'offline',
  )
  const [isListening, setIsListening] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [audioUrl, setAudioUrl] = useState('')
  const [showOnboarding, setShowOnboarding] = useState(() => !localStorage.getItem('fluent-onboarding-v1'))
  const [profile, setProfile] = useState(() => {
    const saved = localStorage.getItem('fluent-profile-v1')
    if (!saved) return { wakeTime: '05:00', schoolTime: '07:00', targetScore: '7.0', goal: 'IELTS Speaking' }
    try {
      return JSON.parse(saved) as { wakeTime: string; schoolTime: string; targetScore: string; goal: string }
    } catch {
      return { wakeTime: '05:00', schoolTime: '07:00', targetScore: '7.0', goal: 'IELTS Speaking' }
    }
  })
  const [speechError, setSpeechError] = useState('')
  const [timerSeconds, setTimerSeconds] = useState(60)
  const [timerRunning, setTimerRunning] = useState(false)
  const [focusSeconds, setFocusSeconds] = useState(25 * 60)
  const [focusRunning, setFocusRunning] = useState(false)
  const [focusActivityId, setFocusActivityId] = useState('')
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)

  const todayKey = localDateKey(now)
  const tomorrowDate = shiftDate(now, 1)
  const tomorrowKey = localDateKey(tomorrowDate)
  const selectedKey = view === 'Plan tomorrow' ? tomorrowKey : todayKey
  const plan = plans[selectedKey] ?? createPlan(selectedKey === todayKey)
  const todayPlan = plans[todayKey] ?? createPlan(true)
  const tomorrowPlan = plans[tomorrowKey] ?? createPlan(false)
  const currentMinutes = now.getHours() * 60 + now.getMinutes()
  const todayActivities = [...todayPlan.activities].sort((a, b) => a.start.localeCompare(b.start))
  const activeActivity = todayActivities.find((activity) => {
    const [startHour, startMinute] = activity.start.split(':').map(Number)
    const [endHour, endMinute] = activity.end.split(':').map(Number)
    const start = startHour * 60 + startMinute
    let end = endHour * 60 + endMinute
    if (end <= start) end += 24 * 60
    const adjustedCurrent = end > 1440 && currentMinutes < start ? currentMinutes + 1440 : currentMinutes
    return adjustedCurrent >= start && adjustedCurrent < end
  })
  const nextActivity = todayActivities.find((activity) => {
    const [startHour, startMinute] = activity.start.split(':').map(Number)
    return startHour * 60 + startMinute > currentMinutes
  })
  const focusActivity = todayActivities.find((activity) => activity.id === focusActivityId)
    ?? activeActivity
    ?? nextActivity
    ?? null
  const todayLabel = useMemo(() => formatDay(now), [now])
  const sortedActivities = useMemo(
    () => [...plan.activities].sort((a, b) => a.start.localeCompare(b.start)),
    [plan.activities],
  )

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(plans))
  }, [plans])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    localStorage.setItem('fluent-theme-v1', theme)
  }, [theme])

  useEffect(() => {
    const captureInstallPrompt = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', captureInstallPrompt)
    return () => window.removeEventListener('beforeinstallprompt', captureInstallPrompt)
  }, [])

  useEffect(() => {
    if (!supabase) return

    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (active) setUser(data.session?.user ?? null)
    })
    const { data } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
      if (!session) {
        cloudLoadedRef.current = false
        setCloudSyncStatus('Local mode')
      }
    })
    return () => {
      active = false
      data.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    if (!supabase || !user) return
    let active = true
    cloudLoadedRef.current = false
    setCloudSyncStatus('Loading your plans…')

    supabase
      .from('daily_plans')
      .select('plan_date,confirmed,activities')
      .eq('user_id', user.id)
      .in('plan_date', [todayKey, tomorrowKey])
      .then(({ data, error }) => {
        if (!active) return
        if (error) {
          console.error('Could not load cloud plans:', error)
          setCloudSyncStatus('Could not load cloud plans')
          cloudLoadedRef.current = true
          return
        }

        if (data?.length) {
          setPlans((current) => {
            const merged = { ...current }
            data.forEach((row) => {
              merged[row.plan_date] = {
                confirmed: row.confirmed,
                activities: Array.isArray(row.activities) ? row.activities as Activity[] : createPlan(row.confirmed).activities,
              }
            })
            return merged
          })
        }
        cloudLoadedRef.current = true
        setCloudSyncStatus('Synced to your account')
      })

    return () => {
      active = false
    }
  }, [user, todayKey, tomorrowKey])

  useEffect(() => {
    if (!supabase || !user || !cloudLoadedRef.current) return
    const client = supabase
    const timeout = window.setTimeout(async () => {
      setCloudSyncStatus('Saving…')
      const rows = [todayKey, tomorrowKey]
        .filter((dateKey) => plans[dateKey])
        .map((dateKey) => ({
          user_id: user.id,
          plan_date: dateKey,
          confirmed: plans[dateKey].confirmed,
          activities: plans[dateKey].activities,
        }))
      const { error } = await client
        .from('daily_plans')
        .upsert(rows, { onConflict: 'user_id,plan_date' })
      setCloudSyncStatus(error ? 'Could not sync plans' : 'Synced to your account')
    }, 700)
    return () => window.clearTimeout(timeout)
  }, [plans, user, todayKey, tomorrowKey])

  useEffect(() => {
    localStorage.setItem(REMINDER_KEY, reminderTime)
  }, [reminderTime])

  useEffect(() => {
    if (!geminiCoachUrl) return
    const controller = new AbortController()
    fetch(`${geminiCoachUrl}/health`, { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error('Coach health check failed')
        return response.json() as Promise<{ aiConfigured?: boolean }>
      })
      .then((health) => setTeacherStatus(health.aiConfigured ? 'connected' : 'unavailable'))
      .catch(() => {
        if (!controller.signal.aborted) setTeacherStatus('unavailable')
      })
    return () => controller.abort()
  }, [])

  useEffect(() => {
    const interval = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(interval)
  }, [])

  useEffect(() => {
    if (!timerRunning) return
    const interval = window.setInterval(() => {
      setTimerSeconds((seconds) => {
        if (seconds <= 1) {
          setTimerRunning(false)
          return 0
        }
        return seconds - 1
      })
    }, 1000)
    return () => window.clearInterval(interval)
  }, [timerRunning])

  useEffect(() => {
    if (!focusRunning) return
    const interval = window.setInterval(() => {
      setFocusSeconds((seconds) => {
        if (seconds <= 1) {
          setFocusRunning(false)
          return 0
        }
        return seconds - 1
      })
    }, 1000)
    return () => window.clearInterval(interval)
  }, [focusRunning])

  useEffect(() => {
    if (!isListening) return
    const interval = window.setInterval(() => setRecordingSeconds((seconds) => seconds + 1), 1000)
    return () => window.clearInterval(interval)
  }, [isListening])

  useEffect(() => {
    const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    if (currentTime < reminderTime || tomorrowPlan.confirmed) return
    const lastReminder = localStorage.getItem('fluent-last-reminder-date')
    if (lastReminder === todayKey) return
    localStorage.setItem('fluent-last-reminder-date', todayKey)
    if ('Notification' in window && Notification.permission === 'granted') {
      new Notification('Plan tomorrow with Fluent', {
        body: 'Take a few minutes to check tomorrow’s English routine.',
        icon: `${import.meta.env.BASE_URL}icon.svg`,
      })
    }
  }, [now, reminderTime, todayKey, tomorrowPlan.confirmed])

  useEffect(() => {
    if (!('Notification' in window) || Notification.permission !== 'granted') return
    const currentMinutes = now.getHours() * 60 + now.getMinutes()
    todayActivities.forEach((activity) => {
      const [hours, minutes] = activity.start.split(':').map(Number)
      if (hours * 60 + minutes - currentMinutes !== 10) return
      const reminderKey = `fluent-activity-${todayKey}-${activity.id}-${activity.start}`
      if (localStorage.getItem(reminderKey)) return
      localStorage.setItem(reminderKey, 'sent')
      new Notification(`${activity.title} starts in 10 minutes`, {
        body: `${activity.start}–${activity.end}`,
        icon: `${import.meta.env.BASE_URL}icon.svg`,
      })
    })
  }, [now, todayActivities, todayKey])

  const completedCount = todayPlan.activities.filter((activity) => activity.completed).length
  const completionPercent = todayPlan.activities.length
    ? Math.round((completedCount / todayPlan.activities.length) * 100)
    : 0
  const studyMinutes = todayPlan.activities
    .filter((activity) => activity.kind === 'study')
    .reduce((total, activity) => total + getActivityMinutes(activity), 0)
  const showReminder = !tomorrowPlan.confirmed && reminderDismissedKey !== todayKey && (() => {
    const currentTime = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`
    return currentTime >= reminderTime
  })()

  function updatePlan(update: (current: DayPlan) => DayPlan, dateKey = selectedKey) {
    setPlans((current) => ({
      ...current,
      [dateKey]: update(current[dateKey] ?? createPlan(dateKey === todayKey)),
    }))
  }

  function updateActivity(id: string, changes: Partial<Activity>) {
    setReminderDismissedKey('')
    updatePlan((current) => ({
      ...current,
      confirmed: false,
      activities: current.activities.map((activity) => activity.id === id ? { ...activity, ...changes } : activity),
    }))
  }

  function saveTomorrowPlan() {
    updatePlan((current) => ({ ...current, confirmed: true }), tomorrowKey)
    setView('Today')
    setReminderDismissedKey(todayKey)
  }

  async function enableNotifications() {
    if (!('Notification' in window)) {
      setNotificationStatus('This browser does not support web notifications')
      return
    }
    try {
      const permission = await Notification.requestPermission()
      setNotificationStatus(permission === 'granted'
        ? 'Notifications enabled while the app is open'
        : 'Notifications are blocked; the in-app reminder will still show')
    } catch {
      setNotificationStatus('Could not enable notifications; the in-app reminder will still show')
    }
  }

  function addActivity(title: string, start: string, end: string) {
    setReminderDismissedKey('')
    updatePlan((current) => ({
      ...current,
      confirmed: false,
      activities: [
        ...current.activities,
        { id: `custom-${Date.now()}`, title, start, end, kind: 'study', completed: false },
      ],
    }))
    setShowAddActivity(false)
  }

  function removeActivity(id: string) {
    setReminderDismissedKey('')
    updatePlan((current) => ({
      ...current,
      confirmed: false,
      activities: current.activities.filter((activity) => activity.id !== id),
    }))
  }

  function toggleActivity(id: string) {
    updatePlan((current) => ({
      ...current,
      activities: current.activities.map((activity) => activity.id === id
        ? { ...activity, completed: !activity.completed }
        : activity),
    }), todayKey)
  }

  function startSpeechRecognition() {
    const Recognition = window.SpeechRecognition ?? window.webkitSpeechRecognition
    if (!Recognition) {
      setSpeechError('Speech recognition is not available in this browser. Type your answer below instead.')
      return
    }
    setSpeechError('')
    const recognition = new Recognition()
    recognition.lang = 'en-US'
    recognition.interimResults = false
    recognition.onresult = (event) => {
      const transcript = Array.from(event.results).map((result) => result[0].transcript).join(' ')
      setAnswer((current) => `${current}${current ? ' ' : ''}${transcript}`)
    }
    recognition.onerror = () => {
      setIsListening(false)
      setSpeechError('Microphone access failed. Allow microphone access or type your answer.')
    }
    recognition.onend = () => setIsListening(false)
    recognitionRef.current = recognition
    setIsListening(true)
    setRecordingSeconds(0)
    setAudioUrl('')
    if (navigator.mediaDevices?.getUserMedia) {
      navigator.mediaDevices.getUserMedia({ audio: true }).then((stream) => {
        const recorder = new MediaRecorder(stream)
        const chunks: Blob[] = []
        recorder.ondataavailable = (event) => {
          if (event.data.size) chunks.push(event.data)
        }
        recorder.onstop = () => {
          stream.getTracks().forEach((track) => track.stop())
          if (chunks.length) {
            setAudioUrl((previous) => {
              if (previous) URL.revokeObjectURL(previous)
              return URL.createObjectURL(new Blob(chunks, { type: recorder.mimeType || 'audio/webm' }))
            })
          }
        }
        mediaRecorderRef.current = recorder
        recorder.start()
      }).catch(() => setSpeechError('Audio recording is unavailable. Speech recognition may still work.'))
    }
    try {
      recognition.start()
    } catch {
      setIsListening(false)
      setSpeechError('Could not start the microphone. Allow microphone access or type your answer.')
    }
  }

  function stopSpeaking() {
    recognitionRef.current?.stop()
    mediaRecorderRef.current?.stop()
    setIsListening(false)
  }

  async function reviewAnswer() {
    if (!answer.trim()) {
      setSpeechError('Write or record your answer first, then ask your teacher to review it.')
      return
    }
    setSpeechError('')
    setCoachError('')
    setCoachFeedback(null)
    if (!geminiCoachUrl) {
      setCoachFeedback(getCoachFeedback(answer))
      return
    }

    setCoachLoading(true)
    try {
      const response = await fetch(`${geminiCoachUrl}/api/coach`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: `${speakingPrompt.part}: ${speakingPrompt.prompt}`, answer }),
      })
      const result: unknown = await response.json()
      if (!response.ok) {
        const message = result && typeof result === 'object' && 'error' in result && typeof result.error === 'string'
          ? result.error
          : `The teacher service returned HTTP ${response.status}.`
        throw new Error(message)
      }
      setCoachFeedback(parseGeminiFeedback(result, answer.trim().split(/\s+/).length))
      setTeacherStatus('connected')
    } catch (error) {
      setTeacherStatus('unavailable')
      setCoachError(error instanceof Error ? error.message : 'The AI teacher could not respond. Please try again.')
    } finally {
      setCoachLoading(false)
    }
  }

  function nextPrompt() {
    const currentIndex = speakingPrompts.indexOf(speakingPrompt)
    setSpeakingPrompt(speakingPrompts[(currentIndex + 1) % speakingPrompts.length])
    setAnswer('')
    setCoachFeedback(null)
    setSpeechError('')
    setTimerSeconds(60)
    setTimerRunning(false)
  }

  function resetTimer() {
    setTimerRunning(false)
    setTimerSeconds(60)
  }

  function startFocus(activity: Activity) {
    setFocusActivityId(activity.id)
    const minutes = getActivityMinutes(activity)
    setFocusSeconds(Math.max(5 * 60, minutes * 60))
    setFocusRunning(true)
  }

  function resetFocus() {
    setFocusRunning(false)
    if (focusActivity) {
      const minutes = getActivityMinutes(focusActivity)
      setFocusSeconds(Math.max(5 * 60, minutes * 60))
    } else {
      setFocusSeconds(25 * 60)
    }
  }

  const timerText = `${String(Math.floor(timerSeconds / 60)).padStart(2, '0')}:${String(timerSeconds % 60).padStart(2, '0')}`
  const focusText = `${String(Math.floor(focusSeconds / 60)).padStart(2, '0')}:${String(focusSeconds % 60).padStart(2, '0')}`

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setView('Today')} aria-label="Fluent home">
          <img className="brand-mark" src={`${import.meta.env.BASE_URL}fluent-key.svg`} alt="" /><span>Fluent</span>
        </button>
        <nav className="main-nav" aria-label="Main navigation">
          {([
            ['Today', LayoutDashboard],
            ['Plan tomorrow', CalendarDays],
            ['Speaking coach', Mic],
            ['Progress', BarChart3],
          ] as const).map(([label, Icon]) => (
            <button key={label} className={view === label ? 'nav-item active' : 'nav-item'} onClick={() => setView(label)}>
              <Icon size={19} /><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-reminder">
          <Bell size={17} />
          <div><strong>Daily plan reminder</strong><span>Every day at {reminderTime}</span></div>
        </div>
        <div className="sidebar-bottom">
          <button className="nav-item" onClick={enableNotifications}><CircleHelp size={19} /><span>Enable reminders</span></button>
          <button className="profile" onClick={() => setShowAuth(true)}>
            <div className="avatar">{user?.email?.[0]?.toUpperCase() ?? 'A'}</div>
            <div className="profile-text">
              <strong>{user?.email ?? 'Local learner'}</strong>
              <span>{cloudSyncStatus}</span>
            </div>
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="eyebrow">{todayLabel}</p>
            <h1>{view === 'Today' ? 'Your day, by design' : view}</h1>
          </div>
          <div className="header-actions">
            <div className="build-badge" title={`Fluent build ${appBuild}`}>{appBuild}</div>
            {installPrompt && (
              <button
                className="theme-button install-button"
                onClick={async () => {
                  await installPrompt.prompt()
                  await installPrompt.userChoice
                  setInstallPrompt(null)
                }}
                aria-label="Install Fluent app"
              >
                <Download size={16} /><span>Install</span>
              </button>
            )}
            <button
              className="theme-button"
              onClick={() => setTheme((current) => current === 'midnight' ? 'light' : 'midnight')}
              aria-label={theme === 'midnight' ? 'Switch to light theme' : 'Switch to midnight theme'}
              title={theme === 'midnight' ? 'Light mode' : 'Midnight mode'}
            >
              {theme === 'midnight' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <div className="streak"><Flame size={17} fill="currentColor" /><strong>{completedCount}/{todayPlan.activities.length}</strong><span>done today</span></div>
          </div>
        </header>

        {showReminder && (
          <section className="reminder-banner">
            <div className="reminder-icon"><Bell size={20} /></div>
            <div className="reminder-copy">
              <strong>Time to plan tomorrow</strong>
              <span>Check your schedule now so tomorrow starts smoothly.</span>
            </div>
            <button className="banner-action" onClick={() => { setView('Plan tomorrow'); setReminderDismissedKey(todayKey) }}>Plan tomorrow</button>
            <button className="dismiss-button" aria-label="Dismiss reminder" onClick={() => setReminderDismissedKey(todayKey)}><X size={18} /></button>
          </section>
        )}

        {view === 'Today' && (
          <>
            <div className="day-controls">
              <div className="day-tabs">
                <button className="day-tab active" onClick={() => setView('Today')}>Today <span>{formatDay(now, { month: 'short', day: 'numeric' })}</span></button>
                <button className="day-tab" onClick={() => setView('Plan tomorrow')}>Tomorrow <span>{formatDay(tomorrowDate, { month: 'short', day: 'numeric' })}</span></button>
              </div>
              <button className="outline-button" onClick={() => setView('Plan tomorrow')}><CalendarDays size={16} /> Prepare tomorrow</button>
            </div>
            <div className="summary-strip">
              <div><span className="summary-icon purple"><Clock3 size={18} /></span><p><strong>{Math.floor(studyMinutes / 60)}h {studyMinutes % 60}m</strong><span>English study planned</span></p></div>
              <div><span className="summary-icon green"><Check size={18} /></span><p><strong>{completionPercent}%</strong><span>today complete</span></p></div>
              <div><span className="summary-icon orange"><Bell size={18} /></span><p><strong>{reminderTime}</strong><span>plan reminder</span></p></div>
            </div>
            <section className="schedule-section">
              <div className="section-heading">
                <div><p className="section-kicker">DAILY ROUTINE</p><h2>{formatDay(now)}</h2></div>
                <button className="coach-shortcut" onClick={() => setView('Speaking coach')}><Sparkles size={16} /> Speaking coach</button>
              </div>
              {todayActivities.length > 0 ? (
                <>
                  <div className="focus-strip">
                    <div className="focus-strip-copy">
                      <span>{activeActivity ? 'IN PROGRESS' : nextActivity ? 'NEXT BLOCK' : 'FOCUS BLOCK'}</span>
                      <strong>{focusActivity?.title ?? 'Choose an activity'}</strong>
                      <small>{focusActivity ? `${focusActivity.start} – ${focusActivity.end}` : 'Add activities to today to begin controlled focus.'}</small>
                    </div>
                    <div className="focus-strip-controls">
                      <strong className="focus-clock">{focusText}</strong>
                      {focusActivity && (
                        <button className="save-button" onClick={() => focusRunning ? setFocusRunning(false) : startFocus(focusActivity)}>
                          {focusRunning ? <Pause size={16} /> : <Play size={16} />}
                          {focusRunning ? 'Pause' : 'Start focus'}
                        </button>
                      )}
                      {focusActivity && <button className="icon-button" aria-label="Reset focus timer" onClick={resetFocus}><Clock3 size={16} /></button>}
                    </div>
                  </div>
                  <ActivityList
                    activities={todayActivities}
                    editable={false}
                    onToggle={toggleActivity}
                  />
                </>
              ) : (
                <div className="empty-plan">
                  <div className="empty-plan-icon"><CalendarDays size={24} /></div>
                  <h3>Create your own day</h3>
                  <p>No preloaded activities are assigned to you. Build today and tomorrow around your real schedule.</p>
                  <div className="empty-plan-actions">
                    <button className="save-button" onClick={() => setShowAddActivity(true)}><Plus size={16} /> Add today’s activity</button>
                    <button className="outline-button" onClick={() => setView('Plan tomorrow')}><CalendarDays size={16} /> Plan tomorrow</button>
                  </div>
                </div>
              )}
            </section>
          </>
        )}

        {view === 'Plan tomorrow' && (
          <>
            <div className="planner-intro">
              <div className="planner-date"><CalendarDays size={20} /><div><strong>{formatDay(tomorrowDate)}</strong><span>Build your routine now; your changes are saved on this device.</span></div></div>
              <div className={tomorrowPlan.confirmed ? 'saved-status saved' : 'saved-status'}>{tomorrowPlan.confirmed ? 'Plan ready' : 'Not confirmed yet'}</div>
            </div>
            <div className="plan-toolbar">
              <div><p className="section-kicker">TOMORROW’S SCHEDULE</p><h2>Edit your day</h2></div>
              <div className="toolbar-actions">
                <button className="outline-button" onClick={() => setShowAddActivity(true)}><Plus size={16} /> Add activity</button>
                <button className="save-button" onClick={saveTomorrowPlan}><Save size={16} /> Save tomorrow</button>
              </div>
            </div>
            <ActivityList
              activities={sortedActivities}
              editable
              onChange={(id, changes) => updateActivity(id, changes)}
              onRemove={removeActivity}
            />
            <section className="reminder-settings">
              <div className="reminder-icon"><Bell size={19} /></div>
              <div className="reminder-copy"><strong>Reminder to plan the next day</strong><span>{notificationStatus}. On iPhone, install this app to Home Screen and allow notifications.</span></div>
              <label className="reminder-time">Reminder time<input type="time" value={reminderTime} onChange={(event) => setReminderTime(event.target.value)} /></label>
              <button className="outline-button" onClick={enableNotifications}>Enable notifications</button>
            </section>
          </>
        )}

        {view === 'Speaking coach' && (
          <section className="practice-layout">
            <div className="practice-main">
              <div className="practice-heading"><div className="coach-icon"><Sparkles size={21} /></div><div><p className="section-kicker">SPEAKING PRACTICE</p><h2>Your English teacher</h2></div><span className={teacherStatus === 'connected' ? 'offline-badge connected' : 'offline-badge'}>{teacherStatus === 'connected' ? 'Gemini AI connected' : teacherStatus === 'checking' ? 'Connecting Gemini…' : teacherStatus === 'unavailable' ? 'Gemini unavailable' : 'Offline practice mode'}</span></div>
              <div className="prompt-card">
                <div><p className="section-kicker">{speakingPrompt.part.toUpperCase()} · {speakingPrompt.title}</p><h3>{speakingPrompt.prompt}</h3><span>{speakingPrompt.part === 'Part 2' ? 'Prepare for 1 minute, then speak for 1–2 minutes.' : 'Answer naturally, give a reason, and add one specific example.'}</span></div>
                <button className="outline-button" onClick={nextPrompt}><ChevronRight size={16} /> New topic</button>
              </div>
              <div className="answer-toolbar">
                <label htmlFor="speaking-answer">Your answer</label>
                <div className="answer-actions">
                  <button className={isListening ? 'record-button recording' : 'record-button'} onClick={isListening ? stopSpeaking : startSpeechRecognition}>
                    <Mic size={16} /> {isListening ? 'Stop recording' : 'Speak answer'}
                  </button>
                </div>
              </div>
              <textarea id="speaking-answer" maxLength={6000} value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="Type your answer here, or tap Speak answer and say it in English..." />
              {speechError && <p className="inline-error">{speechError}</p>}
              {audioUrl && (
                <div className="audio-review">
                  <strong>Your recording</strong>
                  <audio controls src={audioUrl} />
                </div>
              )}
              <div className="review-row">
                <span>{answer.trim().split(/\s+/).filter(Boolean).length} words · {Math.floor(recordingSeconds / 60)}:{String(recordingSeconds % 60).padStart(2, '0')}</span>
                <button className="save-button" onClick={reviewAnswer} disabled={coachLoading}><Sparkles size={16} /> {coachLoading ? 'Teacher is reviewing…' : 'Review my answer'}</button>
              </div>
              {coachError && (
                <div className="coach-error">
                  <p className="inline-error">{coachError}</p>
                  {geminiCoachUrl && <button className="outline-button" onClick={() => { setCoachFeedback(getCoachFeedback(answer)); setCoachError('') }}>Use offline review</button>}
                </div>
              )}
              {coachFeedback && (
                <div className="feedback-card">
                  <div className="feedback-score">
                    <span>{coachFeedback.source === 'gemini' ? 'AI practice estimate' : 'Offline estimate'}</span>
                    <strong>{coachFeedback.score}<small>/9</small></strong>
                    <em>{coachFeedback.words} words · {coachFeedback.sentences} sentences</em>
                    <em>{coachFeedback.fillers} fillers · {coachFeedback.repeatedWords.length} repeated words</em>
                    <div className="score-dimension"><span>Fluency</span><b>{coachFeedback.fluency}/9</b></div>
                    <div className="score-dimension"><span>Grammar</span><b>{coachFeedback.grammar}/9</b></div>
                    <div className="score-dimension"><span>Vocabulary</span><b>{coachFeedback.vocabulary}/9</b></div>
                    <div className="score-dimension"><span>Coherence</span><b>{coachFeedback.coherence}/9</b></div>
                  </div>
                  <div className="feedback-points">
                    {coachFeedback.strengths.length > 0 && <div><strong className="positive">What you did well</strong>{coachFeedback.strengths.map((tip) => <p key={tip}><Check size={15} />{tip}</p>)}</div>}
                    <div><strong>Next improvements</strong>{coachFeedback.improvements.map((tip) => <p key={tip}><ChevronRight size={15} />{tip}</p>)}</div>
                    {coachFeedback.sampleRewrite && <div><strong>Try saying it this way</strong><p>{coachFeedback.sampleRewrite}</p></div>}
                    {coachFeedback.followUp && <div><strong>Teacher asks</strong><p>{coachFeedback.followUp}</p></div>}
                  </div>
                </div>
              )}
            </div>
            <aside className="practice-aside">
              <div className="prep-card">
                <p className="section-kicker">PREPARATION TIMER</p><h3>Take a moment to plan</h3>
                <div className="prep-timer">{timerText}</div>
                <div className="timer-actions">
                  <button className="save-button" onClick={() => setTimerRunning((running) => !running)}>{timerRunning ? <Pause size={16} /> : <Play size={16} />}{timerRunning ? 'Pause' : timerSeconds === 0 ? 'Finished' : 'Start 1 minute'}</button>
                  <button className="icon-button" aria-label="Reset preparation timer" onClick={resetTimer}><Clock3 size={17} /></button>
                </div>
              </div>
              <div className="teacher-note"><Sparkles size={18} /><div><strong>How feedback works</strong><span>{teacherStatus === 'connected' ? 'Gemini reviews your response, gives specific speaking advice, suggests a stronger version, and asks a follow-up question. Your answer is sent to Google for review; scores are practice estimates, not official IELTS scores.' : teacherStatus === 'unavailable' ? 'Gemini could not be reached. Check the secure service settings; the built-in offline review is available until it is connected.' : 'Offline feedback checks answer length, linking phrases, examples, repeated words, and common grammar slips. Connect the secure Gemini service for conversational AI feedback.'}</span></div></div>
              <div className="teacher-note"><Mic size={18} /><div><strong>Speaking on iPhone</strong><span>Allow microphone access. If Safari speech recognition isn’t available, type your answer and get the same review.</span></div></div>
            </aside>
          </section>
        )}

        {view === 'Progress' && (
          <section className="progress-view">
            <div className="progress-hero"><span className="summary-icon green"><Check size={20} /></span><div><p className="section-kicker">TODAY’S ROUTINE</p><h2>{completedCount} of {todayPlan.activities.length} activities complete</h2><span>Keep going one block at a time.</span></div><strong>{completionPercent}%</strong></div>
            <div className="progress-bar"><span style={{ width: `${completionPercent}%` }} /></div>
            <h2 className="progress-subtitle">A balanced day</h2>
            <p className="progress-description">Your schedule includes school, exercise, meals, rest, and focused English practice.</p>
            <button className="outline-button" onClick={() => setView('Today')}><LayoutDashboard size={16} /> Return to today</button>
          </section>
        )}
      </main>

      {showAddActivity && <ActivityModal onClose={() => setShowAddActivity(false)} onAdd={addActivity} />}
      {showOnboarding && (
        <OnboardingModal
          initialProfile={profile}
          onComplete={(nextProfile) => {
            setProfile(nextProfile)
            localStorage.setItem('fluent-profile-v1', JSON.stringify(nextProfile))
            localStorage.setItem('fluent-onboarding-v1', 'completed')
            setShowOnboarding(false)
          }}
        />
      )}
      {showAuth && (
        <AuthModal
          user={user}
          onClose={() => setShowAuth(false)}
        />
      )}

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {([
          ['Today', LayoutDashboard],
          ['Plan tomorrow', CalendarDays],
          ['Speaking coach', Mic],
          ['Progress', BarChart3],
        ] as const).map(([label, Icon]) => (
          <button key={label} className={view === label ? 'mobile-nav-item active' : 'mobile-nav-item'} onClick={() => setView(label)}>
            <Icon size={19} /><span>{label === 'Plan tomorrow' ? 'Plan' : label === 'Speaking coach' ? 'Coach' : label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}

function ActivityList({
  activities,
  editable,
  onToggle,
  onChange,
  onRemove,
}: {
  activities: Activity[]
  editable: boolean
  onToggle?: (id: string) => void
  onChange?: (id: string, changes: Partial<Activity>) => void
  onRemove?: (id: string) => void
}) {
  return (
    <div className="timeline">
      {activities.map((activity) => {
        const Icon = activityIcon(activity.kind)
        return (
          <article key={activity.id} className={`timeline-item ${activity.kind} ${activity.completed ? 'completed' : ''}`}>
            <div className="timeline-time"><strong>{activity.start}</strong><span>{activity.end}</span></div>
            <div className="timeline-rail"><span className="timeline-dot"><Icon size={15} /></span></div>
            <div className="activity-card">
              {editable ? (
                <>
                  <input aria-label="Activity name" className="activity-title-input" value={activity.title} onChange={(event) => onChange?.(activity.id, { title: event.target.value })} />
                  <div className="activity-edit-controls">
                    <label>From<input type="time" value={activity.start} onChange={(event) => onChange?.(activity.id, { start: event.target.value })} /></label>
                    <label>Until<input type="time" value={activity.end} onChange={(event) => onChange?.(activity.id, { end: event.target.value })} /></label>
                    <button className="remove-activity" aria-label={`Remove ${activity.title}`} onClick={() => onRemove?.(activity.id)}><X size={17} /></button>
                  </div>
                </>
              ) : (
                <>
                  <div className="activity-copy"><h3>{activity.title}</h3><span>{activity.kind === 'study' ? 'English practice' : activity.kind === 'school' ? 'School' : activity.kind === 'meal' ? 'Break & meal' : activity.kind === 'sleep' ? 'Rest' : 'Daily routine'}</span></div>
                  <div className="activity-end">{activity.start} – {activity.end}</div>
                  {onToggle && <button className={activity.completed ? 'activity-check checked' : 'activity-check'} aria-label={`${activity.completed ? 'Mark incomplete' : 'Mark complete'}: ${activity.title}`} onClick={() => onToggle(activity.id)}>{activity.completed && <Check size={14} />}</button>}
                </>
              )}
            </div>
          </article>
        )
      })}
    </div>
  )
}

function OnboardingModal({
  initialProfile,
  onComplete,
}: {
  initialProfile: { wakeTime: string; schoolTime: string; targetScore: string; goal: string }
  onComplete: (profile: { wakeTime: string; schoolTime: string; targetScore: string; goal: string }) => void
}) {
  const [wakeTime, setWakeTime] = useState(initialProfile.wakeTime)
  const [schoolTime, setSchoolTime] = useState(initialProfile.schoolTime)
  const [targetScore, setTargetScore] = useState(initialProfile.targetScore)
  const [goal, setGoal] = useState(initialProfile.goal)

  return (
    <div className="onboarding-backdrop">
      <form
        className="onboarding-modal"
        onSubmit={(event) => {
          event.preventDefault()
          onComplete({ wakeTime, schoolTime, targetScore, goal })
        }}
      >
        <div className="onboarding-mark">F</div>
        <p className="section-kicker">PERSONAL SETUP · 60 SECONDS</p>
        <h2>Design a routine that fits you</h2>
        <p className="onboarding-copy">Fluent will use this information to keep planning realistic and speaking practice focused.</p>
        <div className="onboarding-grid">
          <label>Typical wake-up time<input type="time" value={wakeTime} onChange={(event) => setWakeTime(event.target.value)} /></label>
          <label>Typical school/start time<input type="time" value={schoolTime} onChange={(event) => setSchoolTime(event.target.value)} /></label>
        </div>
        <label>Main goal
          <select value={goal} onChange={(event) => setGoal(event.target.value)}>
            <option>IELTS Speaking</option>
            <option>Daily conversation</option>
            <option>English for university</option>
            <option>Public speaking</option>
          </select>
        </label>
        <label>Target speaking score
          <select value={targetScore} onChange={(event) => setTargetScore(event.target.value)}>
            {['5.5', '6.0', '6.5', '7.0', '7.5', '8.0', '8.5', '9.0'].map((score) => <option key={score}>{score}</option>)}
          </select>
        </label>
        <button className="save-button onboarding-submit" type="submit">Build my personal plan</button>
      </form>
    </div>
  )
}

function AuthModal({ user, onClose }: { user: User | null; onClose: () => void }) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [status, setStatus] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent) {
    event.preventDefault()
    if (!supabase) {
      setStatus('Supabase is not configured. Add the public Supabase URL and anon key.')
      return
    }
    setBusy(true)
    setStatus('')
    const action = mode === 'signup'
      ? supabase.auth.signUp({
          email: email.trim(),
          password,
          options: { emailRedirectTo: `${window.location.origin}${import.meta.env.BASE_URL}` },
        })
      : supabase.auth.signInWithPassword({ email: email.trim(), password })
    const { error } = await action
    setBusy(false)
    if (error) {
      setStatus(error.message)
      return
    }
    setStatus(mode === 'signup'
      ? 'Account created. Check your email if confirmation is required.'
      : 'Signed in. Your plans will sync across devices.')
  }

  async function signInWithGoogle() {
    if (!supabase) {
      setStatus('Supabase is not configured.')
      return
    }
    setBusy(true)
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.href },
    })
    if (error) {
      setBusy(false)
      setStatus(error.message)
    }
  }

  async function signOut() {
    if (!supabase) return
    setBusy(true)
    await supabase.auth.signOut()
    setBusy(false)
    onClose()
  }

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="auth-modal" onMouseDown={(event) => event.stopPropagation()} onSubmit={submit}>
        <div className="modal-heading">
          <div><p className="section-kicker">{user ? 'YOUR ACCOUNT' : 'FLUENT ACCOUNT'}</p><h2>{user ? 'Signed in' : mode === 'signup' ? 'Create your account' : 'Welcome back'}</h2></div>
          <button type="button" className="icon-button" onClick={onClose}><X size={18} /></button>
        </div>

        {user ? (
          <div className="account-summary">
            <div className="avatar">{user.email?.[0]?.toUpperCase() ?? 'A'}</div>
            <div><strong>{user.email}</strong><span>Plans sync across signed-in devices</span></div>
            <button type="button" className="outline-button" onClick={signOut} disabled={busy}>Sign out</button>
          </div>
        ) : (
          <>
            <button type="button" className="google-button" onClick={signInWithGoogle} disabled={busy || !supabase}>
              <span className="google-g" aria-hidden="true">G</span>
              Continue with Google
            </button>
            <div className="auth-divider"><span>or use email</span></div>
            <label>Email<input type="email" autoComplete="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" /></label>
            <label>Password<input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 6 characters" /></label>
            {status && <p className="auth-status">{status}</p>}
            <button className="save-button auth-submit" type="submit" disabled={busy || !email.trim() || password.length < 6}>
              {busy ? 'Please wait…' : mode === 'signup' ? 'Create account' : 'Sign in'}
            </button>
            <button type="button" className="auth-switch" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setStatus('') }}>
              {mode === 'signup' ? 'Already have an account? Sign in' : 'New here? Create an account'}
            </button>
          </>
        )}
      </form>
    </div>
  )
}

function ActivityModal({ onClose, onAdd }: { onClose: () => void; onAdd: (title: string, start: string, end: string) => void }) {
  const [title, setTitle] = useState('')
  const [start, setStart] = useState('16:00')
  const [end, setEnd] = useState('16:30')

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="activity-modal" onMouseDown={(event) => event.stopPropagation()} onSubmit={(event) => {
        event.preventDefault()
        if (title.trim()) onAdd(title.trim(), start, end)
      }}>
        <div className="modal-heading"><div><p className="section-kicker">ADD TO TOMORROW</p><h2>New activity</h2></div><button type="button" className="icon-button" onClick={onClose}><X size={18} /></button></div>
        <label>Activity<input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Vocabulary review" /></label>
        <div className="modal-times"><label>From<input type="time" value={start} onChange={(event) => setStart(event.target.value)} /></label><label>Until<input type="time" value={end} onChange={(event) => setEnd(event.target.value)} /></label></div>
        <button className="save-button modal-save" type="submit" disabled={!title.trim()}><Plus size={16} /> Add activity</button>
      </form>
    </div>
  )
}

export default App
