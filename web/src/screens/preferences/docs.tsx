import { Switch } from '../../parts/tick.tsx'
import { useWordCount, WORD_COUNT } from '../docs/word-count.ts'
import { PreferencesColumn, PreferencesHead, Setting, type Saving, type Written } from './head.tsx'

export function DocsPreferences({ saving, written, off }: { saving?: Saving | undefined; written?: Written | undefined; off?: string | undefined }) {
  const [on, set] = useWordCount()
  return (
    <div className="prefs">
      <PreferencesHead on="docs" saving={saving} written={written} />
      <PreferencesColumn label="Preferences, Docs" place="preferences-docs">
        <Setting name={WORD_COUNT}>
          <Switch label={WORD_COUNT} isSelected={on} onChange={set} off={off}>{on ? 'On' : 'Off'}</Switch>
        </Setting>
      </PreferencesColumn>
    </div>
  )
}
