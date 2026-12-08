/** Minimal top bar: the Xadrezverso wordmark and the theme toggle. */
import { IconButton } from '../ui/components/IconButton'
import { PieceGlyph } from '../ui/pieces/PieceGlyph'
import { usePreferences } from './preferences'
import { hrefFor } from './router'
import { withViewTransition } from './viewTransition'
import './TopBar.css'

export function TopBar() {
  const { preferences, toggleTheme } = usePreferences()
  const isNight = preferences.theme === 'night'
  return (
    <header className="topbar">
      <a className="topbar-brand" href={hrefFor('home')}>
        <span className="topbar-mark" aria-hidden="true">
          <PieceGlyph type="n" color="w" />
        </span>
        <span className="topbar-wordmark">Xadrezverso</span>
      </a>
      <div className="topbar-actions">
        <IconButton
          icon={isNight ? 'sun' : 'moon'}
          label={isNight ? 'Mudar para o tema Claro' : 'Mudar para o tema Noite'}
          variant="ghost"
          onClick={() => withViewTransition(toggleTheme)}
        />
      </div>
    </header>
  )
}
