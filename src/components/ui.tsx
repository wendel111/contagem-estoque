import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ')

export function Card({ className, children, onClick, ...rest }: { className?: string; children: ReactNode; onClick?: () => void } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div {...rest} onClick={onClick} className={cx('rounded-2xl bg-white shadow-[0_1px_2px_rgba(15,23,42,.06),0_4px_14px_rgba(15,23,42,.04)] border border-slate-100', onClick && 'active:scale-[.99] transition cursor-pointer', className)}>
      {children}
    </div>
  )
}

type BtnProps = React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: 'primary' | 'soft' | 'ghost' | 'danger' | 'outline'; size?: 'md' | 'lg' | 'sm'; full?: boolean }
export function Button({ variant = 'primary', size = 'md', full, className, ...p }: BtnProps) {
  const v = {
    primary: 'bg-brand-600 text-white active:bg-brand-700 disabled:bg-slate-300',
    soft: 'bg-brand-50 text-brand-700 active:bg-brand-100 disabled:opacity-50',
    ghost: 'text-slate-600 active:bg-slate-100 disabled:opacity-50',
    outline: 'border border-slate-300 text-slate-700 bg-white active:bg-slate-50 disabled:opacity-50',
    danger: 'bg-red-600 text-white active:bg-red-700 disabled:bg-slate-300',
  }[variant]
  const s = { sm: 'h-11 px-3.5 text-sm rounded-xl', md: 'h-11 px-4 rounded-xl text-[15px]', lg: 'h-14 px-5 rounded-2xl text-lg' }[size]
  return <button type="button" {...p} className={cx('inline-flex items-center justify-center gap-2 font-semibold transition select-none', v, s, full && 'w-full', className)} />
}

export function Chip({ children, tone = 'gray', className }: { children: ReactNode; tone?: 'gray' | 'blue' | 'green' | 'amber' | 'red'; className?: string }) {
  const t = { gray: 'bg-slate-100 text-slate-600', blue: 'bg-brand-50 text-brand-700', green: 'bg-emerald-50 text-emerald-700', amber: 'bg-amber-50 text-amber-700', red: 'bg-red-50 text-red-700' }[tone]
  return <span className={cx('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', t, className)}>{children}</span>
}

export function Progress({ value, tone = 'blue' }: { value: number; tone?: 'blue' | 'green' }) {
  return (
    <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden" role="progressbar" aria-valuenow={Math.round(value)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cx('h-full rounded-full transition-all duration-300', tone === 'green' ? 'bg-emerald-500' : 'bg-brand-600')} style={{ width: `${Math.min(100, Math.max(0, value))}%` }} />
    </div>
  )
}

export function Page({ title, back, right, children, sub, wide }: { title: string; back?: () => void; right?: ReactNode; children: ReactNode; sub?: ReactNode; wide?: boolean }) {
  return (
    <div className="min-h-full pb-28">
      <header className="sticky top-0 z-20 bg-white/90 backdrop-blur border-b border-slate-100 safe-t">
        <div className="flex items-center gap-2 px-3 h-14">
          {back && (
            <button aria-label="Voltar" onClick={back} className="h-11 w-11 grid place-items-center rounded-full active:bg-slate-100 text-slate-700">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><path d="M15 18l-6-6 6-6" /></svg>
            </button>
          )}
          <h1 className="text-lg font-bold flex-1 truncate pl-1">{title}</h1>
          {right}
        </div>
        {sub}
      </header>
      <main className={cx('px-4 pt-4 space-y-4 anim-in mx-auto', wide ? 'max-w-3xl' : 'max-w-xl')}>{children}</main>
    </div>
  )
}

export function Sheet({ open, onClose, title, children, footer }: { open: boolean; onClose: () => void; title: string; children: ReactNode; footer?: ReactNode }) {
  useEffect(() => {
    if (!open) return
    const h = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', h)
    return () => window.removeEventListener('keydown', h)
  }, [open, onClose])
  if (!open) return null
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-slate-900/40 anim-fade" onClick={onClose} />
      <div className="relative w-full max-w-xl max-h-[92%] flex flex-col bg-white rounded-t-3xl anim-sheet safe-b">
        <div className="flex items-center px-5 pt-4 pb-2">
          <h2 className="text-lg font-bold flex-1">{title}</h2>
          <button aria-label="Fechar" onClick={onClose} className="h-11 w-11 grid place-items-center rounded-full active:bg-slate-100"><X size={20} /></button>
        </div>
        <div className="px-5 pb-4 overflow-y-auto space-y-4">{children}</div>
        {footer && <div className="px-5 pb-4 pt-2 border-t border-slate-100 space-y-2">{footer}</div>}
      </div>
    </div>
  )
}

export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="block text-sm font-semibold text-slate-700 mb-1.5">{label}</span>
      {children}
      {error ? <span className="block text-sm text-red-600 mt-1">{error}</span> : hint ? <span className="block text-xs text-slate-500 mt-1">{hint}</span> : null}
    </label>
  )
}
export const inputCls = 'w-full h-12 rounded-xl border border-slate-300 bg-white px-3.5 text-base outline-none focus:border-brand-500 focus:ring-4 focus:ring-brand-100'

/* ---------- toast & confirm ---------- */
interface Ctx {
  toast: (msg: string, tone?: 'ok' | 'err') => void
  clearOldToasts: () => void
  confirm: (o: { title: string; message?: string; confirmLabel?: string; danger?: boolean }) => Promise<boolean>
}
const UiCtx = createContext<Ctx>(null as any)
export const useUi = () => useContext(UiCtx)

export function UiProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<{ id: number; msg: string; tone: string; at: number }[]>([])
  const [dlg, setDlg] = useState<null | { title: string; message?: string; confirmLabel?: string; danger?: boolean; resolve: (v: boolean) => void }>(null)
  const n = useRef(0)
  const toast = useCallback((msg: string, tone: 'ok' | 'err' = 'ok') => {
    const id = ++n.current
    setToasts((t) => [{ id, msg, tone, at: Date.now() }]) // um aviso por vez: o novo substitui o anterior
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), tone === 'err' ? 5000 : 1900)
  }, [])
  // Ao trocar de tela, some qualquer aviso com mais de 1,2 s (evita aviso 'preso' cobrindo a lista)
  const clearOldToasts = useCallback(() => setToasts((t) => t.filter((x) => Date.now() - x.at < 1200)), [])
  const confirm = useCallback((o: any) => new Promise<boolean>((resolve) => setDlg({ ...o, resolve })), [])
  const close = (v: boolean) => { dlg?.resolve(v); setDlg(null) }
  return (
    <UiCtx.Provider value={{ toast, confirm, clearOldToasts }}>
      {children}
      {/* Avisos no TOPO: nunca cobrem a lista, o botão + nem a barra de baixo. Toque para dispensar. */}
      <div className="fixed left-0 right-0 top-0 z-[60] flex flex-col items-center gap-2 px-4 pt-[calc(env(safe-area-inset-top)+8px)] pointer-events-none" aria-live="polite" role="status">
        {toasts.map((t) => (
          <button key={t.id} onClick={() => setToasts((x) => x.filter((y) => y.id !== t.id))} className={cx('anim-in text-left', t.tone === 'err' ? 'pointer-events-auto' : 'pointer-events-none', ' max-w-sm rounded-xl px-4 py-3 text-[15px] font-medium shadow-lg text-white', t.tone === 'err' ? 'bg-red-700' : 'bg-slate-800')}>{t.msg}</button>
        ))}
      </div>
      {dlg && (
        <div className="fixed inset-0 z-[70] grid place-items-center p-6" role="alertdialog" aria-modal="true">
          <div className="absolute inset-0 bg-slate-900/50 anim-fade" onClick={() => close(false)} />
          <div className="relative bg-white rounded-2xl p-5 w-full max-w-sm anim-in">
            <h3 className="text-lg font-bold">{dlg.title}</h3>
            {dlg.message && <p className="text-slate-600 mt-2 text-[15px] whitespace-pre-line">{dlg.message}</p>}
            <div className="flex gap-3 mt-5">
              <Button variant="outline" full onClick={() => close(false)}>Cancelar</Button>
              <Button variant={dlg.danger ? 'danger' : 'primary'} full onClick={() => close(true)}>{dlg.confirmLabel ?? 'Confirmar'}</Button>
            </div>
          </div>
        </div>
      )}
    </UiCtx.Provider>
  )
}

export function Empty({ icon, title, text, action }: { icon: ReactNode; title: string; text?: string; action?: ReactNode }) {
  return (
    <div className="text-center py-10 px-6">
      <div className="mx-auto h-16 w-16 rounded-2xl bg-brand-50 text-brand-600 grid place-items-center mb-4">{icon}</div>
      <p className="font-bold text-lg">{title}</p>
      {text && <p className="text-slate-500 mt-1 text-[15px]">{text}</p>}
      {action && <div className="mt-5 flex justify-center">{action}</div>}
    </div>
  )
}
