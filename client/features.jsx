import React, { useCallback, useId, useRef, useState, useSyncExternalStore } from 'react'
import { Button, Switch, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { DEFAULT_FEATURE_CONFIG, OXR_FEATURES } from '../src/features.ts'
import { Icon } from './icons.jsx'

/** The groups and order of the SoMark website. */
const GROUPS = [
  ['layout', ['enable_text_cross_page', 'enable_table_cross_page', 'enable_title_level_recognition', 'keep_header_footer']],
  ['images', ['enable_image_understanding', 'enable_chart_to_table', 'enable_image_ocr', 'enable_inline_image', 'enable_table_image']],
  ['other', ['enable_page_rotate', 'enable_word_tracing']],
]
/** Features that can make a parse take much longer. */
const SLOW = new Set(['enable_title_level_recognition'])

/** Every switch with its value in one layer of the config; a missing or null one keeps `fallback`. */
function switchesOf(layer, fallback) {
  return Object.fromEntries(Object.entries(fallback).map(([key, value]) => [key, layer?.featureConfig?.[key] ?? value]))
}

/**
 * The feature switches. Each click is saved by itself; the plugin reads the new value on its next parse.
 * @param props.form - the plugin's config form.
 * @param props.copy - the page's texts.
 * @param props.tier - `oxr`, `private`, or `official`: the tier of the service selected on the page.
 */
export function FeatureSettings({ form, copy, tier }) {
  const text = copy.features
  const subscribe = useCallback(listener => form.subscribe(listener), [form])
  const snapshot = useSyncExternalStore(subscribe, useCallback(() => form.getSnapshot(), [form]))
  // Choices shown before DSH has stored them. DSH publishes the config after the last queued write,
  // so they stay until every write has settled; a refused one then falls back to the stored value.
  const [pending, setPending] = useState({})
  const [failed, setFailed] = useState(false)
  const writes = useRef(0)
  const headingId = useId()
  const canEdit = snapshot.status === 'ready' && snapshot.writable

  const defaults = switchesOf(snapshot.base, DEFAULT_FEATURE_CONFIG)
  const values = { ...switchesOf(snapshot.value, DEFAULT_FEATURE_CONFIG), ...pending }
  const changed = Object.keys(defaults).some(key => values[key] !== defaults[key])

  async function write(op, shown) {
    writes.current += 1
    setPending(previous => ({ ...previous, ...shown }))
    setFailed(false)
    let accepted = false
    try {
      accepted = await form.mutate([op])
    } catch {
      // The connection to DSH failed: shown as a failed save below.
    }
    writes.current -= 1
    if (!accepted) setFailed(true)
    if (writes.current === 0) setPending({})
  }

  return (
    <section className="somark-section" aria-labelledby={headingId}>
      <div className="somark-head">
        <div>
          <h4 id={headingId} className="somark-title">{text.title}</h4>
          <span className="somark-hint">{text.hint}</span>
        </div>
        {changed && (
          <Button
            type="button" variant="ghost" size="sm" icon={<Icon name="reset" size={14} />} disabled={!canEdit}
            onClick={() => write({ op: 'unset', path: ['featureConfig'] }, defaults)}
          >
            {text.reset}
          </Button>
        )}
      </div>
      {tier !== 'official' && (
        <div className="somark-notice"><Icon name="info" size={16} /><span>{tier === 'oxr' ? text.oxr : text.private}</span></div>
      )}
      {failed && <div role="alert" className="somark-notice" data-tone="error"><Icon name="alert" size={16} /><span>{copy.failed}</span></div>}
      <div className="somark-groups">
        {GROUPS.map(([group, keys]) => (
          <div key={group} role="group" aria-labelledby={`${headingId}-${group}`} className="somark-group" data-group={group}>
            <h5 id={`${headingId}-${group}`}>{text[group]}</h5>
            <div className="somark-panel">
              {keys.map((key) => {
                const [name, description] = text[key]
                const ignored = tier === 'oxr' && !OXR_FEATURES.has(key)
                const on = values[key] && !ignored
                return (
                  <label key={key} className="somark-feature" data-on={on || undefined} data-off-limits={ignored || !canEdit || undefined}>
                    <Icon name={key} size={20} />
                    <span className="somark-text">
                      <span className="somark-name">{name}{SLOW.has(key) && <Tag tone="warning">{text.slow}</Tag>}</span>
                      <span id={`${headingId}-${key}`} className="somark-hint">{description}</span>
                    </span>
                    <Switch
                      checked={on} disabled={ignored || !canEdit} label={name} describedBy={`${headingId}-${key}`}
                      onChange={next => write({ op: 'set', path: ['featureConfig', key], value: next }, { [key]: next })}
                    />
                  </label>
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
