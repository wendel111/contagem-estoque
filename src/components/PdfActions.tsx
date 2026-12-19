import { useEffect, useRef, useState } from 'react'
import { Download, Eye, Printer, Share2, Loader2 } from 'lucide-react'
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { Button, Sheet, useUi } from './ui'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

/** Visualizador dentro do app: funciona em qualquer celular (não depende do leitor de PDF do navegador). */
function PdfViewer({ blob, onClose, title }: { blob: Blob; onClose: () => void; title: string }) {
  const host = useRef<HTMLDivElement>(null)
  const [state, setState] = useState<'loading' | 'ok' | 'err'>('loading')
  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise
        const width = Math.min(host.current?.clientWidth ?? 360, 900)
        for (let i = 1; i <= doc.numPages; i++) {
          const page = await doc.getPage(i)
          const base = page.getViewport({ scale: 1 })
          const scale = (width / base.width) * Math.min(window.devicePixelRatio || 1, 2)
          const vp = page.getViewport({ scale })
          const canvas = document.createElement('canvas')
          canvas.width = vp.width; canvas.height = vp.height
          canvas.style.width = '100%'; canvas.className = 'bg-white shadow rounded mb-3'
          canvas.setAttribute('data-pdf-page', String(i))
          if (cancelled) return
          host.current?.appendChild(canvas)
          await page.render({ canvasContext: canvas.getContext('2d')!, viewport: vp, canvas }).promise
        }
        if (!cancelled) setState('ok')
      } catch (e) {
        console.error(e)
        if (!cancelled) setState('err')
      }
    })()
    return () => { cancelled = true }
  }, [blob])
  return (
    <Sheet open onClose={onClose} title={title}>
      {state === 'loading' && <div className="flex items-center gap-2 text-slate-500"><Loader2 className="animate-spin" size={18} /> Carregando…</div>}
      {state === 'err' && <p className="text-red-600">Não foi possível exibir o PDF. Use “Baixar”.</p>}
      <div ref={host} className="bg-slate-200 -mx-5 px-3 py-3" />
    </Sheet>
  )
}

export function PdfActions({ make, filename, title }: { make: () => Blob | Promise<Blob>; filename: string; title: string }) {
  const { toast } = useUi()
  const [busy, setBusy] = useState<string | null>(null)
  const [view, setView] = useState<Blob | null>(null)
  const run = async (what: string, fn: (b: Blob) => Promise<void> | void) => {
    setBusy(what)
    try { await fn(await make()) } catch (e: any) { console.error(e); if (e?.name !== 'AbortError') toast('Não foi possível concluir: ' + (e?.message ?? e), 'err') } finally { setBusy(null) }
  }
  const share = (b: Blob) => {
    const file = new File([b], filename, { type: 'application/pdf' })
    if (navigator.canShare?.({ files: [file] })) return navigator.share({ files: [file], title })
    downloadBlob(b, filename)
    toast('Este aparelho não compartilha arquivos direto. O PDF foi baixado: envie-o pelo WhatsApp.')
  }
  const print = (b: Blob) =>
    new Promise<void>((resolve) => {
      const url = URL.createObjectURL(b)
      const f = document.createElement('iframe')
      f.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
      f.src = url
      let done = false
      const fallback = setTimeout(() => {
        if (done) return
        done = true
        downloadBlob(b, filename)
        toast('Abra o PDF baixado e toque em Imprimir.')
        resolve()
      }, 2500)
      f.onload = () => {
        if (done) return
        try { f.contentWindow?.focus(); f.contentWindow?.print(); done = true; clearTimeout(fallback); resolve() } catch { /* usa fallback */ }
      }
      document.body.appendChild(f)
      setTimeout(() => { f.remove(); URL.revokeObjectURL(url) }, 120000)
    })
  const B = ({ id, icon, label, fn }: { id: string; icon: any; label: string; fn: (b: Blob) => any }) => (
    <Button variant="soft" size="md" disabled={!!busy} onClick={() => run(id, fn)} data-testid={`pdf-${id}`} className="flex-col !h-16 !gap-1 text-[13px] flex-1 min-w-[72px]">
      {busy === id ? <Loader2 size={20} className="animate-spin" /> : icon}
      {label}
    </Button>
  )
  return (
    <>
      <div className="flex gap-2">
        <B id="view" icon={<Eye size={20} />} label="Ver" fn={(b) => setView(b)} />
        <B id="download" icon={<Download size={20} />} label="Baixar" fn={(b) => downloadBlob(b, filename)} />
        <B id="share" icon={<Share2 size={20} />} label="WhatsApp" fn={share} />
        <B id="print" icon={<Printer size={20} />} label="Imprimir" fn={print} />
      </div>
      {view && <PdfViewer blob={view} title={title} onClose={() => setView(null)} />}
    </>
  )
}
