// Made by scripts/make-icons.py from its drawing, and shown from where that puts it.
import icon from '../../../../crates/app/icons/icon.svg'

/** The app's icon, as it stands on the Home Screen. */
export function AppIcon({ size = 76 }: { size?: number }) {
  return <img src={icon} width={size} height={size} alt="" className="app-icon" />
}
