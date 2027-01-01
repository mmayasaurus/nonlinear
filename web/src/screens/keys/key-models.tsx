import { useMemo, useState } from 'react'
import { GridList, GridListItem } from 'react-aria-components/GridList'
import { Virtualizer } from 'react-aria-components/Virtualizer'
import { When } from '../../parts/ago.tsx'
import { Button, IconButton } from '../../parts/button.tsx'
import { Dialog } from '../../parts/dialog.tsx'
import { Field } from '../../parts/field.tsx'
import { ListLayout } from '../../parts/list-layout.ts'
import { Words } from '../../parts/long-words.tsx'
import { hasWords } from '../../parts/plain.ts'
import { Refused } from '../../parts/refused.tsx'
import { Chip } from '../../parts/tick.tsx'
import type { Company } from '../../wire/Company.ts'
import type { KeyModel } from '../../wire/KeyModel.ts'
import type { KeyModels } from '../../wire/KeyModels.ts'
import type { KeyRow } from '../../wire/KeyRow.ts'
import { modelPage, PriceHeading, PriceNote, useModelMenu } from './model-price.tsx'
import { formatModelPrice, formatReads, isFreePrice } from './money.ts'
import './keys.css'

export interface KeyModelsDialogProps {
  row: KeyRow
  company: Company | undefined
  data: KeyModels | undefined
  isLoading?: boolean
  isRefreshing?: boolean
  isPicking?: boolean
  pickRefused?: string | undefined
  /** Exact model IDs (`KeyModel.name`) starred for this key. */
  starred: readonly string[]
  onToggleStar: (modelName: string) => void
  onRefresh?: (() => void) | undefined
  onPick: (modelName: string) => void
  /** Label on each model's action button (default: "Start chat"). */
  pickVerb?: string
  off?: string | undefined
  onClose: () => void
}

/** Searchable, virtualized model list for one API key (stays fast at 400+ models) plus direct model ID entry. */
export function KeyModelsDialog({
  row,
  company,
  data,
  isLoading = false,
  isRefreshing = false,
  isPicking = false,
  pickRefused,
  starred,
  onToggleStar,
  onRefresh,
  onPick,
  pickVerb = 'Start chat',
  off,
  onClose,
}: KeyModelsDialogProps) {
  const menu = useModelMenu()
  const [typed, setTyped] = useState('')
  const [onlyStarred, setOnlyStarred] = useState(false)
  const [onlyFree, setOnlyFree] = useState(false)
  const [onlyPictures, setOnlyPictures] = useState(false)
  const [onlyTools, setOnlyTools] = useState(false)

  const starredSet = useMemo(() => new Set(starred), [starred])
  const service = row.settings.service
  const allModels = useMemo(() => {
    const models = data?.models ?? []
    return service ? models.map((model) => ({ ...model, price: service.price })) : models
  }, [data?.models, service])
  const listsModels = company?.lists_models ?? allModels.length > 0
  const showStarred = onlyStarred || starred.length > 0
  const hasFree = useMemo(() => allModels.some((one) => isFreePrice(one.price, one.fees)), [allModels])
  const hasPictures = useMemo(() => allModels.some((one) => one.pictures === true), [allModels])
  const hasTools = useMemo(() => allModels.some((one) => one.tools === true), [allModels])

  const showFree = onlyFree || hasFree
  const showPictures = onlyPictures || hasPictures
  const showTools = onlyTools || hasTools
  const filtered = useMemo(() => {
    const query = typed.trim()
    const matching = allModels.filter((model) => {
      if (onlyStarred && !starredSet.has(model.name)) return false
      if (onlyFree && !isFreePrice(model.price, model.fees)) return false
      if (onlyPictures && model.pictures !== true) return false
      if (onlyTools && model.tools !== true) return false
      if (query === '') return true
      const searchable = [
        model.name,
        model.title ?? '',
        model.pictures === true ? 'pictures vision images' : '',
        model.tools === true ? 'tools' : '',
        isFreePrice(model.price, model.fees) ? 'free' : '',
      ].join(' ')
      return hasWords(searchable, query)
    })
    return [...matching].sort((a, b) => Number(starredSet.has(b.name)) - Number(starredSet.has(a.name)))
  }, [allModels, onlyStarred, onlyFree, onlyPictures, onlyTools, starredSet, typed])

  const [marked, mark] = useState<string | null>(null)
  const trimmed = typed.trim()
  const exactListed = trimmed === '' ? undefined : filtered.find((one) => one.name === trimmed)
  // A typed ID can't bypass a filter. In particular, a missing price never means free.
  const filtering = onlyStarred || onlyFree || onlyPictures || onlyTools
  const showDirectPick = trimmed !== '' && !exactListed && !filtering
  const highlighted = filtered.find((one) => one.name === marked) ?? exactListed ?? (showDirectPick ? undefined : filtered[0])
  const markRow = (target: EventTarget) => {
    const name = target instanceof Element && target.closest<HTMLElement>('[data-model]')?.dataset['model']
    if (name) mark(name)
  }
  const canRefresh = listsModels && onRefresh !== undefined

  const updatedText =
    data?.as_of != null ? (
      <>
        {allModels.length} {allModels.length === 1 ? 'model' : 'models'} · updated <When at={data.as_of} form="date" />
      </>
    ) : isLoading || isRefreshing ? (
      'Fetching model list…'
    ) : listsModels ? (
      'Model list not loaded yet.'
    ) : (
      'This service doesn’t list models. Type any model ID below.'
    )

  return (
    <Dialog
      isOpen
      width={760}
      title={`Models · ${row.settings.name}`}
      sub={company?.name ?? row.settings.company}
      close="Close models"
      onClose={onClose}
    >
      <div className="models-dialog" {...menu.events}>
        {menu.menu}
        <div className="models-top">
          <span className="models-updated">{updatedText}</span>
          {(allModels.length > 0 || showDirectPick) && <PriceHeading />}
          {canRefresh && (
            <Button size="snug" icon="undo" isPending={isRefreshing} off={off} onPress={onRefresh}>
              Refresh
            </Button>
          )}
        </div>

        <Refused what="Couldn’t refresh models.">{data?.problem}</Refused>
        <Refused what="Couldn’t select the model.">{pickRefused}</Refused>

        <div className="models-search">
          <Field
            label="Search models or type a model ID"
            hideLabel
            look="medium"
            icon="search"
            placeholder={listsModels ? 'Search models or type any model ID…' : 'Type a model ID (for example, model-a)…'}
            value={typed}
            onChange={(now) => { mark(null); setTyped(now) }}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && (exactListed || showDirectPick) && !isPicking && off === undefined) {
                event.preventDefault()
                onPick(trimmed)
              }
            }}
            autoFocus
            autoComplete="off"
            spellCheck="false"
          />
        </div>

        {listsModels && (showStarred || showFree || showPictures || showTools) && (
          <div className="models-chips">
            {showStarred && <Chip isOn={onlyStarred} onChange={setOnlyStarred}>Starred</Chip>}
            {showFree && <Chip isOn={onlyFree} onChange={setOnlyFree}>Free</Chip>}
            {showPictures && <Chip isOn={onlyPictures} onChange={setOnlyPictures}>Pictures</Chip>}
            {showTools && <Chip isOn={onlyTools} onChange={setOnlyTools}>Tools</Chip>}
          </div>
        )}

        {showDirectPick && (
          <div className="models-typed" onFocusCapture={() => { mark(null) }}>
            <span>
              Use exact model ID <strong><Words>{trimmed}</Words></strong>
            </span>
            <Button
              look="primary"
              size="snug"
              isPending={isPicking}
              off={off}
              onPress={() => { onPick(trimmed) }}
            >
              {pickVerb}
            </Button>
          </div>
        )}

        {allModels.length > 0 ? (
          filtered.length === 0 ? (
            <div className="models-list-wrap">
              <p className="models-empty" role="status">
                {!showDirectPick
                  ? 'No listed model matches these filters.'
                  : <>No listed model matches “<Words>{trimmed}</Words>”. You can still use the exact model ID above.</>}
              </p>
            </div>
          ) : (
            <div
              className="models-list-wrap"
              onFocusCapture={(event) => { markRow(event.target) }}
            >
              <Virtualizer layout={ListLayout} layoutOptions={{ estimatedRowSize: 68 }} shouldObserveItemSize>
                <GridList
                  aria-label={`Models for ${row.settings.name}`}
                  className="models-list"
                  items={filtered}
                  dependencies={[starredSet, isPicking, off, pickVerb, row.settings.company]}
                  selectionMode="single"
                  disallowEmptySelection
                  selectedKeys={highlighted ? [highlighted.name] : []}
                  onSelectionChange={(keys) => {
                    const [key] = keys === 'all' ? [] : keys
                    if (typeof key === 'string') mark(key)
                  }}
                >
                  {(model) => (
                    <ModelGridRow
                      model={model}
                      page={modelPage(row.settings.company, model.name)}
                      isStarred={starredSet.has(model.name)}
                      isPicking={isPicking}
                      pickVerb={pickVerb}
                      off={off}
                      onToggleStar={() => { onToggleStar(model.name) }}
                      onPick={() => { onPick(model.name) }}
                    />
                  )}
                </GridList>
              </Virtualizer>
            </div>
          )
        ) : (
          !isLoading &&
          !isRefreshing &&
          !showDirectPick && (
            <div className="models-list-wrap">
              <p className="models-empty">
                {listsModels
                  ? 'No saved model list yet. Press Refresh or enter a model ID above.'
                  : 'Type the exact model ID above and press Enter to use it.'}
              </p>
            </div>
          )
        )}

        {showDirectPick && !highlighted && <PriceNote words={formatModelPrice(row.settings.service?.price ?? null).main} />}
        {highlighted && (
          <PriceNote
            words={formatModelPrice(highlighted.price, highlighted.is_from, highlighted.variable_price, highlighted.fees).main}
            company={row.settings.company}
            listed={highlighted.name}
          />
        )}
      </div>
    </Dialog>
  )
}

function ModelGridRow({
  model,
  page,
  isStarred,
  isPicking,
  pickVerb,
  off,
  onToggleStar,
  onPick,
}: {
  model: KeyModel
  page: string | undefined
  isStarred: boolean
  isPicking: boolean
  pickVerb: string
  off: string | undefined
  onToggleStar: () => void
  onPick: () => void
}) {
  const displayName = model.title?.trim() || model.name
  const showId = displayName !== model.name
  const price = formatModelPrice(model.price, model.is_from, model.variable_price, model.fees)
  const caps = [
    formatReads(model.reads),
    model.tools === true ? 'Uses tools' : null,
    model.pictures === true ? 'Sees pictures' : null,
  ].filter((one): one is string => one !== null)

  return (
    <GridListItem
      id={model.name}
      className="model-row"
      data-model={model.name}
      data-model-page={page}
      textValue={`${displayName} ${model.name} ${price.main}`}
    >
      <span className="model-star" data-starred={isStarred || undefined}>
        <IconButton
          icon="star"
          size={30}
          iconSize={16}
          label={isStarred ? `Remove star from ${displayName}` : `Star ${displayName}`}
          aria-pressed={isStarred}
          onPress={onToggleStar}
        />
      </span>
      <div className="model-body">
        <div className="model-head">
          <strong><Words>{displayName}</Words></strong>
          {showId && <span className="model-id"><Words>{model.name}</Words></span>}
          {caps.length > 0 && <span className="model-caps">· {caps.join(' · ')}</span>}
        </div>
        <div className="model-price" data-free={price.isFree || undefined} data-unknown={price.isUnknown || undefined}>
          {price.exact ?? price.main}
        </div>
      </div>
      <Button size="snug" isPending={isPicking} off={off} onPress={onPick}>
        {pickVerb}
      </Button>
    </GridListItem>
  )
}
