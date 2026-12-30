import React, { useCallback, useEffect, useId, useRef, useState, useSyncExternalStore } from 'react'
import { Button, Input, Modal, SegmentedControl, StateDot, Tag } from '@deepseek-ai/dsh-client-ui-primitives'
import { SERVICES, SERVICE_PRESETS, serviceBaseURL, tierOf, workbenchURL } from '../src/services.ts'
import { FeatureSettings } from './features.jsx'
import { Icon } from './icons.jsx'
import { labels } from './labels.js'
import styles from './setup.css'

const packageName = 'dsh-tool-somark'
const entryId = 'tool-somark'
/** How long the page waits for the plugin to answer a sign-in request before saying it did not. */
const ANSWER_TIMEOUT_MS = 20_000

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

/** Whether the site has a saved sign-in. One being renewed, or whose renewal failed, still works. */
function hasLogin(status) {
  return status?.state === 'signed-in' || (status?.state !== 'signed-out' && status?.signedInAt > 0)
}

/** The sign-in site of a service; undefined for a service without accounts. */
function siteOf(service) {
  return service === 'somark-global' ? 'global' : service === 'somark-cn' ? 'cn' : undefined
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
  // The card the user opened. Opening one that still needs a sign-in, a key or an address only shows it;
  // the service in use stays the same until that is there.
  const [opened, setOpened] = useState()
  // An address or key being typed, with the config it was started on.
  const [draft, setDraft] = useState()
  const [status, setStatus] = useState('')
  const [keyDraft, setKeyDraft] = useState('')
  const [replacingKey, setReplacingKey] = useState(false)
  const [method, setMethod] = useState()
  // A sign-in action sent to the plugin and not answered yet; `seen` is the report it waits to replace.
  const [request, setRequest] = useState()
  // The first-run dialog stays open while a sign-in started in it is under way.
  const [engaged, setEngaged] = useState(false)
  // The service the user picked while the current one is configured, waiting for confirmation.
  const [switching, setSwitching] = useState()
  // The service being put in use, and once DSH has stored it, the config revision the page had then: DSH
  // takes a moment, and shows a write only after the last one queued, so the page shows the choice meanwhile.
  const [choice, setChoice] = useState()
  const applyCount = useRef(0)
  const serviceId = useId()
  const urlId = useId()
  const keyId = useId()
  const methodId = useId()
  const current = snapshot.value ?? {}
  const activation = onDismiss !== undefined

  // Without a choice the plugin uses the China site, so the page shows that one; the first-run dialog asks.
  const defaultService = activation || snapshot.value === undefined ? '' : 'somark-cn'
  const currentService = current.service || (current.baseURL
    ? Object.keys(SERVICE_PRESETS).find(service => SERVICE_PRESETS[service] === current.baseURL) ?? 'private'
    : defaultService)
  const currentAddress = validAddress(currentService, current.baseURL)
  const settled = choice?.storedAt !== undefined && (choice.storedAt !== snapshot.revision || choice.service === currentService)
  const applying = settled ? undefined : choice?.service
  const chosen = applying ?? currentService
  const service = opened ?? chosen
  // The address of a private deployment stays in the config while a public service, whose address is
  // fixed, is in use: going back to it then needs no typing.
  const isPreset = Object.values(SERVICE_PRESETS).includes(current.baseURL)
  const storedURL = current.baseURL && (currentService === 'private' || !isPreset) ? current.baseURL : ''
  const privateURL = draft?.privateURL ?? storedURL
  const baseURL = service === 'private' ? privateURL : SERVICE_PRESETS[service] ?? ''
  const address = validAddress(service, baseURL)
  const free = address === SERVICE_PRESETS['oxr-free']
  const site = siteOf(service)
  const official = site !== undefined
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
  const signedIn = hasLogin(signIn)
  const loginInUse = signedIn && (!keyConfigured || (signIn.signedInAt ?? 0) >= (current.apiKeySavedAt ?? 0))
  const environmentKey = official && !keyConfigured && current.environmentKey === true
  const inUse = loginInUse ? 'login' : keyConfigured || environmentKey ? 'key' : undefined
  const shownMethod = method ?? inUse ?? 'login'
  const reported = signIn?.updated ?? 0
  const waitingForPlugin = request !== undefined && !request.timedOut

  /** Whether a service can parse as it is: signed in or with a key, a private one with an address; the free one always. */
  function ready(id) {
    if (id === 'oxr-free') return true
    if (id === 'private') return validAddress('private', storedURL) !== undefined
    return hasLogin(signInOf(current, siteOf(id))) || keyAddress === SERVICE_PRESETS[id] || current.environmentKey === true
  }

  // Save stores a key or an address the user typed, and Cancel drops it; on the page they show for
  // nothing else. A sign-in takes effect by itself. In the first-run dialog, which has to be closed by
  // something, a service that needs nothing more has a button to start it.
  const keyShown = service === 'private' || (official && shownMethod === 'key')
  const nextKey = keyShown && !free ? keyDraft.trim() : ''
  const typedURL = privateURL.trim()
  const savedURL = chosen === 'private' ? validAddress('private', storedURL) ?? storedURL.trim() : ''
  const urlChanged = service === 'private' && (address ?? typedURL) !== savedURL
  const entered = nextKey !== '' || (urlChanged && typedURL !== '')
  const starts = activation && service !== '' && ready(service) && !entered
  const canSave = editable && applying === undefined && (entered || starts) && (service !== 'private' || typedURL !== '')
  const canCancel = entered || urlChanged || (keyShown && replacingKey)

  // What a switch of service has to end: the current service's sign-in and the saved key. A service still
  // being put in use has neither yet: they were ended before, or not there.
  const currentLogin = applying === undefined && siteOf(currentService) !== undefined && hasLogin(signInOf(current, siteOf(currentService)))
  const currentKey = storedKey && applying === undefined

  // Once the opened service is in use, the page follows the service in use again.
  useEffect(() => {
    if (applying === undefined && opened === currentService) setOpened(undefined)
  }, [applying, opened, currentService])
  useEffect(() => {
    if (!settled) return
    setChoice(undefined)
    // What the user has typed since the choice builds on the config as it is now.
    const { revision, value } = form.getSnapshot()
    setDraft(previous => previous && { ...previous, revision, base: { service: value?.service, baseURL: value?.baseURL } })
  }, [settled])
  // Any new report of the plugin answers the request the page sent; only a sign-out does not answer a
  // sign-in: it is the late report of an earlier one.
  useEffect(() => {
    const late = signIn?.state === 'signed-out'
    setRequest(previous => previous === undefined || previous.seen === reported || (late && previous.kind === 'signIn') ? previous : undefined)
  }, [reported])
  useEffect(() => {
    if (request === undefined || request.timedOut) return undefined
    const timer = setTimeout(() => {
      setRequest(previous => previous === request ? { ...previous, timedOut: true } : previous)
    }, ANSWER_TIMEOUT_MS)
    return () => clearTimeout(timer)
  }, [request])
  useEffect(() => {
    if (engaged && signIn?.state === 'signed-in' && service === currentService) {
      setEngaged(false)
      onSaved?.()
    }
  }, [engaged, signIn?.state, service, currentService])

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
    const latest = form.getSnapshot()
    if (draft === undefined) return latest.revision
    const untouched = latest.value?.service === draft.base.service && latest.value?.baseURL === draft.base.baseURL
    return untouched ? latest.revision : draft.revision
  }

  /** Drop what was typed, and show the service in use. The first-run dialog has none, so it keeps the choice. */
  function cancel() {
    resetDraft()
    if (!activation) setOpened(undefined)
    setStatus('')
  }

  /** The writes that put a service in use; a private address in the config is kept, see `storedURL`. */
  function serviceOps(next, url) {
    const ops = [{ op: 'set', path: ['service'], value: next }]
    if (next === 'private') ops.push({ op: 'set', path: ['baseURL'], value: url })
    else if (!storedURL) ops.push({ op: 'set', path: ['baseURL'], value: SERVICE_PRESETS[next] })
    return ops
  }

  /**
   * Write what the user asked for. DSH refuses a write that crosses one of the plugin's own sign-in
   * reports, and then reads the config again: the user's wish still stands, so it is sent once more.
   * @param opsNow - the writes, asked for at each try; none when they are no longer wanted.
   * @param revisionNow - the revision each try expects, see `expectedRevision`; the latest by default.
   */
  async function write(opsNow, revisionNow) {
    for (let tries = 0; tries < 3; tries += 1) {
      const ops = opsNow()
      if (ops.length === 0) return false
      if (await form.mutate(ops, revisionNow?.())) return true
    }
    return false
  }

  function selectService(next) {
    if (next !== chosen && (currentLogin || currentKey)) {
      setSwitching(next)
      return
    }
    choose(next)
  }

  function choose(next) {
    resetDraft()
    setMethod(undefined)
    setRequest(undefined)
    setStatus('')
    // The first-run dialog closes once a service is saved, so there every choice waits for its button.
    const waits = activation || !ready(next)
    setOpened(waits && next !== chosen ? next : undefined)
    if (!waits && next !== chosen) void applyService(next)
  }

  /**
   * Put a service in use that has all it needs.
   * The user can choose again before DSH has stored it; the last choice counts.
   * @param ending - writes that end the service before; these are done even when a later choice replaced this one.
   * @returns whether DSH took the last choice; undefined when a later one replaced this.
   */
  async function applyService(next, ending = []) {
    applyCount.current += 1
    const count = applyCount.current
    setChoice({ service: next })
    let accepted = false
    try {
      accepted = await write(() => count === applyCount.current ? [...ending, ...serviceOps(next, storedURL)] : ending)
    } catch {
      // The connection to DSH failed: shown as a failed save below.
    }
    if (count !== applyCount.current) return undefined
    setChoice(accepted ? { service: next, storedAt: form.getSnapshot().revision } : undefined)
    setStatus(accepted ? 'saved' : 'failed')
    return accepted
  }

  /** Switch after the user confirmed: the plugin signs out everywhere, then signs in to the new site, if it is one. */
  async function confirmSwitch() {
    const next = switching
    setSwitching(undefined)
    if (!editable || next === undefined) return
    const nextSite = siteOf(next) ?? ''
    const ending = [
      { op: 'unset', path: ['apiKey'] },
      { op: 'unset', path: ['apiKeyBaseURL'] },
      { op: 'unset', path: ['apiKeySavedAt'] },
      { op: 'set', path: ['loginSite'], value: nextSite },
      { op: 'set', path: ['switchAttempt'], value: String(Date.now()) },
    ]
    resetDraft()
    setOpened(undefined)
    setMethod(undefined)
    setStatus('')
    setRequest(nextSite ? { kind: 'signIn', seen: signInOf(current, nextSite)?.updated ?? 0 } : undefined)
    if (next !== 'private' || storedURL) {
      if (await applyService(next, ending) === false) setRequest(undefined)
      return
    }
    // A private deployment never used before is saved once its address is entered.
    setOpened(next)
    if (await write(() => ending).catch(() => false)) return
    setOpened(undefined)
    setStatus('failed')
  }

  // The page cannot call the plugin: it asks by writing a fresh value into the action's field.
  async function ask(kind) {
    if (!editable || !official) return
    const ops = [
      { op: 'set', path: ['loginSite'], value: site },
      { op: 'set', path: [REQUEST_FIELDS[kind]], value: String(Date.now()) },
    ]
    // The plugin puts the site in use when the sign-in completes.
    setStatus('')
    setRequest({ kind, seen: reported })
    try {
      if (!await write(() => ops)) throw new Error('Configuration write rejected')
      if (kind === 'signIn') {
        resetDraft()
        if (activation) setEngaged(true)
      }
    } catch {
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
      } else if (keyAddress && !current.apiKeyBaseURL) {
        ops.push({ op: 'set', path: ['apiKeyBaseURL'], value: keyAddress })
      }
      if (!await write(() => ops, expectedRevision)) throw new Error('Configuration write rejected')
      // DSH may show the write a moment later; the page stays on this service until then.
      setChoice({ service, storedAt: form.getSnapshot().revision })
      setOpened(undefined)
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
              setDraft(startDraft({ privateURL }))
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
              <span className="somark-hint">{keyConfigured ? '' : environmentKey ? copy.keyFromEnvironment : copy.keyEnvironment}</span>
              <ExternalLink href={`${workbenchURL(address)}/apikey`}>{copy.getKey}</ExternalLink>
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
                // An opened card that got its sign-in elsewhere, in DSH's sign-in list, is put in use by another click.
                onClick={() => id === service && id !== chosen && !activation && ready(id) && selectService(id)}
                data-modal-autofocus={(service ? service === id : index === 0) || undefined}
              />
              <Icon name={id} size={20} />
              <span className="somark-name">
                {copy[id]}
                {/* The outline shows the opened card; the tag, the service that documents really go to. */}
                {id === currentService && ready(id) && <Tag tone="success">{copy.current}</Tag>}
              </span>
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
                setDraft(startDraft({ privateURL: event.target.value }))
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
      {(canCancel || starts || saving) && (
        <div className="somark-actions somark-actions-end">
          {canCancel && <Button type="button" variant="ghost" onClick={cancel} disabled={saving}>{copy.cancel}</Button>}
          {(entered || starts || saving) && (
            <Button type="submit" variant="primary" disabled={!canSave}>
              {saving ? copy.saving : starts ? copy.start : copy.save}
            </Button>
          )}
        </div>
      )}
      {switching !== undefined && (
        <Modal open title={copy.switchTitle(copy[switching])} closeLabel={copy.close} onClose={() => setSwitching(undefined)}>
          <div className="somark-confirm">
            <span>{copy.switchIntro(copy[chosen])}</span>
            <ul>
              {currentLogin && <li>{copy.switchSignOut}</li>}
              {currentKey && <li>{copy.switchKey}</li>}
            </ul>
            {(switching === 'somark-cn' || switching === 'somark-global') && <span>{copy.switchThenLogin}</span>}
            <span className="somark-hint">{copy.switchEnv}</span>
            <div className="somark-actions somark-actions-end">
              <Button type="button" variant="ghost" onClick={() => setSwitching(undefined)}>{copy.cancel}</Button>
              <Button type="button" variant="primary" onClick={confirmSwitch}>
                {switching === 'somark-cn' || switching === 'somark-global' ? copy.switchConfirmLogin : copy.switchConfirm}
              </Button>
            </div>
          </div>
        </Modal>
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
