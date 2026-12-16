/* Vista interactiva del flujo de QA. Lee el modelo embebido (#flujo-data) y, si la página se sirve junto a
 * flujo.json (dashboard), lo vuelve a pedir para mostrar siempre lo último publicado por el CI. */
(function () {
  'use strict';
  const PHASE_COLOR = {
    inicio: 'var(--inicio)',
    plan: 'var(--plan)',
    ejecutar: 'var(--ejecutar)',
    decidir: 'var(--decidir)',
    seguir: 'var(--seguir)',
    base: 'var(--base)',
  };
  const params = new URLSearchParams(location.search);
  const root = document.documentElement;
  const state = { model: null, filter: '', kind: 'todo', selected: null };

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k === 'text') node.textContent = v;
      else if (k === 'class') node.className = v;
      else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of [].concat(children || [])) if (c) node.append(c);
    return node;
  }

  function setTheme(theme) {
    const dark =
      theme === 'oscuro' || (theme !== 'claro' && matchMedia('(prefers-color-scheme: dark)').matches);
    root.dataset.theme = dark ? 'oscuro' : 'claro';
    const btn = document.getElementById('tema');
    if (btn) btn.textContent = dark ? 'Tema claro' : 'Tema oscuro';
  }

  const defs = (m) => ({
    agentes: new Map(m.agents.map((a) => [a.name, a])),
    skills: new Map(m.skills.map((s) => [s.name, s])),
  });

  const person = (id) => ({ nombre: id, rol: '', ...((state.model.equipo || {})[id] || {}) });
  const layerOf = (id) => (state.model.capas || []).find((c) => c.id === id.split('-')[1]);
  const squadOf = layerOf;
  const layerMembers = (c) => Object.keys(state.model.equipo || {}).filter((id) => layerOf(id) === c);
  const nodeOf = (id) => state.model.nodos.find((n) => (n.agentes || []).concat(n.skills || []).includes(id));

  function haystack(n) {
    const team = (n.agentes || []).concat(n.skills || []);
    return [
      n.id,
      n.titulo,
      n.descripcion,
      ...team,
      ...team.map((x) => person(x).nombre),
      ...team.map((x) => (squadOf(x) || {}).nombre || ''),
      ...(n.scripts || []),
    ]
      .join(' ')
      .toLowerCase();
  }

  function matches(n) {
    const kindOk =
      state.kind === 'todo' ||
      (state.kind === 'agentes' && (n.agentes || []).length) ||
      (state.kind === 'skills' && (n.skills || []).length) ||
      (state.kind === 'scripts' && (n.scripts || []).length);
    return kindOk && (!state.filter || haystack(n).includes(state.filter));
  }

  function nodeCard(n, d) {
    const tags = [];
    for (const a of n.agentes || [])
      tags.push(el('span', { class: d.agentes.has(a) ? 'tag' : 'tag falta', text: person(a).nombre }));
    for (const s of n.skills || [])
      tags.push(el('span', { class: d.skills.has(s) ? 'tag skill' : 'tag falta', text: person(s).nombre }));
    if ((n.scripts || []).length)
      tags.push(el('span', { class: 'tag', text: `${n.scripts.length} script(s)` }));
    const isDecision = n.tipo === 'decision';
    return el(
      'button',
      {
        type: 'button',
        class: `node${isDecision ? ' decision' : ''}`,
        id: `n-${n.id}`,
        'data-id': n.id,
        style: `--c:${PHASE_COLOR[n.fase] || 'var(--ink)'}`,
        'aria-haspopup': 'dialog',
        onclick: () => open(n.id),
        onmouseenter: () => highlight(n.id),
        onmouseleave: () => highlight(state.selected),
        onfocus: () => highlight(n.id),
      },
      [
        el('span', { class: 'head' }, [
          n.n ? el('span', { class: 'num', text: String(n.n) }) : el('span', { class: 'num', text: '?' }),
          el('span', { class: 'id', text: isDecision ? 'decisión' : n.id }),
        ]),
        el('span', { class: 'title', text: n.titulo }),
        el('span', { class: 'desc', text: n.descripcion }),
        tags.length ? el('span', { class: 'tags' }, tags) : null,
      ],
    );
  }

  function render() {
    const m = state.model;
    const d = defs(m);
    document.title = m.titulo;
    document.getElementById('titulo').textContent = m.titulo;
    document.getElementById('subtitulo').textContent = m.subtitulo || '';
    const stats = document.getElementById('stats');
    stats.replaceChildren(
      ...[
        [m.stats.pasos, 'pasos'],
        [(m.capas || []).length, 'capas'],
        [m.stats.agentes, 'agentes'],
        [m.stats.skills, 'skills'],
        [m.stats.scripts, 'scripts npm'],
        [m.stats.reglas, 'reglas duras'],
      ].map(([v, t]) => el('span', { class: 'stat' }, [el('b', { text: String(v) }), t])),
    );
    renderIssues(m);
    renderSquads(m);
    const board = document.getElementById('board');
    const svg = board.querySelector('svg.edges');
    board.replaceChildren(svg);
    for (const f of m.fases) {
      const nodes = m.nodos.filter((n) => n.fase === f.id);
      if (!nodes.length) continue;
      board.append(
        el('section', { class: 'phase', 'data-fase': f.id, 'aria-label': f.nombre }, [
          el('h2', {}, [f.nombre, f.descripcion ? el('span', { text: `· ${f.descripcion}` }) : null]),
          el(
            'div',
            { class: 'row' },
            nodes.map((n) => nodeCard(n, d)),
          ),
        ]),
      );
    }
    document
      .getElementById('reglas')
      .replaceChildren(
        ...m.reglas.map((r) =>
          el('span', { class: 'rule', title: r.detalle, tabindex: '0', text: r.titulo }),
        ),
      );
    const when = new Date(m.generatedAt).toLocaleString('es');
    document.getElementById('pie').textContent =
      `Generado desde ${m.repo || 'el repo'}${m.commit ? ` @ ${m.commit}` : ''} el ${when} a partir de ` +
      'config/flujo-qa.json, .claude/agents, .claude/skills y package.json. Se regenera en cada push a main.';
    applyFilter();
    requestAnimationFrame(drawEdges);
  }

  function renderSquads(m) {
    const box = document.getElementById('capas');
    if (!box) return;
    box.replaceChildren(
      ...(m.capas || []).map((q) =>
        el('section', { class: 'squad', style: `--c:${PHASE_COLOR[q.color] || 'var(--ink)'}` }, [
          el('h3', { text: q.nombre }),
          el('p', { text: q.lema }),
          el(
            'div',
            { class: 'members' },
            layerMembers(q).map((id) => {
              const who = person(id);
              const real = Boolean(nodeOf(id));
              return el('button', {
                type: 'button',
                class: `member${(m.equipo[id] || {}).tipo === 'skill' ? ' skill' : ''}`,
                title: `${who.rol} (${id})`,
                disabled: !real,
                onclick: () => real && open(nodeOf(id).id),
                text: who.nombre,
              });
            }),
          ),
        ]),
      ),
    );
  }

  function renderIssues(m) {
    const box = document.getElementById('issues');
    const errors = m.issues.filter((i) => i.level === 'error');
    if (!m.issues.length) {
      box.replaceChildren();
      return;
    }
    box.className = errors.length ? 'issues' : 'issues solo-avisos';
    box.replaceChildren(
      el('details', {}, [
        el('summary', {
          text: errors.length
            ? `${errors.length} problema(s) entre el flujo y el repo`
            : `${m.issues.length} aviso(s): partes opcionales aún no instaladas`,
        }),
        el(
          'ul',
          {},
          m.issues.map((i) => el('li', { text: `${i.level}: ${i.message}` })),
        ),
      ]),
    );
  }

  function center(rect, box) {
    return {
      x: rect.left - box.left + rect.width / 2,
      top: rect.top - box.top,
      bottom: rect.bottom - box.top,
      rect,
    };
  }

  function pathFor(a, b, box) {
    const p = center(a.getBoundingClientRect(), box);
    const q = center(b.getBoundingClientRect(), box);
    if (q.top >= p.bottom - 2) {
      const mid = (p.bottom + q.top) / 2;
      return {
        d: `M${p.x},${p.bottom} C${p.x},${mid} ${q.x},${mid} ${q.x},${q.top - 4}`,
        lx: (p.x + q.x) / 2,
        ly: mid,
      };
    }
    if (Math.abs(q.top - p.top) < 8) {
      const left = p.x < q.x;
      const x1 = left ? p.rect.right - box.left : p.rect.left - box.left;
      const x2 = left ? q.rect.left - box.left - 4 : q.rect.right - box.left + 4;
      const y = p.top + p.rect.height / 2;
      return { d: `M${x1},${y} L${x2},${y}`, lx: (x1 + x2) / 2, ly: y - 6 };
    }
    // Hacia arriba (retest o la base): rodea por la derecha.
    const x1 = p.rect.right - box.left;
    const x2 = q.rect.right - box.left + 4;
    const out = Math.max(x1, x2) + 28;
    const y1 = p.top + p.rect.height / 2;
    const y2 = q.top + q.rect.height / 2;
    return { d: `M${x1},${y1} C${out},${y1} ${out},${y2} ${x2},${y2}`, lx: out - 4, ly: (y1 + y2) / 2 };
  }

  function drawEdges() {
    const board = document.getElementById('board');
    const svg = board.querySelector('svg.edges');
    const box = board.getBoundingClientRect();
    const ns = 'http://www.w3.org/2000/svg';
    svg.replaceChildren();
    const defsEl = document.createElementNS(ns, 'defs');
    const marker = document.createElementNS(ns, 'marker');
    for (const [k, v] of Object.entries({
      id: 'flecha',
      viewBox: '0 0 10 10',
      refX: '8',
      refY: '5',
      markerWidth: '7',
      markerHeight: '7',
      orient: 'auto-start-reverse',
    }))
      marker.setAttribute(k, v);
    const tip = document.createElementNS(ns, 'path');
    tip.setAttribute('d', 'M0,0 L10,5 L0,10 z');
    tip.setAttribute('fill', 'var(--edge)');
    marker.append(tip);
    defsEl.append(marker);
    svg.append(defsEl);
    const baseIds = new Set(state.model.nodos.filter((n) => n.fase === 'base').map((n) => n.id));
    for (const e of state.model.aristas) {
      const a = document.getElementById(`n-${e.de}`);
      const b = document.getElementById(`n-${e.a}`);
      if (!a || !b) continue;
      const { d, lx, ly } = pathFor(a, b, box);
      const p = document.createElementNS(ns, 'path');
      p.setAttribute('d', d);
      p.setAttribute('marker-end', 'url(#flecha)');
      p.dataset.de = e.de;
      p.dataset.a = e.a;
      if (baseIds.has(e.de)) p.classList.add('base');
      svg.append(p);
      if (e.etiqueta) {
        const t = document.createElementNS(ns, 'text');
        t.setAttribute('x', String(lx + 4));
        t.setAttribute('y', String(ly));
        t.textContent = e.etiqueta;
        svg.append(t);
      }
    }
    highlight(state.selected);
  }

  function highlight(id) {
    for (const p of document.querySelectorAll('svg.edges path[data-de]')) {
      const on = id && (p.dataset.de === id || p.dataset.a === id);
      p.classList.toggle('on', Boolean(on));
      p.classList.toggle('off', Boolean(id) && !on);
    }
    for (const n of document.querySelectorAll('.node')) n.classList.toggle('on', n.dataset.id === id);
  }

  function applyFilter() {
    for (const n of state.model.nodos) {
      const card = document.getElementById(`n-${n.id}`);
      if (card) card.classList.toggle('dim', !matches(n));
    }
  }

  function link(file) {
    const m = state.model;
    return m.repo ? `https://github.com/${m.repo}/blob/main/${file}` : null;
  }

  function defItem(kind, name, def) {
    const href = def && link(def.file);
    const who = person(name);
    const squad = squadOf(name);
    return el('li', {}, [
      el('strong', { text: who.nombre }),
      el('small', { class: 'mono', text: `${kind}${squad ? ` · capa ${squad.nombre}` : ''}` }),
      who.rol ? el('small', { text: who.rol }) : null,
      def && def.model ? el('small', { text: `modelo ${def.model}` }) : null,
      el('small', { text: def ? def.description : `${kind} no instalado todavía` }),
      href ? el('small', {}, [el('a', { href, target: '_blank', rel: 'noopener', text: def.file })]) : null,
    ]);
  }

  function open(id) {
    const m = state.model;
    const n = m.nodos.find((x) => x.id === id);
    if (!n) return;
    state.selected = id;
    highlight(id);
    const d = defs(m);
    const phase = m.fases.find((f) => f.id === n.fase);
    const name = (x) => (m.nodos.find((y) => y.id === x) || { titulo: x }).titulo;
    const sections = [
      ['Agentes', (n.agentes || []).map((a) => defItem('agente', a, d.agentes.get(a)))],
      ['Skills', (n.skills || []).map((s) => defItem('skill', s, d.skills.get(s)))],
      [
        'Scripts',
        (n.scripts || []).map((s) =>
          el('li', {}, [
            el('strong', { class: 'mono', text: `npm run ${s}` }),
            el('small', { class: 'mono', text: m.scripts[s] || 'no existe en package.json' }),
          ]),
        ),
      ],
      ['Archivos', (n.archivos || []).map((f) => el('li', { class: 'mono', text: f }))],
      [
        'Conexiones',
        m.aristas
          .filter((e) => e.de === id || e.a === id)
          .map((e) =>
            el('li', {
              text:
                e.de === id
                  ? `→ ${name(e.a)}${e.etiqueta ? ` (${e.etiqueta})` : ''}`
                  : `← ${name(e.de)}${e.etiqueta ? ` (${e.etiqueta})` : ''}`,
            }),
          ),
      ],
    ];
    const drawer = document.getElementById('drawer');
    drawer.replaceChildren(
      el('button', {
        type: 'button',
        class: 'close',
        'aria-label': 'Cerrar detalle',
        text: '✕',
        onclick: close,
      }),
      el('small', { text: `${phase ? phase.nombre : n.fase}${n.n ? ` · paso ${n.n}` : ''}` }),
      el('h3', { id: 'drawer-title', text: n.titulo }),
      el('p', { class: 'mono', text: n.tipo === 'decision' ? 'decisión' : n.id }),
      el('p', { text: n.descripcion }),
      ...sections
        .filter(([, items]) => items.length)
        .flatMap(([title, items]) => [el('h4', { text: title }), el('ul', {}, items)]),
    );
    drawer.classList.add('open');
    drawer.setAttribute('aria-hidden', 'false');
    drawer.querySelector('.close').focus();
    history.replaceState(null, '', `#${id}`);
  }

  function close() {
    const drawer = document.getElementById('drawer');
    drawer.classList.remove('open');
    drawer.setAttribute('aria-hidden', 'true');
    const back = state.selected && document.getElementById(`n-${state.selected}`);
    state.selected = null;
    highlight(null);
    history.replaceState(null, '', location.pathname + location.search);
    if (back) back.focus();
  }

  function wireToolbar() {
    document.getElementById('buscar').addEventListener('input', (e) => {
      state.filter = e.target.value.trim().toLowerCase();
      applyFilter();
    });
    for (const chip of document.querySelectorAll('.chip[data-kind]')) {
      chip.addEventListener('click', () => {
        state.kind = chip.dataset.kind;
        for (const c of document.querySelectorAll('.chip[data-kind]'))
          c.setAttribute('aria-pressed', String(c === chip));
        applyFilter();
      });
    }
    document
      .getElementById('tema')
      .addEventListener('click', () => setTheme(root.dataset.theme === 'oscuro' ? 'claro' : 'oscuro'));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && state.selected) close();
    });
    let timer;
    window.addEventListener('resize', () => {
      clearTimeout(timer);
      timer = setTimeout(drawEdges, 120);
    });
  }

  async function refresh() {
    if (!/^https?:$/.test(location.protocol)) return;
    try {
      const res = await fetch('flujo.json', { cache: 'no-store' });
      if (!res.ok) return;
      const fresh = await res.json();
      if (fresh && fresh.generatedAt && fresh.generatedAt > state.model.generatedAt) {
        state.model = fresh;
        render();
      }
    } catch {
      /* sin flujo.json al lado: se queda con el modelo embebido */
    }
  }

  setTheme(params.get('tema'));
  state.model = JSON.parse(document.getElementById('flujo-data').textContent);
  wireToolbar();
  render();
  if (location.hash.length > 1) open(decodeURIComponent(location.hash.slice(1)));
  refresh();
})();
