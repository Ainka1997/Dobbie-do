import { useStore } from './store';
import { useReminders, useShortcuts, useTheme } from './hooks';
import Sidebar from './components/Sidebar';
import Header from './components/Header';
import TaskListView from './components/TaskListView';
import BoardView from './components/BoardView';
import CalendarView from './components/CalendarView';
import StatsView from './components/StatsView';
import TaskDetail from './components/TaskDetail';
import QuickAdd from './components/QuickAdd';
import Toasts from './components/Toasts';
import ShortcutsHelp from './components/ShortcutsHelp';
import FocusTimer from './components/FocusTimer';
import MobileNav from './components/MobileNav';

export default function App() {
  useTheme();
  useShortcuts();
  useReminders();
  const view = useStore((s) => s.view);
  const layout = useStore((s) => s.layout);

  const content =
    view === 'stats' ? <StatsView /> :
    layout === 'board' ? <BoardView /> :
    layout === 'calendar' ? <CalendarView /> :
    <TaskListView />;

  return (
    <div className="flex h-dvh overflow-hidden bg-bg text-fg">
      <a href="#main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[70] focus:rounded-lg focus:bg-surface focus:px-4 focus:py-2">
        Skip to tasks
      </a>
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <Header />
        <main id="main" className="flex-1 overflow-y-auto pb-24 md:pb-8">
          {content}
        </main>
      </div>
      <TaskDetail />
      <MobileNav />
      <QuickAdd />
      <ShortcutsHelp />
      <FocusTimer />
      <Toasts />
    </div>
  );
}
