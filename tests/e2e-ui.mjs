// ทดสอบหน้าเว็บจริงใน Chrome แบบคนกด: กดเพศ การฟอกไต กรอกช่อง เลือกยา กรอกขนาด เลือกตัวเลือก แก้ขนาด
// แล้วอ่านขนาดที่แนะนำ ป้ายเทียบคำสั่ง และข้อความ note บนจอ เทียบกับตัวคำนวณที่โหลดแยกใน Node
// และตรวจว่าไม่มีอะไรล้นจอที่ความกว้าง 300 ถึง 1280 px ถ่ายภาพจอไว้ที่ tmp/shots/
// น้ำหนักนอก 30 ถึง 150 kg และ SCr น้อยกว่า 0.4 ตั้งแต่ 10 หรือพิมพ์ 08 ต้องไม่มีผลใดบนจอจนกว่าจะกดยืนยัน (กดด้วยเมาส์และแป้นพิมพ์จริง)
// BMI ปกติแต่หนักน้อยกว่า IBW ต้องขึ้นให้เลือกน้ำหนักในสูตร แนะนำน้ำหนักจริง เลือก IBW แล้วค่าไต ขนาดยา และ note เปลี่ยนตาม แก้ตัวผู้ป่วยแล้วกลับทางที่แนะนำ
// พิมพ์ช่องใดแล้วกดปุ่มหรือตัวเลือกต่อทันที ต้องติดตั้งแต่ครั้งแรก
// ใช้: node tests/e2e-ui.mjs [จำนวนโจทย์สุ่ม=300] [ส่วน]   ไม่ใส่ส่วน = ทุกส่วน รันพร้อมกันทีละ 5 (ต้องมี Google Chrome ที่ตำแหน่งปกติของ macOS)
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadEngine, SAFE, BAD } from './run-engine.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..');
const url = process.env.E2E_URL || pathToFileURL(join(root, 'index.html')).href;
const shots = join(root, 'tmp', 'shots'); mkdirSync(shots, { recursive: true });
const E = loadEngine();
const N = Number(process.argv[2] || 300);
const PARTS = ['สุ่ม1', 'สุ่ม2', 'สุ่ม3', 'SCr', 'น้ำหนักในสูตร', 'ยาใหม่', 'น้ำหนัก', 'ล้นจอ', 'คลิกแรก', 'ล้างข้อมูล'], PART = process.argv[3];
if (PART && !PARTS.includes(PART)) { console.log(`ไม่มีส่วน ${PART} มี ${PARTS.join(' ')}`); process.exit(2); }
if (!PART) { // แต่ละส่วนเป็นโปรเซสของตัวเอง มี Chrome ของตัวเอง
  const queue = [...PARTS], out = {}; let failed = 0;
  const work = async () => {
    for (let p; (p = queue.shift());) await new Promise(done => {
      const c = spawn(process.execPath, [fileURLToPath(import.meta.url), String(N), p]); out[p] = '';
      for (const s of [c.stdout, c.stderr]) s.on('data', d => { out[p] += d; });
      c.on('close', code => { if (code) failed++; done(); });
    });
  };
  await Promise.all(Array.from({ length: 5 }, work));
  for (const p of PARTS) console.log(`[${p}] ${out[p].trim()}`);
  console.log(failed ? `ล้ม ${failed} ส่วน` : `ผ่านทุกส่วน ${PARTS.length} ส่วน`);
  process.exit(failed ? 1 : 0);
}
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const sleep = ms => new Promise(r => setTimeout(r, ms));
// macOS ปิด Chrome ที่ไม่มีหน้าต่างราววินาทีที่ 32 (สาเหตุกับที่ตั้งค่า อยู่หัวไฟล์ ลองกด.mjs ของสกิล ui-design) load() จึงเปิดตัวใหม่ก่อนถึงเวลา
let chrome, ws, born, dir, seq = 0; const waiting = new Map(), pageErrors = [];
// ปิด Chrome แล้วลบโปรไฟล์ชั่วคราว ไม่งั้นค้างใน $TMPDIR รอบละหลายสิบ MB ต้องรอปิดจริงก่อนลบ
async function stopChrome() {
  if (!chrome) return;
  const old = chrome, gone = new Promise(r => old.once('exit', r)), mine = ws; chrome = null; ws = null;
  if (mine) mine.close(); old.kill(); await Promise.race([gone, sleep(3000)]);
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
process.on('exit', () => chrome && chrome.kill()); // ตัวทดสอบล้มกลางทางก็ไม่ทิ้ง Chrome ค้าง
async function startChrome() {
  await stopChrome();
  dir = mkdtempSync(join(tmpdir(), 'renal-e2e-'));
  born = Date.now();
  chrome = spawn(CHROME, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`,
    '--disable-gpu', '--no-first-run', '--hide-scrollbars', 'about:blank'], { stdio: 'ignore' });
  let page = null;
  for (let i = 0; i < 100 && !page; i++) {
    try { // Chrome เขียนพอร์ตที่ได้ลงไฟล์นี้ รันหลายชุดพร้อมกันได้ไม่ชนกัน
      const port = readFileSync(join(dir, 'DevToolsActivePort'), 'utf8').split('\n')[0];
      page = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page');
    } catch { /* starting */ }
    if (!page) await sleep(100);
  }
  if (!page) throw new Error('Chrome did not start');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  const mine = ws;
  mine.addEventListener('close', () => { if (ws === mine) { console.log('Chrome ปิดตัวกลางทาง ผลรอบนี้ใช้ไม่ได้ ให้รันใหม่'); process.exit(2); } });
  await new Promise(r => ws.addEventListener('open', r, { once: true }));
  ws.addEventListener('message', e => {
    const m = JSON.parse(e.data);
    if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); }
    if (m.method === 'Runtime.exceptionThrown') pageErrors.push(m.params.exceptionDetails.exception?.description || m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') pageErrors.push(m.params.args.map(a => a.value).join(' '));
  });
  await send('Runtime.enable');
  await send('Page.enable');
}
const send = (method, params = {}) => new Promise(res => { const id = ++seq; waiting.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
const ev = async expr => {
  const r = await send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
  if (r.result.exceptionDetails) throw new Error(r.result.exceptionDetails.exception?.description || 'eval error');
  return r.result.result.value;
};
await startChrome();
async function load(width = 1280, height = 900, query = '') {
  if (Date.now() - born > 10000) await startChrome();
  await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: width < 700 });
  await send('Page.navigate', { url: url + query });
  for (let i = 0; i < 50; i++) { if (await ev('document.readyState') === 'complete') break; await sleep(100); }
  await ev('document.fonts.ready.then(() => true)');
  await ev(H);
}
async function shot(name, width) {
  const h = await ev('Math.ceil(document.documentElement.scrollHeight)');
  await send('Emulation.setDeviceMetricsOverride', { width, height: Math.min(h, 7000), deviceScaleFactor: 1, mobile: width < 700 });
  const r = await send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true });
  writeFileSync(join(shots, name), Buffer.from(r.result.data, 'base64'));
}

// เมาส์และแป้นพิมพ์จริงผ่าน Chrome: กดลง ช่องเดิมเสียโฟกัส (ยิง change) แล้วค่อยปล่อย el.click() มองไม่เห็นปุ่มที่ถูกแทนที่ระหว่างกด
async function realClick(sel, times = 1, fx = 0.5, fy = 0.5) { // fx fy = ตำแหน่งในปุ่ม
  const at = await ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); if (!el || el.closest('[hidden]')) return null; el.scrollIntoView({ block: 'center' }); const b = el.getBoundingClientRect(); return [b.left + b.width * ${fx}, b.top + b.height * ${fy}]; })()`);
  if (!at) return false;
  for (let i = 1; i <= times; i++) for (const type of ['mousePressed', 'mouseReleased']) await send('Input.dispatchMouseEvent', { type, x: at[0], y: at[1], button: 'left', clickCount: i });
  return true;
}
const KEYS = { Tab: 9, Enter: 13, Backspace: 8, ArrowDown: 40, ArrowUp: 38 };
async function realKey(key) {
  for (const type of ['keyDown', 'keyUp']) await send('Input.dispatchKeyEvent', { type, key, code: key, windowsVirtualKeyCode: KEYS[key], ...(key === 'Enter' && type === 'keyDown' ? { text: '\r' } : {}) });
}
async function realType(sel, text) {
  await ev(`(() => { const el = document.querySelector(${JSON.stringify(sel)}); el.scrollIntoView({ block: 'center' }); el.focus(); el.select(); })()`);
  if (!text) { await realKey('Backspace'); return; }
  for (const ch of text) await send('Input.insertText', { text: ch });
}
// จับสิ่งที่จะส่งเข้าชีตสถิติ และย่นเวลารอ 8 วินาทีเหลือ 1 วินาที
const SPY = `(() => { window.__sent = []; logSend = (kind, d) => __sent.push([kind, d.event, d.weight ?? d.crcl]); const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => wait(f, ms === 8000 ? 1000 : ms, ...a); return true; })()`;
// เลขกับหน่วย หรือช่วงน้ำหนักกับ SCr ที่หักคนละบรรทัดในกล่อง วัดจากตำแหน่งตัวหนังสือจริง
const CUT = `(sel => {
  const out = [], walk = document.createTreeWalker(document.querySelector(sel), NodeFilter.SHOW_TEXT);
  for (let n; (n = walk.nextNode());) for (const m of n.data.matchAll(/\\(30 ถึง 150 (kg|กก\\.)\\)|\\(0\\.4 ถึงน้อยกว่า 10 mg\\/dL\\)|[\\d.]+ (kg|กก\\.|mg\\/dL)|ยืนยันแล้วว่าถูกต้อง/g)) {
    const r = document.createRange(); r.setStart(n, m.index); r.setEnd(n, m.index + m[0].length);
    if (new Set([...r.getClientRects()].map(b => Math.round(b.top))).size > 1) out.push(m[0]);
  }
  return out;
})`;
// ของที่ล้นจอหรือตัวหนังสือที่โดนตัด
const OVERFLOW = `(() => {
  const W = document.documentElement.clientWidth, out = [];
  if (document.documentElement.scrollWidth > W) out.push('หน้ากว้างเกินจอ ' + document.documentElement.scrollWidth);
  for (const el of document.querySelectorAll('body *')) {
    const b = el.getBoundingClientRect();
    if (b.width && (b.right > W + 0.5 || b.left < -0.5)) out.push((el.id || el.className || el.tagName) + ' ล้นขวา ' + Math.round(b.right));
    if ((el.matches('input, select, .rmain, .kbig b, .note') ) && el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'auto') out.push((el.id || el.className) + ' ตัวหนังสือโดนตัด');
  }
  return out.slice(0, 5);
})()`;

// ตัวช่วยที่รันในหน้า: ทำแบบคนกด (คลิกปุ่ม พิมพ์ช่องแล้วยิง input change)
const H = String.raw`
  window.__t = {
    click(sel) { const el = document.querySelector(sel); if (!el) throw new Error('ไม่เจอ ' + sel); el.click(); },
    type(sel, v) { const el = document.querySelector(sel); if (!el) throw new Error('ไม่เจอ ' + sel); el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); },
    pick(sel, v) { const el = document.querySelector(sel); if (!el) throw new Error('ไม่เจอ ' + sel); el.value = String(v); el.dispatchEvent(new Event('change', { bubbles: true })); },
    radio(card, key, v) { const el = document.querySelector('[data-card="' + card + '"] input[data-choice="' + key + '"][value="' + v + '"]'); if (!el) return false; el.click(); return true; },
    cwPick(v) { const el = document.querySelector('#kBody [data-cw][value="' + v + '"]'); if (!el) return false; el.click(); return true; },
    read(card) {
      const c = document.querySelector('[data-card="' + card + '"]');
      const q = s => c.querySelector(s);
      return {
        rec: q('.rmain') ? q('.rmain').dataset.full : null,
        verdict: q('.verdict') ? q('.verdict').className.replace('verdict', '').trim() : null,
        flags: [...c.querySelectorAll('.flag')].map(f => f.className.replace('flag', '').trim()),
        nodata: !!q('.verdict.nodata'),
        choices: [...c.querySelectorAll('[data-choice]:checked')].map(i => i.dataset.choice + '=' + i.value).sort(),
        note: document.querySelector('#noteCard').hidden ? null : document.querySelector('#note').textContent,
        assess: document.querySelector('#assessDate').value, scrDate: document.querySelector('#scrDate').value,
        crclShown: document.querySelector('.kbig b') ? document.querySelector('.kbig b').textContent : null,
        cw: [...document.querySelectorAll('#kBody [data-cw]')].map(i => i.value + (i.checked ? '*' : '')),
      };
    },
    gate() {
      const seen = s => { const el = document.querySelector(s); return !!el && !el.closest('[hidden]'); };
      return { wait: [seen('#weightOk'), seen('#scrOk')], kidney: seen('#kCard'), note: seen('#noteCard'), results: document.querySelectorAll('[data-result] *').length };
    },
  }; true`;

// โจทย์สุ่ม (ค่าที่คำนวณได้ทั้งหมด)
let s = 20261108; const rnd = () => (s = (s * 1103515245 + 12345) % 2147483648) / 2147483648;
const pick = a => a[Math.floor(rnd() * a.length)];
const step = (lo, hi, st) => Math.round((lo + Math.floor(rnd() * ((hi - lo) / st + 1)) * st) * 1000) / 1000;
const DR = Object.keys(E.DRUGS);
function makeCase(i) {
  const dial = pick(['none', 'none', 'none', 'HD', 'CAPD', 'APD']);
  const drug = DR[i % DR.length];
  const std = E.DRUGS[drug].std;
  const u = pick(std);
  const po = drug === 'acyclovir_po';
  const gram = E.DRUGS[drug].unit === 'g';
  const height = step(140, 195, 1), normal = rnd() < 0.3; // 3 ใน 10 คน BMI 18 ถึง 25.5 ให้เจอกรณีหนักน้อยกว่า IBW มากพอ
  const ordD = drug === 'acyclovir' ? step(150, 1200, 50) : po ? pick([u[0], 200, 400, 800]) : gram ? pick([u[0], u[0], 4.5, 3.375, 2.25]) : pick([u[0], u[0], drug.startsWith('amoxclav') ? 875 : 2000, 500]);
  return {
    p: { sex: pick(['M', 'F']), age: step(18, 99, 1), weight: normal ? Math.round(step(18, 25.5, 0.1) * (height / 100) ** 2 * 10) / 10 : step(30, 180, 0.1), height, scr: rnd() < 0.15 ? pick([step(0.2, 0.39, 0.01), step(10, 20, 0.1)]) : step(0.4, 9.99, 0.01), dial },
    item: { drug, usual: { d: u[0], q: u[1] }, ordered: { d: ordD, q: po ? pick([u[1], E.FIVE_DAILY, 8, 12]) : pick([u[1], 8, 12, 24]) }, sel: {}, edit: null, severe: null, liver: rnd() < 0.3 },
    clickStd: !E.DRUGS[drug].stdOnly || rnd() < 0.7, // ยาที่ขนาดปกติเป็นปุ่ม บางโจทย์ไม่กด ให้ขนาดปกติตามที่สั่งเอง
    cwIBW: rnd() < 0.5, choose: rnd() < 0.5, edit: rnd() < 0.15 ? { d: gram ? step(0.5, 4.5, 0.125) : step(100, 1500, 50), q: pick([12, 24]) } : null,
  };
}

let checked = 0, bad = 0;
const stat = { note: 0, rec: 0, nodata: 0, choice: 0, alt: 0, edit: 0, confirm: 0, confirmScr: 0, cw: 0, cwIBW: 0, dial: {}, drug: {} };
const fail = (msg, extra) => { bad++; if (bad <= 15) console.log('ไม่ตรง', msg, extra ? JSON.stringify(extra) : ''); };
const mine = PART.startsWith('สุ่ม') ? Array.from({ length: N }, (_, i) => makeCase(i)).filter((_, i) => i % 3 === Number(PART.slice(-1)) - 1) : []; // โจทย์ชุดเดียวกัน แบ่ง 3 ส่วน
for (const c of mine) {
  await load(1280);
  const card = await ev('Number(document.querySelector("[data-card]").dataset.card)');
  await ev(`__t.click('button[data-sex="${c.p.sex}"]')`);
  await ev(`__t.click('button[data-dial="${c.p.dial}"]')`);
  await ev(`__t.type('#age', '${c.p.age}')`); await ev(`__t.type('#height', '${c.p.height}')`); await ev(`__t.type('#weight', '${c.p.weight}')`);
  if (c.p.dial === 'none') await ev(`__t.type('#scr', '${c.p.scr}')`);
  const askW = c.p.weight < 30 || c.p.weight > 150, askS = c.p.dial === 'none' && (c.p.scr < 0.4 || c.p.scr >= 10), need = askW || askS, g = await ev('__t.gate()');
  if (g.wait[0] !== askW || g.wait[1] !== askS || g.kidney === need || g.note === need || (g.results > 0) === need) fail('การรอยืนยันน้ำหนักหรือ SCr', { p: c.p, g });
  if (askW && g.wait[0]) { await ev(`__t.click('#weightOk')`); stat.confirm++; }
  if (askS && g.wait[1]) { await ev(`__t.click('#scrOk')`); stat.confirmScr++; }
  const p = Object.assign({}, c.p, { scr: c.p.dial === 'none' ? c.p.scr : NaN });
  if (E.kidney(p).light) { stat.cw++; if (c.cwIBW && await ev(`__t.cwPick('IBW')`)) { p.cwPick = 'IBW'; stat.cwIBW++; } }
  await ev(`__t.pick('[data-card="${card}"] [data-f="drug"]', '${c.item.drug}')`);
  if (c.item.drug !== 'ceftriaxone') c.item.liver = false; // ช่องตับมีเฉพาะการ์ด ceftriaxone
  if (c.item.liver) await ev(`__t.click('[data-card="${card}"] [data-f="liver"]')`);
  if (E.DRUGS[c.item.drug].stdOnly) {
    // ขนาดปกติเป็นปุ่มอย่างเดียว กรอกขนาดที่สั่งก่อน แล้วกดปุ่มขนาดปกติ (หรือไม่กด ให้ตามที่สั่ง)
    await ev(`__t.type('[data-card="${card}"] [data-f="od"]', '${c.item.ordered.d}')`);
    await ev(`__t.pick('[data-card="${card}"] [data-f="oq"]', '${c.item.ordered.q}')`);
    if (c.clickStd) {
      const ix = E.DRUGS[c.item.drug].std.findIndex(s => s[0] === c.item.usual.d && s[1] === c.item.usual.q);
      await ev(`__t.click('[data-card="${card}"] button[data-std="${ix}"]')`);
    } else c.item.usual = { d: c.item.ordered.d, q: c.item.ordered.q };
  } else {
    await ev(`__t.type('[data-card="${card}"] [data-f="ud"]', '${c.item.usual.d}')`);
    await ev(`__t.pick('[data-card="${card}"] [data-f="uq"]', '${c.item.usual.q}')`);
    await ev(`__t.type('[data-card="${card}"] [data-f="od"]', '${c.item.ordered.d}')`);
    await ev(`__t.pick('[data-card="${card}"] [data-f="oq"]', '${c.item.ordered.q}')`);
  }
  // ผลจากตัวคำนวณ ตัวเลือกแนะนำก่อน แล้วสลับตัวเลือกที่ไม่แนะนำถ้าสุ่มได้
  const k = E.kidney(p);
  if (!k.ok) { fail('คำนวณค่าไตไม่ได้ทั้งที่ค่าอยู่ในช่วง', c); continue; }
  let res = E.drugRec(c.item, k);
  if (c.choose && res.choices.length) {
    for (const ch of res.choices) {
      const alt = ch.opts.find(o => !o.rec);
      if (alt && await ev(`__t.radio(${card}, '${ch.key}', '${alt.v}')`)) c.item.sel[ch.key] = alt.v;
    }
    res = E.drugRec(c.item, k);
  }
  if (c.edit && res.reg && !res.nodata) {
    await ev(`document.querySelector('[data-card="${card}"] details[data-edit]').open = true`);
    if (res.reg.q !== null) await ev(`__t.pick('[data-card="${card}"] [data-f="eq"]', '${c.edit.q}')`);
    await ev(`__t.type('[data-card="${card}"] [data-f="ed"]', '${c.edit.d}')`);
    c.item.edit = { d: c.edit.d, q: res.reg.q === null ? null : c.edit.q };
    res = E.drugRec(c.item, k);
  }
  const got = await ev(`__t.read(${card})`);
  checked++;
  stat.note += got.note ? 1 : 0; stat.rec += got.rec ? 1 : 0; stat.nodata += got.nodata ? 1 : 0;
  stat.choice += got.choices.length ? 1 : 0; stat.alt += Object.keys(c.item.sel).length ? 1 : 0; stat.edit += c.item.edit ? 1 : 0;
  stat.dial[c.p.dial] = (stat.dial[c.p.dial] || 0) + 1; stat.drug[c.item.drug] = (stat.drug[c.item.drug] || 0) + 1;
  const P2 = Object.assign({}, p, { assessDate: got.assess, scrDate: got.scrDate });
  const wantNote = E.buildNote(P2, k, [{ item: c.item, res }]);
  if (k.dial === 'none' && got.crclShown !== k.crcl.toFixed(1)) fail('CrCl บนจอ', { case: c, got: got.crclShown, want: k.crcl });
  const wantCw = k.light ? ['TBW', 'IBW'].map(v => v + (k.key === v ? '*' : '')) : [];
  if (JSON.stringify(got.cw) !== JSON.stringify(wantCw)) fail('กล่องเลือกน้ำหนักในสูตร', { case: c, got: got.cw, want: wantCw });
  if (res.nodata) { if (!got.nodata) fail('ควรขึ้นยังไม่รองรับ', c); }
  else if (got.rec !== E.regText(c.item.drug, res.reg)) fail('ขนาดที่แนะนำบนจอ', { case: c, got: got.rec, want: E.regText(c.item.drug, res.reg) });
  if (got.note !== wantNote) fail('note', { case: c, got: got.note, want: wantNote });
  if (got.note && (!SAFE.test(got.note) || BAD.test(got.note))) fail('note มีอักษรต้องห้ามหรือคำว่า undefined NaN', got.note);
  const wantVerdict = res.nodata ? 'nodata' : res.status;
  if (got.verdict !== wantVerdict) fail('แถบสรุปผล', { case: c, got: got.verdict, want: wantVerdict });
  const wantFlags = res.flags.map(f => f.color);
  if (JSON.stringify(got.flags) !== JSON.stringify(wantFlags)) fail('ป้ายเตือน', { case: c, got: got.flags, want: wantFlags });
  const wantChoices = res.choices.map(ch => `${ch.key}=${ch.value}`).sort();
  if (JSON.stringify(got.choices) !== JSON.stringify(wantChoices)) fail('ตัวเลือก', { case: c, got: got.choices, want: wantChoices });
}
if (mine.length) console.log(`กดหน้าเว็บ ${checked} โจทย์ ไม่ตรง ${bad}`);
if (mine.length) console.log(`อ่านได้จริง: note ${stat.note} ขนาดที่แนะนำ ${stat.rec} ยังไม่รองรับ ${stat.nodata} มีตัวเลือก ${stat.choice} กดตัวเลือกที่ไม่แนะนำ ${stat.alt} แก้ขนาด ${stat.edit} กดยืนยันน้ำหนัก ${stat.confirm} กดยืนยัน SCr ${stat.confirmScr} หนักน้อยกว่า IBW ${stat.cw} กดเลือก IBW ${stat.cwIBW} การฟอก ${JSON.stringify(stat.dial)} ยา ${JSON.stringify(stat.drug)}`);
if (mine.length >= 90 && !stat.cwIBW) { bad++; console.log('ไม่มีโจทย์ที่กดเลือก IBW เลย ถือว่าล้ม'); }
if (stat.note < checked || stat.rec + stat.nodata < checked) { bad++; console.log('มีโจทย์ที่อ่านผลบนจอไม่ได้ ถือว่าล้ม'); }

// ปุ่มล้างข้อมูล: กดครั้งแรกยังไม่ล้าง กดซ้ำทันที (ดับเบิลคลิก) ยังไม่ล้าง กดครั้งที่สองหลังครึ่งวินาทีล้างทั้งหมด ปล่อยไว้ 4 วินาทีปุ่มกลับเป็นเหมือนเดิม
if (PART === 'ล้างข้อมูล') {
  await load(390, 900, '?example=1');
  const st = () => ev(`({ age: document.querySelector('#age').value, height: document.querySelector('#height').value, weight: document.querySelector('#weight').value, scr: document.querySelector('#scr').value,
    sex: [...document.querySelectorAll('button[data-sex][aria-pressed="true"]')].length, dial: document.querySelector('button[data-dial][aria-pressed="true"]').dataset.dial,
    kHidden: document.querySelector('#kCard').hidden, noteHidden: document.querySelector('#noteCard').hidden,
    cards: [...document.querySelectorAll('[data-card] [data-f="drug"]')].map(s => s.value), label: document.querySelector('#clear').textContent })`);
  const s0 = await st();
  await ev(`__t.click('#clear')`); const s1 = await st();
  await ev(`__t.click('#clear')`); const s2 = await st();
  await sleep(600); await ev(`__t.click('#clear')`); const s3 = await st();
  await load(390, 900, '?example=1'); await ev(`__t.click('#clear')`); await sleep(4300); const s4 = await st();
  const okClear = s0.age === '72' && s0.cards.length === 2
    && s1.age === '72' && s1.label === 'กดอีกครั้งเพื่อล้างทั้งหมด'
    && s2.age === '72'
    && s3.age === '' && s3.height === '' && s3.weight === '' && s3.scr === '' && s3.sex === 0 && s3.dial === 'none'
    && s3.kHidden && s3.noteHidden && JSON.stringify(s3.cards) === '["cefazolin"]' && s3.label === 'ล้างข้อมูล'
    && s4.age === '72' && s4.label === 'ล้างข้อมูล';
  if (!okClear) fail('ปุ่มล้างข้อมูล', { s0, s1, s2, s3, s4 });
  console.log(`ปุ่มล้างข้อมูล ${okClear ? 'ผ่าน' : 'ไม่ผ่าน'} (กดครั้งเดียวไม่ล้าง ดับเบิลคลิกไม่ล้าง กด 2 ครั้งล้างครบ ปล่อย 4 วินาทีกลับเหมือนเดิม)`);
}

// ยืนยันน้ำหนักนอก 30 ถึง 150 kg (พี่สั่ง 2027-01-02 เกณฑ์และวิธีเดียวกับหน้ายาหยด)
if (PART === 'น้ำหนัก') {
  let n = 0, nBad = 0;
  const wok = (cond, msg, got) => { n++; if (!cond) { nBad++; fail(`ยืนยันน้ำหนัก: ${msg}`, got); } };
  const wst = () => ev(`(() => {
    const el = s => document.querySelector(s), seen = s => !!el(s) && !el(s).closest('[hidden]'), txt = s => seen(s) ? el(s).textContent.replace(/\\s+/g, ' ').trim() : '';
    return { box: !seen('#confirmMsg') ? 'ไม่มี' : seen('#weightOk') ? 'รอ' : 'ยืนยันแล้ว', text: txt('#confirmMsg'), btn: txt('#weightOk'), stop: txt('#pMsg'),
      kidney: seen('#kCard'), crcl: txt('.kbig b'), note: seen('#noteCard') ? el('#note').textContent : '', results: document.querySelectorAll('[data-result] *').length,
      stat: logPend.rows ? logPend.rows.length : 0, state: JSON.stringify(STATE), open: document.querySelectorAll('details[open]').length };
  })()`);
  const crcl = w => E.kidney({ sex: 'M', age: 70, height: 165, scr: 1.5, dial: 'none', weight: w }).crcl.toFixed(1);
  const isWait = (s, w) => s.box === 'รอ' && s.text.includes(`${w} kg อยู่นอกช่วง`) && s.text.includes('30 ถึง 150 kg') && s.btn.includes(`${w} kg`) && !s.stop && !s.kidney && !s.note && !s.results && !s.stat;
  const isDone = (s, w) => s.box === 'ยืนยันแล้ว' && s.text.includes(`${w} kg อยู่นอกช่วง`) && s.text.includes('ยืนยันแล้วว่าถูกต้อง') && s.crcl === crcl(w) && s.note.includes(`น้ำหนัก ${w.toFixed(1)} kg`) && s.results > 0 && s.stat > 0;
  const fresh = async (width = 390) => {
    await load(width);
    await ev("document.getElementById('ck-loader')?.remove()"); // หน้ารอโหลดไก่บังเมาส์จริง
    await ev(`__t.click('button[data-sex="M"]'); __t.type('#age', '70'); __t.type('#height', '165'); __t.type('#scr', '1.5'); true`);
  };
  let s;
  // ขอบทุกด้าน
  await fresh();
  for (const [w, kind] of [['19.9', 'หยุด'], ['20', 'รอ'], ['29.9', 'รอ'], ['30', 'ผ่าน'], ['65', 'ผ่าน'], ['150', 'ผ่าน'], ['150.04', 'รอ'], ['150.1', 'รอ'], ['165', 'รอ'], ['250', 'รอ'], ['250.1', 'หยุด']]) {
    await realType('#weight', w); s = await wst();
    wok(kind === 'รอ' ? isWait(s, w) : kind === 'ผ่าน' ? s.box === 'ไม่มี' && s.crcl === crcl(+w) && s.note && s.stat > 0
      : s.box === 'ไม่มี' && s.stop.includes('20 ถึง 250 kg') && !s.kidney && !s.note && !s.stat, `${w} kg ควร${kind}`, s);
  }
  // พิมพ์แล้วกดยืนยันเลยครั้งเดียว ต้องขึ้นผล
  await realType('#weight', '65'); await realType('#weight', '165');
  await realClick('#weightOk'); s = await wst(); wok(isDone(s, 165), 'พิมพ์ 65 เป็น 165 แล้วกดครั้งเดียว ต้องขึ้นผล', s);
  const single = s;
  // แก้ช่องอื่นไม่ต้องยืนยันใหม่ เปลี่ยนเป็น HD ชื่อช่องในข้อความเปลี่ยนตาม
  await realType('#age', '71'); s = await wst(); wok(s.box === 'ยืนยันแล้ว' && s.kidney && s.crcl && s.crcl !== crcl(165), 'แก้อายุแล้วไม่ถามซ้ำ', s);
  await ev(`__t.click('button[data-dial="HD"]')`); s = await wst(); wok(s.box === 'ยืนยันแล้ว' && s.text.includes('น้ำหนักหลังฟอก 165 kg') && s.note, 'เปลี่ยนเป็น HD ไม่ถามซ้ำ', s);
  await ev(`__t.click('button[data-dial="none"]')`); await realType('#age', '70'); s = await wst(); wok(isDone(s, 165), 'กลับเป็นไม่ฟอกไต', s);
  // แก้น้ำหนักต้องยืนยันใหม่ทุกครั้ง แม้กลับมาเลขเดิมหรือลบแล้วพิมพ์ใหม่
  await realType('#weight', '166'); s = await wst(); wok(isWait(s, '166'), 'เปลี่ยนเป็น 166 ต้องถามใหม่', s);
  await realType('#weight', '165'); s = await wst(); wok(isWait(s, '165'), 'กลับมา 165 ต้องถามใหม่', s);
  await realClick('#weightOk'); await realType('#weight', ''); s = await wst(); wok(s.box === 'ไม่มี' && s.stop.includes('กรอกน้ำหนัก') && !s.note, 'ลบน้ำหนัก', s);
  await realType('#weight', '165'); s = await wst(); wok(isWait(s, '165'), 'ลบแล้วพิมพ์ 165 ต้องถามใหม่', s);
  // ตัวอย่าง และล้างข้อมูล
  await realClick('#weightOk'); await realClick('#example'); s = await wst(); wok(s.box === 'ไม่มี' && s.kidney && s.note.includes('55.0 kg'), 'ลองตัวอย่างหลังยืนยัน', s);
  await realType('#weight', '165'); await realClick('#weightOk'); await realClick('#clear'); await sleep(600); await realClick('#clear');
  s = await wst(); wok(s.box === 'ไม่มี' && !s.kidney && !s.stop, 'ล้างข้อมูลแล้วกล่องหาย', s);
  await ev(`__t.click('button[data-sex="M"]'); __t.type('#age', '70'); __t.type('#height', '165'); __t.type('#scr', '1.5'); true`);
  await realType('#weight', '165'); s = await wst(); wok(isWait(s, '165'), 'คนถัดไปหลังล้างข้อมูล ต้องถามใหม่', s);
  // ดับเบิลคลิกต้องได้ผลเท่ากดครั้งเดียว ไม่ไปโดนปุ่มอื่นที่เลื่อนขึ้นมาแทน
  await fresh(); await realType('#weight', '165'); await realClick('#weightOk', 2); s = await wst();
  wok(isDone(s, 165) && s.state === single.state && s.open === single.open, 'ดับเบิลคลิก', s);
  // แป้นพิมพ์: กด Tab จากช่องน้ำหนักไปถึงปุ่ม แล้วกด Enter
  await fresh(); await realType('#weight', '165');
  let tabs = 0; while (tabs < 20 && await ev('document.activeElement.id') !== 'weightOk') { await realKey('Tab'); tabs++; }
  await realKey('Enter'); s = await wst(); wok(tabs < 20 && isDone(s, 165), 'กด Tab ไปที่ปุ่มแล้วกด Enter', { tabs, ...s });
  // ฟอกไตทุกแบบใช้กติกาเดียวกัน
  for (const dial of ['HD', 'CAPD', 'APD']) {
    await fresh(); await ev(`__t.click('button[data-dial="${dial}"]')`); await realType('#weight', '165'); s = await wst();
    wok(isWait(s, '165') && s.text.includes('น้ำหนักหลังฟอก') === (dial === 'HD'), `${dial} ต้องถามก่อน`, s);
    await realClick('#weightOk'); s = await wst(); wok(s.box === 'ยืนยันแล้ว' && s.kidney && s.note.includes('165.0 kg') && s.results > 0, `${dial} ยืนยันแล้วขึ้นผล`, s);
  }
  // สถิติ: ระหว่างรอไม่ส่งอะไร แม้ค่าก่อนหน้า (65) ที่คำนวณได้ยังรอส่งอยู่ ยืนยันแล้วส่งครั้งเดียวด้วยค่าที่ยืนยัน
  await fresh(); await ev(SPY); await realType('#weight', '65'); await realType('#weight', '165'); await sleep(1400);
  const before = await ev('__sent'); await realClick('#weightOk'); await sleep(1400); const after = await ev('__sent');
  wok(before.length === 0 && JSON.stringify(after) === JSON.stringify([['renal', 'คำนวณ', Number(crcl(165))]]), 'สถิติ', { before, after });
  // หน้าตา: แดงตอนรอ ส้มหลังยืนยัน ปุ่มสูงพอให้นิ้วกด ตัวหนังสือไม่เล็กกว่า 13 px เลขกับหน่วยไม่หักคนละบรรทัด ไม่ล้นจอ
  for (const width of [300, 320, 390, 1280]) {
    await fresh(width); if (width === 300) await ev(`__t.click('button[data-dial="HD"]')`); // ชื่อช่องยาวสุดบนจอแคบสุด
    await realType('#weight', '150.04');
    for (const when of ['รอ', 'ยืนยันแล้ว']) {
      if (when === 'ยืนยันแล้ว') await realClick('#weightOk');
      const r = await ev(`(() => { const b = document.querySelector('#weightOk'), els = [...document.querySelectorAll('#confirmMsg *')]; return { h: b ? b.getBoundingClientRect().height : null, font: Math.min(...els.map(e => parseFloat(getComputedStyle(e).fontSize))), red: getComputedStyle(document.querySelector('#confirmMsg .lab')).backgroundColor === 'rgb(220, 38, 38)', cut: ${CUT}('#confirmMsg'), over: ${OVERFLOW} }; })()`);
      wok((when === 'รอ' ? r.h >= 44 : r.h === null) && r.red === (when === 'รอ') && r.font >= 13 && !r.cut.length && !r.over.length, `หน้าตาตอน${when} จอ ${width}`, r);
      if ([390, 1280].includes(width)) await shot(`weight-${when === 'รอ' ? 'wait' : 'ok'}-${width}.png`, width);
    }
  }
  console.log(`ยืนยันน้ำหนัก ${n} ข้อ ไม่ผ่าน ${nBad}`);
}

// ยืนยัน SCr ที่พบไม่บ่อย และกรณีที่ต้องยืนยันทั้งน้ำหนักและ SCr (พี่สั่ง 2027-01-02)
if (PART === 'SCr') {
  let n = 0, nBad = 0;
  const sok = (cond, msg, got) => { n++; if (!cond) { nBad++; fail(`ยืนยัน SCr: ${msg}`, got); } };
  const sst = () => ev(`(() => {
    const el = s => document.querySelector(s), seen = s => !!el(s) && !el(s).closest('[hidden]'), txt = s => seen(s) ? el(s).textContent.replace(/\\s+/g, ' ').trim() : '';
    return { wait: [seen('#weightOk') && 'น้ำหนัก', seen('#scrOk') && 'SCr'].filter(Boolean).join('+'), box: seen('#confirmMsg'), head: txt('#confirmMsg .lab'), text: txt('#confirmMsg'), btn: txt('#scrOk'), stop: txt('#pMsg'),
      off: [...document.querySelectorAll('#confirmMsg button:disabled')].map(b => b.textContent.trim()), kidney: seen('#kCard'), crcl: txt('.kbig b'), note: seen('#noteCard') ? el('#note').textContent : '',
      results: document.querySelectorAll('[data-result] *').length, stat: logPend.rows ? logPend.rows.length : 0, state: JSON.stringify(STATE), open: document.querySelectorAll('details[open]').length };
  })()`);
  const crcl = (scr, w = 65) => E.kidney({ sex: 'M', age: 70, height: 165, scr, dial: 'none', weight: w }).crcl.toFixed(1);
  const quiet = s => !s.stop && !s.kidney && !s.note && !s.results && !s.stat;
  const shown = (s, scr, w = 65) => !s.wait && s.crcl === crcl(scr, w) && s.note.includes(`SCr ${scr.toFixed(2)} mg/dL`) && s.results > 0 && s.stat > 0;
  const fresh = async (width = 390, weight = '65') => {
    await load(width);
    await ev("document.getElementById('ck-loader')?.remove()");
    await ev(`__t.click('button[data-sex="M"]'); __t.type('#age', '70'); __t.type('#height', '165'); __t.type('#weight', '${weight}'); true`);
  };
  let s;
  // ขอบทุกด้าน และ 08 ที่ตกจุดทศนิยม
  await fresh();
  for (const [v, kind] of [['0.19', 'หยุด'], ['0.2', 'รอ'], ['0.39', 'รอ'], ['0.4', 'ผ่าน'], ['0.8', 'ผ่าน'], ['1.5', 'ผ่าน'], ['8', 'ผ่าน'], ['9.99', 'ผ่าน'], ['10', 'รอ'], ['15', 'รอ'], ['20', 'รอ'], ['20.01', 'หยุด'], ['08', 'ศูนย์นำ'], ['010', 'ศูนย์นำ']]) {
    await realType('#scr', v); s = await sst(); const num = Number(v);
    sok(kind === 'รอ' ? s.wait === 'SCr' && quiet(s) && s.head === 'ยืนยัน SCr ก่อน' && s.text.includes(`SCr ${num} mg/dL อยู่นอกช่วง`) && s.text.includes('(0.4 ถึงน้อยกว่า 10 mg/dL)') && s.btn.includes(`SCr ${num} mg/dL`)
      : kind === 'ศูนย์นำ' ? s.wait === 'SCr' && quiet(s) && s.text.includes(`พิมพ์ว่า ${v}`) && s.text.includes(`อ่านเป็น ${num} mg/dL`) && s.text.includes(`0.${v.slice(1)}`) && s.btn.includes(`SCr ${num} mg/dL`)
        : kind === 'ผ่าน' ? !s.box && shown(s, num) : !s.box && s.stop.includes('0.2 ถึง 20 mg/dL') && !s.kidney && !s.note && !s.stat, `SCr ${v} ควร${kind}`, s);
  }
  // กดครั้งเดียวขึ้นผล แก้ช่องอื่นไม่ถามซ้ำ แก้ SCr ถามใหม่แม้กลับมาเลขเดิม
  await realType('#scr', '1.5'); await realType('#scr', '15'); await realClick('#scrOk'); s = await sst(); const single = s;
  sok(shown(s, 15) && s.box && s.head === 'ข้อควรระวัง' && s.text.includes('ยืนยันแล้วว่าถูกต้อง'), 'กดครั้งเดียวต้องขึ้นผล', s);
  await realType('#age', '71'); s = await sst(); sok(!s.wait && s.kidney, 'แก้อายุแล้วไม่ถามซ้ำ', s); await realType('#age', '70');
  await realType('#scr', '16'); s = await sst(); sok(s.wait === 'SCr' && quiet(s), 'เปลี่ยนเป็น 16 ต้องถามใหม่', s);
  await realType('#scr', '15'); s = await sst(); sok(s.wait === 'SCr' && quiet(s), 'กลับมา 15 ต้องถามใหม่', s);
  // 08 ที่ยืนยันแล้ว แก้เป็น 0.8 กล่องหาย
  await realType('#scr', '08'); await realClick('#scrOk'); s = await sst(); sok(shown(s, 8) && s.box, '08 ยืนยันว่า 8 จริง', s);
  await realType('#scr', '0.8'); s = await sst(); sok(!s.box && shown(s, 0.8), 'แก้ 08 เป็น 0.8', s);
  // ฟอกไตไม่ใช้ SCr จึงไม่ถาม กลับมาไม่ฟอกแล้วถาม
  for (const dial of ['HD', 'CAPD', 'APD']) {
    await fresh(); await realType('#scr', '15'); await ev(`__t.click('button[data-dial="${dial}"]')`); s = await sst(); sok(!s.box && s.note && s.results > 0, `${dial} ไม่ถาม SCr`, s);
    await ev(`__t.click('button[data-dial="none"]')`); s = await sst(); sok(s.wait === 'SCr' && quiet(s), `${dial} กลับเป็นไม่ฟอก ต้องถาม`, s);
  }
  // ดับเบิลคลิก แป้นพิมพ์ ตัวอย่าง ล้างข้อมูล
  await fresh(); await realType('#scr', '15'); await realClick('#scrOk', 2); s = await sst(); sok(shown(s, 15) && s.state === single.state && s.open === single.open, 'ดับเบิลคลิก', s);
  await fresh(); await realType('#scr', '15'); let tabs = 0; while (tabs < 20 && await ev('document.activeElement.id') !== 'scrOk') { await realKey('Tab'); tabs++; }
  await realKey('Enter'); s = await sst(); sok(tabs < 20 && shown(s, 15), 'กด Tab ไปที่ปุ่มแล้วกด Enter', { tabs, ...s });
  await realClick('#example'); s = await sst(); sok(!s.box && s.note.includes('SCr 2.10'), 'ลองตัวอย่างหลังยืนยัน', s);
  await realType('#scr', '15'); await realClick('#scrOk'); await realClick('#clear'); await sleep(600); await realClick('#clear'); s = await sst(); sok(!s.box && !s.kidney && !s.stop, 'ล้างข้อมูลแล้วกล่องหาย', s);
  await ev(`__t.click('button[data-sex="M"]'); __t.type('#age', '70'); __t.type('#height', '165'); __t.type('#weight', '65'); true`);
  await realType('#scr', '15'); s = await sst(); sok(s.wait === 'SCr' && quiet(s), 'คนถัดไปหลังล้างข้อมูล ต้องถามใหม่', s);
  // ทั้งสองค่า: ยืนยันค่าแรกแล้วยังรอค่าที่สอง ปุ่มแรกอยู่ที่เดิมกดไม่ได้ ดับเบิลคลิกไม่พลอยยืนยันค่าที่สอง
  for (const [first, second, left] of [['#weightOk', '#scrOk', 'SCr'], ['#scrOk', '#weightOk', 'น้ำหนัก']]) for (const times of [1, 2]) {
    await fresh(390, '165'); await realType('#scr', '15'); s = await sst();
    sok(s.wait === 'น้ำหนัก+SCr' && quiet(s) && s.head === 'ยืนยันน้ำหนักและ SCr ก่อน' && s.text.includes('165 kg อยู่นอกช่วง') && s.text.includes('15 mg/dL อยู่นอกช่วง'), 'สองค่า ต้องถามทั้งคู่', s);
    const y = () => ev(`[...document.querySelectorAll('#confirmMsg button')].map(b => Math.round(b.getBoundingClientRect().top + scrollY))`), y0 = await y();
    await realClick(first, times); s = await sst(); const y1 = await y();
    sok(s.wait === left && quiet(s) && s.off.length === 1 && s.off[0].startsWith('ยืนยันแล้วว่า') && JSON.stringify(y0) === JSON.stringify(y1), `สองค่า กด ${first} ${times} ครั้ง ยังรอ${left}`, { s, y0, y1 });
    await realClick(second); s = await sst(); sok(shown(s, 15, 165) && s.head === 'ข้อควรระวัง' && (s.text.match(/ยืนยันแล้วว่าถูกต้อง/g) || []).length === 2, `สองค่า กด ${second} ตาม ขึ้นผล`, s);
  }
  // แก้ค่าหนึ่ง อีกค่าที่ยืนยันแล้วไม่ถามซ้ำ
  await realType('#scr', '1.5'); s = await sst(); sok(shown(s, 1.5, 165) && s.box && !s.text.includes('SCr'), 'แก้ SCr เป็นปกติ น้ำหนักที่ยืนยันแล้วไม่ถามซ้ำ', s);
  // สถิติ: ระหว่างรอไม่ส่ง ยืนยันแล้วส่งครั้งเดียวด้วยค่าที่ยืนยัน
  await fresh(); await ev(SPY); await realType('#scr', '1.5'); await realType('#scr', '15'); await sleep(1400);
  const before = await ev('__sent'); await realClick('#scrOk'); await sleep(1400); const after = await ev('__sent');
  sok(before.length === 0 && JSON.stringify(after) === JSON.stringify([['renal', 'คำนวณ', Number(crcl(15))]]), 'สถิติ', { before, after });
  // หน้าตา ทุกแบบ ทุกความกว้าง
  for (const width of [300, 320, 390, 1280]) for (const [name, w, v, btns] of [['scr', '65', '19.99', ['#scrOk']], ['scr08', '65', '08', ['#scrOk']], ['both', '150.04', '19.99', ['#weightOk', '#scrOk']]]) {
    await fresh(width, w); await realType('#scr', v);
    for (let i = 0; i <= btns.length; i++) {
      const wait = i < btns.length;
      const r = await ev(`(() => { const b = [...document.querySelectorAll('#confirmMsg button')], els = [...document.querySelectorAll('#confirmMsg *')]; return { h: b.map(x => Math.round(x.getBoundingClientRect().height)), font: Math.min(...els.map(e => parseFloat(getComputedStyle(e).fontSize))), red: getComputedStyle(document.querySelector('#confirmMsg .lab')).backgroundColor === 'rgb(220, 38, 38)', cut: ${CUT}('#confirmMsg'), over: ${OVERFLOW} }; })()`);
      sok((wait ? r.h.length === btns.length && r.h.every(h => h >= 44) : !r.h.length) && r.red === wait && r.font >= 13 && !r.cut.length && !r.over.length, `หน้าตา ${name} ขั้น ${i} จอ ${width}`, r);
      if ([390, 1280].includes(width)) await shot(`${name}-${i}-${width}.png`, width);
      if (wait) await realClick(btns[i]);
    }
  }
  console.log(`ยืนยัน SCr ${n} ข้อ ไม่ผ่าน ${nBad}`);
}

// น้ำหนักในสูตรเมื่อ BMI ปกติแต่หนักน้อยกว่า IBW (พี่สั่ง 2027-01-02) ตัวเลขคาดหวังจากสเปกข้อ 9.12 (คน G)
if (PART === 'น้ำหนักในสูตร') {
  let n = 0, nBad = 0;
  const cok = (cond, msg, got) => { n++; if (!cond) { nBad++; fail(`น้ำหนักในสูตร: ${msg}`, got); } };
  const cst = () => ev(`(() => {
    const el = s => document.querySelector(s), seen = s => !!el(s) && !el(s).closest('[hidden]'), T = e => e ? e.textContent.replace(/\\s+/g, ' ').trim() : '';
    return { title: T(el('#kBody .ctitle')), opts: [...document.querySelectorAll('#kBody .opt')].map(o => [...o.querySelectorAll('span')].map(T).join(' | ') + (o.querySelector('input').checked ? ' *' : '') + (o.classList.contains('on') ? ' on' : '')),
      big: T(el('.kbig')), why: T(el('#kBody details p')), rec: [...document.querySelectorAll('.rmain')].map(T), note: seen('#noteCard') ? el('#note').textContent : '', kidney: seen('#kCard'),
      focus: document.activeElement.matches('[data-cw]') ? document.activeElement.value : document.activeElement.tagName, edit: STATE.items.map(i => i.edit), state: JSON.stringify(STATE), open: document.querySelectorAll('details[open]').length };
  })()`);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), opt = v => `#kBody .opt:has([value="${v}"])`;
  const T51 = 'น้ำหนักจริง 51.0 kg ได้ CrCl 27.1 | แนะนำ Nebraska 2026', I51 = 'IBW 61.4 kg ได้ CrCl 32.6 | Winter 2012';
  const isT = s => same(s.opts, [`${T51} * on`, I51]) && s.big === '27.1mL/min ใช้ น้ำหนักจริง 51.0 kg' && same(s.rec, ['1,000 mg IV q 24 hr']) && s.note.includes('CrCl 27.1 mL/min (Cockcroft-Gault ใช้ TBW 51.0 kg)') && s.note.includes('\n    - เดิมแพทย์สั่งใช้ Ceftazidime 1,000 mg IV q 8 hr ขนาดสูงกว่าที่แนะนำตามการทำงานของไต\n    - แนะนำปรับเป็น Ceftazidime 1,000 mg IV q 24 hr (เริ่มด้วย loading 1,000 mg ได้)\n');
  const isI = s => same(s.opts, [T51, `${I51} * on`]) && s.big === '32.6mL/min ใช้ IBW 61.4 kg' && same(s.rec, ['1,000 mg IV q 12 hr']) && s.note.includes('CrCl 32.6 mL/min (Cockcroft-Gault ใช้ IBW 61.4 kg)') && s.note.includes('\n    - เดิมแพทย์สั่งใช้ Ceftazidime 1,000 mg IV q 8 hr ขนาดสูงกว่าที่แนะนำตามการทำงานของไต\n    - แนะนำปรับเป็น Ceftazidime 1,000 mg IV q 12 hr (เริ่มด้วย loading 1,000 mg ได้)\n');
  const person = (o = {}) => { const p = Object.assign({ sex: 'M', age: 75, height: 165, weight: 51, scr: 1.7 }, o); return ev(`__t.click('button[data-sex="${p.sex}"]'); __t.type('#age', '${p.age}'); __t.type('#height', '${p.height}'); __t.type('#weight', '${p.weight}'); __t.type('#scr', '${p.scr}'); __t.pick('[data-f="drug"]', 'ceftazidime'); true`); };
  const fresh = async (width = 390) => { await load(width); await ev("document.getElementById('ck-loader')?.remove()"); await person(); };
  let s;
  // ทางที่แนะนำ กดเลือก IBW กดกลับ (เมาส์จริง) ค่าไต ขนาดยา note เปลี่ยนตามทุกครั้ง
  await fresh(); s = await cst(); cok(isT(s) && s.title === 'น้ำหนักจริงน้อยกว่า IBW เลือกน้ำหนักในสูตร' && s.why.includes('แต่น้ำหนักจริงน้อยกว่า IBW แนะนำน้ำหนักจริง (Nebraska 2026, Wake Forest 2025)'), 'เริ่มที่น้ำหนักจริง', s);
  await realClick(opt('IBW')); s = await cst(); const single = s; cok(isI(s) && s.focus === 'BODY', 'กดเลือก IBW ครั้งเดียว ไม่มีกรอบโฟกัสค้าง', s);
  await realClick(opt('IBW')); s = await cst(); cok(isI(s), 'กด IBW ซ้ำ ไม่เปลี่ยน', s);
  await realClick(opt('TBW')); s = await cst(); cok(isT(s), 'กดกลับน้ำหนักจริง', s);
  await realClick(opt('IBW'), 2); s = await cst(); cok(isI(s) && s.state === single.state && s.open === single.open, 'ดับเบิลคลิกเท่ากดครั้งเดียว', s);
  // ขอบน้ำหนักสองด้าน
  for (const [w, box] of [['50.2', false], ['50.3', true], ['61.3', true], ['61.4', false], ['61.5', false], ['68', false], ['80', false]]) {
    await realType('#weight', w); s = await cst(); const k = E.kidney({ sex: 'M', age: 75, height: 165, scr: 1.7, dial: 'none', weight: Number(w) });
    cok(s.opts.length === (box ? 2 : 0) && s.big.startsWith(`${k.crcl.toFixed(1)}mL/min`) && s.big.includes(k.key === 'TBW' ? 'น้ำหนักจริง' : k.key), `${w} kg ${box ? 'ต้องมี' : 'ต้องไม่มี'}ตัวเลือก`, s);
  }
  // อายุกับ SCr ไม่ใช่ตัวผู้ป่วยในสูตรน้ำหนัก ทางที่เลือกยังอยู่ แม้ผ่านการรอยืนยัน SCr
  await fresh(); await realClick(opt('IBW')); await realType('#age', '76'); await realType('#scr', '1.8'); s = await cst(); cok(s.opts[1].endsWith('* on') && s.big.includes('IBW 61.4'), 'แก้อายุและ SCr ยังเป็น IBW', s);
  await realType('#scr', '15'); s = await cst(); cok(!s.kidney && !s.note, 'ระหว่างรอยืนยัน SCr ไม่มีผล', s);
  await realClick('#scrOk'); s = await cst(); cok(s.kidney && s.opts[1].endsWith('* on'), 'ยืนยัน SCr แล้วยังเป็น IBW', s);
  await realType('#scr', '1.7'); await realType('#age', '75'); s = await cst(); cok(isI(s), 'กลับค่าเดิม ยังเป็น IBW', s);
  await realClick('#addDrug'); s = await cst(); cok(s.opts[1].endsWith('* on') && s.rec.length === 2, 'เพิ่มยา ยังเป็น IBW', s);
  // แก้น้ำหนัก ส่วนสูง เพศ การฟอกไต กลับทางที่แนะนำ และไม่จำทางเดิมเมื่อกลับเลขเดิม
  for (const [name, away, back] of [
    ['น้ำหนัก', () => realType('#weight', '52'), () => realType('#weight', '51')], ['ส่วนสูง', () => realType('#height', '166'), () => realType('#height', '165')],
    ['เพศ', () => realClick('button[data-sex="F"]'), () => realClick('button[data-sex="M"]')], ...['HD', 'CAPD', 'APD'].map(d => [d, () => realClick(`button[data-dial="${d}"]`), () => realClick('button[data-dial="none"]')]),
  ]) {
    await fresh(); await realClick(opt('IBW')); await away(); s = await cst();
    cok(['HD', 'CAPD', 'APD'].includes(name) ? !s.opts.length && s.kidney && s.note : s.opts.length === 2 && s.opts[0].endsWith('* on'), `แก้${name} กลับทางที่แนะนำ`, s);
    await back(); s = await cst(); cok(isT(s), `แก้${name}กลับค่าเดิม ต้องเป็นทางที่แนะนำ`, s);
  }
  // ตัวอย่าง (เป็นคนกลุ่มนี้พอดี) และล้างข้อมูล ไม่ค้างทางของคนก่อน
  await realClick('#example'); s = await cst(); const example = s; cok(s.opts[0] === 'น้ำหนักจริง 55.0 kg ได้ CrCl 24.7 | แนะนำ Nebraska 2026 * on' && s.opts[1] === 'IBW 56.9 kg ได้ CrCl 25.6 | Winter 2012', 'ตัวอย่าง', s);
  await realClick(opt('IBW')); s = await cst(); cok(s.big.startsWith('25.6'), 'ตัวอย่าง เลือก IBW', s);
  await realClick('#example'); s = await cst(); cok(same([s.opts, s.big, s.note], [example.opts, example.big, example.note]), 'กดตัวอย่างซ้ำ กลับทางที่แนะนำ', s);
  await fresh(); await realClick(opt('IBW')); await realClick('#clear'); await sleep(600); await realClick('#clear'); s = await cst(); cok(!s.kidney && !s.note, 'ล้างข้อมูล', s);
  await person(); s = await cst(); cok(isT(s), 'คนถัดไปตัวเท่ากันหลังล้างข้อมูล เริ่มที่ทางแนะนำ', s);
  // แก้ขนาดใน note เองแล้วเปลี่ยนน้ำหนักในสูตร ขนาดที่แก้ไว้ต้องไม่ค้าง
  await fresh(); await ev(`document.querySelector('details[data-edit]').open = true`); await realType('[data-f="ed"]', '750'); s = await cst(); cok(s.note.includes('750 mg') && s.edit[0], 'แก้ขนาดเป็น 750', s);
  await realClick(opt('IBW')); s = await cst(); cok(isI(s) && same(s.edit, [null]) && !s.note.includes('750'), 'เปลี่ยนน้ำหนักในสูตรแล้ว ขนาดที่แก้ไว้หาย', s);
  // แป้นพิมพ์: Tab ไปที่ตัวเลือก ลูกศรเปลี่ยนทาง โฟกัสไม่หลุด แล้ว Tab ต่อไปได้
  await fresh(); await realType('#scr', '1.7'); let tabs = 0; while (tabs < 20 && !(await ev(`document.activeElement.matches('[data-cw]')`))) { await realKey('Tab'); tabs++; }
  s = await cst(); cok(tabs < 20 && s.focus === 'TBW' && isT(s), 'Tab ไปที่ตัวเลือก', { tabs, ...s });
  await realKey('ArrowDown'); s = await cst(); cok(isI(s) && s.focus === 'IBW', 'ลูกศรลง เลือก IBW', s);
  await realKey('ArrowUp'); s = await cst(); cok(isT(s) && s.focus === 'TBW', 'ลูกศรขึ้น กลับน้ำหนักจริง', s);
  await realKey('Tab'); s = await cst(); cok(s.focus === 'SUMMARY' && isT(s), 'Tab ต่อไปได้', s);
  await realClick(opt('IBW')); s = await cst(); cok(isI(s) && s.focus === 'BODY', 'ใช้แป้นแล้วคลิกเมาส์ ไม่มีกรอบโฟกัสค้าง', s);
  // สถิติ: ส่งครั้งเดียวด้วยทางสุดท้าย บอกแค่ชนิดน้ำหนัก ไม่มีช่องใหม่ ไม่มีตัวเลขน้ำหนัก
  await fresh(); await ev(`window.__sent = []; logSend = (kind, d) => __sent.push(d); { const wait = window.setTimeout; window.setTimeout = (f, ms, ...a) => wait(f, ms === 8000 ? 1000 : ms, ...a); } true`);
  await realClick(opt('IBW')); await realClick(opt('TBW')); await realClick(opt('IBW')); await sleep(1400); const sent = await ev('__sent');
  cok(sent.length === 1 && sent[0].wkey === 'IBW' && sent[0].crcl === 32.6 && same(Object.keys(sent[0]).sort(), ['choices', 'crcl', 'crclNorm', 'dial', 'drug', 'edited', 'event', 'example', 'flags', 'nDrugs', 'ordered', 'rec', 'status', 'usual', 'wkey']) && !/61\.4|51/.test(JSON.stringify(sent)), 'สถิติ', sent);
  // หน้าตา: ปุ่มสูงพอให้นิ้วกด ตัวหนังสือไม่เล็กกว่า 13 px ค่าไตกับเลขไม่หักคนละบรรทัด ไม่ล้นจอ
  // คำขึ้นต้น "เดิมแพทย์สั่งใช้" กับ "แนะนำปรับเป็น" กว้างต่างกันไม่เกิน 0.3 เท่าของขนาดตัวอักษรใน 13 ฟอนต์ที่วัด (Tahoma ต่างมากสุด) จึงยอมให้ชื่อยาเหลื่อมได้ 4 px
  let gap = 0;
  for (const width of [300, 320, 360, 390, 561, 768, 1280]) for (const v of ['TBW', 'IBW']) {
    await fresh(width); await realClick(opt(v));
    const r = await ev(`(() => { const o = [...document.querySelectorAll('#kBody .opt')], els = [...document.querySelectorAll('#kBody .choice *')].filter(e => e.tagName !== 'INPUT'); return { h: o.map(x => Math.round(x.getBoundingClientRect().height)), font: Math.min(...els.map(e => parseFloat(getComputedStyle(e).fontSize))),
      lines: o.map(x => new Set([...x.querySelector('span').getClientRects()].map(b => Math.round(b.top))).size), cut: ${CUT}('#kBody .choice'), over: ${OVERFLOW},
      left: ['Ceftazidime', '1,000', 'IV'].map(w => { const n = document.querySelector('#note').firstChild; return ['    - เดิมแพทย์สั่งใช้ ', '    - แนะนำปรับเป็น '].map(lead => { const i = n.data.indexOf(lead); if (i < 0) return null; const a = n.data.indexOf(w, i), g = document.createRange(); g.setStart(n, a); g.setEnd(n, a + w.length); return Math.round(g.getBoundingClientRect().left * 10) / 10; }); }) }; })()`);
    gap = Math.max(gap, ...r.left.map(x => Math.abs(x[0] - x[1]))); cok(r.left.every(x => x[0] !== null && x[1] !== null && Math.abs(x[0] - x[1]) <= 4), `note ชื่อยาและขนาดสองบรรทัดตรงกัน ${v} จอ ${width}`, r.left);
    cok(r.h.length === 2 && r.h.every(h => h >= 44) && r.font >= 13 && !r.cut.length && !r.over.length, `หน้าตา ${v} จอ ${width}`, r);
    if ([390, 1280].includes(width)) await shot(`cw-${v}-${width}.png`, width);
  }
  console.log(`น้ำหนักในสูตร ${n} ข้อ ไม่ผ่าน ${nBad} ชื่อยาสองบรรทัดเหลื่อมมากสุด ${gap.toFixed(1)} px`);
}

// ยา 2 ตัวที่เพิ่ม 2027-01-02: หน่วยบนช่องกรอก ค่าที่ลดมาแล้ว กรอกผิดหน่วย และเมนูยาครบ
if (PART === 'ยาใหม่') {
  let n = 0, nBad = 0;
  const dok = (cond, msg, got) => { n++; if (!cond) { nBad++; fail(`ยาใหม่: ${msg}`, got); } };
  const open = async (drug, width = 390) => {
    await load(width); await ev("document.getElementById('ck-loader')?.remove()");
    await ev(`__t.click('button[data-sex="M"]'); __t.type('#age', '72'); __t.type('#height', '160'); __t.type('#weight', '57'); __t.type('#scr', '2.1'); __t.pick('[data-f="drug"]', '${drug}'); true`);
  };
  const look = () => ev(`(() => { const c = document.querySelector('[data-card]'), q = s => c.querySelector(s), T = e => e ? e.textContent.replace(/\\s+/g, ' ').trim() : ''; return {
    od: T(q('label[for^="od"]')), val: q('[data-f="od"]').value, std: [...c.querySelectorAll('button[data-std]')].map(b => T(b) + (b.getAttribute('aria-pressed') === 'true' ? ' *' : '')), ud: !!q('[data-f="ud"]'),
    verdict: T(q('.verdict')), rec: T(q('.rmain')), basis: T(q('.basis')), edit: T(q('label[for^="ed"]')), empty: T(q('.empty')), note: document.querySelector('#noteCard').hidden ? '' : document.querySelector('#note').textContent,
    menu: [...q('[data-f="drug"]').options].map(o => o.textContent) }; })()`);
  await open('piptazo'); let d = await look();
  dok(d.menu.length === 9 && d.menu.includes('Meropenem IV') && d.menu.includes('Piperacillin-tazobactam IV'), 'เมนูยามีครบ 9 รายการ', d.menu);
  dok(d.od === 'แพทย์สั่ง (g ต่อครั้ง)' && d.val === '4.5' && !d.ud && JSON.stringify(d.std) === JSON.stringify(['4.5 g q 8 hr *', '4.5 g q 6 hr ปอดอักเสบใน รพ.', '3.375 g q 6 hr']), 'Piperacillin-tazobactam ช่องกรอกเป็น g', d);
  dok(d.rec === '4.5 g IV q 8 hr' && d.basis.includes('หยด 30 นาที') && d.edit === 'ขนาด (g)', 'Piperacillin-tazobactam CrCl 25.6 คงเดิมตาม SmPC', d);
  await ev(`__t.click('button[data-std="1"]')`); d = await look(); dok(d.rec === '3.375 g IV q 6 hr' && d.note.includes('\n    - แนะนำปรับเป็น Piperacillin-tazobactam 3.375 g IV q 6 hr (ช่วง CrCl 20-40 mL/min)'), 'กดขนาดปกติ 4.5 g ทุก 6 ชม.', d);
  await realType('[data-f="od"]', '4500'); d = await look(); dok(d.empty.includes('กรัม') && !d.rec && !d.note, 'กรอก 4500 ให้ตรวจหน่วย', d);
  for (const [drug, v, hint] of [['meropenem', '1', 'เป็น mg เช่น 1000'], ['ceftazidime', '2', 'เป็น mg เช่น 1000'], ['acyclovir', '10', 'ไม่ใช่ mg/kg']]) {
    await open(drug); await realType('[data-f="od"]', v); d = await look(); dok(d.empty.includes(hint) && !d.verdict && !d.rec && !d.note, `${drug} กรอก ${v} ให้ตรวจหน่วย`, d);
    await realType('[data-f="od"]', drug === 'acyclovir' ? '500' : '1000'); d = await look(); dok(!d.empty && d.verdict && d.rec && d.note, `${drug} แก้เป็น mg แล้วขึ้นผล`, d);
  }
  await open('meropenem'); await realType('[data-f="od"]', '500'); await ev(`__t.pick('[data-f="oq"]', '12')`); d = await look();
  dok(d.od === 'แพทย์สั่ง (mg ต่อครั้ง)' && d.verdict.startsWith('ยังไม่รองรับ') && d.verdict.includes('กดเลือกขนาดปกติ') && !d.rec, 'Meropenem ขนาดที่ลดมาแล้ว บอกให้เลือกขนาดปกติ', d);
  await ev(`__t.click('button[data-std="0"]')`); await ev(`__t.radio(Number(document.querySelector('[data-card]').dataset.card), 'row', 'lower')`); d = await look();
  dok(d.rec === '500 mg IV q 12 hr' && d.verdict.startsWith('ขนาดเหมาะกับการทำงานของไตแล้ว'), 'กดขนาดปกติ 1,000 mg แล้วเลือกแถว 10-25 ตรงกับคำสั่ง', d);
  for (const width of [300, 320, 390, 1280]) for (const drug of ['meropenem', 'piptazo']) for (const dial of ['none', 'HD', 'CAPD']) {
    await open(drug, width); await ev(`__t.click('button[data-dial="${dial}"]')`); if (drug === 'piptazo') await ev(`__t.click('button[data-std="1"]')`);
    const r = await ev(OVERFLOW); dok(!r.length, `${drug} ${dial} จอ ${width} ล้น`, r);
    const cut = await ev(`[...document.querySelectorAll('.rmain .nb, .cell .nb')].filter(e => e.getClientRects().length > 1).map(e => e.textContent)`); dok(!cut.length, `${drug} ${dial} จอ ${width} เลขกับหน่วยหักบรรทัด`, cut);
    if ([390, 1280].includes(width)) await shot(`${drug}-${dial}-${width}.png`, width);
  }
  console.log(`ยาใหม่ 2 ตัว ${n} ข้อ ไม่ผ่าน ${nBad}`);
}

// พิมพ์แล้วกดต่อทันทีด้วยเมาส์จริง: ช่องที่พิมพ์เสียโฟกัสแล้วหน้าคำนวณซ้ำ ปุ่มต้องไม่ถูกแทนที่ระหว่างกดลงกับปล่อย (เจอ 2027-01-02)
if (PART === 'คลิกแรก') {
  let n = 0, nBad = 0;
  const fok = (cond, msg, got) => { n++; if (!cond) { nBad++; fail(`คลิกแรก: ${msg}`, got); } };
  const start = async (drug, w = 57) => { await load(390); await ev("document.getElementById('ck-loader')?.remove()"); await ev(`__t.click('button[data-sex="M"]'); __t.type('#age', '72'); __t.type('#height', '160'); __t.type('#weight', '${w}'); __t.type('#scr', '2.0'); __t.pick('[data-f="drug"]', '${drug}'); true`); };
  const open = sel => ev(`document.querySelector(${JSON.stringify(sel)}).closest('details').open`), on = sel => ev(`!!document.querySelector(${JSON.stringify(sel)})?.checked`);
  const unfold = async () => { await realClick(fold); for (let i = 0; i < 40 && !await ev('!!STATE.items[0].editOpen'); i++) await sleep(25); }; // toggle มาหลังการกดเล็กน้อย
  const od = '[data-f="od"]', ed = '[data-f="ed"]', eq = '[data-f="eq"]', lower = '[data-choice="row"][value="lower"]', lowerOpt = '[data-result] .opt:has([value="lower"])', fold = 'details[data-edit] summary', why = '#kBody details summary';
  await start('meropenem'); await realType('#scr', '2.1'); await realClick(lowerOpt); fok(await on(lower), 'พิมพ์ SCr แล้วกดตัวเลือกของยา');
  await start('meropenem'); await realType('#scr', '2.1'); await realType(od, '500'); await realClick(lowerOpt); fok(await on(lower), 'พิมพ์ขนาดที่สั่งแล้วกดตัวเลือกของยา');
  await start('ceftazidime'); await realType(od, '2000'); await realClick(fold); fok(await open(fold), 'พิมพ์ขนาดที่สั่งแล้วเปิดช่องแก้ขนาด');
  await start('ceftazidime'); await realType('#scr', '2.1'); await realClick(why); fok(await open(why), 'พิมพ์ SCr แล้วเปิดค่าอื่นและที่มา');
  await start('ceftazidime', 55); await realType('#scr', '2.1'); await realClick('#kBody .opt:has([value="IBW"])'); fok(await on('#kBody [data-cw][value="IBW"]'), 'พิมพ์ SCr แล้วเลือก IBW');
  await start('ceftazidime', 54); await realType('#weight', '55'); await realClick('#kBody .opt:has([value="IBW"])'); fok(await on('#kBody [data-cw][value="IBW"]'), 'พิมพ์น้ำหนักแล้วเลือก IBW');
  // แป้นลูกศรบนตัวเลือกของยา เลือกแล้วโฟกัสไม่หลุด กดต่อได้
  await start('meropenem'); await realType('#scr', '2.1'); for (let i = 0; i < 20 && !await ev(`document.activeElement.matches('[data-choice]')`); i++) await realKey('Tab');
  const at = () => ev(`document.activeElement.value + ' ' + document.activeElement.checked`);
  await realKey('ArrowDown'); const k1 = [await on(lower), await at()]; await realKey('ArrowUp'); const k2 = [await on(lower), await at()];
  fok(JSON.stringify([k1, k2]) === JSON.stringify([[true, 'lower true'], [false, 'upper true']]), 'ลูกศรบนตัวเลือกของยา', { k1, k2 });
  // ช่องแก้ขนาด: พิมพ์ค่าที่ใช้ไม่ได้แล้วออกจากช่อง ช่องต้องกลับเป็นค่าที่แนะนำ ตรงกับผลและ note
  const edit = () => ev(`({ ed: document.querySelector('${ed}').value, eq: document.querySelector('${eq}').value, rec: document.querySelector('.rmain').dataset.full, note: document.querySelector('#note').textContent.split('\\n').find(l => l.includes('แนะนำปรับเป็น')) })`);
  for (const bad0 of ['', '0']) {
    await start('ceftazidime'); await unfold(); const a = await edit(); await realType(ed, bad0); await realKey('Tab'); const b = await edit();
    fok(a.ed === '1000' && a.eq === '24' && JSON.stringify(a) === JSON.stringify(b), `แก้ขนาดเป็น "${bad0}" แล้วออกจากช่อง`, { a, b });
    await realType(ed, bad0); await realKey('Tab'); const b2 = await edit(); fok(JSON.stringify(a) === JSON.stringify(b2), `แก้ขนาดเป็น "${bad0}" ซ้ำอีกรอบ`, { a, b2 }); // รอบแรกวาดใหม่เพราะช่องเพิ่งเปิด รอบสองจับว่าช่องค้าง
    await realType(ed, bad0); await ev(`__t.pick('${eq}', '12')`); const c = await edit(); fok(JSON.stringify(a) === JSON.stringify(c), `แก้ขนาดเป็น "${bad0}" แล้วเปลี่ยนช่วงห่าง`, { a, c });
  }
  await start('ceftazidime'); await unfold(); await realType(ed, '750'); await realKey('Tab'); const e = await edit(); fok(e.ed === '750' && e.rec.includes('750 mg') && e.note.includes('750 mg'), 'แก้ขนาดเป็น 750', e);
  await realClick('[data-reset]'); const r = await edit(); fok(r.ed === '1000' && r.note.includes('1,000 mg') && await open(fold), 'กดใช้ค่าที่แนะนำ', r);
  console.log(`คลิกแรกหลังพิมพ์ ${n} ข้อ ไม่ผ่าน ${nBad}`);
}

// ล้นจอ: ทุกความกว้าง ทั้งตัวอย่างไม่ฟอก และ HD ที่มีตัวเลือก
let overflow = 0;
if (PART === 'ล้นจอ') for (const width of [300, 320, 360, 390, 430, 768, 1024, 1280]) {
  for (const q of ['?example=1', '?example=1&hd']) {
    await load(width, 900, q.split('&')[0]);
    if (q.includes('hd')) { await ev(`__t.click('button[data-dial="HD"]')`); await ev(`__t.type('#weight', '76.8')`); }
    const r = await ev(OVERFLOW);
    if (r.length) { overflow++; console.log(`ล้นจอ ${width}px ${q}`, r); }
    if ([390, 1280].includes(width)) await shot(`${q.includes('hd') ? 'hd' : 'example'}-${width}.png`, width);
  }
}
if (PART === 'ล้นจอ') console.log(`ตรวจล้นจอ 8 ความกว้าง x 2 หน้า เจอ ${overflow}`);
if (pageErrors.length) console.log('error ในหน้า', pageErrors.slice(0, 5));
await stopChrome();
const ok = !bad && !overflow && !pageErrors.length && checked === mine.length;
console.log(ok ? 'ผ่าน' : 'ล้ม');
process.exit(ok ? 0 : 1);
