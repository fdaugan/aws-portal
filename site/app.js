// AWS Sessions: the project page. The tour plays the app's real screens (site/assets/shots, recorded by
// scripts/capture-site.ts on made-up data) in a 1440×960 "world" that a camera pans and zooms over.
;(() => {
  'use strict'

  const data = window.SHOTS
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
  const $ = (id) => document.getElementById(id)

  /* Appearing on scroll */
  const reveal = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        e.target.classList.add('in')
        reveal.unobserve(e.target)
      }
    },
    { threshold: 0.12, rootMargin: '0px 0px -40px 0px' },
  )
  document.querySelectorAll('.reveal').forEach((el) => reveal.observe(el))

  /* Install: tabs and copy buttons */
  const tabs = [...document.querySelectorAll('[role="tab"]')]
  const select = (tab) => {
    for (const t of tabs) {
      const on = t === tab
      t.setAttribute('aria-selected', String(on))
      t.tabIndex = on ? 0 : -1
      $(t.getAttribute('aria-controls')).hidden = !on
    }
  }
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => select(tab))
    tab.addEventListener('keydown', (e) => {
      if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return
      const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]
      select(next)
      next.focus()
    })
  })
  if (/Windows/i.test(navigator.userAgent) && tabs[1]) select(tabs[1])
  document.querySelectorAll('.copy').forEach((button) => {
    button.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText(button.parentElement.querySelector('code').innerText)
        button.textContent = 'Copied'
      } catch {
        button.textContent = 'Select and copy'
      }
      setTimeout(() => (button.textContent = 'Copy'), 1800)
    })
  })

  if (!data) return
  const shotUrl = (name) => `assets/shots/${data.shots[name].file}`

  /* Feature cards: a zoom on one part of a screen */
  document.querySelectorAll('.lens').forEach((lens) => {
    // A rectangle of the screen ("x,y,w,h"), or one of its recorded boxes.
    const shot = data.shots[lens.dataset.shot]
    const rect = lens.dataset.rect && lens.dataset.rect.split(',').map(Number)
    const b = rect ? { x: rect[0], y: rect[1], w: rect[2], h: rect[3] } : shot && shot.boxes[lens.dataset.box]
    if (!shot || !b) return
    const hover = document.createElement('div')
    hover.className = 'lens__hover'
    const drift = document.createElement('div')
    drift.className = 'lens__drift'
    const img = new Image()
    img.src = shotUrl(lens.dataset.shot)
    img.alt = ''
    img.loading = 'lazy'
    img.decoding = 'async'
    drift.append(img)
    hover.append(drift)
    lens.append(hover)
    const pad = Number(lens.dataset.pad || 0)
    const zoom = Number(lens.dataset.zoom || 1)
    const layout = () => {
      const w = lens.clientWidth
      const h = lens.clientHeight
      const s = Math.min(w / (b.w + 2 * pad), h / (b.h + 2 * pad)) * zoom
      let x = w / 2 - (b.x + b.w / 2) * s
      let y = h / 2 - (b.y + b.h / 2) * s
      x = Math.min(0, Math.max(w - data.width * s, x))
      y = Math.min(0, Math.max(h - data.height * s, y))
      img.style.width = `${data.width * s}px`
      img.style.transform = `translate(${x}px, ${y}px)`
      hover.style.transformOrigin = `${x + (b.x + b.w / 2) * s}px ${y + (b.y + b.h / 2) * s}px`
    }
    new ResizeObserver(layout).observe(lens)
  })

  /* The tour */
  const W = 1440
  const H = 960
  const VIEW = { x: 80, y: 88 } // the browser's page, in world pixels
  const stage = $('stage')
  const world = $('world')
  const camera = $('camera')
  const view = $('view')
  const term = $('term')
  const termBody = $('term-body')
  const browser = $('browser')
  const ring = $('ring')
  const cursor = $('cursor')
  const keys = $('keys')
  const caption = $('caption')
  const start = $('start')
  const outro = $('outro')
  const toggle = $('toggle')

  const fit = () => (world.style.transform = `scale(${stage.clientWidth / W})`)
  new ResizeObserver(fit).observe(stage)
  fit()

  const screens = {}
  for (const name of Object.keys(data.shots)) {
    const img = new Image(data.width, data.height)
    img.className = 'shot'
    img.src = shotUrl(name)
    img.alt = ''
    img.decoding = 'async'
    img.decode().catch(() => {}) // ready before its crossfade
    view.append(img)
    screens[name] = img
  }
  const show = (name) => {
    for (const [n, img] of Object.entries(screens)) img.classList.toggle('on', n === name)
  }

  const box = (shot, key) => {
    const b = data.shots[shot].boxes[key]
    return { x: VIEW.x + b.x, y: VIEW.y + b.y, w: b.w, h: b.h }
  }
  const union = (a, b) => {
    const x = Math.min(a.x, b.x)
    const y = Math.min(a.y, b.y)
    return { x, y, w: Math.max(a.x + a.w, b.x + b.w) - x, h: Math.max(a.y + a.h, b.y + b.h) - y }
  }
  const elementBox = (el) => {
    let x = 0
    let y = 0
    for (let e = el; e && e !== camera; e = e.offsetParent) {
      x += e.offsetLeft
      y += e.offsetTop
    }
    return { x, y, w: el.offsetWidth, h: el.offsetHeight }
  }

  // Timing: every step waits through `wait`, which a new run cancels and a pause holds.
  const CANCEL = new Error('cancelled')
  let run = 0
  let paused = false
  let held = []
  const wait = (ms) => {
    const mine = run
    return new Promise((resolve, reject) => {
      const arm = () => setTimeout(() => (mine === run ? resolve() : reject(CANCEL)), ms)
      if (paused) held.push(arm)
      else arm()
    })
  }
  const release = () => {
    const armed = held
    held = []
    armed.forEach((arm) => arm())
  }

  // Camera, spotlight, pointer, keys, captions.
  const look = (b, { pad = 60, max = 2.3 } = {}) => {
    const s = Math.max(1, Math.min(max, W / (b.w + 2 * pad), H / (b.h + 2 * pad)))
    const x = Math.min(0, Math.max(W - s * W, W / 2 - s * (b.x + b.w / 2)))
    const y = Math.min(0, Math.max(H - s * H, H / 2 - s * (b.y + b.h / 2)))
    camera.style.transform = `translate(${x}px, ${y}px) scale(${s})`
    camera.style.setProperty('--inv', String(1 / s))
  }
  const wide = () => {
    camera.style.transform = 'translate(0px, 0px) scale(1)'
    camera.style.setProperty('--inv', '1')
  }
  const spot = (b, pad = 10) => {
    Object.assign(ring.style, { left: `${b.x - pad}px`, top: `${b.y - pad}px`, width: `${b.w + 2 * pad}px`, height: `${b.h + 2 * pad}px` })
    ring.classList.add('on')
  }
  const unspot = () => ring.classList.remove('on')
  const pointerAt = (x, y) => {
    cursor.classList.add('instant')
    cursor.style.transform = `translate(${x}px, ${y}px)`
    void cursor.offsetWidth
    cursor.classList.remove('instant')
    cursor.classList.add('on')
  }
  const moveTo = async (b, fx = 0.5, fy = 0.5) => {
    cursor.classList.add('on')
    cursor.style.transform = `translate(${b.x + b.w * fx}px, ${b.y + b.h * fy}px)`
    await wait(1100)
  }
  const click = async () => {
    cursor.classList.remove('click')
    void cursor.offsetWidth
    cursor.classList.add('click')
    await wait(450)
  }
  const hidePointer = () => cursor.classList.remove('on', 'click')
  const press = (...names) => (keys.innerHTML = names.map((k) => `<kbd>${k}</kbd>`).join(''))
  const unpress = () => (keys.innerHTML = '')
  let chapterTitle = ''
  const say = async (title, text) => {
    caption.classList.add('off')
    await wait(320)
    $('caption-chapter').textContent = chapterTitle
    $('caption-title').textContent = title
    $('caption-text').textContent = text
    caption.classList.remove('off')
  }

  // The terminal.
  const out = (cls, text) => {
    const span = document.createElement('span')
    span.className = cls
    span.textContent = text
    termBody.append(span)
    return span
  }
  const caret = () => {
    const c = document.createElement('span')
    c.className = 'caret'
    termBody.append(c)
    return c
  }
  const type = async (command, prompt = '$ ') => {
    out('p', prompt)
    const text = out('c', '')
    const c = caret()
    await wait(450)
    for (const ch of command) {
      text.textContent += ch
      await wait(28 + Math.random() * 45)
    }
    await wait(380)
    c.remove()
    termBody.append('\n')
  }
  const print = async (cls, text, pause = 140) => {
    out(cls, `${text}\n`)
    await wait(pause)
  }

  // Each chapter starts from its own state, so that any can be played first.
  const scene = ({ terminal = false, shot } = {}) => {
    stage.classList.add('instant')
    term.classList.toggle('off', !terminal)
    browser.classList.toggle('off', !shot)
    if (shot) show(shot)
    termBody.textContent = ''
    wide()
    unspot()
    hidePointer()
    unpress()
    void stage.offsetWidth
    requestAnimationFrame(() => requestAnimationFrame(() => stage.classList.remove('instant')))
  }

  const chapters = [
    {
      title: 'Install',
      duration: 30000,
      setup: () => scene({ terminal: true }),
      async run() {
        await say('Install in one minute', 'Paste one block: it downloads the latest release and runs the installer. It needs only the AWS CLI v2.')
        await type('cd "$(mktemp -d)" &&')
        await type('curl -fsSLO https://github.com/fdaugan/aws-portal/releases/latest/download/aws-portal.tar.gz &&', '> ')
        await type('tar -xzf aws-portal.tar.gz &&', '> ')
        await type('sh aws-portal/install.sh', '> ')
        await wait(500)
        await print('ok', 'Installed in ~/.local/share/aws-portal/aws_sessions, loaded by the AWS CLI through ~/.aws/config.', 120)
        await print('o', 'Start it with: aws portal (aws portal help for its options)', 900)
        await say('One command to start it', 'aws portal runs inside the AWS CLI, with its own Python, on 127.0.0.1 only.')
        await type('aws portal')
        await wait(400)
        await print('o', 'AWS Sessions: http://127.0.0.1:47820', 250)
        out('o', 'Unlock this browser: ')
        const link = out('l', 'http://127.0.0.1:47820/unlock#••••••••••••')
        termBody.append('\n')
        caret()
        await wait(600)
        const at = elementBox(link)
        look(at, { pad: 200, max: 1.7 })
        await say('Unlock your browser', 'Open the link it prints, once. Only the browsers you unlock can use the portal.')
        pointerAt(at.x + at.w * 0.9, at.y + 260)
        await wait(400)
        await moveTo(at, 0.4, 0.6)
        await click()
        hidePointer()
        wide()
        term.classList.add('off')
        show('accounts')
        browser.classList.remove('off')
        await wait(1500)
      },
    },
    {
      title: 'Your accounts',
      duration: 24000,
      setup: () => scene({ shot: 'accounts' }),
      async run() {
        await say('Every account, one page', 'Favorites, recently opened roles and the OU tree of your organization.')
        await wait(1300)
        look(box('accounts', 'favorites'), { pad: 40 })
        spot(box('accounts', 'favorites'))
        await wait(2800)
        await say('Your organization, as a tree', 'Accounts placed in their OUs, and your tags below them: a click filters.')
        look(box('accounts', 'side'), { pad: 50, max: 1.8 })
        spot(box('accounts', 'side'))
        await wait(2800)
        await say('Signed in as you', 'Your Identity Center user, the session and its status, renewed like the CLI does.')
        look(box('accounts', 'status'), { pad: 150, max: 2.4 })
        spot(box('accounts', 'status'), 6)
        await wait(2800)
        unspot()
        wide()
        await wait(900)
        show('roles')
        await say('One click to the console', 'Pick a role: the console opens signed in, in a new tab. Or get access keys.')
        await wait(600)
        look(box('roles', 'row'), { pad: 40, max: 1.9 })
        spot(box('roles', 'row'))
        await wait(1200)
        const role = box('roles', 'roles')
        pointerAt(role.x + 520, role.y + 220)
        await moveTo(role, 0.12, 0.5)
        await click()
        await wait(1600)
      },
    },
    {
      title: 'Launcher',
      duration: 19000,
      setup: () => scene({ shot: 'accounts' }),
      async run() {
        await say('Any account, from the keyboard', 'Ctrl K, or / anywhere on the page.')
        await wait(900)
        press('Ctrl', 'K')
        await wait(1100)
        show('launcher')
        await wait(500)
        unpress()
        look(box('launcher', 'dialog'), { pad: 40, max: 2 })
        spot(box('launcher', 'dialog'))
        await say('A few letters, then Enter', 'Names, account IDs, OUs and tags all match. Enter opens the role you used last.')
        await wait(2400)
        spot(box('launcher', 'first'), 6)
        await wait(2200)
        press('→')
        await wait(700)
        show('launcher-roles')
        look(box('launcher-roles', 'dialog'), { pad: 40, max: 2 })
        spot(box('launcher-roles', 'options'), 6)
        await say('Or another role', '→ lists the roles of the account; ↑ ↓ and Enter pick one.')
        await wait(1200)
        unpress()
        await wait(1500)
        press('Enter')
        await wait(1300)
        unpress()
      },
    },
    {
      title: 'Every session',
      duration: 26000,
      setup: () => scene({ shot: 'accounts' }),
      async run() {
        await say('Several organizations?', 'The Session menu lists every SSO session of your AWS config.')
        const status = box('accounts', 'session')
        pointerAt(status.x - 160, status.y + 260)
        await wait(300)
        await moveTo(status, 0.5, 0.55)
        await click()
        show('session-menu')
        look(box('session-menu', 'menu'), { pad: 70, max: 2.1 })
        spot(box('session-menu', 'all'), 6)
        await say('All sessions, in one list', 'Pick All sessions: the accounts of every session, side by side.')
        await wait(900)
        await moveTo(box('session-menu', 'all'), 0.3, 0.5)
        await click()
        hidePointer()
        unspot()
        show('all-sessions')
        wide()
        await wait(1200)
        const notice = box('all-sessions', 'notice')
        look(notice, { pad: 70, max: 1.8 })
        spot(notice, 6)
        await say('A sign-in when one is due', 'A session that needs one says so, with its own Sign in button.')
        await wait(1300)
        pointerAt(notice.x + notice.w * 0.7, notice.y + 180)
        await moveTo(notice, 0.955, 0.5)
        await click()
        await wait(500)
        hidePointer()
        unspot()
        wide()
        await wait(700)
        show('all-signed-in')
        await say('Its accounts join the list', 'Each row names its session, and the tree gets a branch for it.')
        await wait(700)
        look(box('all-signed-in', 'tree'), { pad: 50, max: 1.9 })
        spot(box('all-signed-in', 'tree'))
        await wait(2600)
        look(box('all-signed-in', 'row'), { pad: 40, max: 2.1 })
        spot(box('all-signed-in', 'row'), 6)
        await wait(2600)
      },
    },
    {
      title: 'Tags & links',
      duration: 25000,
      setup: () => scene({ shot: 'accounts' }),
      async run() {
        await say('Your own tags', 'Tag accounts when you edit them, then filter on a tag from the side panel.')
        look(box('accounts', 'tags'), { pad: 60, max: 2 })
        spot(box('accounts', 'tags'))
        await wait(1200)
        const tag = box('tags', 'tag')
        pointerAt(tag.x + 260, tag.y + 140)
        await moveTo(tag, 0.25, 0.5)
        await click()
        hidePointer()
        unspot()
        show('tags')
        wide()
        await wait(1000)
        const filtered = union(box('tags', 'chip'), box('tags', 'list'))
        look(filtered, { pad: 60, max: 1.9 })
        spot(filtered)
        await say('Filtered in a click', 'Only the accounts with that tag; the chip takes the filter off.')
        await wait(2800)
        unspot()
        wide()
        await wait(700)
        show('roles')
        await say('Links to the pages you use', 'Each opens a console page of the account, with its role and region.')
        look(box('roles', 'links'), { pad: 130, max: 2.4 })
        spot(box('roles', 'links'), 6)
        await wait(2800)
        unspot()
        wide()
        await wait(700)
        show('edit')
        await say('Paste a console URL', 'Edit account turns it into a link: the page and its region.')
        await wait(600)
        look(box('edit', 'links'), { pad: 140, max: 2.1 })
        spot(box('edit', 'links'), 6)
        await wait(2800)
      },
    },
    {
      title: 'CLI profiles',
      duration: 13000,
      setup: () => scene({ shot: 'accounts' }),
      async run() {
        await say('Profiles for the CLI and SDKs', 'For one role, or for all your favorites at once.')
        const button = box('accounts', 'cliProfiles')
        pointerAt(button.x - 220, button.y + 200)
        await wait(300)
        await moveTo(button, 0.5, 0.55)
        await click()
        hidePointer()
        show('profiles')
        await wait(700)
        look(box('profiles', 'code'), { pad: 40, max: 1.9 })
        spot(box('profiles', 'code'))
        await say('Ready to paste', "Through your sso-session, with each account's region. The app never writes your config.")
        await wait(3800)
      },
    },
    {
      title: 'Dark mode',
      duration: 12000,
      setup: () => scene({ shot: 'all-signed-in' }),
      async run() {
        await say('Light or dark', 'The look of the AWS console, in both themes.')
        await wait(1100)
        show('dark')
        await wait(1500)
        look(box('dark', 'favorites'), { pad: 30, max: 1.6 })
        await wait(2400)
        wide()
        await say('Yours, on your machine', 'Settings stay in your browser. Nothing to host, nothing sent anywhere else.')
        await wait(3000)
      },
    },
  ]

  // Chapter buttons, with their progress.
  const buttons = chapters.map((c, i) => {
    const li = document.createElement('li')
    const b = document.createElement('button')
    b.type = 'button'
    b.className = 'chapter'
    b.textContent = c.title
    b.addEventListener('click', () => play(i))
    li.append(b)
    $('chapters').append(li)
    return b
  })

  let started = false
  let playing = false
  let autoPaused = false
  let current = -1
  let elapsed = 0
  let last = 0
  const setProgress = (i, p) => buttons[i].style.setProperty('--p', `${Math.round(p * 100)}%`)
  const tick = (now) => {
    if (!playing) return
    if (!paused && current >= 0) {
      elapsed += now - last
      setProgress(current, Math.min(0.97, elapsed / chapters[current].duration))
    }
    last = now
    requestAnimationFrame(tick)
  }
  const setPlaying = (on) => {
    toggle.classList.toggle('is-playing', on && !paused)
    toggle.setAttribute('aria-label', on && !paused ? 'Pause' : 'Play')
  }

  async function play(from = 0) {
    const mine = ++run
    paused = false
    autoPaused = false
    release()
    started = true
    start.hidden = true
    outro.hidden = true
    if (!playing) {
      playing = true
      last = performance.now()
      requestAnimationFrame(tick)
    }
    setPlaying(true)
    for (let i = 0; i < chapters.length; i++) setProgress(i, i < from ? 1 : 0)
    for (let i = from; i < chapters.length; i++) {
      current = i
      elapsed = 0
      chapterTitle = `${i + 1} / ${chapters.length} · ${chapters[i].title}`
      buttons.forEach((b, j) => (j === i ? b.setAttribute('aria-current', 'step') : b.removeAttribute('aria-current')))
      chapters[i].setup()
      try {
        await chapters[i].run()
      } catch (e) {
        if (e === CANCEL) return
        throw e
      }
      if (mine !== run) return
      setProgress(i, 1)
    }
    playing = false
    current = -1
    buttons.forEach((b) => b.removeAttribute('aria-current'))
    caption.classList.add('off')
    outro.hidden = false
    setPlaying(false)
  }

  const pause = (auto = false) => {
    if (!playing || paused) return
    paused = true
    autoPaused = auto
    setPlaying(true)
  }
  const resume = () => {
    if (!paused) return
    paused = false
    autoPaused = false
    last = performance.now()
    release()
    setPlaying(true)
  }

  toggle.addEventListener('click', () => {
    if (!playing) play(0)
    else if (paused) resume()
    else pause()
  })
  $('start-button').addEventListener('click', () => play(0))
  $('replay').addEventListener('click', () => play(0))

  // The poster: the accounts page, until the tour plays.
  scene({ shot: 'accounts' })
  caption.classList.add('off')
  setPlaying(false)

  // Plays when it comes into view (not with reduced motion), and holds while out of view or in a hidden tab.
  new IntersectionObserver(
    ([entry]) => {
      if (entry.isIntersecting) {
        if (!started && !reduce) play(0)
        else if (autoPaused) resume()
      } else {
        pause(true)
      }
    },
    { threshold: 0.45 },
  ).observe(stage)
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pause(true)
    else if (autoPaused) resume()
  })
})()
