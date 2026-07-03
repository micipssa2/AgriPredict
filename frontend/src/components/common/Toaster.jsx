import { useToast } from '../../store/toast'
import { CheckCircle, XCircle, AlertTriangle, Info, X } from 'lucide-react'

const ICONS = {
  success: <CheckCircle className="w-5 h-5 text-olive-600" />,
  error: <XCircle className="w-5 h-5 text-terra-600" />,
  warning: <AlertTriangle className="w-5 h-5 text-terra-500" />,
  info: <Info className="w-5 h-5 text-olive-500" />,
}

export default function Toaster() {
  const toasts = useToast((s) => s.toasts)
  return (
    <div className="fixed top-4 right-4 z-[9999] flex flex-col gap-2 max-w-sm">
      {toasts.map((t) => (
        <div key={t.id}
             className="card flex items-start gap-3 p-3 fade-in shadow-card">
          {ICONS[t.kind] || ICONS.info}
          <span className="text-sm text-ink-800 flex-1">{t.message}</span>
        </div>
      ))}
    </div>
  )
}
