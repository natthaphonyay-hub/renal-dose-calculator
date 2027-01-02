// ชุดทดสอบตัวคำนวณ ตัวเลขคาดหวังมาจากสเปก ข้อ 9 (สร้างด้วย ../01-สเปก-สคริปต์ตัวอย่าง.py) และกติกาในสเปก ข้อ 4 ถึง 7
// ใช้: node tests/test-calc.mjs   ล้ม (exit 1) ถ้าข้อไหนไม่ตรง
import { loadEngine, SAFE, BAD } from './run-engine.mjs';

const E = loadEngine();
let pass = 0, fail = 0;
function eq(name, got, want) {
  const g = JSON.stringify(got), w = JSON.stringify(want);
  if (g === w) pass++; else { fail++; console.log(`ไม่ตรง ${name}\n  ได้   ${g}\n  ควรได้ ${w}`); }
}
const P = (sex, age, weight, height, scr, dial = 'none') => ({ sex, age, weight, height, scr, dial, assessDate: '2026-11-08', scrDate: '2026-11-08' });
const it = (drug, ud, uq, od, oq, extra = {}) => Object.assign({ drug, usual: { d: ud, q: uq }, ordered: { d: od, q: oq }, sel: {}, edit: null, severe: null }, extra);
const f1 = x => Number(x.toFixed(1));

// น้ำหนักที่ต้องกดยืนยันก่อนเห็นผล นอก 30 ถึง 150 kg ค่าพอดีขอบไม่ถาม (พี่สั่ง 2027-01-02)
eq('น้ำหนักที่ต้องยืนยัน', [20, 29.9, 30, 65, 150, 150.04, 150.1, 250].map(w => E.weightUnusual(w)), [true, true, false, false, false, true, true, true]);

// SCr ที่ต้องกดยืนยัน: น้อยกว่า 0.4, ตั้งแต่ 10, หรือขึ้นต้นด้วยศูนย์ไม่มีจุด (08 ที่ตกจุดทศนิยม) พี่สั่ง 2027-01-02
eq('SCr ที่ต้องยืนยัน', ['0.2', '0.39', '0.4', '0.8', '0.80', '1.5', '8', '9.99', '00.8', '10', '20', '08', '010', ' 08 '].map(s => E.scrUnusual(Number(s), s)),
  [true, true, false, false, false, false, false, false, false, true, true, true, true, true]);

// 9.1 ค่าไต 8 คน
const people = {
  A: [P('M', 72, 55, 160, 2.1), [56.9, 56.1, 21.5, 'TBW', 24.7, 24.7, 25.6, 25.2, 1.56, 27.4]],
  B: [P('F', 80, 42, 148, 0.6), [41.5, 41.7, 19.2, 'IBW', 49.0, 49.6, 49.0, 49.2, 1.31, 64.5]],
  C: [P('M', 50, 110, 170, 1.8), [65.9, 83.6, 38.1, 'AdjBW', 58.0, 76.4, 45.8, 58.0, 2.28, 44.0]],
  D: [P('F', 45, 48, 155, 0.7), [47.9, 47.9, 20.0, 'IBW', 76.7, 76.9, 76.7, 76.8, 1.44, 92.3]],
  E: [P('M', 65, 44, 168, 1.3), [64.1, 56.1, 15.6, 'TBW', 35.3, 35.3, 51.4, 44.9, 1.43, 42.6]],
  F: [P('M', 65, 44, 168, 1.5), [64.1, 56.1, 15.6, 'TBW', 30.6, 30.6, 44.5, 38.9, 1.43, 36.9]],
  G: [P('M', 75, 51, 165, 1.7), [61.4, 57.2, 18.7, 'TBW', 27.1, 27.1, 32.6, 30.4, 1.53, 30.6]],
  H: [P('M', 72, 57, 160, 2.1), [56.9, 56.9, 22.3, 'IBW', 25.6, 25.6, 25.6, 25.6, 1.59, 27.8]],
};
const K = {};
for (const [n, [p, w]] of Object.entries(people)) {
  const k = E.kidney(p); K[n] = k;
  eq(`9.1 คน ${n}`, [f1(k.ibw), f1(k.adjbw), f1(k.bmi), k.key, k.crcl, k.variants.TBW, k.variants.IBW, k.variants.AdjBW, Number(k.bsa.toFixed(2)), k.crclNorm], w);
}

// 4.2 BMI ปกติแต่หนักน้อยกว่า IBW แนะนำน้ำหนักจริง เลือก IBW ได้ (พี่สั่ง 2027-01-02)
{
  const k = (sex, w, h, cwPick, dial = 'none') => E.kidney(Object.assign(P(sex, 75, w, h, 1.7, dial), { cwPick })), see = x => [x.key, f1(x.cw), x.crcl, x.light];
  eq('คน G แนะนำน้ำหนักจริง', see(k('M', 51, 165)), ['TBW', 51, 27.1, true]);
  eq('คน G เลือก IBW', [see(k('M', 51, 165, 'IBW')), k('M', 51, 165, 'IBW').crclNorm], [['IBW', 61.4, 32.6, true], 36.9]);
  eq('ตัวเลือกที่ไม่รู้จัก ใช้ทางที่แนะนำ', see(k('M', 51, 165, 'x')), ['TBW', 51, 27.1, true]);
  // ขอบ BMI 18.5: 50.2 kg ได้ 18.4 (ผอม ไม่มีตัวเลือก แม้ส่ง IBW มา) 50.3 kg ได้ 18.5
  eq('BMI 18.4 ใช้น้ำหนักจริงทางเดียว', see(k('M', 50.2, 165, 'IBW')), ['TBW', 50.2, 26.7, false]);
  eq('BMI 18.5 พอดีมีตัวเลือก', [see(k('M', 50.3, 165)), see(k('M', 50.3, 165, 'IBW'))], [['TBW', 50.3, 26.7, true], ['IBW', 61.4, 32.6, true]]);
  // ขอบ IBW 61.4: เทียบด้วยค่าที่แสดงบนจอ 61.3 น้อยกว่า 61.4 เท่ากันใช้ IBW
  eq('หนักน้อยกว่า IBW 0.1 kg', see(k('M', 61.3, 165)), ['TBW', 61.3, 32.6, true]);
  eq('หนักเท่า IBW บนจอ ใช้ IBW ทางเดียว', [see(k('M', 61.4, 165)), see(k('M', 61.5, 165))], [['IBW', 61.4, 32.6, false], ['IBW', 61.4, 32.6, false]]);
  eq('BMI 25 ขึ้นไปไม่เปลี่ยน', see(k('M', 70, 165, 'IBW')), ['AdjBW', 64.8, 34.4, false]);
  eq('ผู้หญิงใช้กติกาเดียวกัน', [see(k('F', 46, 155)), see(k('F', 46, 155, 'IBW')), see(k('F', 48, 155))], [['TBW', 46, 20.8, true], ['IBW', 47.9, 21.6, true], ['IBW', 47.9, 21.6, false]]);
  for (const dial of ['HD', 'CAPD', 'APD']) eq(`${dial} ไม่มีตัวเลือก`, [k('M', 51, 165, 'IBW', dial).light, k('M', 51, 165, 'IBW', dial).crcl], [false, null]);
  // ไล่ทุกส่วนสูงที่รับ: ค่าไตที่แนะนำไม่สูงกว่าค่าจาก IBW และไม่ลดลงเมื่อน้ำหนักเพิ่ม (กติกาเดิมกระโดดที่ BMI 18.5) BMI 25 ขึ้นไปไม่มีใครหนักน้อยกว่า IBW
  let over = 0, jump = 0, heavy = 0, n = 0;
  for (const sex of ['M', 'F']) for (let h = 120; h <= 220; h += 5) {
    let last = null;
    for (let w10 = 200; w10 <= 2500; w10 += 1) {
      const x = E.kidney(P(sex, 75, w10 / 10, h, 1.7)); n++;
      if (x.bmi >= 18.5 && x.bmi < 25) { if (x.crcl > x.variants.IBW) over++; if (x.light && last && Math.abs(x.crcl - last.crcl) > 0.15) jump++; }
      if (x.bmi >= 25 && x.w < x.ibw) heavy++;
      last = x;
    }
  }
  eq(`ไล่ ${n} คน ไม่สูงกว่า IBW ไม่กระโดด`, [over, jump, heavy], [0, 0, 0]);
  // 9.12 ขนาดยาตามสองทาง และ note ตรงสเปกทุกตัวอักษร
  for (const [cwPick, lines, q] of [[undefined, ['CrCl 27.1 mL/min (Cockcroft-Gault ใช้ TBW 51.0 kg)', 'แนะนำปรับเป็น Ceftazidime 1,000 mg IV q 24 hr (เริ่มด้วย loading 1,000 mg ได้)'], 24], ['IBW', ['CrCl 32.6 mL/min (Cockcroft-Gault ใช้ IBW 61.4 kg)', 'แนะนำปรับเป็น Ceftazidime 1,000 mg IV q 12 hr (เริ่มด้วย loading 1,000 mg ได้)'], 12]]) {
    const p = Object.assign(P('M', 75, 51, 165, 1.7), { cwPick }), kk = E.kidney(p), item = it('ceftazidime', 1000, 8, 1000, 8), res = E.drugRec(item, kk);
    eq(`9.12 ceftazidime ${cwPick || 'น้ำหนักจริง'}`, [res.reg.dose, res.reg.q], [1000, q]);
    eq(`note 9.12 ${cwPick || 'น้ำหนักจริง'}`, E.buildNote(p, kk, [{ item, res }]).split('\n'), ['Pharmacist note', '    - ประเมินขนาดยาตามการทำงานของไต วันที่ 8 พฤศจิกายน 2569', '        - ชาย อายุ 75 ปี น้ำหนัก 51.0 kg ส่วนสูง 165 cm BMI 18.7', '        - SCr 1.70 mg/dL วันที่ 8 พฤศจิกายน 2569', `        - ${lines[0]}`, '    - เดิมแพทย์สั่งใช้ Ceftazidime 1,000 mg IV q 8 hr ขนาดสูงกว่าที่แนะนำตามการทำงานของไต', `    - ${lines[1]}`, '    - อ้างอิง ฉลากยา Ceftazidime (DailyMed สหรัฐ)']);
  }
}

// 9.2 cefazolin คน A
let r = E.drugRec(it('cefazolin', 1000, 8, 1000, 8), K.A);
eq('9.2 cefazolin A', [r.reg.dose, r.reg.q, r.status, r.chip], [500, 12, 'high', 'yellow']);

// 9.3 ceftazidime คน F ตกช่องว่าง 30.6
r = E.drugRec(it('ceftazidime', 1000, 8, 1000, 8), K.F);
eq('9.3 ceftazidime F แถวแนะนำ', [r.choices.map(c => c.key), r.choices[0].value, r.reg.dose, r.reg.q, r.status], [['row'], 'upper', 1000, 12, 'high']);
r = E.drugRec(it('ceftazidime', 1000, 8, 1000, 8, { sel: { row: 'lower' } }), K.F);
eq('9.3 ceftazidime F เลือกแถวล่าง', [r.reg.dose, r.reg.q], [1000, 24]);

// 9.4 acyclovir
r = E.drugRec(it('acyclovir', 10, 8, 400, 8), K.B);
eq('9.4 acyclovir B ต่อ 1.73', [r.choices.map(c => [c.key, c.value]), r.reg.dose, r.reg.q, r.status], [[['ctype', 'norm']], 400, 8, 'ok']);
r = E.drugRec(it('acyclovir', 10, 8, 400, 8, { sel: { ctype: 'raw' } }), K.B);
eq('9.4 acyclovir B ไม่แปลง', [r.reg.dose, r.reg.q, r.status], [400, 12, 'high']);
r = E.drugRec(it('acyclovir', 10, 8, 850, 8), K.C);
eq('9.4 acyclovir C AdjBW ต่อ 1.73', [r.choices.map(c => [c.key, c.value]), r.reg.dose, r.reg.q], [[['wt', 'adj'], ['ctype', 'norm']], 850, 12]);
r = E.drugRec(it('acyclovir', 10, 8, 850, 8, { sel: { wt: 'ibw' } }), K.C);
eq('9.4 acyclovir C IBW', [r.reg.dose, r.reg.q], [650, 12]);
r = E.drugRec(it('acyclovir', 10, 8, 850, 8, { sel: { ctype: 'raw' } }), K.C);
eq('9.4 acyclovir C ไม่แปลง', [r.reg.dose, r.reg.q], [850, 8]);
r = E.drugRec(it('acyclovir', 10, 8, 600, 8), K.D);
eq('acyclovir D ได้แถวเดียวกัน ไม่มีตัวเลือก', [r.choices.length, r.info.length, r.reg.dose, r.reg.q], [0, 1, 500, 8]);
r = E.drugRec(it('acyclovir', 10, 8, 2000, 8), K.D);
eq('acyclovir เกิน 20 mg/kg ป้ายแดง', r.flags.map(f => f.color), ['red']);

// 9.5 และ 9.6 HD cefazolin
const hd = w => E.kidney(P('M', 60, w, 165, NaN, 'HD'));
r = E.drugRec(it('cefazolin', 1000, 8, 1000, 8), hd(58));
eq('9.5 HD cefazolin ทาง ก', [r.reg.dose, r.reg.q, r.reg.hd, r.status, r.choices[0].value], [1000, null, 'after', 'review', 'idsa']);
r = E.drugRec(it('cefazolin', 1000, 8, 1000, 8, { sel: { path: 'fogel' } }), hd(58));
eq('9.5 HD cefazolin ทาง ข', r.reg.dose, 1000);
const table96 = [[37.4, 500, 750], [37.5, 1000, 750], [49.9, 1000, 750], [50, 1000, 1000], [58, 1000, 1000], [62.4, 1000, 1000], [62.5, 1500, 1000], [87.4, 1500, 1000], [87.5, 2000, 1000]];
for (const [w, a, b] of table96) {
  const ra = E.drugRec(it('cefazolin', 1000, 8, 1000, 8), hd(w)).reg.dose;
  const rb = E.drugRec(it('cefazolin', 1000, 8, 1000, 8, { sel: { path: 'fogel' } }), hd(w)).reg.dose;
  eq(`9.6 น้ำหนักหลังฟอก ${w}`, [ra, rb], [a, b]);
}

// acyclovir กิน (พี่ขอ 2026-11-08 ข้อ 11.1 ก) ฉลากสหรัฐ Table 3 ค่าไตแบบตั้งเอง ให้ต่อ 1.73 กับไม่แปลงเท่ากัน ยกเว้นข้อที่ตั้งใจให้ต่าง
{
  const F5 = E.FIVE_DAILY;
  const KK = (norm, raw = norm, dial = 'none') => ({ ok: true, dial, crcl: dial === 'none' ? raw : null, crclNorm: dial === 'none' ? norm : null, w: 60, ibw: 60, adjbw: 60, obese: false, bmi: 22 });
  const po = (ud, uq, od, oq, extra) => it('acyclovir_po', ud, uq, od, oq, extra);
  const g = r => [r.reg ? r.reg.dose : null, r.reg ? r.reg.q : null, r.reg ? r.reg.hd : null];
  eq('po 800 CrCl 30 ขนาดเดิม', g(E.drugRec(po(800, F5, 800, F5), KK(30))), [800, F5, null]);
  eq('po 800 CrCl 25 พอดี แถว 10-25', g(E.drugRec(po(800, F5, 800, F5), KK(25))), [800, 8, null]);
  eq('po 800 CrCl 25.1 ขนาดเดิม', g(E.drugRec(po(800, F5, 800, F5), KK(25.1))), [800, F5, null]);
  eq('po 800 CrCl 20', g(E.drugRec(po(800, F5, 800, F5), KK(20))), [800, 8, null]);
  r = E.drugRec(po(800, F5, 800, F5), KK(10));
  // ค่าเท่ากันแต่อยู่ 2 แถว (ซ้อนที่ 10) จอถามทั้งค่าไตที่ใช้และแถว เหมือน acyclovir ฉีด ตามสเปก
  eq('po 800 CrCl 10 ซ้อน 2 แถว แนะนำแถวขนาดสูงกว่า', [r.choices.map(c => c.key + '=' + c.value), g(r)], [['ctype=norm', 'row=upper'], [800, 8, null]]);
  eq('po 800 CrCl 10 เลือกแถวล่าง', g(E.drugRec(po(800, F5, 800, F5, { sel: { row: 'lower' } }), KK(10))), [800, 12, null]);
  eq('po 800 CrCl 5', g(E.drugRec(po(800, F5, 800, F5), KK(5))), [800, 12, null]);
  eq('po 200 CrCl 10.1 ขนาดเดิม', g(E.drugRec(po(200, F5, 200, F5), KK(10.1))), [200, F5, null]);
  eq('po 200 CrCl 10 แถว 0-10', g(E.drugRec(po(200, F5, 200, F5), KK(10))), [200, 12, null]);
  eq('po 400 CrCl 50', g(E.drugRec(po(400, 12, 400, 12), KK(50))), [400, 12, null]);
  eq('po 400 CrCl 8', g(E.drugRec(po(400, 12, 400, 12), KK(8))), [200, 12, null]);
  r = E.drugRec(po(800, F5, 800, F5), KK(26, 24));
  eq('po ต่อ 1.73 กับไม่แปลงคนละแถว แนะนำต่อ 1.73', [r.choices.map(c => c.key + '=' + c.value), g(r)], [['ctype=norm'], [800, F5, null]]);
  eq('po เลือก CrCl ไม่แปลง', g(E.drugRec(po(800, F5, 800, F5, { sel: { ctype: 'raw' } }), KK(26, 24))), [800, 8, null]);
  r = E.drugRec(po(800, F5, 800, F5), KK(null, null, 'HD'));
  eq('po HD 800', [g(r), r.status, E.regText('acyclovir_po', r.reg)], [[800, 12, 'extraAfter'], 'review', 'Acyclovir 800 mg oral q 12 hr และให้เพิ่ม 800 mg หลังฟอกเลือดเสร็จทุกครั้ง']);
  eq('po HD 400', g(E.drugRec(po(400, 12, 400, 12), KK(null, null, 'HD'))), [200, 12, 'extraAfter']);
  r = E.drugRec(po(800, F5, 800, F5), KK(null, null, 'CAPD'));
  eq('po CAPD 800 ไม่ต้องให้เพิ่ม', [g(r), r.status], [[800, 12, null], 'high']);
  eq('po APD 200', g(E.drugRec(po(200, F5, 200, F5), KK(null, null, 'APD'))), [200, 12, null]);
  r = E.drugRec(po(400, 8, 400, 8), KK(40));
  eq('po ขนาดปกติไม่มีในฉลาก', [r.ok, r.nodata, r.reg, r.statusText], [true, true, null, 'ขนาดที่สั่งไม่มีในตารางปรับขนาดตามไตของฉลาก']);
  r = E.drugRec(po(800, F5, 800, 8), KK(20));
  eq('po สั่ง 800 q 8 hr ที่ CrCl 20 ตรงแล้ว', [r.status, r.statusText], ['ok', 'ขนาดเหมาะกับการทำงานของไตแล้ว']);
  r = E.drugRec(po(800, F5, 800, F5), KK(20));
  eq('po สั่ง 5 ครั้งต่อวันที่ CrCl 20 สูงกว่า', [r.status, E.regText('acyclovir_po', r.reg)], ['high', 'Acyclovir 800 mg oral q 8 hr']);
  eq('po ข้อความ 5 ครั้งต่อวัน', E.regText('acyclovir_po', E.drugRec(po(800, F5, 800, F5), KK(30)).reg), 'Acyclovir 800 mg oral 5 ครั้งต่อวัน');
  eq('5 ครั้งต่อวันใช้ไม่ได้กับยาอื่น', E.drugRec(it('cefazolin', 1000, F5, 1000, 8), KK(30)).ok, false);
  const note = E.buildNote(P('M', 72, 55, 160, 2.1), K.A, [{ item: po(800, F5, 800, F5), res: E.drugRec(po(800, F5, 800, F5), K.A) }]);
  eq('po note มีบรรทัดอ้างอิงชนิดกินและ CrCl ต่อ 1.73', [note.includes('ฉลากยา Acyclovir ชนิดกิน (DailyMed สหรัฐ)'), note.includes('CrCl ต่อ 1.73 ตร.ม. 28.3') || note.includes('- Acyclovir 800 mg oral 5 ครั้งต่อวัน'), SAFE.test(note), BAD.test(note)], [true, true, true, false]);
}

// 9.9 acyclovir กิน คนจริง ชาย 80 ปี 60 kg 165 cm SCr 2.6 (ตัวอย่างในสเปก)
{
  const k = E.kidney(P('M', 80, 60, 165, 2.6));
  const item = it('acyclovir_po', 800, E.FIVE_DAILY, 800, E.FIVE_DAILY);
  const res = E.drugRec(item, k);
  eq('9.9 ค่าไต', [k.crcl, k.crclNorm], [19.2, 20.1]);
  eq('9.9 แนะนำ', [res.reg.dose, res.reg.q, res.status, res.choices.length], [800, 8, 'high', 0]);
  const note = E.buildNote(P('M', 80, 60, 165, 2.6), k, [{ item, res }]).split('\n');
  eq('9.9 note บรรทัดยา', note.slice(-4), ['        - CrCl 19.2 mL/min (Cockcroft-Gault ใช้ TBW 60.0 kg)', '    - เดิมแพทย์สั่งใช้ Acyclovir 800 mg oral 5 ครั้งต่อวัน ขนาดสูงกว่าที่แนะนำตามการทำงานของไต', '    - แนะนำปรับเป็น Acyclovir 800 mg oral q 8 hr (ช่วง CrCl 10-25)', '    - อ้างอิง ฉลากยา Acyclovir ชนิดกิน (DailyMed สหรัฐ)']);
}

// 9.10 9.11 Meropenem กับ Piperacillin-tazobactam (พี่สั่ง 2027-01-02) ค่าคาดหวังคัดจากตารางฉลากสหรัฐ SmPC อังกฤษ และสเปก 6.5.1 6.5.2
{
  const KK = (x, dial = 'none') => ({ ok: true, dial, crcl: dial === 'none' ? x : null, crclNorm: dial === 'none' ? x : null, w: 60, ibw: 60, adjbw: 60, obese: false, bmi: 22 });
  const g = res => res.reg && [res.reg.dose, res.reg.q, res.reg.hd, res.reg.add];
  const paths = res => res.choices.map(c => `${c.key}=${c.value}/${c.opts.map(o => o.v + (o.rec ? '*' : '')).join(',')}`);
  const mero = (ud, k, sel = {}, od = ud, oq = 8) => E.drugRec(it('meropenem', ud, 8, od, oq, { sel }), k);
  // ทุกแถว ทุกขนาดปกติ ที่ค่าขอบพอดี
  for (const [x, a, b, c] of [
    [50.1, [1000, 8], [500, 8], [2000, 8]], [50, [1000, 12], [500, 12], [2000, 12]], [26, [1000, 12], [500, 12], [2000, 12]],
    [25, [500, 12], [250, 12], [1000, 12]], [10, [500, 12], [250, 12], [1000, 12]], [9.9, [500, 24], [250, 24], [1000, 24]], [0.5, [500, 24], [250, 24], [1000, 24]],
  ]) for (const [ud, w] of [[1000, a], [500, b], [2000, c]]) {
    const res = mero(ud, KK(x));
    eq(`meropenem ${ud} q8 CrCl ${x}`, [g(res), res.choices.length, res.src], [[...w, null, null], 0, ud === 2000 ? ['UK', 'SHC'] : ['US', 'UK']]);
  }
  r = mero(1000, KK(25.5)); eq('meropenem 25.5 ตกช่องว่าง แนะนำแถวขนาดสูงกว่า', [paths(r), g(r)], [['row=upper/upper*,lower'], [1000, 12, null, null]]);
  r = mero(1000, KK(25.5), { row: 'lower' }); eq('meropenem 25.5 เลือกแถวล่าง', g(r), [500, 12, null, null]);
  const limited = res => res.info.some(x => x.includes('2 g มีจำกัด'));
  eq('meropenem 2 g บอกว่าข้อมูลจำกัดเฉพาะตอนปรับ', [limited(mero(2000, KK(60))), limited(mero(2000, KK(30))), limited(mero(2000, KK(null, 'HD'))), limited(mero(1000, KK(30)))], [false, true, true, false]);
  r = mero(1000, KK(null, 'HD')); eq('meropenem HD 1 g', [g(r), paths(r), r.src, r.status, E.regText('meropenem', r.reg)], [[500, 24, 'afterOnHD', null], [], ['UK', 'SHC'], 'review', 'Meropenem 500 mg IV q 24 hr วันที่ฟอกให้หลังฟอกเลือดเสร็จ']);
  eq('meropenem HD 2 g', g(mero(2000, KK(null, 'HD'))), [1000, 24, 'afterOnHD', null]);
  r = mero(500, KK(null, 'HD')); eq('meropenem HD 500 แนะนำครึ่งขนาด', [g(r), paths(r), r.src], [[250, 24, 'afterOnHD', null], ['path=uk/uk*,shc'], ['UK']]);
  r = mero(500, KK(null, 'HD'), { path: 'shc' }); eq('meropenem HD 500 เลือก Stanford', [g(r), r.src], [[500, 24, 'afterOnHD', null], ['SHC']]);
  for (const dial of ['CAPD', 'APD']) {
    const noLabel = res => res.info.some(x => x.includes('ฉลากสหรัฐและอังกฤษไม่มีขนาด'));
    r = mero(1000, KK(null, dial)); eq(`meropenem ${dial} 1 g`, [g(r), paths(r), r.src, noLabel(r)], [[500, 24, null, null], ['path=neb/neb*,ham'], ['NEB'], true]);
    r = mero(1000, KK(null, dial), { path: 'ham' }); eq(`meropenem ${dial} 1 g เลือก Hamilton`, [g(r), r.src], [[1000, 24, null, null], ['HAM']]);
    eq(`meropenem ${dial} 2 g`, [g(mero(2000, KK(null, dial))), g(mero(2000, KK(null, dial), { path: 'ham' }))], [[1000, 24, null, null], [2000, 24, null, null]]);
    r = mero(500, KK(null, dial)); eq(`meropenem ${dial} 500 สองแหล่งตรงกัน`, [g(r), paths(r), r.src, noLabel(r)], [[500, 24, null, null], [], ['NEB', 'HAM'], true]);
  }
  r = E.drugRec(it('meropenem', 1000, 12, 1000, 12), KK(20)); eq('meropenem ขนาดที่ลดมาแล้ว ไม่ลดซ้ำ', [r.ok, r.nodata, r.reg, r.nodataWhy], [true, true, null, 'regimen']);
  eq('meropenem เทียบคำสั่ง', [mero(1000, KK(30), {}, 1000, 12).status, mero(1000, KK(30)).status, mero(1000, KK(30), {}, 500, 12).status, mero(1000, KK(20), {}, 1000, 24).status], ['ok', 'high', 'low', 'split']);

  // Piperacillin-tazobactam [ค่าไตหรือการฟอก, ขนาดปกติ, ช่วงห่าง, ทางแนะนำ [แหล่ง g ชม. เพิ่มหลังฟอก], ทางเลือก]
  const pt = (ud, uq, k, sel = {}, od = ud, oq = uq) => E.drugRec(it('piptazo', ud, uq, od, oq, { sel }), k);
  for (const [xs, ud, uq, rec, alt] of [
    [[40, 30, 20], 4.5, 8, ['uk', 4.5, 8], ['us', 2.25, 6]], [[19.9, 5], 4.5, 8, ['uk', 4.5, 12], ['us', 2.25, 8]], [['HD'], 4.5, 8, ['us', 2.25, 12, 0.75], ['uk', 4.5, 12, 2.25]], [['CAPD', 'APD'], 4.5, 8, ['us', 2.25, 12]],
    [[40, 30, 20], 4.5, 6, ['us', 3.375, 6], ['uk', 4.5, 8]], [[19.9, 5], 4.5, 6, ['us', 2.25, 6], ['uk', 4.5, 12]], [['HD'], 4.5, 6, ['us', 2.25, 8, 0.75], ['uk', 4.5, 12, 2.25]], [['CAPD', 'APD'], 4.5, 6, ['us', 2.25, 8]],
    [[40, 30, 20], 3.375, 6, ['us', 2.25, 6]], [[19.9, 5], 3.375, 6, ['us', 2.25, 8]], [['HD'], 3.375, 6, ['us', 2.25, 12, 0.75]], [['CAPD', 'APD'], 3.375, 6, ['us', 2.25, 12]],
  ]) for (const x of xs) {
    const k = typeof x === 'number' ? KK(x) : KK(null, x), want = a => [a[1], a[2], a[3] ? 'extraAfter' : null, a[3] ?? null], SRC = { us: ['US'], uk: ['UK'] };
    const a = pt(ud, uq, k), slow = res => res.info.some(t => t.includes('หยด 30 นาที'));
    eq(`piptazo ${ud} q${uq} ${x} ทางแนะนำ`, [g(a), paths(a), a.src, slow(a)], [want(rec), alt ? [`path=${rec[0]}/${rec[0]}*,${alt[0]}`] : [], SRC[rec[0]], true]);
    if (alt) { const b = pt(ud, uq, k, { path: alt[0] }); eq(`piptazo ${ud} q${uq} ${x} ทางเลือก`, [g(b), b.src], [want(alt), SRC[alt[0]]]); }
  }
  for (const [ud, uq, src] of [[4.5, 8, ['UK']], [4.5, 6, ['US', 'UK']], [3.375, 6, ['US']]]) { r = pt(ud, uq, KK(40.1)); eq(`piptazo ${ud} q${uq} CrCl 40.1 คงเดิม`, [g(r), r.status, r.choices.length, r.info.length, r.src], [[ud, uq, null, null], 'ok', 0, 0, src]); }
  eq('piptazo ข้อความ HD', E.regText('piptazo', pt(4.5, 6, KK(null, 'HD')).reg), 'Piperacillin-tazobactam 2.25 g IV q 8 hr และให้เพิ่ม 0.75 g หลังฟอกเลือดเสร็จทุกครั้ง');
  eq('piptazo แก้ขนาดเองแล้ว ขนาดที่เพิ่มหลังฟอกไม่เปลี่ยน', E.regText('piptazo', E.drugRec(it('piptazo', 4.5, 6, 4.5, 6, { edit: { d: 3.375, q: 8 } }), KK(null, 'HD')).reg), 'Piperacillin-tazobactam 3.375 g IV q 8 hr และให้เพิ่ม 0.75 g หลังฟอกเลือดเสร็จทุกครั้ง');
  eq('piptazo เขียนทศนิยมครบ', [4.5, 2.25, 3.375, 0.75, 4].map(d => E.doseStr('piptazo', d)), ['4.5 g', '2.25 g', '3.375 g', '0.75 g', '4 g']);
  eq('piptazo กรอกผิดหน่วย', [9.99, 10, 45, 4500].map(d => pt(4.5, 8, KK(60), {}, d, 8).ok), [true, false, false, false]);
  r = E.drugRec(it('piptazo', 4500, 8, 4500, 8), KK(60)); eq('piptazo กรอก 4500 บอกให้ตรวจหน่วย', [r.ok, /กรัม/.test(r.msg)], [false, true]);
  r = pt(2.25, 6, KK(30)); eq('piptazo ขนาดที่ลดมาแล้ว ไม่ลดซ้ำ', [r.ok, r.nodata, r.nodataWhy], [true, true, 'regimen']);
  eq('piptazo เทียบคำสั่ง', [pt(4.5, 8, KK(30)).status, pt(4.5, 8, KK(15)).status, pt(4.5, 6, KK(30), {}, 4.5, 8).status, pt(4.5, 6, KK(30), { path: 'uk' }, 4.5, 8).status, pt(4.5, 6, KK(30), {}, 2.25, 6).status], ['ok', 'high', 'split', 'ok', 'low']);

  // หน้านี้มีทั้งช่อง mg และช่อง g: พิมพ์ 1 ในช่อง mg (หมายถึง 1 g) หรือ 10 ในช่อง acyclovir (หมายถึง 10 mg/kg) ต้องให้ตรวจหน่วย ไม่สรุปว่าขนาดต่ำ
  for (const [drug, ud, uq, hint] of [['ceftriaxone', 1000, 24, 'เป็น mg เช่น 1000'], ['cefazolin', 1000, 8, 'เป็น mg เช่น 1000'], ['ceftazidime', 1000, 8, 'เป็น mg เช่น 1000'], ['meropenem', 1000, 8, 'เป็น mg เช่น 1000'],
    ['acyclovir_po', 400, 12, 'เป็น mg เช่น 200'], ['acyclovir', 10, 8, 'เป็น mg ไม่ใช่ mg/kg เช่น 500'], ['amoxclav_iv', 1000, 8, 'เป็น mg ของ amoxicillin เช่น 1000'], ['amoxclav_po', 500, 8, 'เป็น mg ของ amoxicillin เช่น 500']]) {
    const at = d => E.drugRec(it(drug, ud, uq, d, uq), KK(60));
    eq(`${drug} พิมพ์เลขแบบกรัม`, [0.5, 1, 2, 10, 49.9, 50].map(d => at(d).ok), [false, false, false, false, false, true]);
    eq(`${drug} ข้อความบอกหน่วย`, at(1).msg, `ยานี้กรอกขนาดต่อครั้ง${hint} ตรวจตัวเลขและหน่วยอีกครั้ง`);
  }
  eq('ขนาดปกติที่แก้เองพิมพ์ 1', [E.drugRec(it('cefazolin', 1, 8, 1000, 8), KK(60)).msg, E.drugRec(it('amoxclav_po', 0.5, 8, 500, 8), KK(60)).ok], ['ขนาดปกติของยานี้เป็น mg เช่น 1000 ตรวจตัวเลขและหน่วยอีกครั้ง', false]);
  eq('acyclovir ขนาดปกติเป็น mg/kg พิมพ์ 5 ได้', E.drugRec(it('acyclovir', 5, 8, 250, 8), KK(60)).ok, true);

  // note ตรงกับตัวอย่างในสเปก 9.10 9.11 ทุกตัวอักษร
  const p = P('M', 72, 57, 160, 2.1), head = ['Pharmacist note', '    - ประเมินขนาดยาตามการทำงานของไต วันที่ 8 พฤศจิกายน 2569', '        - ชาย อายุ 72 ปี น้ำหนัก 57.0 kg ส่วนสูง 160 cm BMI 22.3', '        - SCr 2.10 mg/dL วันที่ 8 พฤศจิกายน 2569', '        - CrCl 25.6 mL/min (Cockcroft-Gault ใช้ IBW 56.9 kg)'];
  let item = it('meropenem', 1000, 8, 1000, 8);
  eq('note 9.10', E.buildNote(p, K.H, [{ item, res: E.drugRec(item, K.H) }]).split('\n'), [...head, '    - เดิมแพทย์สั่งใช้ Meropenem 1,000 mg IV q 8 hr ขนาดสูงกว่าที่แนะนำตามการทำงานของไต', '    - แนะนำปรับเป็น Meropenem 1,000 mg IV q 12 hr (CrCl อยู่ขอบช่วง เลือกแถว CrCl 26-50 mL/min)', '    - อ้างอิง ฉลากยา Meropenem (DailyMed สหรัฐ), SmPC Meropenem (emc อังกฤษ)']);
  item = it('piptazo', 4.5, 6, 4.5, 6);
  eq('note 9.11', E.buildNote(p, K.H, [{ item, res: E.drugRec(item, K.H) }]).split('\n'), [...head, '    - เดิมแพทย์สั่งใช้ Piperacillin-tazobactam 4.5 g IV q 6 hr ขนาดสูงกว่าที่แนะนำตามการทำงานของไต', '    - แนะนำปรับเป็น Piperacillin-tazobactam 3.375 g IV q 6 hr (ช่วง CrCl 20-40 mL/min)', '    - อ้างอิง ฉลากยา Piperacillin-tazobactam (DailyMed สหรัฐ)']);
  item = it('meropenem', 1000, 8, 1000, 8); const cap = P('F', 55, 52, 155, NaN, 'CAPD'), kc = E.kidney(cap);
  eq('note meropenem CAPD', E.buildNote(cap, kc, [{ item, res: E.drugRec(item, kc) }]).split('\n').slice(-3), ['    - เดิมแพทย์สั่งใช้ Meropenem 1,000 mg IV q 8 hr ควรปรับขนาดสำหรับผู้ป่วยล้างไตทางช่องท้อง', '    - แนะนำปรับเป็น Meropenem 500 mg IV q 24 hr (ครึ่งขนาดปกติ)', '    - อ้างอิง Nebraska Medicine renal dosage adjustment guideline 2026']);
}

// 9.7 CAPD
const capd = E.kidney(P('F', 55, 52, 155, NaN, 'CAPD'));
r = E.drugRec(it('ceftazidime', 1000, 8, 1000, 8), capd);
eq('9.7 CAPD ceftazidime', [r.reg.load, r.reg.dose, r.reg.q, r.status], [1000, 500, 24, 'high']);
r = E.drugRec(it('amoxclav_iv', 1000, 8, 1000, 8), capd);
eq('9.7 CAPD amoxicillin-clavulanate ฉีด ไม่มีข้อมูล', [r.nodata, r.reg], [true, null]);
r = E.drugRec(it('cefazolin', 1000, 8, 1000, 8), E.kidney(P('F', 55, 52, 155, NaN, 'APD')));
eq('APD cefazolin มีแหล่งเดียว', [r.reg.dose, r.reg.q, r.reg.single, r.src], [1000, 12, true, ['HAM']]);

// 9.8 ป้ายเตือน
const sev = E.kidney(P('M', 70, 50, 165, 4.0)); // CrCl ต่ำกว่า 15
r = E.drugRec(it('ceftriaxone', 2000, 12, 2000, 12), sev);
eq('9.8 ceftriaxone 4 g ไตเสื่อมรุนแรง', [r.flags.length, r.cautions.length, r.status], [0, 1, 'ok']);
r = E.drugRec(it('ceftriaxone', 2000, 8, 2000, 8), K.D);
eq('ceftriaxone เกิน 4 g ป้ายแดง', r.flags.map(f => f.color), ['red']);
r = E.drugRec(Object.assign(it('ceftriaxone', 2000, 12, 2000, 12), { liver: true }), K.A);
eq('ceftriaxone ตับผิดปกติ CrCl 24.7', [r.reg.dose, r.reg.q, r.status], [2000, 24, 'high']);
r = E.drugRec(Object.assign(it('ceftriaxone', 2000, 12, 2000, 12), { liver: true }), K.D);
eq('ceftriaxone ตับผิดปกติ CrCl 76.7 ไม่ปรับ', [r.reg.dose, r.reg.q, r.status], [2000, 12, 'ok']);
r = E.drugRec(it('amoxclav_po', 875, 12, 875, 12), K.A);
eq('9.8 amoxicillin-clavulanate กิน 875 CrCl 24.7', [r.reg.dose, r.reg.q, r.flags.map(f => f.color), r.status], [500, 12, ['yellow'], 'high']);

// ขอบช่วงทุกแบบ (ค่าที่จัดแถวคือค่าที่ปัดแล้ว)
const cls = (x, rows) => { const c = E.classify(x, rows); return [c.kind, c.rows.map(z => z.id)]; };
eq('acyclovir 25 อยู่ 2 แถว', cls(25, E.ROWS.acyclovir), ['overlap', ['R2', 'R3']]);
eq('acyclovir 10 อยู่ 2 แถว', cls(10, E.ROWS.acyclovir), ['overlap', ['R3', 'R4']]);
eq('acyclovir 50 แถวเดียว', cls(50, E.ROWS.acyclovir), ['one', ['R2']]);
eq('ceftazidime 5 ช่องว่าง', cls(5, E.ROWS.ceftazidime), ['gap', ['R3', 'R4']]);
eq('ceftazidime 5.9 ช่องว่าง', cls(5.9, E.ROWS.ceftazidime), ['gap', ['R3', 'R4']]);
eq('ceftazidime 4.9 แถวเดียว', cls(4.9, E.ROWS.ceftazidime), ['one', ['R4']]);
eq('ceftazidime 50 แถวเดียว', cls(50, E.ROWS.ceftazidime), ['one', ['R1']]);
eq('ceftazidime 50.1 แถวเดียว', cls(50.1, E.ROWS.ceftazidime), ['one', ['R0']]);
eq('ceftazidime 15.5 ช่องว่าง', cls(15.5, E.ROWS.ceftazidime), ['gap', ['R2', 'R3']]);
eq('cefazolin 54.5 ช่องว่าง', cls(54.5, E.ROWS.cefazolin), ['gap', ['R1', 'R2']]);
eq('cefazolin 10.5 ช่องว่าง', cls(10.5, E.ROWS.cefazolin), ['gap', ['R3', 'R4']]);
eq('cefazolin 55 แถวเดียว', cls(55, E.ROWS.cefazolin), ['one', ['R1']]);
eq('amoxclav 30 แถวเดียว', cls(30, E.ROWS.amoxclav), ['one', ['R2']]);
eq('amoxclav 10 แถวเดียว', cls(10, E.ROWS.amoxclav), ['one', ['R2']]);
eq('amoxclav 9.9 แถวเดียว', cls(9.9, E.ROWS.amoxclav), ['one', ['R3']]);

// ceftazidime ติดเชื้อรุนแรง ติ๊กเองเมื่อขนาดปกติ 6 g ต่อวัน
const mid = E.kidney(P('M', 60, 60, 170, 2.0));
r = E.drugRec(it('ceftazidime', 2000, 8, 2000, 8), mid);
eq('ceftazidime ติดเชื้อรุนแรงอัตโนมัติ', [mid.crcl, r.severe, r.severeAuto, r.reg.dose, r.reg.q], [r.severe ? mid.crcl : mid.crcl, true, true, 1500, 12]);
r = E.drugRec(it('ceftazidime', 2000, 8, 2000, 8, { severe: false }), mid);
eq('ceftazidime เอาติ๊กออก', [r.reg.dose, r.reg.q], [1000, 12]);
r = E.drugRec(it('ceftazidime', 250, 12, 250, 12), mid);
eq('ceftazidime ขนาดตามข้อบ่งใช้ต่ำกว่าตาราง', [r.reg.dose, r.reg.q, r.status], [250, 12, 'ok']);

// บั๊กที่สุ่มเทียบเจอ 2026-11-08 (ล็อกไว้ไม่ให้กลับมา)
{
  const k30 = E.kidney(P('M', 82, 76.8, 160, NaN, 'HD'));
  eq('BMI 30.0 พอดี (76.8 kg 160 cm) นับว่าอ้วน', [k30.bmi, k30.obese, k30.key], [30, true, 'AdjBW']);
  const k25 = E.kidney(P('M', 50, 64, 160, 1));
  eq('BMI 25.0 พอดี (64 kg 160 cm) ใช้ AdjBW', [k25.bmi, k25.key], [25, 'AdjBW']);
  const kn = E.kidney(P('F', 26, 162.6, 175.4, 2.74));
  eq('CrCl ต่อ 1.73 ค่าจริง 31.64999963 ปัดเป็น 31.6', [kn.crcl, kn.crclNorm], [51.5, 31.6]);
}

// อายุ ช่วงตัวเลข
eq('อายุ 17 ไม่รองรับ', [E.kidney(P('M', 17, 60, 170, 1)).ok, E.kidney(P('M', 17, 60, 170, 1)).unsupported], [false, true]);
eq('SCr 0.1 นอกช่วง', E.kidney(P('M', 40, 60, 170, 0.1)).ok, false);
eq('ส่วนสูง 119 นอกช่วง', E.kidney(P('M', 40, 60, 119, 1)).ok, false);

// note ทุกยา ทุกการฟอก ต้องเป็น ASCII กับไทยเท่านั้น และไม่มีคำว่า undefined NaN
let notes = 0, one = 0, two = 0;
for (const dial of ['none', 'HD', 'CAPD', 'APD']) {
  for (const who of [P('M', 72, 55, 160, 2.1, dial), P('F', 50, 110, 160, 0.9, dial), P('F', 80, 42, 148, 0.6, dial)]) {
    const k = E.kidney(who);
    const rows = Object.keys(E.DRUGS).map(d => {
      const std = E.DRUGS[d].std[E.DRUGS[d].std.length - 1];
      const item = it(d, std[0], std[1], d === 'acyclovir' ? 700 : std[0], std[1]);
      return { item, res: E.drugRec(item, k) };
    });
    const note = E.buildNote(who, k, rows);
    notes++;
    // ยาที่ต้องปรับขึ้น 2 บรรทัดติดกัน "เดิมแพทย์สั่งใช้" กับ "แนะนำปรับเป็น" แล้วตามด้วยชื่อยา (พี่กำหนดคำ 2027-01-02) ยาที่ไม่ต้องปรับหรือไม่มีข้อมูลมีบรรทัดเดียว ไม่มีคำขึ้นต้น
    const nl = note.split('\n');
    for (const { item, res } of rows) {
      if (!res.ok) continue;
      const D = E.DRUGS[item.drug], order = `${D.name} ${E.doseStr(item.drug, item.ordered.d)} ${D.route} ${E.qTxt(item.ordered.q)} ${res.statusText}`;
      if (res.nodata || res.status === 'ok') { one++; eq(`note ${dial} ${item.drug} บรรทัดเดียว`, [nl.filter(l => l === `    - ${order}`).length, nl.filter(l => l.startsWith('    - ') && l.includes(`${D.name} ${E.doseStr(item.drug, item.ordered.d)} ${D.route}`)).length], [1, 1]); continue; }
      two++; const at = nl.indexOf(`    - เดิมแพทย์สั่งใช้ ${order}`), to = `    - แนะนำปรับเป็น ${E.regText(item.drug, res.reg)}`;
      eq(`note ${dial} ${item.drug} สองบรรทัด`, [at > 0, nl[at + 1] === to || !!nl[at + 1]?.startsWith(`${to} (`), to.startsWith(`    - แนะนำปรับเป็น ${D.name} `)], [true, true, true]);
    }
    if (!SAFE.test(note) || BAD.test(note)) { fail++; console.log(`note ผิด (${dial})\n${note}`); } else pass++;
    for (const line of note.split('\n')) {
      if (!(line === 'Pharmacist note' || /^ {4}- \S/.test(line) || /^ {8}- \S/.test(line))) { fail++; console.log(`บรรทัด note ผิดรูปแบบ: ${line}`); }
    }
  }
}

// ตัวอย่าง note เต็ม เทียบกับสเปก 9.2
{
  const p = P('M', 72, 55, 160, 2.1);
  const item = it('cefazolin', 1000, 8, 1000, 8);
  const note = E.buildNote(p, K.A, [{ item, res: E.drugRec(item, K.A) }]);
  eq('note 9.2', note, [
    'Pharmacist note',
    '    - ประเมินขนาดยาตามการทำงานของไต วันที่ 8 พฤศจิกายน 2569',
    '        - ชาย อายุ 72 ปี น้ำหนัก 55.0 kg ส่วนสูง 160 cm BMI 21.5',
    '        - SCr 2.10 mg/dL วันที่ 8 พฤศจิกายน 2569',
    '        - CrCl 24.7 mL/min (Cockcroft-Gault ใช้ TBW 55.0 kg)',
    '    - เดิมแพทย์สั่งใช้ Cefazolin 1,000 mg IV q 8 hr ขนาดสูงกว่าที่แนะนำตามการทำงานของไต',
    '    - แนะนำปรับเป็น Cefazolin 500 mg IV q 12 hr (ครึ่งขนาดปกติ ช่วง CrCl 11-34 mL/min หลัง loading dose)',
    '    - อ้างอิง ฉลากยา Cefazolin (DailyMed สหรัฐ), SmPC Cefazolin (emc อังกฤษ)',
  ].join('\n'));
}

console.log(`ผ่าน ${pass} ไม่ตรง ${fail} (note ${notes} ชุด ยาที่ต้องปรับ ${two} ไม่ต้องปรับหรือไม่มีข้อมูล ${one})`);
process.exit(fail ? 1 : 0);
