import React, { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { Button, Input, Modal, SegmentedControl, StateDot, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { SERVICES, SERVICE_PRESETS, serviceBaseURL, tierOf } from '../src/services.ts'
import { FeatureSettings } from './features.jsx'
import { Icon } from './icons.jsx'
import { labels } from './labels.js'
import styles from './setup.css'

const packageName = 'dsh-tool-somark'
const entryId = 'tool-somark'
/** How long the page waits for the plugin to answer a sign-in request before saying it did not. */
const ANSWER_TIMEOUT_MS = 20_000

/** Where each site's users manage their API keys. */
const KEY_PAGES = { 'somark-cn': 'https://somark.cn/workbench/apikey', 'somark-global': 'https://somark.ai/workbench/apikey' }

function validAddress(service, baseURL) {
  try {
    return serviceBaseURL(service || undefined, baseURL)
  } catch {
    return undefined
  }
}

/** A site's sign-in as the plugin last reported it in `signInStatus`; undefined for a site never reported. */
function signInOf(config, site) {
  const status = config.signInStatus?.[site]
  return status?.state ? status : undefined
}

/** A link that opens in the browser. */
function ExternalLink({ href, children }) {
  return <a className="somark-link" href={href} target="_blank" rel="noopener noreferrer">{children}<Icon name="open" size={13} /></a>
}

/** A message with its icon; `error` ones are announced. */
function Notice({ tone, children }) {
  return (
    <div className="somark-notice" data-tone={tone} role={tone === 'error' ? 'alert' : undefined}>
      <Icon name={tone === 'error' ? 'alert' : 'info'} size={16} />
      <span>{children}</span>
    </div>
  )
}

/** One state: its icon, what it is, and what can be done about it. */
function StateRow({ icon, name, hint, children }) {
  return (
    <div className="somark-row">
      {icon}
      <div className="somark-text">
        <span className="somark-name">{name}</span>
        {hint && <span className="somark-hint">{hint}</span>}
      </div>
      {children && <div className="somark-actions">{children}</div>}
    </div>
  )
}

/** The field through which the page asks the plugin for each sign-in action. */
const REQUEST_FIELDS = { signIn: 'loginAttempt', signOut: 'logoutAttempt' }

function ServiceSettings({ form, settings, onDismiss, onSaved }) {
  const copy = document.documentElement.lang.toLowerCase().startsWith('zh') ? labels.zh : labels.en
  const subscribe = useCallback(listener => form.subscribe(listener), [form])
  const read = useCallback(() => form.getSnapshot(), [form])
  const snapshot = useSyncExternalStore(subscribe, read)
  const subscribeSettings = useCallback(listener => settings.subscribe(listener), [settings])
  const readSettings = useCallback(() => settings.getSnapshot(), [settings])
  const view = useSyncExternalStore(subscribeSettings, readSettings).view
  const [draft, setDraft] = useState()
  const [status, setStatus] = useState('')
  const [keyDraft, setKeyDraft] = useState('')
  const [replacingKey, setReplacingKey] = useState(false)
  const [method, setMethod] = useState()
  // A sign-in action sent to the plugin and not answered yet; `seen` is the report it waits to replace.
  const [request, setRequest] = useState()
  // The first-run dialog stays open while a sign-in started in it is under way.
  const [engaged, setEngaged] = useState(false)
  // The service being put in use: DSH takes a moment to store it, and the page shows it meanwhile.
  const [applying, setApplying] = useState()
  const applyCount = useRef(0)
  const serviceId = useId()
  const urlId = useId()
  const keyId = useId()
  const methodId = useId()
  const current = snapshot.value ?? {}
  const activation = onDismiss !== undefined

  const currentService = current.service || (current.baseURL
    ? Object.keys(SERVICE_PRESETS).find(service => SERVICE_PRESETS[service] === current.baseURL) ?? 'private'
    : '')
  const currentAddress = validAddress(currentService, current.baseURL)
  const inEffect = applying ?? currentService
  const service = draft?.service ?? inEffect
  // The address of a private deployment stays in the config while a public service, whose address is
  // fixed, is in use: going back to it then needs no typing.
  const isPreset = Object.values(SERVICE_PRESETS).includes(current.baseURL)
  const storedURL = current.baseURL && (currentService === 'private' || !isPreset) ? current.baseURL : ''
  const privateURL = draft?.privateURL ?? storedURL
  const baseURL = service === 'private' ? privateURL : SERVICE_PRESETS[service] ?? ''
  const address = validAddress(service, baseURL)
  const free = address === SERVICE_PRESETS['oxr-free']
  const official = service === 'somark-cn' || service === 'somark-global'
  const site = service === 'somark-global' ? 'global' : 'cn'
  const storedKey = view?.namespaces.find(row => row.ns === entryId)?.secrets?.some(secret =>
    secret.path.length === 1 && secret.path[0] === 'apiKey' && secret.set)
  const keyAddress = storedKey ? current.apiKeyBaseURL || currentAddress : undefined
  const keyConfigured = keyAddress !== undefined && keyAddress === address
  // The address decides, as in the plugin: an official address entered as a private deployment is official.
  const tier = service === 'private' ? (address ? tierOf(address) : 'private') : free ? 'oxr' : 'official'
  const saving = status === 'saving'
  const editable = snapshot.status === 'ready' && snapshot.writable && !saving

  // Of a sign-in and an API key of this site, the one configured later is used, as the plugin decides.
  const signIn = official ? signInOf(current, site) : undefined
  const signedIn = signIn?.state === 'signed-in' || (signIn?.state === 'failed' && signIn.signedInAt > 0)
  const loginInUse = signedIn && (!keyConfigured || (signIn.signedInAt ?? 0) >= (current.apiKeySavedAt ?? 0))
  const inUse = loginInUse ? 'login' : keyConfigured ? 'key' : undefined
  const shownMethod = method ?? inUse ?? 'login'
  const reported = signIn?.updated ?? 0
  const waitingForPlugin = request !== undefined && !request.timedOut

  // Save stores a key or an address the user typed, and Cancel drops it; they show for nothing else.
  // Signing in and choosing a service take effect by themselves. In the first-run dialog, which has to
  // be closed by something, the free service has a button to start it.
  const keyShown = service === 'private' || (official && shownMethod === 'key')
  const nextKey = keyShown && !free ? keyDraft.trim() : ''
  const typedURL = privateURL.trim()
  const savedURL = inEffect === 'private' ? validAddress('private', storedURL) ?? storedURL.trim() : ''
  const urlChanged = service === 'private' && (address ?? typedURL) !== savedURL
  const entered = nextKey !== '' || (urlChanged && typedURL !== '')
  const startsFree = activation && service === 'oxr-free'
  const canSave = editable && applying === undefined && (entered || startsFree) && (service !== 'private' || typedURL !== '')
  const canCancel = entered || urlChanged || (keyShown && replacingKey)

  // Any new report of the plugin answers the request the page sent.
  useEffect(() => {
    setRequest(previous => previous !== undefined && previous.seen !== reported ? undefined : previous)
  }, [reported])
  useEffect(() => {
    if (request === undefined || request.timedOut) return undefined
    const timer = setTimeout(() => {
      setRequest(previous => previous === request ? { ...previous, timedOut: true } : previous)
    }, ANSWER_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [request])
  useEffect(() => {
    if (engaged && signIn?.state === 'signed-in') {
      setEngaged(false)
      onSaved?.()
    }
  }, [engaged, signIn?.state])

  if (activation && (current.service || current.baseURL) && !engaged) return null

  function resetDraft() {
    setDraft(undefined)
    setKeyDraft('')
    setReplacingKey(false)
  }

  function startDraft(next) {
    return {
      revision: snapshot.revision,
      base: { service: current.service, baseURL: current.baseURL },
      ...draft,
      ...next,
    }
  }

  /**
   * The revision a write expects: the draft's, so that an edit made elsewhere meanwhile is not
   * overwritten; the latest one when only the plugin's sign-in reports changed the config since.
   */
  function expectedRevision() {
    if (draft === undefined) return snapshot.revision
    const latest = form.getSnapshot()
    const untouched = latest.value?.service === draft.base.service && latest.value?.baseURL === draft.base.baseURL
    return untouched ? latest.revision : draft.revision
  }

  /** Drop what was typed. The first-run dialog has no service in use to go back to, so it keeps the choice. */
  function cancel() {
    if (activation) setDraft(previous => previous && { ...previous, privateURL: '' })
    else setDraft(undefined)
    setKeyDraft('')
    setReplacingKey(false)
    setStatus('')
  }

  /** The writes that put a service in use; a private address in the config is kept, see `storedURL`. */
  function serviceOps(next, url) {
    const ops = [{ op: 'set', path: ['service'], value: next }]
    if (next === 'private') ops.push({ op: 'set', path: ['baseURL'], value: url })
    else if (!storedURL) ops.push({ op: 'set', path: ['baseURL'], value: SERVICE_PRESETS[next] })
    return ops
  }

  /** A key saved before its address was recorded belongs to the service in use: record it before that changes. */
  function keyAddressOps() {
    return keyAddress && !current.apiKeyBaseURL ? [{ op: 'set', path: ['apiKeyBaseURL'], value: keyAddress }] : []
  }

  /**
   * The sign-in and the key of the other services stay: each is used with its own service only, so
   * there is nothing to end or to confirm.
   */
  function selectService(next) {
    resetDraft()
    setMethod(undefined)
    setRequest(undefined)
    setStatus('')
    // The first-run dialog closes once a service is saved, so there a choice waits for its button; a
    // private deployment waits for its address.
    if (activation || (next === 'private' && !storedURL)) setDraft(startDraft({ service: next, privateURL }))
    else if (next !== inEffect) void applyService(next)
  }

  /**
   * Put a service in use as soon as it is chosen: its address is known, so there is nothing to fill in.
   * The user can choose again before DSH has stored it; the last choice counts.
   */
  async function applyService(next) {
    applyCount.current += 1
    const count = applyCount.current
    setApplying(next)
    const ops = [...serviceOps(next, storedURL), ...keyAddressOps()]
    let accepted = false
    try {
      // DSH refuses a write that crosses one of the plugin's own sign-in reports, and then reads the
      // config again: the choice still stands, so it is sent once more.
      for (let tries = 0; tries < 3 && !accepted && count === applyCount.current; tries += 1) {
        accepted = await form.mutate(ops)
      }
    } catch {
      // The connection to DSH failed: shown as a failed save below.
    }
    if (count !== applyCount.current) return
    setApplying(undefined)
    setStatus(accepted ? 'saved' : 'failed')
    // What the user has typed since then builds on the config as it is now.
    const { revision, value } = form.getSnapshot()
    setDraft(previous => previous && { ...previous, revision, base: { service: value?.service, baseURL: value?.baseURL } })
  }

  // The page cannot call the plugin: it asks by writing a fresh value into the action's field.
  async function ask(kind) {
    if (!editable || !official) return
    const ops = [
      { op: 'set', path: ['loginSite'], value: site },
      { op: 'set', path: [REQUEST_FIELDS[kind]], value: String(Date.now()) },
    ]
    // Signing in also saves the selected site: its sign-in is used only while that site is the service.
    if (kind === 'signIn') ops.unshift(...serviceOps(service, address))
    setStatus('')
    setRequest({ kind, seen: reported })
    try {
      // Asked right after choosing the site, this write follows the one that puts the site in use.
      const revision = kind === 'signIn' && applying === undefined ? expectedRevision() : undefined
      const success = await form.mutate(ops, revision)
      if (!success) throw new Error('Configuration write rejected')
      if (kind === 'signIn') {
        resetDraft()
        if (activation) setEngaged(true)
      }
    } catch {
      setDraft(previous => previous && { ...previous, revision: form.getSnapshot().revision })
      setRequest(undefined)
      setStatus('requestFailed')
    }
  }

  async function save(event) {
    event.preventDefault()
    if (!canSave) return
    if (address === undefined) {
      setStatus('invalidURL')
      return
    }
    setStatus('saving')
    try {
      const ops = serviceOps(service, address)
      if (nextKey) {
        ops.push({ op: 'set', path: ['apiKey'], value: nextKey })
        ops.push({ op: 'set', path: ['apiKeyBaseURL'], value: address })
        // Of a key and a sign-in, the one configured later is used.
        ops.push({ op: 'set', path: ['apiKeySavedAt'], value: Math.floor(Date.now() / 1000) })
      } else {
        ops.push(...keyAddressOps())
      }
      const success = await form.mutate(ops, expectedRevision())
      if (!success) throw new Error('Configuration write rejected')
      resetDraft()
      setMethod(undefined)
      setEngaged(false)
      setStatus('saved')
      onSaved?.()
    } catch {
      setDraft(previous => previous && { ...previous, revision: form.getSnapshot().revision })
      setStatus('failed')
    }
  }

  const inUseTag = <Tag tone="success">{copy.inUse}</Tag>

  // The one thing about the sign-in the user should read first, if any.
  let loginProblem
  if (request?.timedOut) loginProblem = copy.noAnswer
  else if (status === 'requestFailed') loginProblem = copy.requestFailed
  else if (!waitingForPlugin && signIn?.state === 'failed') loginProblem = copy.why[signIn.reason] ?? copy.why.other
  else if (!waitingForPlugin && signIn?.state === 'signed-out' && signIn.reason === 'ended') loginProblem = copy.why.ended
  // A refusal comes with the sign-in service's own words, such as 客户端不可用.
  const problemDetail = loginProblem && signIn?.state === 'failed' && signIn.reason === 'refused' ? signIn.detail : undefined

  const accountIcon = <Icon name="account" size={20} />
  const keyIcon = <Icon name="key" size={20} />
  const small = { type: 'button', variant: 'ghost', size: 'sm' }

  let loginState
  if (waitingForPlugin && request.kind === 'signIn') {
    loginState = <StateRow icon={<StateDot state="ongoing" />} name={copy.starting} />
  } else if (signIn?.state === 'pending') {
    loginState = (
      <>
        <StateRow icon={<StateDot state="ongoing" />} name={copy.waiting} hint={signIn.url && copy.openPageHint}>
          {signIn.url && <ExternalLink href={signIn.url}>{copy.openPage}</ExternalLink>}
        </StateRow>
        {signIn.code && (
          <div className="somark-row">
            <span className="somark-hint">{copy.code}</span>
            <strong className="somark-code">{signIn.code}</strong>
          </div>
        )}
      </>
    )
  } else if (signedIn) {
    loginState = (
      <StateRow
        icon={accountIcon}
        name={<>{copy.signedIn}{loginInUse && inUseTag}</>}
        hint={signIn.project && copy.project(signIn.project)}
      >
        <Button {...small} icon={<Icon name="swap" size={14} />} onClick={() => ask('signIn')} disabled={!editable || waitingForPlugin}>
          {copy.switchProject}
        </Button>
        <Button {...small} icon={<Icon name="signOut" size={14} />} onClick={() => ask('signOut')} disabled={!editable || waitingForPlugin}>
          {copy.signOut}
        </Button>
      </StateRow>
    )
  } else {
    loginState = (
      <StateRow icon={accountIcon} name={copy.signedOut} hint={copy.loginIntro}>
        <Button type="button" variant="primary" size="sm" icon={<Icon name="open" size={14} />} onClick={() => ask('signIn')} disabled={!editable || waitingForPlugin}>
          {copy.signIn}
        </Button>
      </StateRow>
    )
  }

  const loginPanel = (
    <>
      {loginProblem && <Notice tone="error">{loginProblem}{problemDetail && <><br />{problemDetail}</>}</Notice>}
      {loginState}
      {signedIn && !loginInUse && signIn.state !== 'pending' && <Notice>{copy.keyNewer}</Notice>}
    </>
  )

  const keyName = service === 'private' ? copy.optionalKey : copy.viaKey
  const keyPanel = (
    <>
      {keyConfigured && !replacingKey ? (
        <StateRow icon={keyIcon} name={<>{copy.keyConfigured}{official && inUse === 'key' && inUseTag}</>} hint={copy.keyStored}>
          <Button {...small} icon={<Icon name="edit" size={14} />} onClick={() => setReplacingKey(true)} disabled={!editable}>
            {copy.replaceKey}
          </Button>
        </StateRow>
      ) : (
        <div className="somark-field">
          <label htmlFor={keyId}>{keyName}</label>
          <Input
            id={keyId}
            type="password"
            value={keyDraft}
            onChange={(event) => {
              setKeyDraft(event.target.value)
              setDraft(startDraft({ service, privateURL }))
              setStatus('')
            }}
            placeholder={replacingKey || service === 'private' ? copy.newKey : copy.keyPlaceholder}
            autoComplete="off"
            autoFocus={replacingKey}
            spellCheck={false}
            disabled={!editable}
          />
          {official && (
            <div className="somark-head">
              <span className="somark-hint">{keyConfigured ? '' : copy.keyEnvironment}</span>
              <ExternalLink href={KEY_PAGES[service]}>{copy.getKey}</ExternalLink>
            </div>
          )}
        </div>
      )}
      {official && loginInUse && <Notice>{copy.loginNewer}</Notice>}
    </>
  )

  const editor = (
    <form onSubmit={save} className="somark-form">
      <fieldset className="somark-section" aria-labelledby={serviceId}>
        <div className="somark-head">
          <div>
            {/* The first-run dialog's own title says the same. */}
            <h4 id={serviceId} className={activation ? 'somark-only-spoken' : 'somark-title'}>{copy.field}</h4>
            <span className="somark-hint">{copy.fieldHint}</span>
          </div>
        </div>
        <div className="somark-services">
          {SERVICES.map((id, index) => (
            <label key={id} className="somark-service">
              <input
                type="radio" name={serviceId} value={id} checked={service === id} disabled={!editable}
                onChange={() => selectService(id)}
                data-modal-autofocus={(service ? service === id : index === 0) || undefined}
              />
              <Icon name={id} size={20} />
              <span className="somark-name">
                {copy[id]}
                {id === inEffect && id !== service && <Tag tone="neutral">{copy.current}</Tag>}
              </span>
              {service === id ? <Icon name="check" size={16} /> : <span />}
              <span className="somark-hint">{copy.about[id]}</span>
            </label>
          ))}
        </div>
        {service && service !== 'private' && <span className="somark-hint">{copy.address(baseURL)}</span>}
      </fieldset>

      {service === 'private' && (
        <div className="somark-panel">
          <div className="somark-field">
            <label htmlFor={urlId}>{copy.privateAddress}</label>
            <Input
              id={urlId}
              value={baseURL}
              disabled={!editable}
              placeholder="http://localhost:8080/api/v1"
              onChange={(event) => {
                setDraft(startDraft({ service, privateURL: event.target.value }))
                setStatus('')
              }}
              spellCheck={false}
            />
          </div>
          {keyPanel}
        </div>
      )}

      {service === 'oxr-free' && <Notice>{copy.free}</Notice>}

      {official && (
        <section className="somark-section" aria-labelledby={`${methodId}-heading`}>
          <div className="somark-head">
            <h4 id={`${methodId}-heading`} className="somark-title">{copy.connection}</h4>
            <SegmentedControl
              id={methodId}
              label={copy.connectionLabel}
              value={shownMethod}
              options={[
                { value: 'login', label: copy.viaLogin },
                { value: 'key', label: copy.viaKey },
              ]}
              onChange={(next) => {
                setMethod(next)
                setStatus('')
              }}
            />
          </div>
          <div id={`${methodId}-${shownMethod}-panel`} role="tabpanel" aria-labelledby={`${methodId}-${shownMethod}`} className="somark-panel">
            {shownMethod === 'login' ? loginPanel : keyPanel}
          </div>
        </section>
      )}

      {(snapshot.status === 'unavailable' || snapshot.status === 'ready' && !snapshot.writable) && <Notice>{copy.unavailable}</Notice>}
      {(status === 'failed' || status === 'invalidURL') && <Notice tone="error">{copy[status]}</Notice>}
      {(canCancel || startsFree || saving) && (
        <div className="somark-actions somark-actions-end">
          {!startsFree && <Button type="button" variant="ghost" onClick={cancel} disabled={saving}>{copy.cancel}</Button>}
          {(entered || startsFree || saving) && (
            <Button type="submit" variant="primary" disabled={!canSave}>
              {saving ? copy.saving : startsFree ? copy.start : copy.save}
            </Button>
          )}
        </div>
      )}
      <span role="status" className="somark-only-spoken">{status === 'saved' ? copy.saved : ''}</span>
    </form>
  )

  return activation
    ? <Modal open title={copy.title} closeLabel={copy.close} onClose={saving ? () => {} : onDismiss}><div className="somark-page">{editor}</div></Modal>
    : (
        <div className="somark-page">
          {editor}
          <FeatureSettings form={form} copy={copy} tier={tier} />
        </div>
      )
}

export const inject = ['slots', 'configForms']

export function apply(ctx) {
  const form = ctx.configForms.get(entryId)
  const settings = ctx.configForms.describe()
  const activationSlot = 'plugins.bundle.activation'
  const configurationSlot = 'plugins.bundle.config'
  ctx.effect(() => {
    const style = document.createElement('style')
    style.dataset.plugin = packageName
    style.textContent = styles
    document.head.append(style)
    return () => style.remove()
  })
  ctx.effect(() => ctx.slots.inject(activationSlot, () => ctx.slots.register(
    { name: activationSlot, id: packageName, key: packageName },
    ({ onDismiss, onOpenDetails }) => <ServiceSettings form={form} settings={settings} onDismiss={onDismiss} onSaved={onOpenDetails} />,
  )))
  ctx.effect(() => ctx.slots.inject(configurationSlot, () => ctx.slots.register(
    { name: configurationSlot, id: packageName, key: packageName },
    () => <ServiceSettings form={form} settings={settings} />,
  )))
}
