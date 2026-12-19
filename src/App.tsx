import { useEffect, useMemo, useRef, useState } from 'react'
import {
  BarChart3,
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  ChevronRight,
  CircleHelp,
  Clock3,
  Flame,
  Headphones,
  LayoutDashboard,
  Mic,
  Pause,
  Play,
  Plus,
  Save,
  Sparkles,
  Utensils,
  X,
} from 'lucide-react'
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

const STORAGE_KEY = 'fluent-daily-plans-v2'
const REMINDER_KEY = 'fluent-plan-reminder-time'
const DEFAULT_REMINDER_TIME = '19:45'
const geminiCoachUrl = (import.meta.env.VITE_GEMINI_COACH_URL ?? '').replace(/\/+$/, '')
const appBuild = 'Routine 1.1'

const routineTemplate: Activity[] = [
  { id: 'wake', title: 'Wake up', start: '05:00', end: '05:30', kind: 'routine', completed: false },
  { id: 'run', title: 'Running 🏃‍♂️', start: '05:30', end: '06:00', kind: 'routine', completed: false },
  { id: 'breakfast', title: 'Breakfast', start: '06:00', end: '06:20', kind: 'meal', completed: false },
  { id: 'shadowing', title: 'Shadowing', start: '06:20', end: '07:00', kind: 'study', completed: false },
  { id: 'school', title: 'School', start: '07:00', end: '13:25', kind: 'school', completed: false },
  { id: 'lunch', title: 'Lunch', start: '13:35', end: '14:00', kind: 'meal', completed: false },
  { id: 'reading', title: 'Reading', start: '14:00', end: '17:00', kind: 'study', completed: false },
  { id: 'listening', title: 'Listening', start: '17:00', end: '19:00', kind: 'study', completed: false },
  { id: 'transcribing', title: 'Transcribing', start: '19:00', end: '19:50', kind: 'study', completed: false },
  { id: 'dinner', title: 'Dinner', start: '20:00', end: '20:35', kind: 'meal', completed: false },
  { id: 'podcast', title: 'YouTube podcast', start: '20:50', end: '21:50', kind: 'study', completed: false },
  { id: 'sleep', title: 'Sleep 💤', start: '22:00', end: '05:00', kind: 'sleep', completed: false },
]

const speakingPrompts = [
  'Describe a person who has helped you learn something important.',
  'Describe a book or story that you enjoyed.',
  'Describe a place where you like to study.',
  'Describe a goal you hope to achieve in the future.',
  'Describe a skill you would like to improve.',
]

const coachTips = [
  { pattern: /\bi am agree\b/i, correction: 'Say “I agree,” not “I am agree.”' },
  { pattern: /\bhe go\b/i, correction: 'In the present simple, say “he goes.”' },
  { pattern: /\bshe go\b/i, correction: 'In the present simple, say “she goes.”' },
  { pattern: /\bi very like\b/i, correction: 'Say “I really like” or “I like ... very much.”' },
  { pattern: /\bpeople is\b/i, correction: '“People” is plural, so say “people are.”' },
  { pattern: /\bmany information\b/i, correction: '“Information” is uncountable: say “a lot of information.”' },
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
    console.error('Could not read the saved daily plans. Showing the default routine instead.', error)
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
    activities: routineTemplate.map((activity) => ({ ...activity, completed: false })),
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
  const lower = answer.toLowerCase()
  const uniqueRatio = words.length ? new Set(words.map((word) => word.toLowerCase())).size / words.length : 0
  const linkingWords = ['because', 'however', 'although', 'for example', 'also', 'firstly', 'finally', 'as a result']
  const usedLinks = linkingWords.filter((word) => lower.includes(word))
  const corrections = coachTips.filter((tip) => tip.pattern.test(answer)).map((tip) => tip.correction)
  const strengths: string[] = []
  const improvements: string[] = []

  if (words.length >= 50) strengths.push(`Good speaking length: ${words.length} words gives you room to develop your answer.`)
  else improvements.push(`Your answer is ${words.length} words. Aim for 50–90 words: give a reason and a specific example.`)
  if (usedLinks.length >= 2) strengths.push(`Nice linking: you used ${usedLinks.slice(0, 3).join(' and ')}.`)
  else improvements.push('Connect your ideas with phrases such as “because,” “for example,” and “as a result.”')
  if (uniqueRatio > 0.62 && words.length > 10) strengths.push('You used a good range of vocabulary without too much repetition.')
  else if (words.length > 10) improvements.push('Try replacing repeated words with a more precise synonym.')
  if (/\b(example|for instance|one time|once|when i)\b/i.test(answer)) strengths.push('Your personal example makes the answer more convincing.')
  else improvements.push('Add one real example or short story to make your answer memorable.')
  if (corrections.length) improvements.push(...corrections)

  return {
    score: Math.min(9, Math.max(4, Math.round(5 + (words.length >= 50 ? 1 : 0) + (usedLinks.length >= 2 ? 1 : 0) + (uniqueRatio > 0.62 ? 1 : 0)))),
    words: words.length,
    strengths,
    improvements: improvements.slice(0, 4),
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
    strengths: feedback.strengths.slice(0, 4),
    improvements: feedback.improvements.slice(0, 4),
    sampleRewrite: feedback.sampleRewrite,
    followUp: feedback.followUp,
    source: 'gemini',
  }
}

function App() {
  const [view, setView] = useState<View>('Today')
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
  const [speechError, setSpeechError] = useState('')
  const [timerSeconds, setTimerSeconds] = useState(60)
  const [timerRunning, setTimerRunning] = useState(false)
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null)

  const todayKey = localDateKey(now)
  const tomorrowDate = shiftDate(now, 1)
  const tomorrowKey = localDateKey(tomorrowDate)
  const selectedKey = view === 'Plan tomorrow' ? tomorrowKey : todayKey
  const plan = plans[selectedKey] ?? createPlan(selectedKey === todayKey)
  const todayPlan = plans[todayKey] ?? createPlan(true)
  const tomorrowPlan = plans[tomorrowKey] ?? createPlan(false)
  const todayLabel = useMemo(() => formatDay(now), [now])
  const sortedActivities = useMemo(
    () => [...plan.activities].sort((a, b) => a.start.localeCompare(b.start)),
    [plan.activities],
  )

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(plans))
  }, [plans])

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
    try {
      recognition.start()
    } catch {
      setIsListening(false)
      setSpeechError('Could not start the microphone. Allow microphone access or type your answer.')
    }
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
        body: JSON.stringify({ prompt: speakingPrompt, answer }),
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

  const timerText = `${String(Math.floor(timerSeconds / 60)).padStart(2, '0')}:${String(timerSeconds % 60).padStart(2, '0')}`

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setView('Today')} aria-label="Fluent home">
          <span className="brand-mark">F</span><span>Fluent</span>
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
          <div className="profile"><div className="avatar">A</div><div className="profile-text"><strong>English learner</strong><span>Daily practice</span></div></div>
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
              <ActivityList
                activities={[...(plans[todayKey]?.activities ?? createPlan(true).activities)].sort((a, b) => a.start.localeCompare(b.start))}
                editable={false}
                onToggle={toggleActivity}
              />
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
                <div><p className="section-kicker">IELTS SPEAKING · PART 2</p><h3>{speakingPrompt}</h3><span>Speak for 1–2 minutes. Give a clear answer, a reason, and a real example.</span></div>
                <button className="outline-button" onClick={nextPrompt}><ChevronRight size={16} /> New topic</button>
              </div>
              <div className="answer-toolbar">
                <label htmlFor="speaking-answer">Your answer</label>
                <div className="answer-actions">
                  <button className={isListening ? 'record-button recording' : 'record-button'} onClick={isListening ? () => recognitionRef.current?.stop() : startSpeechRecognition}>
                    <Mic size={16} /> {isListening ? 'Stop recording' : 'Speak answer'}
                  </button>
                </div>
              </div>
              <textarea id="speaking-answer" maxLength={6000} value={answer} onChange={(event) => setAnswer(event.target.value)} placeholder="Type your answer here, or tap Speak answer and say it in English..." />
              {speechError && <p className="inline-error">{speechError}</p>}
              <div className="review-row">
                <span>{answer.trim().split(/\s+/).filter(Boolean).length} words</span>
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
                  <div className="feedback-score"><span>{coachFeedback.source === 'gemini' ? 'AI practice estimate' : 'Offline estimate'}</span><strong>{coachFeedback.score}<small>/9</small></strong><em>{coachFeedback.words} words reviewed</em></div>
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
