import { lazy, type ComponentType } from 'react'
import { CalendarDays, Users, UserRound, MessageSquare, ShieldCheck, Sparkles, Timer, type LucideIcon } from 'lucide-react'

type NavigationModule = {
  id: string
  path: string
  roots?: string[]
  label: string
  icon: LucideIcon
  component: ComponentType
  updateVersion?: string
  superadminOnly?: boolean
}

// Navigation metadata belongs to modules; layout does not know their count.
export const modules: NavigationModule[] = [
  {
    id: 'events',
    path: '/admin/events',
    roots: ['/admin/events', '/admin/publications'],
    label: 'Мероприятия',
    icon: CalendarDays,
    component: lazy(() => import('../modules/events/EventsPage')),
  },
  {
    id: 'people',
    path: '/admin/people',
    label: 'Участники',
    icon: Users,
    component: lazy(() => import('../modules/people/PeoplePage')),
  },
  {
    id: 'administrators',
    path: '/admin/administrators',
    label: 'Администраторы',
    icon: ShieldCheck,
    superadminOnly: true,
    component: lazy(() => import('../modules/administrators/AdministratorsPage')),
  },
  {
    id: 'ai',
    path: '/admin/ai',
    label: 'ИИ',
    icon: Sparkles,
    component: lazy(() => import('../modules/ai/AIPage')),
  },
  {
    id: 'feedback',
    path: '/admin/feedback',
    label: 'Отзывы',
    icon: MessageSquare,
    component: lazy(() => import('../modules/feedback/FeedbackPage')),
  },
  {
    id: 'santa', path: '/admin/santa', label: 'Тайный Санта', icon: Timer,
    component: lazy(() => import('../modules/santa/AdminSanta')),
  },
  { id: 'mascot', path: '/admin/mascot', label: 'Выборы маскота', icon: Timer, component: lazy(() => import('../modules/mascot/AdminMascot')) },
]
export const memberModules: NavigationModule[] = [
  { id: 'events', path: '/events', roots: ['/events'], label: 'Мероприятия', icon: CalendarDays, updateVersion: '0.6.0', component: lazy(() => import('../modules/member/events/EventsPage')) },
  { id: 'profile', path: '/profile', roots: ['/profile'], label: 'Мой профиль', icon: UserRound, updateVersion: '0.6.0', component: lazy(() => import('../modules/member/ProfilePage')) },
  { id: 'feedback', path: '/feedback', roots: ['/feedback'], label: 'Отзывы', icon: MessageSquare, component: lazy(() => import('../modules/member/FeedbackPage')) },
  { id: 'santa', path: '/santa', label: 'Тайный Санта', icon: Timer, updateVersion: '0.4.10', component: lazy(() => import('../modules/santa/MemberSanta')) },
  { id: 'mascot', path: '/mascot', label: 'Выборы маскота', icon: Timer, updateVersion: '0.4.9', component: lazy(() => import('../modules/mascot/MemberMascot')) },
]
export const MemberEventDetail = lazy(() => import('../modules/member/events/EventDetail'))
export const AIJobDetail = lazy(() => import('../modules/ai/AIJobDetail'))
export const EventDetail = lazy(() => import('../modules/events/EventDetail'))
export const PublicationsPage = lazy(() => import('../modules/publications/PublicationsPage'))
export const PublicationDetail = lazy(() => import('../modules/publications/PublicationDetail'))
export const FeedbackDetail = lazy(() => import('../modules/feedback/FeedbackDetail'))
