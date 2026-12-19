import { NavLink } from 'react-router-dom'
import { ClipboardCheck, History, Home, MoreHorizontal, Package } from 'lucide-react'
import { cx } from './ui'

const items = [
  { to: '/', label: 'Início', icon: Home, end: true },
  { to: '/contar', label: 'Contar', icon: ClipboardCheck },
  { to: '/historico', label: 'Histórico', icon: History },
  { to: '/produtos', label: 'Produtos', icon: Package },
  { to: '/mais', label: 'Mais', icon: MoreHorizontal },
]
export function BottomNav() {
  return (
    <nav className="fixed bottom-0 inset-x-0 z-30 bg-white/95 backdrop-blur border-t border-slate-200 safe-b" aria-label="Navegação principal">
      <ul className="flex max-w-xl mx-auto">
        {items.map(({ to, label, icon: Icon, end }) => (
          <li key={to} className="flex-1">
            <NavLink to={to} end={end} className={({ isActive }) => cx('flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold transition', isActive ? 'text-brand-600' : 'text-slate-500')}>
              {({ isActive }) => (
                <>
                  <span className={cx('h-8 w-14 grid place-items-center rounded-full transition', isActive && 'bg-brand-50')}><Icon size={22} strokeWidth={isActive ? 2.4 : 2} /></span>
                  {label}
                </>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
    </nav>
  )
}
