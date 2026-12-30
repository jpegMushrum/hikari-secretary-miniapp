import React from 'react'
import ReactDOM from 'react-dom/client'
import { unstable_HistoryRouter as HistoryRouter, Navigate, Route, Routes, Link } from 'react-router-dom'
import { createCardHistory } from './shared/cardNavigation'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import Layout from './app/Layout'
import { ErrorBoundary } from './app/ErrorBoundary'
import {
  modules,
  memberModules,
  MemberEventDetail,
  EventDetail,
  PublicationsPage,
  PublicationDetail,
  FeedbackDetail,
  AIJobDetail,
} from './app/modules'
import { ApiError } from './shared/api'
import './styles.css'
import { initializeTelegram, openSeasonFromLaunch } from './app/telegram'
import { WebSession } from './app/WebSession'
import { isWeb } from './shared/webSession'
import { initializeFontPreset } from './modules/settings/fontPreset'
import { initializeTheme } from './modules/settings/theme'

initializeFontPreset()
initializeTheme()
const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30000,
      refetchOnWindowFocus: false,
      retry: (count, error) => !(error instanceof ApiError && error.status < 500) && count < 1,
    },
    mutations: { retry: false },
  },
})
const root = ReactDOM.createRoot(document.getElementById('root')!)
const MascotScreen = React.lazy(() => import('./modules/mascot/MascotScreen'))
const Session = isWeb() ? WebSession : React.Fragment
function start() {
  if (!isWeb()) openSeasonFromLaunch()
  const history = createCardHistory()
  root.render(
    <React.StrictMode>
      <ErrorBoundary>
        <QueryClientProvider client={client}>
          <HistoryRouter history={history}>
            <Session>
              <Routes>
                <Route element={<Layout standalone />}>
                  <Route path="/admin/mascot/screen" element={<React.Suspense><MascotScreen /></React.Suspense>} />
                </Route>
                <Route element={<Layout />}>
                  <Route path="/admin" element={<Navigate to="/admin/events" replace />} />
                  <Route path="/settings" element={<Navigate to="/profile" replace />} />
                  <Route index element={null} />
                  {[...modules, ...memberModules].map((m) => (
                    <Route key={m.path} path={m.path} element={<m.component />} />
                  ))}
                  <Route path="/events/:id" element={<MemberEventDetail />} />
                  <Route
                    path="/admin/events/new"
                    element={<Navigate to="/admin/events/drafts?status=draft" replace />}
                  />
                  <Route path="/admin/events/drafts" element={<PublicationsPage />} />
                  <Route path="/admin/publications/:id" element={<PublicationDetail />} />
                  <Route path="/admin/events/:id" element={<EventDetail />} />
                  <Route path="/admin/ai/history/:id" element={<AIJobDetail />} />
                  <Route path="/admin/feedback/:id" element={<FeedbackDetail />} />
                  <Route
                    path="*"
                    element={
                      <div className="empty-state">
                        <h1>Страница не найдена</h1>
                        <Link className="text-link" to="/">
                          К мероприятиям
                        </Link>
                      </div>
                    }
                  />
                </Route>
              </Routes>
            </Session>
          </HistoryRouter>
        </QueryClientProvider>
      </ErrorBoundary>
    </React.StrictMode>,
  )
}
if (isWeb()) start()
else void initializeTelegram().then(start, (error) =>
  root.render(
    <main className="page-content">
      <h1>Не удалось войти</h1>
      <p>{String(error.message)}</p>
      <button className="button primary" onClick={() => window.location.reload()}>
        Повторить
      </button>
    </main>,
  ),
)
