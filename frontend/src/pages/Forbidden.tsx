import { Link } from 'react-router-dom'
import { t, useT } from '../i18n'

export default function Forbidden({ resource = 'diesen Bereich' }: { resource?: string }) {
  useT()
  return (
    <div className="forbidden-wrap">
      <div className="forbidden-code" aria-hidden="true">
        403
      </div>
      <h2>{t('forbidden.title')}</h2>
      <p className="muted">{t('forbidden.body', { resource })}</p>
      <Link className="link-btn" to="/">
        {t('forbidden.home')}
      </Link>
    </div>
  )
}
