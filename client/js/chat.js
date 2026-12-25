// v34: czat – w lobby (pole pod drużynami) i w grze: [Enter] do wszystkich, [T] tylko do swojej drużyny.
import { CREWS } from '/shared/config.js';
const $ = (id) => document.getElementById(id);
const MAX_LINES = 6, SHOW_MS = 14000;

export class Chat {
  constructor(net) {
    this.net = net; this.team = false;
    this.box = $('chatBox'); this.log = $('chatLog'); this.input = $('chatInput');
    this.input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); this.close(); }
      if (e.key === 'Enter') { e.preventDefault(); this.send(this.input, this.team); this.close(); }
    });
    this.input.addEventListener('blur', () => this.close());
    $('lobbyChatInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') this.send(e.target, false); });
    $('lobbyChatSend').onclick = () => { this.send($('lobbyChatInput'), false); $('lobbyChatInput').focus(); };
  }
  get open() { return !this.box.classList.contains('closed'); }
  send(el, team) {
    const text = el.value.trim(); el.value = '';
    if (text) this.net.send({ t: 'chat', text, team });
  }
  show(team) {
    this.team = team;
    this.input.placeholder = team ? 'Do drużyny… (Enter – wyślij, Esc – anuluj)' : 'Do wszystkich… (Enter – wyślij, Esc – anuluj)';
    this.box.classList.remove('closed'); this.box.classList.toggle('to-team', team);
    this.input.value = ''; this.input.focus();
  }
  close() { this.box.classList.add('closed'); this.input.value = ''; if (document.activeElement === this.input) this.input.blur(); }
  clear() { this.log.textContent = ''; $('lobbyChatLog').textContent = ''; this.close(); }
  // wiadomość z serwera – trafia do obu miejsc (po rundzie rozmowa jest dalej w lobby)
  add(m) {
    const row = () => {
      const el = document.createElement('div'), who = document.createElement('b'), said = document.createElement('span'); who.translate = said.translate = false; said.textContent = m.text; // nicku i wiadomości nie tłumaczymy
      who.className = m.team === 'police' ? 'pol' : m.team === 'thieves' ? 'thf' : '';
      if (m.crew != null) who.style.color = CREWS[m.crew].color; // v48
      who.textContent = m.from + ': '; el.append(m.only ? (m.crew != null ? '[ekipa] ' : '[drużyna] ') : '', who, said);
      return el;
    };
    const a = row(); this.log.append(a);
    setTimeout(() => a.classList.add('old'), SHOW_MS);
    while (this.log.children.length > MAX_LINES) this.log.firstChild.remove();
    const L = $('lobbyChatLog'); L.append(row());
    while (L.children.length > 40) L.firstChild.remove();
    L.scrollTop = L.scrollHeight;
  }
}
