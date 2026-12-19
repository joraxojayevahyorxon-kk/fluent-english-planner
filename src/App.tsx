import { useEffect, useRef, useState } from 'react'
import {
  BarChart3,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  CircleHelp,
  Clock3,
  Flame,
  LayoutDashboard,
  MessageCircle,
  Mic,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Settings,
  Sparkles,
  Target,
  Trophy,
  Volume2,
  X,
} from 'lucide-react'
import './App.css'

type Task = {
  id: number
  title: string
  category: 'Speaking' | 'Vocabulary' | 'Listening' | 'Grammar'
  duration: number
  time: string
  completed: boolean
}

type View = 'Today' | 'Planner' | 'Practice' | 'Progress'

const initialTasks: Task[] = [
  { id: 1, title: 'Describe a memorable journey', category: 'Speaking', duration: 25, time: '09:00', completed: true },
  { id: 2, title: 'IELTS vocabulary: Travel', category: 'Vocabulary', duration: 20, time: '10:30', completed: false },
  { id: 3, title: 'Podcast listening drill', category: 'Listening', duration: 30, time: '12:00', completed: false },
  { id: 4, title: 'Practice conditional sentences', category: 'Grammar', duration: 20, time: '15:00', completed: false },
]

const categoryIcons = {
  Speaking: Mic,
  Vocabulary: Volume2,
  Listening: MessageCircle,
  Grammar: Target,
}

const todayLabel = new Intl.DateTimeFormat('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
}).format(new Date())

function App() {
  const [view, setView] = useState<View>('Today')
  const [tasks, setTasks] = useState<Task[]>(() => {
    const saved = localStorage.getItem('focus-english-tasks')
    return saved ? JSON.parse(saved) : initialTasks
  })
  const [secondsLeft, setSecondsLeft] = useState(25 * 60)
  const [isRunning, setIsRunning] = useState(false)
  const [selectedTaskId, setSelectedTaskId] = useState(1)
  const [showAddTask, setShowAddTask] = useState(false)
  const [showCoach, setShowCoach] = useState(false)
  const [coachInput, setCoachInput] = useState('')
  const [coachMessages, setCoachMessages] = useState([
    { role: 'coach', text: 'Welcome back. Your speaking goal is the priority today. Which part feels hardest?' },
  ])
  const nextTaskId = useRef(initialTasks.length + 1)

  useEffect(() => {
    localStorage.setItem('focus-english-tasks', JSON.stringify(tasks))
  }, [tasks])

  useEffect(() => {
    if (!isRunning) return
    const timer = window.setInterval(() => {
      setSecondsLeft((value) => {
        if (value <= 1) {
          setIsRunning(false)
          return 25 * 60
        }
        return value - 1
      })
    }, 1000)
    return () => window.clearInterval(timer)
  }, [isRunning])

  const completedCount = tasks.filter((task) => task.completed).length
  const progress = Math.round((completedCount / tasks.length) * 100)
  const selectedTask = tasks.find((task) => task.id === selectedTaskId) ?? tasks[0]

  function toggleTask(id: number) {
    setTasks((current) =>
      current.map((task) => (task.id === id ? { ...task, completed: !task.completed } : task)),
    )
  }

  function addTask(title: string, category: Task['category'], duration: number) {
    const id = nextTaskId.current++
    setTasks((current) => [
      ...current,
      {
        id,
        title,
        category,
        duration,
        time: '16:30',
        completed: false,
      },
    ])
    setShowAddTask(false)
  }

  function resetTimer() {
    setIsRunning(false)
    setSecondsLeft(selectedTask?.duration ? selectedTask.duration * 60 : 25 * 60)
  }

  function selectTask(task: Task) {
    setSelectedTaskId(task.id)
    setSecondsLeft(task.duration * 60)
    setIsRunning(false)
  }

  function sendCoachMessage() {
    const text = coachInput.trim()
    if (!text) return
    setCoachMessages((messages) => [...messages, { role: 'student', text }])
    setCoachInput('')
    window.setTimeout(() => {
      setCoachMessages((messages) => [
        ...messages,
        {
          role: 'coach',
          text: 'Try this: answer in three parts—your main point, one example, and a short conclusion. Record 60 seconds, then repeat while improving only one phrase.',
        },
      ])
    }, 350)
  }

  const timerMinutes = Math.floor(secondsLeft / 60)
  const timerSeconds = secondsLeft % 60

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setView('Today')} aria-label="Go to today">
          <span className="brand-mark"><span>F</span></span>
          <span>Fluent</span>
        </button>

        <nav className="main-nav" aria-label="Main navigation">
          {([
            ['Today', LayoutDashboard],
            ['Planner', CalendarDays],
            ['Practice', Mic],
            ['Progress', BarChart3],
          ] as const).map(([label, Icon]) => (
            <button
              key={label}
              className={view === label ? 'nav-item active' : 'nav-item'}
              onClick={() => setView(label)}
            >
              <Icon size={20} strokeWidth={1.8} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <button className="nav-item" onClick={() => setShowCoach(true)}>
            <CircleHelp size={20} strokeWidth={1.8} />
            <span>Help</span>
          </button>
          <button className="profile">
            <div className="avatar">AK</div>
            <div className="profile-text">
              <strong>Alex Kim</strong>
              <span>Intermediate</span>
            </div>
            <Settings size={18} />
          </button>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <p className="eyebrow">{todayLabel}</p>
            <h1>{view === 'Today' ? 'Good morning, Alex' : view}</h1>
          </div>
          <div className="header-actions">
            <div className="streak"><Flame size={18} fill="currentColor" /><strong>7</strong><span>day streak</span></div>
            <button className="icon-button" aria-label="Previous day"><ChevronLeft size={19} /></button>
            <button className="icon-button" aria-label="Next day"><ChevronRight size={19} /></button>
          </div>
        </header>

        {view === 'Today' && (
          <div className="dashboard-grid">
            <section className="today-column">
              <div className="section-heading">
                <div>
                  <p className="section-kicker">DAILY PLAN</p>
                  <h2>Today’s focus</h2>
                </div>
                <button className="add-button" onClick={() => setShowAddTask(true)}>
                  <Plus size={18} /> <span>Add task</span>
                </button>
              </div>

              <div className="task-list">
                {tasks.map((task) => {
                  const Icon = categoryIcons[task.category]
                  return (
                    <article
                      key={task.id}
                      className={task.completed ? 'task-card completed' : 'task-card'}
                      onClick={() => selectTask(task)}
                    >
                      <button
                        className="task-check"
                        aria-label={task.completed ? `Mark ${task.title} incomplete` : `Complete ${task.title}`}
                        onClick={(event) => {
                          event.stopPropagation()
                          toggleTask(task.id)
                        }}
                      >
                        {task.completed && <span>✓</span>}
                      </button>
                      <div className={`task-icon ${task.category.toLowerCase()}`}>
                        <Icon size={19} />
                      </div>
                      <div className="task-details">
                        <h3>{task.title}</h3>
                        <p>{task.category} · <Clock3 size={13} /> {task.duration} min</p>
                      </div>
                      <time>{task.time}</time>
                    </article>
                  )
                })}
              </div>
            </section>

            <aside className="focus-column">
              <section className="focus-card">
                <div className="focus-heading">
                  <div>
                    <p className="section-kicker">FOCUS SESSION</p>
                    <h2>{selectedTask?.title ?? 'Choose a task'}</h2>
                  </div>
                  <button className="icon-button" aria-label="Reset timer" onClick={resetTimer}>
                    <RotateCcw size={18} />
                  </button>
                </div>

                <div className="timer-wrap">
                  <div className="timer-ring" style={{ '--progress': `${secondsLeft / ((selectedTask?.duration ?? 25) * 60) * 360}deg` } as React.CSSProperties}>
                    <div className="timer-inner">
                      <strong>{String(timerMinutes).padStart(2, '0')}:{String(timerSeconds).padStart(2, '0')}</strong>
                      <span>{isRunning ? 'Stay focused' : 'Ready'}</span>
                    </div>
                  </div>
                </div>

                <button className="start-button" onClick={() => setIsRunning((value) => !value)}>
                  {isRunning ? <Pause size={19} fill="currentColor" /> : <Play size={19} fill="currentColor" />}
                  {isRunning ? 'Pause session' : 'Start session'}
                </button>
              </section>

              <section className="progress-card">
                <div className="progress-copy">
                  <p className="section-kicker">WEEKLY GOAL</p>
                  <h2>{progress}% complete</h2>
                  <p>{completedCount} of {tasks.length} tasks finished</p>
                </div>
                <div className="mini-ring" style={{ '--progress': `${progress * 3.6}deg` } as React.CSSProperties}>
                  <Trophy size={20} />
                </div>
              </section>

              <button className="coach-card" onClick={() => setShowCoach(true)}>
                <div className="coach-icon"><Sparkles size={20} /></div>
                <div>
                  <p>AI English Coach</p>
                  <span>Get feedback on your answer</span>
                </div>
                <ChevronRight size={18} />
              </button>
            </aside>
          </div>
        )}

        {view !== 'Today' && (
          <section className="placeholder-view">
            <div className="placeholder-icon">
              {view === 'Planner' && <CalendarDays size={28} />}
              {view === 'Practice' && <Mic size={28} />}
              {view === 'Progress' && <BarChart3 size={28} />}
            </div>
            <h2>{view === 'Planner' ? 'Plan your English week' : view === 'Practice' ? 'Exam speaking practice' : 'Your learning progress'}</h2>
            <p>
              {view === 'Planner'
                ? 'Schedule speaking, listening, vocabulary and grammar sessions.'
                : view === 'Practice'
                  ? 'Start a timed speaking drill and receive structured coaching.'
                  : 'Track consistency, focus time and completed exam tasks.'}
            </p>
            <button className="start-button" onClick={() => setView('Today')}>
              Return to today
            </button>
          </section>
        )}
      </main>

      {showAddTask && (
        <TaskModal onClose={() => setShowAddTask(false)} onAdd={addTask} />
      )}

      {showCoach && (
        <CoachPanel
          messages={coachMessages}
          input={coachInput}
          onInput={setCoachInput}
          onSend={sendCoachMessage}
          onClose={() => setShowCoach(false)}
        />
      )}

      <nav className="mobile-nav" aria-label="Mobile navigation">
        {([
          ['Today', LayoutDashboard],
          ['Planner', CalendarDays],
          ['Practice', Mic],
          ['Progress', BarChart3],
        ] as const).map(([label, Icon]) => (
          <button
            key={label}
            className={view === label ? 'mobile-nav-item active' : 'mobile-nav-item'}
            onClick={() => setView(label)}
          >
            <Icon size={20} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  )
}

function TaskModal({
  onClose,
  onAdd,
}: {
  onClose: () => void
  onAdd: (title: string, category: Task['category'], duration: number) => void
}) {
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<Task['category']>('Speaking')
  const [duration, setDuration] = useState(25)

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <form className="task-modal" onSubmit={(event) => {
        event.preventDefault()
        if (title.trim()) onAdd(title.trim(), category, duration)
      }} onMouseDown={(event) => event.stopPropagation()}>
        <div className="modal-heading">
          <div>
            <p className="section-kicker">NEW TASK</p>
            <h2>Add to today</h2>
          </div>
          <button type="button" className="icon-button" onClick={onClose}><X size={19} /></button>
        </div>
        <label>
          Task
          <input autoFocus value={title} onChange={(event) => setTitle(event.target.value)} placeholder="e.g. Practice a 2-minute answer" />
        </label>
        <label>
          Skill
          <select value={category} onChange={(event) => setCategory(event.target.value as Task['category'])}>
            <option>Speaking</option>
            <option>Vocabulary</option>
            <option>Listening</option>
            <option>Grammar</option>
          </select>
        </label>
        <label>
          Duration
          <select value={duration} onChange={(event) => setDuration(Number(event.target.value))}>
            <option value={15}>15 minutes</option>
            <option value={25}>25 minutes</option>
            <option value={30}>30 minutes</option>
            <option value={45}>45 minutes</option>
          </select>
        </label>
        <button className="start-button" type="submit" disabled={!title.trim()}>
          <Plus size={18} /> Add task
        </button>
      </form>
    </div>
  )
}

function CoachPanel({
  messages,
  input,
  onInput,
  onSend,
  onClose,
}: {
  messages: { role: string; text: string }[]
  input: string
  onInput: (value: string) => void
  onSend: () => void
  onClose: () => void
}) {
  return (
    <div className="coach-backdrop" onMouseDown={onClose}>
      <aside className="coach-panel" onMouseDown={(event) => event.stopPropagation()}>
        <div className="coach-panel-heading">
          <div className="coach-title">
            <div className="coach-icon"><Sparkles size={19} /></div>
            <div><strong>English Coach</strong><span><i /> Online</span></div>
          </div>
          <button className="icon-button" onClick={onClose}><X size={19} /></button>
        </div>
        <div className="coach-messages">
          {messages.map((message, index) => (
            <div key={index} className={`coach-message ${message.role}`}>
              {message.text}
            </div>
          ))}
        </div>
        <div className="coach-input">
          <input
            value={input}
            onChange={(event) => onInput(event.target.value)}
            onKeyDown={(event) => event.key === 'Enter' && onSend()}
            placeholder="Ask for speaking feedback..."
          />
          <button aria-label="Send message" onClick={onSend}><ChevronRight size={20} /></button>
        </div>
      </aside>
    </div>
  )
}

export default App
