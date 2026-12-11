import { M2DATA } from '../spec/registry'
export function KitIcon({ name, className }: { name: string; className?: string }) {
  const svg = M2DATA.ICONS[name]; if (!svg) return null
  return <span className={'ico ' + (className || '')} aria-hidden dangerouslySetInnerHTML={{ __html: svg }} />
}
