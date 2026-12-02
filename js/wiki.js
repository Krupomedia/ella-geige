import { CATEGORIES, ENTRIES, LEVELS } from './wiki-data.js';
import { renderNotation } from './notation.js';
import { playExample, stopExample } from './synth.js';

const $ = (s, el = document) => el.querySelector(s);
const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

let filterCat = 'alle';
let query = '';
let order = [];   // aktuell sichtbare Einträge (für Vor/Zurück)

const norm = s => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');

export function initWiki() {
  const chips = $('#wikiChips');
  chips.innerHTML = [{ id: 'alle', name: 'Alle' }, ...CATEGORIES]
    .map(c => `<button class="wchip${c.id === filterCat ? ' on' : ''}" data-cat="${c.id}">${esc(c.name)}</button>`).join('');
  chips.addEventListener('click', e => {
    const b = e.target.closest('.wchip'); if (!b) return;
    filterCat = b.dataset.cat;
    chips.querySelectorAll('.wchip').forEach(x => x.classList.toggle('on', x === b));
    renderList();
  });
  $('#wikiSearch').addEventListener('input', e => { query = norm(e.target.value.trim()); renderList(); });
  $('#wikiList').addEventListener('click', e => {
    const card = e.target.closest('.wcard'); if (card) openEntry(card.dataset.id);
  });
  $('#wikiBack').addEventListener('click', closeEntry);
  $('#wikiPrev').addEventListener('click', () => step(-1));
  $('#wikiNext').addEventListener('click', () => step(1));
  renderList();
}

function matches(e) {
  if (filterCat !== 'alle' && e.cat !== filterCat) return false;
  if (!query) return true;
  return norm([e.name, e.alt, e.sym, e.text].join(' ')).includes(query);
}

function renderList() {
  const list = $('#wikiList');
  const html = [];
  order = [];
  for (const c of CATEGORIES) {
    const items = ENTRIES.filter(e => e.cat === c.id && matches(e));
    if (!items.length) continue;
    html.push(`<h3 class="wsec">${esc(c.name)}</h3>`);
    for (const e of items) {
      order.push(e.id);
      html.push(`<button class="wcard" data-id="${e.id}">
        <div class="wthumb">${e.ex ? renderNotation(e.ex, { small: true }) : geigeIcon()}</div>
        <div class="wtxt"><b>${esc(e.name)}</b><small>${esc(e.alt)}</small></div>
        <span class="lvl l${e.level}">${LEVELS[e.level]}</span>
      </button>`);
    }
  }
  list.innerHTML = (html.join('') || `<p class="wempty">Nichts gefunden. Probiere ein anderes Wort.</p>`) +
    `<p class="wcredit">Hörbeispiele: echte Geigenaufnahmen aus <i>VSCO 2 Community Edition</i> (Versilian Studios, CC0).</p>`;
}

function openEntry(id) {
  const e = ENTRIES.find(x => x.id === id); if (!e) return;
  stopExample();
  const cat = CATEGORIES.find(c => c.id === e.cat);
  const pos = order.indexOf(id);
  $('#wikiPrev').disabled = pos <= 0;
  $('#wikiNext').disabled = pos < 0 || pos >= order.length - 1;
  $('#wikiDetail').dataset.id = id;
  $('#wikiBody').innerHTML = `
    <div class="wd-cat">${esc(cat.name)} <span class="lvl l${e.level}">${LEVELS[e.level]}</span></div>
    <h2 class="wd-title">${esc(e.name)}</h2>
    <div class="wd-alt">${esc(e.alt)}</div>
    ${e.ex ? `
      <div class="wd-score">${renderNotation(e.ex)}</div>
      <div class="wd-play">
        <button class="primary small-inline" id="wdPlay"><svg viewBox="0 0 24 24"><path d="M8 5v14l11-7z"/></svg><span>Anhören</span></button>
        <button class="chip" id="wdSlow">Langsam</button>
      </div>` : ''}
    ${e.sym ? `<section class="wd-box"><h4>So sieht es in den Noten aus</h4><p>${esc(e.sym)}</p></section>` : ''}
    <section class="wd-box"><h4>${e.cat === 'geige' ? 'Was ist das?' : 'Was bedeutet das?'}</h4><p>${esc(e.text)}</p></section>
    <section class="wd-box"><h4>${e.cat === 'geige' ? 'Darauf achten' : 'So spielst du es'}</h4><ol>${e.how.map(h => `<li>${esc(h)}</li>`).join('')}</ol></section>
    ${e.tip ? `<section class="wd-tip"><span>💡</span><p>${esc(e.tip)}</p></section>` : ''}
    <a class="wd-video" href="https://www.youtube.com/results?search_query=${encodeURIComponent(e.video || 'Geige ' + e.name)}" target="_blank" rel="noopener">
      <svg viewBox="0 0 24 24"><path d="M21.6 7.2a2.5 2.5 0 0 0-1.8-1.8C18.2 5 12 5 12 5s-6.2 0-7.8.4A2.5 2.5 0 0 0 2.4 7.2 26 26 0 0 0 2 12a26 26 0 0 0 .4 4.8 2.5 2.5 0 0 0 1.8 1.8C5.8 19 12 19 12 19s6.2 0 7.8-.4a2.5 2.5 0 0 0 1.8-1.8A26 26 0 0 0 22 12a26 26 0 0 0-.4-4.8zM10 15V9l5.2 3z"/></svg>
      <span><b>Erklär-Videos ansehen</b><small>öffnet passende Videos auf YouTube</small></span>
    </a>`;
  if (e.ex) {
    const play = slow => {
      const btn = $('#wdPlay');
      if (btn.classList.contains('on') && !slow) { stopExample(); return; }
      btn.classList.add('on'); btn.querySelector('span').textContent = 'Stopp';
      btn.querySelector('svg').innerHTML = '<path d="M7 5h4v14H7zm6 0h4v14h-4z"/>';
      const notes = [...$('#wikiBody .wd-score').querySelectorAll('.note')];
      playExample(e.ex, {
        slow,
        onLoading: on => { const b = $('#wdPlay'); if (b) b.querySelector('span').textContent = on ? 'Lade Geige …' : 'Stopp'; },
        onNote: i => notes.forEach((n, k) => n.classList.toggle('playing', k === i)),
        onEnd: () => {
          notes.forEach(n => n.classList.remove('playing'));
          const b = $('#wdPlay'); if (b) { b.classList.remove('on'); b.querySelector('span').textContent = 'Anhören'; b.querySelector('svg').innerHTML = '<path d="M8 5v14l11-7z"/>'; }
        },
      });
    };
    $('#wdPlay').addEventListener('click', () => play(false));
    $('#wdSlow').addEventListener('click', () => play(true));
  }
  const d = $('#wikiDetail');
  d.classList.add('open');
  d.scrollTop = 0;
}

function closeEntry() {
  stopExample();
  $('#wikiDetail').classList.remove('open');
}

function step(dir) {
  const pos = order.indexOf($('#wikiDetail').dataset.id);
  const id = order[pos + dir];
  if (id) openEntry(id);
}

export function leaveWiki() { stopExample(); }

function geigeIcon() {
  return `<svg viewBox="0 0 24 24" class="wicon"><path d="M9 3c0 3 6 3 6 0M12 3v6M8.5 9h7c1 2-1 3-1 4s2 1.5 2 4.5c0 2.5-2 4.5-4.5 4.5S7.5 20 7.5 17.5c0-3 2-3.5 2-4.5s-2-2-1-4z"/></svg>`;
}
