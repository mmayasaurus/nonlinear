import { Icon } from '../../icons/icon.tsx'
import { Button } from '../../parts/button.tsx'
import { Answer } from '../../parts/choices.tsx'
import type { ChatRow } from '../../wire/ChatRow.ts'
import type { ModelView } from '../../wire/ModelView.ts'
import type { MoreOfModels } from './not-in-wire.ts'
import { inPicker, modelOf, placeIcon, placeName, whereItRuns, type ChatAccount } from './words.ts'
import './chats.css'

interface FirstChatProps {
  models: readonly ModelView[]
  accounts: readonly ChatAccount[]
  more?: MoreOfModels | undefined
  last?: Pick<ChatRow, 'place' | 'model'> | undefined
  onStart: (model: ModelView) => void
  onEvery: () => void
  isPending?: boolean
  off?: string | undefined
}

/** So many models are offered at once. */
const FEW = 3

/** Nothing is open yet: one press starts a chat. The model that was used last stands first, and
    then the first one of each company and of this Mac. */
export function FirstChat({ models, accounts, more = {}, last, onStart, onEvery, isPending = false, off }: FirstChatProps) {
  const firsts = inPicker(models, accounts, more, '').groups.flatMap((group) => group.models.slice(0, 1))
  const used = last && modelOf(last, models)
  // Two accounts of one company have the same models.
  const where = ({ id, place }: ModelView) => ('account' in place ? place.account.program : placeName(place, accounts, more[id]?.runs))
  const some = [...(used ? [used] : []), ...firsts].filter((one, i, all) => all.findIndex((other) => where(other) === where(one)) === i).slice(0, FEW)
  return (
    <div className="first-chat">
      <div>
        <h2>Start a chat</h2>
        <p>With any model you have.</p>
        {some.map((model) => {
          const runs = more[model.id]?.runs
          const { runs: at, costs } = whereItRuns(model.place, runs)
          return (
            <Answer
              key={model.id}
              icon={<Icon {...placeIcon(model.place, runs)} size={22} />}
              note={`${at ?? `${placeName(model.place, accounts)}.`} ${costs}`}
              off={off}
              isPending={isPending}
              onPress={() => { onStart(model) }}
            >
              {model.name}
            </Answer>
          )
        })}
        <Button look="text" off={off} onPress={onEvery}>
          Every model…
        </Button>
      </div>
    </div>
  )
}
