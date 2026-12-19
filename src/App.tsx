import { useEffect } from 'react'
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom'
import { UiProvider, useUi } from './components/ui'
import { BottomNav } from './components/BottomNav'
import Dashboard from './pages/Dashboard'
import CountStart from './pages/CountStart'
import CountSession from './pages/CountSession'
import { Compare, History, SessionDetail } from './pages/History'
import { ProductForm, Products, Sectors } from './pages/Products'
import ImportPage from './pages/Import'
import FixNames from './pages/FixNames'
import { Backup, Consolidated, More, SearchPage, Settings } from './pages/More'

function Shell() {
  const { pathname } = useLocation()
  const hideNav = pathname.startsWith('/contagem/') || pathname === '/importar'
  const { clearOldToasts } = useUi()
  useEffect(() => { window.scrollTo(0, 0); clearOldToasts() }, [pathname, clearOldToasts])
  return (
    <>
      <Routes>
        <Route path="/" element={<Dashboard />} />
        <Route path="/contar" element={<CountStart />} />
        <Route path="/contagem/:id" element={<CountSession />} />
        <Route path="/historico" element={<History />} />
        <Route path="/historico/:id" element={<SessionDetail />} />
        <Route path="/comparar" element={<Compare />} />
        <Route path="/produtos" element={<Products />} />
        <Route path="/produtos/:id" element={<ProductForm />} />
        <Route path="/setores" element={<Sectors />} />
        <Route path="/importar" element={<ImportPage />} />
        <Route path="/corrigir-nomes" element={<FixNames />} />
        <Route path="/mais" element={<More />} />
        <Route path="/buscar" element={<SearchPage />} />
        <Route path="/consolidado" element={<Consolidated />} />
        <Route path="/backup" element={<Backup />} />
        <Route path="/config" element={<Settings />} />
        <Route path="*" element={<Dashboard />} />
      </Routes>
      {!hideNav && <BottomNav />}
    </>
  )
}

export default function App() {
  useEffect(() => { navigator.storage?.persist?.().catch(() => {}) }, [])
  return (
    <UiProvider>
      <HashRouter>
        <Shell />
      </HashRouter>
    </UiProvider>
  )
}
